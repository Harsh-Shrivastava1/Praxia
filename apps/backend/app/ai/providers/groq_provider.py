"""Groq LLM provider adapter using the official Groq Async SDK."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import groq
from groq import omit

from app.ai.providers.base import AIRequest, AIResponse, AIUsage, BaseLLMProvider
from app.core.config.logging_config import get_logger
from app.core.config.settings import get_settings
from app.core.exceptions.errors import (
    AIProviderError,
    AIProviderNotConfiguredError,
    BadRequestError,
    PraxiaError,
    RateLimitExceededError,
    ValidationFailedError,
)

logger = get_logger("app.ai.groq")


@dataclass(frozen=True, slots=True)
class _ResolvedGroqParams:
    model: str
    messages: list[Any]
    temperature: float
    max_tokens: int | None
    response_format: Any


def normalize_groq_sdk_base_url(configured_url: str) -> str:
    """Normalize https://api.groq.com/openai/v1 -> https://api.groq.com for AsyncGroq SDK."""
    trimmed = configured_url.strip().rstrip("/")
    if trimmed.endswith("/openai/v1"):
        return trimmed[: -len("/openai/v1")]
    return trimmed or "https://api.groq.com"


class GroqProvider(BaseLLMProvider):
    """Groq chat-completion and streaming adapter without hardcoded model assumptions."""

    provider_id = "groq"

    def __init__(self) -> None:
        self._client: groq.AsyncGroq | None = None
        self._client_key: tuple[str, str, float] | None = None
        self._connectivity_status: str = "unknown"
        self._last_successful_check: str | None = None
        self._last_error_category: str | None = None

    def is_configured(self, *, model: str | None = None) -> tuple[bool, str | None]:
        settings = get_settings()
        if not settings.ai_enabled:
            return False, "AI_ENABLED is false"
        if not settings.groq_api_key.strip():
            return False, "GROQ_API_KEY is not configured"
        resolved_model = (model or settings.groq_default_model).strip()
        if not resolved_model:
            return (
                False,
                "GROQ_DEFAULT_MODEL is empty and no model identifier was specified",
            )
        return True, None

    def _get_client(self, timeout_seconds: int) -> groq.AsyncGroq:
        settings = get_settings()
        api_key = settings.groq_api_key.strip()
        if not api_key:
            self._connectivity_status = "unconfigured"
            self._last_error_category = "AI_PROVIDER_NOT_CONFIGURED"
            raise AIProviderNotConfiguredError(
                "AI requests require GROQ_API_KEY to be configured on the server."
            )
        sdk_root = normalize_groq_sdk_base_url(settings.groq_base_url)
        desired_key = (api_key, sdk_root, float(timeout_seconds))
        if self._client is None or self._client_key != desired_key:
            self._client = groq.AsyncGroq(
                api_key=api_key,
                base_url=sdk_root,
                timeout=float(timeout_seconds),
                max_retries=0,
            )
            self._client_key = desired_key
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.close()
            self._client = None
            self._client_key = None

    def _record_success(self) -> None:
        self._connectivity_status = "connected"
        self._last_successful_check = datetime.now(UTC).isoformat()
        self._last_error_category = None

    def _record_failure(self, mapped: Exception) -> Exception:
        self._connectivity_status = "error"
        self._last_error_category = getattr(mapped, "code", type(mapped).__name__)
        return mapped

    def _resolve_params(self, request: AIRequest) -> _ResolvedGroqParams:
        settings = get_settings()
        if not settings.ai_enabled:
            raise AIProviderNotConfiguredError("AI features are disabled on the server.")
        if not settings.groq_api_key.strip():
            raise AIProviderNotConfiguredError(
                "GROQ_API_KEY is not configured. Add a valid key in backend environment settings."
            )

        model = (request.model or settings.groq_default_model).strip()
        if not model:
            raise AIProviderNotConfiguredError(
                "No Groq model is configured. "
                "Set GROQ_DEFAULT_MODEL or pass a verified Groq model ID.",
                code="AI_MODEL_NOT_CONFIGURED",
            )

        max_tokens = request.max_tokens or settings.ai_max_output_tokens
        messages: list[Any] = [{"role": m.role, "content": m.content} for m in request.messages]
        response_format: Any = {"type": "json_object"} if request.json_mode else None
        return _ResolvedGroqParams(
            model=model,
            messages=messages,
            temperature=request.temperature,
            max_tokens=max_tokens,
            response_format=response_format,
        )

    def _map_sdk_error(self, exc: Exception) -> Exception:
        if isinstance(exc, PraxiaError):
            return exc
        if isinstance(exc, groq.AuthenticationError):
            return AIProviderError(
                "Groq rejected the configured API credentials.",
                code="AI_INVALID_CREDENTIALS",
                status_code=502,
            )
        if isinstance(exc, groq.RateLimitError):
            return RateLimitExceededError(
                "Groq API rate limit reached. Please retry shortly.",
                code="AI_RATE_LIMITED",
            )
        if isinstance(exc, groq.APITimeoutError):
            return AIProviderError(
                "Groq request timed out.",
                code="AI_TIMEOUT",
                status_code=504,
            )
        if isinstance(exc, groq.BadRequestError):
            msg = str(exc)
            lowered = msg.lower()
            if "context" in lowered or "token" in lowered:
                return ValidationFailedError(
                    "Prompt exceeds the configured model context length limit.",
                    code="AI_CONTEXT_LENGTH_EXCEEDED",
                )
            if "model" in lowered:
                return BadRequestError(
                    "The configured Groq model identifier is unsupported or unavailable.",
                    code="AI_UNSUPPORTED_MODEL",
                )
            return BadRequestError(
                "Invalid request rejected by Groq API.", code="AI_INVALID_REQUEST"
            )
        if isinstance(
            exc, (groq.APIConnectionError, groq.InternalServerError, groq.APIStatusError)
        ):
            return AIProviderError(
                "Groq service is temporarily unavailable.",
                code="AI_PROVIDER_UNAVAILABLE",
                status_code=503,
            )
        return AIProviderError(
            "Unexpected failure communicating with Groq AI provider.",
            code="AI_PROVIDER_ERROR",
            status_code=502,
        )

    async def generate(self, request: AIRequest) -> AIResponse:
        settings = get_settings()
        try:
            params = self._resolve_params(request)
        except Exception as exc:
            raise self._record_failure(self._map_sdk_error(exc)) from exc
        timeout = request.timeout_seconds or settings.ai_request_timeout
        client = self._get_client(timeout)
        max_attempts = max(1, 1 + settings.ai_max_retries)
        started = time.perf_counter()

        last_exc: Exception | None = None
        for attempt in range(max_attempts):
            try:
                completion = await client.chat.completions.create(
                    model=params.model,
                    messages=params.messages,
                    temperature=params.temperature,
                    max_tokens=params.max_tokens if params.max_tokens is not None else omit,
                    response_format=(
                        params.response_format if params.response_format is not None else omit
                    ),
                    stream=False,
                )
                duration_ms = int((time.perf_counter() - started) * 1000)
                choice = completion.choices[0] if completion.choices else None
                content = (choice.message.content if choice and choice.message else "") or ""
                if not content and choice is None:
                    mapped = AIProviderError(
                        "Groq returned an empty response payload.",
                        code="AI_UNEXPECTED_RESPONSE",
                        status_code=502,
                    )
                    raise self._record_failure(mapped)
                raw_usage = getattr(completion, "usage", None)
                usage = AIUsage(
                    input_tokens=getattr(raw_usage, "prompt_tokens", None) if raw_usage else None,
                    output_tokens=(
                        getattr(raw_usage, "completion_tokens", None) if raw_usage else None
                    ),
                    total_tokens=getattr(raw_usage, "total_tokens", None) if raw_usage else None,
                )
                self._record_success()
                return AIResponse(
                    content=content,
                    provider=self.provider_id,
                    model=params.model,
                    usage=usage,
                    duration_ms=duration_ms,
                    finish_reason=getattr(choice, "finish_reason", None) if choice else None,
                    raw_id=getattr(completion, "id", None),
                )
            except (
                groq.RateLimitError,
                groq.APITimeoutError,
                groq.APIConnectionError,
                groq.InternalServerError,
            ) as exc:
                last_exc = exc
                if attempt < max_attempts - 1:
                    await asyncio.sleep(0.5 * (2**attempt))
                    continue
                mapped_err = self._map_sdk_error(exc)
                raise self._record_failure(mapped_err) from exc
            except PraxiaError:
                raise
            except Exception as exc:
                mapped_err = self._map_sdk_error(exc)
                raise self._record_failure(mapped_err) from exc

        final_err = self._map_sdk_error(last_exc or RuntimeError("Groq failure"))
        raise self._record_failure(final_err)

    async def stream(self, request: AIRequest) -> AsyncIterator[str]:
        settings = get_settings()
        try:
            params = self._resolve_params(request)
        except Exception as exc:
            raise self._record_failure(self._map_sdk_error(exc)) from exc
        timeout = request.timeout_seconds or settings.ai_request_timeout
        client = self._get_client(timeout)
        max_attempts = max(1, 1 + settings.ai_max_retries)

        for attempt in range(max_attempts):
            try:
                stream_resp = await client.chat.completions.create(
                    model=params.model,
                    messages=params.messages,
                    temperature=params.temperature,
                    max_tokens=params.max_tokens if params.max_tokens is not None else omit,
                    response_format=(
                        params.response_format if params.response_format is not None else omit
                    ),
                    stream=True,
                )
                async for chunk in stream_resp:
                    if chunk.choices:
                        delta = chunk.choices[0].delta
                        if delta and delta.content:
                            yield str(delta.content)
                self._record_success()
                return
            except (
                groq.RateLimitError,
                groq.APITimeoutError,
                groq.APIConnectionError,
                groq.InternalServerError,
            ) as exc:
                if attempt < max_attempts - 1:
                    await asyncio.sleep(0.5 * (2**attempt))
                    continue
                logger.warning(
                    "Groq streaming failed", extra={"extra_fields": {"exc": type(exc).__name__}}
                )
                mapped = self._map_sdk_error(exc)
                raise self._record_failure(mapped) from exc
            except Exception as exc:
                logger.warning(
                    "Groq streaming failed", extra={"extra_fields": {"exc": type(exc).__name__}}
                )
                mapped = self._map_sdk_error(exc)
                raise self._record_failure(mapped) from exc

    async def health_check(self) -> dict[str, object]:
        settings = get_settings()
        ready, reason = self.is_configured()
        if not settings.ai_enabled or not settings.groq_api_key.strip():
            connectivity = "unconfigured"
        elif not settings.groq_default_model.strip():
            connectivity = "incomplete_config"
        else:
            connectivity = self._connectivity_status
        return {
            "provider": self.provider_id,
            "configured": settings.is_groq_key_present,
            "model_configured": bool(settings.groq_default_model.strip()),
            "default_model": settings.groq_default_model or None,
            "connectivity_status": connectivity,
            "last_successful_check": self._last_successful_check,
            "last_error_category": self._last_error_category,
            "ready": ready,
            "reason": reason,
        }

    async def probe_connectivity(self) -> dict[str, object]:
        """Execute a real Groq API models-list probe to verify credentials and model."""
        settings = get_settings()
        if not settings.ai_enabled:
            self._connectivity_status = "unconfigured"
            self._last_error_category = "AI_DISABLED"
            return await self.health_check()
        if not settings.groq_api_key.strip():
            self._connectivity_status = "unconfigured"
            self._last_error_category = "AI_PROVIDER_NOT_CONFIGURED"
            return await self.health_check()
        if not settings.groq_default_model.strip():
            self._connectivity_status = "incomplete_config"
            self._last_error_category = "AI_MODEL_NOT_CONFIGURED"
            return await self.health_check()

        client = self._get_client(min(15, settings.ai_request_timeout))
        try:
            models_resp = await client.models.list()
            available_ids = {m.id for m in (models_resp.data or [])}
            configured_model = settings.groq_default_model.strip()
            if available_ids and configured_model not in available_ids:
                self._connectivity_status = "error"
                self._last_error_category = "AI_UNSUPPORTED_MODEL"
                status = await self.health_check()
                status["ready"] = False
                status["reason"] = (
                    f"Configured GROQ_DEFAULT_MODEL '{configured_model}' is not available "
                    "for this Groq account."
                )
                return status
            self._record_success()
            status = await self.health_check()
            status["available_models_count"] = len(available_ids)
            return status
        except Exception as exc:
            mapped = self._map_sdk_error(exc)
            self._record_failure(mapped)
            status = await self.health_check()
            status["ready"] = False
            status["reason"] = getattr(mapped, "message", "Groq connectivity check failed")
            return status
