"""Abstract storage provider boundary and metadata structures."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class StoredObjectInfo:
    bucket: str
    path: str
    size_bytes: int
    content_type: str
    backend: str


class BaseStorageProvider(ABC):
    """Unified backend-only storage contract for private document, dataset, and export blobs."""

    backend_name: str = "base"

    @abstractmethod
    async def upload(self, file_bytes: bytes, path: str, content_type: str) -> StoredObjectInfo:
        """Persist raw bytes at generated storage path."""

    @abstractmethod
    async def download(self, path: str) -> bytes:
        """Read stored bytes from private backend storage."""

    @abstractmethod
    async def delete(self, path: str) -> bool:
        """Delete stored object if present."""

    @abstractmethod
    async def create_signed_url(self, path: str, expires_in: int = 60) -> str:
        """Generate short-lived authorized download URL."""

    @abstractmethod
    async def exists(self, path: str) -> bool:
        """Verify whether object exists in storage."""
