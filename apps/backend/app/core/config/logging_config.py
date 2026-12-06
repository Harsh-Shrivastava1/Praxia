"""Structured JSON logging with request/tenant context and sensitive-data redaction."""

from __future__ import annotations

import json
import logging
import sys
from contextvars import ContextVar, Token
from datetime import UTC, datetime
from typing import Any

_request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)
_user_id_var: ContextVar[str | None] = ContextVar("user_id", default=None)
_organization_id_var: ContextVar[str | None] = ContextVar("organization_id", default=None)

_SENSITIVE_KEY_MARKERS = (
    "password",
    "secret",
    "token",
    "authorization",
    "cookie",
    "api_key",
    "service_role",
    "database_url",
)


def redact_value(key: str, value: Any) -> Any:
    """Mask sensitive values before writing structured logs."""
    lowered = key.lower()
    if any(marker in lowered for marker in _SENSITIVE_KEY_MARKERS):
        return "[REDACTED]"
    if isinstance(value, dict):
        return {str(k): redact_value(str(k), v) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(key, item) for item in value]
    return value


class JsonLogFormatter(logging.Formatter):
    """Formats Python log records as single-line structured JSON objects."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "request_id": _request_id_var.get(),
            "user_id": _user_id_var.get(),
            "organization_id": _organization_id_var.get(),
        }
        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            for key, val in extra_fields.items():
                payload[str(key)] = redact_value(str(key), val)
        if record.exc_info:
            payload["exception_type"] = (
                record.exc_info[0].__name__ if record.exc_info[0] else "Error"
            )
        return json.dumps(payload, default=str)


def configure_logging(level: str = "INFO") -> None:
    """Configure root and app loggers cleanly without duplicate handlers."""
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    root = logging.getLogger()
    root.setLevel(numeric_level)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonLogFormatter())
    root.handlers = [handler]

    for noisy in ("uvicorn.access", "httpx", "httpcore"):
        logging.getLogger(noisy).setLevel(max(numeric_level, logging.WARNING))


def get_logger(name: str) -> logging.Logger:
    """Return logger for module name."""
    return logging.getLogger(name)


def bind_log_context(
    *,
    request_id: str | None = None,
    user_id: str | None = None,
    organization_id: str | None = None,
) -> tuple[Token[str | None] | None, Token[str | None] | None, Token[str | None] | None]:
    """Bind request-scoped correlation attributes into contextvars."""
    t_req = _request_id_var.set(request_id) if request_id is not None else None
    t_usr = _user_id_var.set(user_id) if user_id is not None else None
    t_org = _organization_id_var.set(organization_id) if organization_id is not None else None
    return t_req, t_usr, t_org


def reset_log_context(
    tokens: tuple[Token[str | None] | None, Token[str | None] | None, Token[str | None] | None],
) -> None:
    """Reset contextvars after request finishes."""
    t_req, t_usr, t_org = tokens
    if t_req is not None:
        _request_id_var.reset(t_req)
    if t_usr is not None:
        _user_id_var.reset(t_usr)
    if t_org is not None:
        _organization_id_var.reset(t_org)


def get_request_id() -> str | None:
    return _request_id_var.get()


def clear_request_log_context() -> None:
    """Clear all request-scoped correlation context variables."""
    _request_id_var.set(None)
    _user_id_var.set(None)
    _organization_id_var.set(None)
