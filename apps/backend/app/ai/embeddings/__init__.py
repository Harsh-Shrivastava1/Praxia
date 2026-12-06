"""Separate EmbeddingProvider abstraction (Groq chat completion does not provide embeddings)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass

from app.core.config.settings import get_settings


@dataclass(frozen=True, slots=True)
class EmbeddingBatchResult:
    configured: bool
    provider: str | None
    model: str | None
    vectors: list[list[float]] | None = None
    reason: str | None = None


class BaseEmbeddingProvider(ABC):
    """Abstract embedding interface allowing future HuggingFace/OpenAI/local vector indexing."""

    @abstractmethod
    def is_configured(self) -> bool:
        """Return True only if an actual embedding provider and model are configured."""

    @abstractmethod
    async def embed_texts(self, texts: list[str]) -> EmbeddingBatchResult:
        """Compute dense vector embeddings or report unconfigured status."""


class UnconfiguredEmbeddingProvider(BaseEmbeddingProvider):
    """Explicit boundary refusing to fabricate fake vector embeddings."""

    def is_configured(self) -> bool:
        return False

    async def embed_texts(self, texts: list[str]) -> EmbeddingBatchResult:
        return EmbeddingBatchResult(
            configured=False,
            provider=None,
            model=None,
            vectors=None,
            reason=(
                "No embedding provider is configured (Groq does not supply an embedding endpoint). "
                "Semantic vector indexing remains pending until EMBEDDING_PROVIDER is configured."
            ),
        )


def get_embedding_provider() -> BaseEmbeddingProvider:
    settings = get_settings()
    if not settings.is_embedding_configured:
        return UnconfiguredEmbeddingProvider()
    # Future configured embedding adapters (OpenAI / HuggingFace / SentenceTransformers) hook here.
    return UnconfiguredEmbeddingProvider()
