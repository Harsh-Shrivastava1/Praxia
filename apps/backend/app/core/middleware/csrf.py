"""CSRF origin & header validation for cookie-authenticated endpoints."""

from __future__ import annotations

from urllib.parse import urlparse

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.core.config.settings import get_settings

_COOKIE_AUTH_PROTECTED_SUFFIXES = (
    "/auth/refresh",
    "/auth/logout",
)


def _extract_origin(header_value: str | None) -> str | None:
    if not header_value:
        return None
    parsed = urlparse(header_value)
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
    return header_value.rstrip("/")


class CSRFProtectionMiddleware(BaseHTTPMiddleware):
    """Protect cookie-authenticated state-changing endpoints against cross-site forged POSTs."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and any(
            request.url.path.endswith(suffix) for suffix in _COOKIE_AUTH_PROTECTED_SUFFIXES
        ):
            settings = get_settings()
            has_refresh_cookie = bool(request.cookies.get(settings.refresh_cookie_name))
            sec_fetch_site = (request.headers.get("Sec-Fetch-Site") or "").strip().lower()
            origin = _extract_origin(request.headers.get("Origin")) or _extract_origin(
                request.headers.get("Referer")
            )
            allowed = {o.rstrip("/") for o in settings.csrf_origin_list}
            if has_refresh_cookie and (
                sec_fetch_site == "cross-site" or (origin is not None and origin not in allowed)
            ):
                return JSONResponse(
                    status_code=403,
                    content={
                        "success": False,
                        "error": {
                            "code": "CSRF_VALIDATION_FAILED",
                            "message": (
                                "Untrusted request origin for cookie-authenticated endpoint"
                            ),
                            "details": None,
                        },
                    },
                )
        return await call_next(request)
