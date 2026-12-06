"""Abstract LLM provider contracts and canonical request/response DTOs."""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from dataclasses import dataclass, field


@dataclass(frozen=True, slots=True)
class AIChatMessage:
    role: str
    content: str


@dataclass(frozen=True, slots=True)
class AIRequest:
    messages: list[AIChatMessage]
    provider: str | None = None
    model: str | None = None
    temperature: float = 0.2
    max_tokens: int | None = None
    json_mode: bool = False
    timeout_seconds: int | None = None
    metadata: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class AIUsage:
    input_tokens: int | None = None
    output_tokens: int | None = None
    total_tokens: int | None = None


@dataclass(frozen=True, slots=True)
class AIResponse:
    content: str
    provider: str
    model: str
    usage: AIUsage
    duration_ms: int
    finish_reason: str | None = None
    raw_id: str | None = None


class BaseLLMProvider(ABC):
    """Provider-independent LLM interface consumed exclusively through AIService."""

    provider_id: str = "base"

    @abstractmethod
    def is_configured(self, *, model: str | None = None) -> tuple[bool, str | None]:
        """Return (is_ready, reason_if_unconfigured)."""

    @abstractmethod
    async def generate(self, request: AIRequest) -> AIResponse:
        """Execute non-streaming completion request."""

    @abstractmethod
    async def stream(self, request: AIRequest) -> AsyncIterator[str]:
        """Stream assistant text chunks cleanly."""
        if False:  # pragma: no cover
            yield ""

    @abstractmethod
    async def health_check(self) -> dict[str, object]:
        """Inspect local provider readiness without inventing remote success."""

    async def probe_connectivity(self) -> dict[str, object]:
        """Perform a live connectivity check against the remote provider if configured."""
        return await self.health_check()

    async def aclose(self) -> None:
        """Release any persistent underlying HTTP client pools."""
        return None
