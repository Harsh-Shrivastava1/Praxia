"""Repository for DocumentFolder, Document, DocumentVersion, and DocumentChunk."""

from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.documents.models import Document, DocumentChunk, DocumentFolder


class DocumentRepository:
    """Tenant-scoped queries for Praxia Docs."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_folders(
        self, *, organization_id: uuid.UUID, project_id: uuid.UUID | None = None
    ) -> list[DocumentFolder]:
        filters = [
            DocumentFolder.organization_id == organization_id,
            DocumentFolder.deleted_at.is_(None),
        ]
        if project_id is not None:
            filters.append(DocumentFolder.project_id == project_id)
        stmt = select(DocumentFolder).where(*filters).order_by(DocumentFolder.name.asc())
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_folder(
        self, *, organization_id: uuid.UUID, folder_id: uuid.UUID
    ) -> DocumentFolder | None:
        stmt = select(DocumentFolder).where(
            DocumentFolder.id == folder_id,
            DocumentFolder.organization_id == organization_id,
            DocumentFolder.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_documents(
        self,
        *,
        organization_id: uuid.UUID,
        project_id: uuid.UUID | None = None,
        folder_id: uuid.UUID | None = None,
        status_filter: str | None = None,
        search: str | None = None,
        offset: int = 0,
        limit: int = 50,
    ) -> tuple[list[Document], int]:
        filters = [
            Document.organization_id == organization_id,
            Document.deleted_at.is_(None),
        ]
        if project_id is not None:
            filters.append(Document.project_id == project_id)
        if folder_id is not None:
            filters.append(Document.folder_id == folder_id)
        if status_filter:
            filters.append(Document.processing_status == status_filter)
        if search and search.strip():
            term = f"%{search.strip()}%"
            filters.append(Document.title.ilike(term) | Document.original_filename.ilike(term))

        total = int(
            (await self.db.execute(select(func.count(Document.id)).where(*filters))).scalar_one()
        )
        stmt = (
            select(Document)
            .where(*filters)
            .order_by(Document.updated_at.desc())
            .offset(offset)
            .limit(limit)
        )
        items = list((await self.db.execute(stmt)).scalars().all())
        return items, total

    async def get_document(
        self, *, organization_id: uuid.UUID, document_id: uuid.UUID
    ) -> Document | None:
        stmt = select(Document).where(
            Document.id == document_id,
            Document.organization_id == organization_id,
            Document.deleted_at.is_(None),
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_chunks(
        self, *, organization_id: uuid.UUID, document_id: uuid.UUID
    ) -> list[DocumentChunk]:
        stmt = (
            select(DocumentChunk)
            .where(
                DocumentChunk.organization_id == organization_id,
                DocumentChunk.document_id == document_id,
            )
            .order_by(DocumentChunk.chunk_index.asc())
        )
        return list((await self.db.execute(stmt)).scalars().all())
