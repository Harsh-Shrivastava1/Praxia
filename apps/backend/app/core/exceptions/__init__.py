"""Domain exception hierarchy and FastAPI handlers."""

from app.core.exceptions.errors import (
    AIProviderError,
    AIProviderNotConfiguredError,
    AuthenticationError,
    BadRequestError,
    ConflictError,
    ExternalServiceError,
    NotFoundError,
    PayloadTooLargeError,
    PermissionDeniedError,
    PraxiaError,
    RateLimitExceededError,
    ServiceUnavailableError,
    ValidationFailedError,
)
from app.core.exceptions.handlers import register_exception_handlers

__all__ = [
    "AIProviderError",
    "AIProviderNotConfiguredError",
    "AuthenticationError",
    "BadRequestError",
    "ConflictError",
    "ExternalServiceError",
    "NotFoundError",
    "PayloadTooLargeError",
    "PermissionDeniedError",
    "PraxiaError",
    "RateLimitExceededError",
    "ServiceUnavailableError",
    "ValidationFailedError",
    "register_exception_handlers",
]
