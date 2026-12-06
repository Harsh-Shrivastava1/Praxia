"""Cross-module interfaces exposed by Praxia Data."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions.errors import NotFoundError
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.modules.analytics.models import Dataset, DatasetAnalysis, DatasetAnalysisResult
from app.modules.analytics.repository import AnalyticsRepository


class AnalyticsInterface:
    """Allows Insights, Agents, and Assistant to read authorized datasets and analysis results."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = AnalyticsRepository(db)

    async def get_authorized_dataset(self, ctx: WorkspaceContext, dataset_id: uuid.UUID) -> Dataset:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found in workspace")
        await verify_project_access(self.db, ctx, ds.project_id)
        return ds

    async def list_dataset_analyses(
        self, ctx: WorkspaceContext, *, dataset_id: uuid.UUID | None = None
    ) -> list[tuple[DatasetAnalysis, DatasetAnalysisResult | None, Dataset]]:
        if dataset_id is not None:
            await self.get_authorized_dataset(ctx, dataset_id)
        return await self.repo.list_analyses(
            organization_id=ctx.organization_id, dataset_id=dataset_id
        )
