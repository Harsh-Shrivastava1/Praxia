"""Server-only Supabase Storage REST integration using private buckets."""

from __future__ import annotations

from urllib.parse import quote

import httpx

from app.core.exceptions.errors import ExternalServiceError, NotFoundError
from app.integrations.storage.base import BaseStorageProvider, StoredObjectInfo
from app.integrations.supabase import require_supabase_storage_config


class SupabaseStorageProvider(BaseStorageProvider):
    """Supabase Storage provider utilizing SUPABASE_SERVICE_ROLE_KEY strictly on server."""

    backend_name = "supabase"

    def __init__(self) -> None:
        base_url, service_key, bucket = require_supabase_storage_config()
        self.base_url = base_url
        self.service_key = service_key
        self.bucket = bucket

    def _headers(self, content_type: str | None = None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self.service_key}",
            "apikey": self.service_key,
        }
        if content_type:
            headers["Content-Type"] = content_type
        return headers

    def _object_url(self, path: str) -> str:
        encoded_path = quote(path.lstrip("/"), safe="/")
        return f"{self.base_url}/storage/v1/object/{self.bucket}/{encoded_path}"

    async def upload(self, file_bytes: bytes, path: str, content_type: str) -> StoredObjectInfo:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                self._object_url(path),
                headers={**self._headers(content_type), "x-upsert": "true"},
                content=file_bytes,
            )
        if resp.status_code not in (200, 201):
            raise ExternalServiceError(
                f"Supabase Storage upload failed ({resp.status_code})",
                code="STORAGE_UPLOAD_FAILED",
            )
        return StoredObjectInfo(
            bucket=self.bucket,
            path=path,
            size_bytes=len(file_bytes),
            content_type=content_type,
            backend=self.backend_name,
        )

    async def download(self, path: str) -> bytes:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(self._object_url(path), headers=self._headers())
        if resp.status_code == 404:
            raise NotFoundError(
                "Stored file not found in Supabase Storage", code="STORAGE_OBJECT_NOT_FOUND"
            )
        if resp.status_code != 200:
            raise ExternalServiceError(
                f"Supabase Storage download failed ({resp.status_code})",
                code="STORAGE_DOWNLOAD_FAILED",
            )
        return resp.content

    async def delete(self, path: str) -> bool:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.delete(self._object_url(path), headers=self._headers())
        return resp.status_code in (200, 204)

    async def exists(self, path: str) -> bool:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.head(self._object_url(path), headers=self._headers())
        return resp.status_code == 200

    async def create_signed_url(self, path: str, expires_in: int = 60) -> str:
        encoded_path = quote(path.lstrip("/"), safe="/")
        sign_url = f"{self.base_url}/storage/v1/object/sign/{self.bucket}/{encoded_path}"
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                sign_url,
                headers=self._headers("application/json"),
                json={"expiresIn": max(10, expires_in)},
            )
        if resp.status_code != 200:
            raise ExternalServiceError(
                f"Supabase signed URL generation failed ({resp.status_code})",
                code="STORAGE_SIGN_FAILED",
            )
        signed_rel = resp.json().get("signedURL", "")
        if not signed_rel:
            raise ExternalServiceError(
                "Supabase returned empty signedURL", code="STORAGE_SIGN_FAILED"
            )
        if signed_rel.startswith("http"):
            return str(signed_rel)
        return f"{self.base_url}/storage/v1{signed_rel}"
