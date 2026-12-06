"""Standardized API success and error response wrappers."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel


class SuccessResponse[T](BaseModel):
    """Standard success response envelope for all /api/v1 endpoints."""

    success: bool = True
    data: T
    message: str = "Operation completed"


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(BaseModel):
    """Standard error response envelope."""

    success: bool = False
    error: ErrorDetail


def ok[T](data: T, message: str = "Operation completed") -> dict[str, Any]:
    """Build a JSON-serializable standard success response dictionary."""
    return {
        "success": True,
        "data": data,
        "message": message,
    }
