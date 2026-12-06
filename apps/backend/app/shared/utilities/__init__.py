"""Stateless cross-module helper utilities."""

from __future__ import annotations

import re
import uuid


def slugify(text: str, *, add_suffix: bool = False) -> str:
    """Create a URL-safe lowercase slug."""
    cleaned = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    base = cleaned or "workspace"
    if add_suffix:
        return f"{base[:70]}-{uuid.uuid4().hex[:6]}"
    return base[:90]


def normalize_email(email: str) -> str:
    """Normalize email for canonical comparison and storage."""
    return email.strip().lower()


def sanitize_filename(filename: str) -> str:
    """Strip path traversal components and unsafe control characters."""
    leaf = filename.replace("\\", "/").split("/")[-1].strip()
    cleaned = re.sub(r"[^\w.\- ]+", "_", leaf).strip(" .")
    return cleaned[:180] or f"upload_{uuid.uuid4().hex[:8]}"


def compute_sha256_hex(data: bytes) -> str:
    """Return lowercase SHA-256 hex digest of bytes."""
    import hashlib

    return hashlib.sha256(data).hexdigest()
