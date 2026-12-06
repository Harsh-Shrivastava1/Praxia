"""Request correlation context and structured access logging middleware."""

from __future__ import annotations

import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from app.core.config.logging_config import (
    bind_log_context,
    clear_request_log_context,
    get_logger,
    reset_log_context,
)

logger = get_logger("app.http")


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Assign X-Request-Id, bind correlation context, and log safe HTTP telemetry."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        request_id = request.headers.get("X-Request-Id") or f"req_{uuid.uuid4().hex[:16]}"
        tokens = bind_log_context(request_id=request_id)
        started = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.info(
                "HTTP request processed",
                extra={
                    "extra_fields": {
                        "method": request.method,
                        "path": request.url.path,
                        "duration_ms": duration_ms,
                    }
                },
            )
            reset_log_context(tokens)
            clear_request_log_context()

        response.headers["X-Request-Id"] = request_id
        return response
