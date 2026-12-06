"""Supabase REST client helper utilities (server-only)."""

from __future__ import annotations

from app.core.config.settings import get_settings
from app.core.exceptions.errors import ServiceUnavailableError


def require_supabase_storage_config() -> tuple[str, str, str]:
    """Validate Supabase URL, service-role key, and storage bucket are configured."""
    settings = get_settings()
    if not settings.is_supabase_storage_configured:
        raise ServiceUnavailableError(
            "Supabase Storage is not configured. Set SUPABASE_URL, "
            "SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET.",
            code="SUPABASE_STORAGE_NOT_CONFIGURED",
        )
    return (
        settings.supabase_url.strip().rstrip("/"),
        settings.supabase_service_role_key.strip(),
        settings.supabase_storage_bucket.strip(),
    )
