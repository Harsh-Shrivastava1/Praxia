"""Cross-module interfaces exposed by Praxia Research."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions.errors import NotFoundError
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.modules.research.models import ResearchProject
from app.modules.research.repository import ResearchRepository


class ResearchInterface:
    """Allows Insights, Agents, and Assistant to read authorized research findings/sources."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = ResearchRepository(db)

    async def get_authorized_research(
        self, ctx: WorkspaceContext, research_id: uuid.UUID
    ) -> ResearchProject:
        rp = await self.repo.get_project(
            organization_id=ctx.organization_id, research_id=research_id
        )
        if rp is None:
            raise NotFoundError("Research project not found in workspace")
        if rp.project_id is not None:
            await verify_project_access(self.db, ctx, rp.project_id)
        return rp
