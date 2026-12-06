"""Repository for Datasets, DatasetColumns, DatasetQAThreads, DatasetAnalyses, and Results."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.analytics.models import (
    Dataset,
    DatasetAnalysis,
    DatasetAnalysisResult,
    DatasetQAThread,
)


class AnalyticsRepository:
    """Tenant-scoped persistence for Praxia Data Intelligence."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_datasets(
        self, *, organization_id: uuid.UUID, project_id: uuid.UUID | None = None
    ) -> list[Dataset]:
        filters = [Dataset.organization_id == organization_id, Dataset.deleted_at.is_(None)]
        if project_id is not None:
            filters.append(Dataset.project_id == project_id)
        stmt = (
            select(Dataset)
            .options(selectinload(Dataset.columns))
            .where(*filters)
            .order_by(Dataset.created_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_dataset(
        self, *, organization_id: uuid.UUID, dataset_id: uuid.UUID
    ) -> Dataset | None:
        stmt = (
            select(Dataset)
            .options(selectinload(Dataset.columns))
            .where(
                Dataset.id == dataset_id,
                Dataset.organization_id == organization_id,
                Dataset.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_analyses(
        self,
        *,
        organization_id: uuid.UUID,
        dataset_id: uuid.UUID | None = None,
    ) -> list[tuple[DatasetAnalysis, DatasetAnalysisResult | None, Dataset]]:
        stmt = (
            select(DatasetAnalysis, DatasetAnalysisResult, Dataset)
            .outerjoin(
                DatasetAnalysisResult, DatasetAnalysisResult.analysis_id == DatasetAnalysis.id
            )
            .join(Dataset, Dataset.id == DatasetAnalysis.dataset_id)
            .where(
                DatasetAnalysis.organization_id == organization_id,
                Dataset.deleted_at.is_(None),
            )
        )
        if dataset_id is not None:
            stmt = stmt.where(DatasetAnalysis.dataset_id == dataset_id)
        stmt = stmt.order_by(DatasetAnalysis.created_at.desc())
        return [(row[0], row[1], row[2]) for row in (await self.db.execute(stmt)).all()]

    async def get_analysis(
        self, *, organization_id: uuid.UUID, analysis_id: uuid.UUID
    ) -> tuple[DatasetAnalysis, DatasetAnalysisResult | None, Dataset] | None:
        stmt = (
            select(DatasetAnalysis, DatasetAnalysisResult, Dataset)
            .outerjoin(
                DatasetAnalysisResult, DatasetAnalysisResult.analysis_id == DatasetAnalysis.id
            )
            .join(Dataset, Dataset.id == DatasetAnalysis.dataset_id)
            .where(
                DatasetAnalysis.id == analysis_id,
                DatasetAnalysis.organization_id == organization_id,
                Dataset.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return (row[0], row[1], row[2])

    async def list_qa_threads(
        self, *, organization_id: uuid.UUID, dataset_id: uuid.UUID
    ) -> list[DatasetQAThread]:
        stmt = (
            select(DatasetQAThread)
            .options(selectinload(DatasetQAThread.messages))
            .where(
                DatasetQAThread.organization_id == organization_id,
                DatasetQAThread.dataset_id == dataset_id,
                DatasetQAThread.deleted_at.is_(None),
            )
            .order_by(DatasetQAThread.updated_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_qa_thread(
        self, *, organization_id: uuid.UUID, thread_id: uuid.UUID
    ) -> DatasetQAThread | None:
        stmt = (
            select(DatasetQAThread)
            .options(selectinload(DatasetQAThread.messages))
            .where(
                DatasetQAThread.id == thread_id,
                DatasetQAThread.organization_id == organization_id,
                DatasetQAThread.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()
