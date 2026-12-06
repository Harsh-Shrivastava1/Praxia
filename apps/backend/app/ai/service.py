"""Centralized AIService orchestrating provider selection, requests, streaming, and metering."""

from __future__ import annotations

import time
import uuid
from collections.abc import AsyncIterator
from contextlib import suppress

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.embeddings import get_embedding_provider
from app.ai.models import PROVIDER_CAPABILITIES, resolve_model_configuration
from app.ai.providers.base import AIChatMessage, AIRequest, AIResponse
from app.ai.providers.registry import provider_registry
from app.ai.usage import log_ai_usage
from app.core.config.logging_config import get_logger
from app.core.config.settings import get_settings
from app.core.database.session import get_session_factory
from app.core.exceptions.errors import ValidationFailedError

logger = get_logger("app.ai.service")


class AIService:
    """Single domain entry point for all LLM completions across Praxia modules."""

    def __init__(self, db: AsyncSession | None = None) -> None:
        self.db = db

    def is_provider_configured(
        self, *, provider: str | None = None, model: str | None = None
    ) -> tuple[bool, str | None]:
        """Check whether the resolved provider and model are configured."""
        resolved_provider, resolved_model = resolve_model_configuration(
            provider=provider, model=model
        )
        adapter = provider_registry.get(resolved_provider)
        return adapter.is_configured(model=resolved_model or None)

    def _validate_input_budget(self, messages: list[AIChatMessage]) -> None:
        settings = get_settings()
        limit = settings.ai_max_input_tokens
        if limit is None or limit <= 0:
            return
        estimated_tokens = sum(max(1, len(m.content) // 4) for m in messages)
        if estimated_tokens > limit:
            raise ValidationFailedError(
                f"Input prompt (~{estimated_tokens} tokens) exceeds AI_MAX_INPUT_TOKENS ({limit}).",
                code="AI_CONTEXT_LENGTH_EXCEEDED",
            )

    async def _persist_failed_usage(
        self,
        *,
        organization_id: uuid.UUID,
        user_id: uuid.UUID | None,
        project_id: uuid.UUID | None,
        module: str,
        request_type: str,
        provider: str,
        model_name: str,
        duration_ms: int,
        reference_id: uuid.UUID | None,
    ) -> None:
        """Persist failed usage in an isolated session so outer rollback does not discard it."""
        if self.db is None:
            return
        factory = get_session_factory()
        if factory is not None:
            with suppress(Exception):
                async with factory() as iso_session:
                    await log_ai_usage(
                        iso_session,
                        organization_id=organization_id,
                        user_id=user_id,
                        project_id=project_id,
                        module=module,
                        request_type=request_type,
                        provider=provider,
                        model_name=model_name,
                        usage=None,
                        duration_ms=duration_ms,
                        status="failed",
                        reference_id=reference_id,
                    )
                    await iso_session.commit()
                    return
        with suppress(Exception):
            await log_ai_usage(
                self.db,
                organization_id=organization_id,
                user_id=user_id,
                project_id=project_id,
                module=module,
                request_type=request_type,
                provider=provider,
                model_name=model_name,
                usage=None,
                duration_ms=duration_ms,
                status="failed",
                reference_id=reference_id,
            )

    async def complete(
        self,
        *,
        messages: list[AIChatMessage],
        organization_id: uuid.UUID,
        user_id: uuid.UUID | None,
        module: str,
        request_type: str,
        project_id: uuid.UUID | None = None,
        provider: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
        max_tokens: int | None = None,
        json_mode: bool = False,
        reference_id: uuid.UUID | None = None,
    ) -> AIResponse:
        self._validate_input_budget(messages)
        resolved_provider, resolved_model = resolve_model_configuration(
            provider=provider, model=model
        )
        adapter = provider_registry.get(resolved_provider)
        req = AIRequest(
            messages=messages,
            provider=resolved_provider,
            model=resolved_model or None,
            temperature=temperature,
            max_tokens=max_tokens,
            json_mode=json_mode,
        )
        started = time.perf_counter()
        try:
            response = await adapter.generate(req)
        except Exception as exc:
            duration_ms = int((time.perf_counter() - started) * 1000)
            await self._persist_failed_usage(
                organization_id=organization_id,
                user_id=user_id,
                project_id=project_id,
                module=module,
                request_type=request_type,
                provider=resolved_provider,
                model_name=resolved_model,
                duration_ms=duration_ms,
                reference_id=reference_id,
            )
            logger.warning(
                "AI completion failed",
                extra={"extra_fields": {"provider": resolved_provider, "err": type(exc).__name__}},
            )
            raise

        if self.db is not None:
            await log_ai_usage(
                self.db,
                organization_id=organization_id,
                user_id=user_id,
                project_id=project_id,
                module=module,
                request_type=request_type,
                provider=response.provider,
                model_name=response.model,
                usage=response.usage,
                duration_ms=response.duration_ms,
                status="succeeded",
                reference_id=reference_id,
            )
        return response

    async def stream_complete(
        self,
        *,
        messages: list[AIChatMessage],
        provider: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
        max_tokens: int | None = None,
    ) -> AsyncIterator[str]:
        self._validate_input_budget(messages)
        resolved_provider, resolved_model = resolve_model_configuration(
            provider=provider, model=model
        )
        adapter = provider_registry.get(resolved_provider)
        req = AIRequest(
            messages=messages,
            provider=resolved_provider,
            model=resolved_model or None,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        async for chunk in adapter.stream(req):
            yield chunk

    async def test_provider(
        self,
        *,
        prompt: str,
        provider: str | None = None,
        model: str | None = None,
    ) -> AIResponse:
        """Execute a lightweight real completion test through the centralized provider registry."""
        messages = [AIChatMessage(role="user", content=prompt)]
        self._validate_input_budget(messages)
        resolved_provider, resolved_model = resolve_model_configuration(
            provider=provider, model=model
        )
        adapter = provider_registry.get(resolved_provider)
        req = AIRequest(
            messages=messages,
            provider=resolved_provider,
            model=resolved_model or None,
            temperature=0.0,
            max_tokens=128,
        )
        return await adapter.generate(req)

    async def get_status(self, *, probe: bool = False) -> dict[str, object]:
        settings = get_settings()
        default_provider = settings.ai_default_provider or "groq"
        adapter = provider_registry.get(default_provider)
        provider_status = (
            await adapter.probe_connectivity() if probe else await adapter.health_check()
        )
        groq_adapter = provider_registry.get("groq")
        groq_status = (
            provider_status
            if default_provider.lower() == "groq"
            else (
                await groq_adapter.probe_connectivity()
                if probe
                else await groq_adapter.health_check()
            )
        )
        embedding_provider = get_embedding_provider()
        return {
            "ai_enabled": settings.ai_enabled,
            "default_provider": default_provider,
            "registered_providers": provider_registry.list_provider_ids(),
            "groq": groq_status,
            "provider_status": provider_status,
            "capabilities": {
                k: {
                    "supports_chat": v.supports_chat,
                    "supports_streaming": v.supports_streaming,
                    "supports_json_mode": v.supports_json_mode,
                    "supports_embeddings": v.supports_embeddings,
                }
                for k, v in PROVIDER_CAPABILITIES.items()
            },
            "embeddings": {
                "configured": embedding_provider.is_configured(),
                "provider": settings.embedding_provider or None,
                "model": settings.embedding_model or None,
            },
        }
