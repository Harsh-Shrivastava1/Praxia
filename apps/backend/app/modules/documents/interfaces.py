"""Cross-module read interfaces exposed by Praxia Docs."""

from __future__ import annotations

import uuid
from contextlib import suppress

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.retrieval import retrieve_document_chunks
from app.core.exceptions.errors import NotFoundError, PermissionDeniedError
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.modules.documents.models import Document, DocumentChunk
from app.modules.documents.repository import DocumentRepository


class DocumentsInterface:
    """Explicit module boundary for Research, Agents, Workflows, Insights, and Assistant."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = DocumentRepository(db)

    async def get_authorized_document(
        self, ctx: WorkspaceContext, document_id: uuid.UUID
    ) -> Document:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found in workspace")
        await verify_project_access(self.db, ctx, doc.project_id)
        return doc

    async def search_authorized_chunks(
        self,
        ctx: WorkspaceContext,
        *,
        query: str,
        document_ids: list[uuid.UUID] | None = None,
        project_id: uuid.UUID | None = None,
        limit: int = 6,
    ) -> list[tuple[DocumentChunk, Document, float]]:
        authorized_ids: list[uuid.UUID] | None = None
        if document_ids:
            authorized_ids = []
            for doc_id in document_ids:
                doc = await self.get_authorized_document(ctx, doc_id)
                authorized_ids.append(doc.id)

        hits = await retrieve_document_chunks(
            self.db,
            organization_id=ctx.organization_id,
            query=query,
            document_ids=authorized_ids,
            project_id=project_id,
            limit=limit * 2,
        )
        verified_hits: list[tuple[DocumentChunk, Document, float]] = []
        for chunk, doc, score in hits:
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(self.db, ctx, doc.project_id)
                verified_hits.append((chunk, doc, score))
            if len(verified_hits) >= limit:
                break
        return verified_hits
