"""JWT access token signing/verification and opaque refresh/invitation token hashing."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt

from app.core.config.settings import get_settings
from app.core.exceptions.errors import AuthenticationError


def create_access_token(
    *,
    subject_user_id: uuid.UUID | str,
    expires_delta: timedelta | None = None,
) -> tuple[str, int]:
    """Generate short-lived JWT access token with minimal security claims."""
    settings = get_settings()
    now = datetime.now(UTC)
    expire_delta = expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    exp = now + expire_delta

    payload: dict[str, Any] = {
        "sub": str(subject_user_id),
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "type": "access",
    }
    token = jwt.encode(payload, settings.signing_secret, algorithm=settings.jwt_algorithm)
    return token, int(expire_delta.total_seconds())


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and strictly verify JWT access token signature, expiry, and type."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.signing_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "iat", "jti", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token has expired", code="TOKEN_EXPIRED") from exc
    except jwt.InvalidTokenError as exc:
        raise AuthenticationError("Invalid access token", code="INVALID_TOKEN") from exc

    if payload.get("type") != "access":
        raise AuthenticationError("Invalid token type", code="INVALID_TOKEN")
    return dict(payload)


def generate_opaque_token(nbytes: int = 48) -> str:
    """Create cryptographically random URL-safe opaque token."""
    return secrets.token_urlsafe(nbytes)


def hash_opaque_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest so raw refresh/invite/reset tokens are never stored."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    """Timing-safe string equality comparison."""
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))
