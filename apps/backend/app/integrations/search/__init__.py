"""ResearchSearchProvider abstraction (no fake web search simulation)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class SearchHit:
    title: str
    url: str
    domain: str
    snippet: str
    published_at: str | None = None
    source_type: str = "industry_report"
    document_id: str | None = None


class ResearchSearchProvider(ABC):
    """Interface for approved external search APIs and internal Praxia document search."""

    provider_name: str = "base"

    @abstractmethod
    async def search(self, query: str, *, limit: int = 5) -> list[SearchHit]:
        """Execute search query and return structured citations."""


class UnconfiguredExternalSearchProvider(ResearchSearchProvider):
    """Explicit unconfigured external web search boundary."""

    provider_name = "unconfigured"

    async def search(self, query: str, *, limit: int = 5) -> list[SearchHit]:
        return []
