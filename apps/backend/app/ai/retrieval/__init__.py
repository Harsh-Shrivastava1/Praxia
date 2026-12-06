"""Chunk retrieval helper across Praxia Docs supporting keyword/BM25 scoring."""

from __future__ import annotations

import re
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.documents.models import Document, DocumentChunk


def _score_text(query_terms: set[str], text: str) -> float:
    if not query_terms:
        return 0.0
    words = set(re.findall(r"[a-z0-9]{2,}", text.lower()))
    if not words:
        return 0.0
    overlap = len(query_terms & words)
    denom: float = max(1.0, float(len(query_terms)) ** 0.5)
    return float(overlap) / denom


async def retrieve_document_chunks(
    db: AsyncSession,
    *,
    organization_id: uuid.UUID,
    query: str,
    document_ids: list[uuid.UUID] | None = None,
    project_id: uuid.UUID | None = None,
    limit: int = 8,
) -> list[tuple[DocumentChunk, Document, float]]:
    """Retrieve page-grounded chunks strictly belonging to authorized organization documents."""
    stmt = (
        select(DocumentChunk, Document)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentChunk.organization_id == organization_id,
            Document.organization_id == organization_id,
            Document.deleted_at.is_(None),
        )
    )
    if project_id is not None:
        stmt = stmt.where(Document.project_id == project_id)
    if document_ids:
        stmt = stmt.where(Document.id.in_(document_ids))

    rows = (await db.execute(stmt)).all()
    terms = set(re.findall(r"[a-z0-9]{2,}", query.lower()))
    scored: list[tuple[DocumentChunk, Document, float]] = []
    for chunk, doc in rows:
        score = _score_text(terms, chunk.content)
        if not terms or score > 0 or len(rows) <= limit:
            scored.append((chunk, doc, round(score, 4)))

    scored.sort(key=lambda item: item[2], reverse=True)
    return scored[:limit]
