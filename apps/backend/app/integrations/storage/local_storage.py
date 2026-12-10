"""Explicitly configured local filesystem storage adapter for local development & tests."""

from __future__ import annotations

import hashlib
import hmac
import time
from pathlib import Path
from urllib.parse import urlencode

from app.core.config.settings import get_settings
from app.core.exceptions.errors import AuthenticationError, BadRequestError, NotFoundError
from app.integrations.storage.base import BaseStorageProvider, StoredObjectInfo


class LocalStorageProvider(BaseStorageProvider):
    """Private filesystem storage restricted to configured LOCAL_STORAGE_DIR."""

    backend_name = "local"

    def __init__(self, root_dir: Path | None = None) -> None:
        settings = get_settings()
        self.root_dir = (root_dir or settings.resolved_local_storage_path).resolve()
        self.bucket = settings.supabase_storage_bucket.strip() or "local-private"

    def _safe_path(self, rel_path: str) -> Path:
        clean = rel_path.lstrip("/\\")
        if not clean or ".." in Path(clean).parts:
            raise BadRequestError("Invalid storage object path", code="INVALID_STORAGE_PATH")
        target = (self.root_dir / clean).resolve()
        try:
            target.relative_to(self.root_dir)
        except ValueError as exc:
            raise BadRequestError(
                "Storage path escapes configured root", code="INVALID_STORAGE_PATH"
            ) from exc
        return target

    async def upload(self, file_bytes: bytes, path: str, content_type: str) -> StoredObjectInfo:
        target = self._safe_path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(file_bytes)
        return StoredObjectInfo(
            bucket=self.bucket,
            path=path,
            size_bytes=len(file_bytes),
            content_type=content_type,
            backend=self.backend_name,
        )

    async def download(self, path: str) -> bytes:
        target = self._safe_path(path)
        if not target.is_file():
            raise NotFoundError("Stored file blob not found", code="STORAGE_OBJECT_NOT_FOUND")
        return target.read_bytes()

    async def delete(self, path: str) -> bool:
        target = self._safe_path(path)
        if target.is_file():
            target.unlink()
            return True
        return False

    async def exists(self, path: str) -> bool:
        return self._safe_path(path).is_file()

    async def create_signed_url(self, path: str, expires_in: int = 60) -> str:
        settings = get_settings()
        exp = int(time.time()) + max(10, expires_in)
        sig = sign_local_storage_token(path=path, exp=exp, secret=settings.signing_secret)
        query = urlencode({"path": path, "exp": exp, "sig": sig})
        return f"{settings.api_v1_prefix}/documents/signed-download?{query}"


def sign_local_storage_token(*, path: str, exp: int, secret: str) -> str:
    """Create HMAC-SHA256 signature for short-lived local signed download URLs."""
    message = f"{path}:{exp}".encode()
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_local_storage_token(*, path: str, exp: int, sig: str, secret: str) -> None:
    """Validate expiration and HMAC signature of local storage download request."""
    if exp < int(time.time()):
        raise AuthenticationError("Signed download link has expired", code="SIGNED_URL_EXPIRED")
    expected = sign_local_storage_token(path=path, exp=exp, secret=secret)
    if not hmac.compare_digest(expected, sig):
        raise AuthenticationError("Invalid download signature", code="INVALID_SIGNED_URL")
