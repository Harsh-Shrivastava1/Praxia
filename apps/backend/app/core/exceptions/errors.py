"""Typed domain exception hierarchy mapped centrally to standardized error envelopes."""

from __future__ import annotations

from typing import Any


class PraxiaError(Exception):
    """Base domain exception."""

    status_code: int = 500
    code: str = "INTERNAL_ERROR"
    default_message: str = "An unexpected error occurred"

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: Any = None,
    ) -> None:
        self.message = message or self.default_message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details
        super().__init__(self.message)


class BadRequestError(PraxiaError):
    status_code = 400
    code = "BAD_REQUEST"
    default_message = "The request could not be processed"


class AuthenticationError(PraxiaError):
    status_code = 401
    code = "AUTHENTICATION_FAILED"
    default_message = "Authentication credentials are missing or invalid"


class PermissionDeniedError(PraxiaError):
    status_code = 403
    code = "PERMISSION_DENIED"
    default_message = "You do not have permission to perform this action"


class NotFoundError(PraxiaError):
    status_code = 404
    code = "RESOURCE_NOT_FOUND"
    default_message = "The requested resource was not found"


class ConflictError(PraxiaError):
    status_code = 409
    code = "CONFLICT"
    default_message = "The operation conflicts with existing resource state"


class PayloadTooLargeError(PraxiaError):
    status_code = 413
    code = "FILE_TOO_LARGE"
    default_message = "The uploaded file exceeds the allowed size limit"


class ValidationFailedError(PraxiaError):
    status_code = 422
    code = "VALIDATION_ERROR"
    default_message = "Request validation failed"


class RateLimitExceededError(PraxiaError):
    status_code = 429
    code = "RATE_LIMIT_EXCEEDED"
    default_message = "Too many requests. Please try again shortly"


class ServiceUnavailableError(PraxiaError):
    status_code = 503
    code = "SERVICE_UNAVAILABLE"
    default_message = "Required service is not configured or unavailable"


class AIProviderNotConfiguredError(ServiceUnavailableError):
    status_code = 503
    code = "AI_PROVIDER_NOT_CONFIGURED"
    default_message = (
        "AI generation is currently unavailable because GROQ_API_KEY or model "
        "configuration has not been provided on the server"
    )


class AIProviderError(PraxiaError):
    status_code = 502
    code = "AI_PROVIDER_ERROR"
    default_message = "The AI provider failed to complete the request"


class ExternalServiceError(PraxiaError):
    status_code = 502
    code = "EXTERNAL_SERVICE_ERROR"
    default_message = "An external integration failed"
