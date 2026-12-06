"""Repository for Praxia Research entities."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.research.models import (
    ResearchFinding,
    ResearchNote,
    ResearchProject,
    ResearchQuestion,
    ResearchSource,
)


class ResearchRepository:
    """Data access layer for research projects, subquestions, sources, findings, and notes."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_projects(
        self, *, organization_id: uuid.UUID, project_id: uuid.UUID | None = None
    ) -> list[ResearchProject]:
        filters = [
            ResearchProject.organization_id == organization_id,
            ResearchProject.deleted_at.is_(None),
        ]
        if project_id is not None:
            filters.append(ResearchProject.project_id == project_id)
        stmt = (
            select(ResearchProject)
            .options(
                selectinload(ResearchProject.questions),
                selectinload(ResearchProject.sources),
                selectinload(ResearchProject.findings),
                selectinload(ResearchProject.notes),
            )
            .where(*filters)
            .order_by(ResearchProject.updated_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_project(
        self, *, organization_id: uuid.UUID, research_id: uuid.UUID
    ) -> ResearchProject | None:
        stmt = (
            select(ResearchProject)
            .execution_options(populate_existing=True)
            .options(
                selectinload(ResearchProject.questions),
                selectinload(ResearchProject.sources),
                selectinload(ResearchProject.findings),
                selectinload(ResearchProject.notes),
            )
            .where(
                ResearchProject.id == research_id,
                ResearchProject.organization_id == organization_id,
                ResearchProject.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_source(
        self, *, organization_id: uuid.UUID, research_id: uuid.UUID, source_id: uuid.UUID
    ) -> ResearchSource | None:
        stmt = select(ResearchSource).where(
            ResearchSource.id == source_id,
            ResearchSource.research_project_id == research_id,
            ResearchSource.organization_id == organization_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_finding(
        self, *, organization_id: uuid.UUID, research_id: uuid.UUID, finding_id: uuid.UUID
    ) -> ResearchFinding | None:
        stmt = select(ResearchFinding).where(
            ResearchFinding.id == finding_id,
            ResearchFinding.research_project_id == research_id,
            ResearchFinding.organization_id == organization_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_questions(self, research_id: uuid.UUID) -> list[ResearchQuestion]:
        stmt = (
            select(ResearchQuestion)
            .where(ResearchQuestion.research_project_id == research_id)
            .order_by(ResearchQuestion.order_index.asc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_notes(self, research_id: uuid.UUID) -> list[ResearchNote]:
        stmt = (
            select(ResearchNote)
            .where(ResearchNote.research_project_id == research_id)
            .order_by(ResearchNote.created_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())
