"""Argon2id password hashing and enterprise password policy validation."""

from __future__ import annotations

import re

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.exceptions.errors import ValidationFailedError

_password_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
)


def validate_password_strength(password: str) -> None:
    """Enforce baseline enterprise password complexity."""
    if len(password) < 8:
        raise ValidationFailedError("Password must be at least 8 characters long")
    if len(password) > 128:
        raise ValidationFailedError("Password must not exceed 128 characters")
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        raise ValidationFailedError("Password must contain at least one letter and one digit")


def hash_password(password: str) -> str:
    """Hash plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """Verify plaintext password against stored Argon2id hash."""
    if not password_hash:
        return False
    try:
        return bool(_password_hasher.verify(password_hash, password))
    except (VerifyMismatchError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    """Check whether stored Argon2 hash should be upgraded on next login."""
    try:
        return _password_hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False
