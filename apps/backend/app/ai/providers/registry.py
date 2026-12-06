"""Provider registry managing configured AI backends and test overrides."""

from __future__ import annotations

from app.ai.providers.base import BaseLLMProvider
from app.ai.providers.groq_provider import GroqProvider
from app.core.exceptions.errors import AIProviderNotConfiguredError


class ProviderRegistry:
    """Central registry resolving LLM providers by ID."""

    def __init__(self) -> None:
        self._providers: dict[str, BaseLLMProvider] = {
            "groq": GroqProvider(),
        }

    def register(self, provider_id: str, provider: BaseLLMProvider) -> None:
        self._providers[provider_id.lower()] = provider

    def unregister(self, provider_id: str) -> None:
        self._providers.pop(provider_id.lower(), None)

    def get(self, provider_id: str | None) -> BaseLLMProvider:
        key = (provider_id or "groq").strip().lower()
        provider = self._providers.get(key)
        if provider is None:
            raise AIProviderNotConfiguredError(
                f"AI provider '{key}' is not configured or registered on this server.",
                code="AI_PROVIDER_NOT_CONFIGURED",
            )
        return provider

    def list_provider_ids(self) -> list[str]:
        return sorted(self._providers.keys())

    async def aclose(self) -> None:
        for provider in self._providers.values():
            await provider.aclose()


provider_registry = ProviderRegistry()
