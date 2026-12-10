"""Storage provider factory respecting explicit environment selection."""

from __future__ import annotations

from app.core.config.settings import get_settings
from app.integrations.storage.base import BaseStorageProvider, StoredObjectInfo
from app.integrations.storage.local_storage import LocalStorageProvider
from app.integrations.storage.supabase_storage import SupabaseStorageProvider


def get_storage_provider() -> BaseStorageProvider:
    """Instantiate configured storage backend without falling back silently."""
    settings = get_settings()
    if settings.storage_backend == "supabase":
        return SupabaseStorageProvider()
    return LocalStorageProvider()


__all__ = [
    "BaseStorageProvider",
    "LocalStorageProvider",
    "StoredObjectInfo",
    "SupabaseStorageProvider",
    "get_storage_provider",
]
