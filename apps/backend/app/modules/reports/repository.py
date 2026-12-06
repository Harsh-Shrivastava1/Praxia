"""Repository for Dashboards, DashboardWidgets, Reports, and ReportSections."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.reports.models import Dashboard, Report


class ReportRepository:
    """Tenant-scoped queries for Praxia Insights."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_dashboards(self, *, organization_id: uuid.UUID) -> list[Dashboard]:
        stmt = (
            select(Dashboard)
            .options(selectinload(Dashboard.widgets))
            .where(Dashboard.organization_id == organization_id, Dashboard.deleted_at.is_(None))
            .order_by(Dashboard.updated_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_dashboard(
        self, *, organization_id: uuid.UUID, dashboard_id: uuid.UUID
    ) -> Dashboard | None:
        stmt = (
            select(Dashboard)
            .execution_options(populate_existing=True)
            .options(selectinload(Dashboard.widgets))
            .where(
                Dashboard.id == dashboard_id,
                Dashboard.organization_id == organization_id,
                Dashboard.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_reports(
        self, *, organization_id: uuid.UUID, project_id: uuid.UUID | None = None
    ) -> list[Report]:
        filters = [Report.organization_id == organization_id, Report.deleted_at.is_(None)]
        if project_id is not None:
            filters.append(Report.project_id == project_id)
        stmt = (
            select(Report)
            .execution_options(populate_existing=True)
            .options(selectinload(Report.sections))
            .where(*filters)
            .order_by(Report.created_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_report(
        self, *, organization_id: uuid.UUID, report_id: uuid.UUID
    ) -> Report | None:
        stmt = (
            select(Report)
            .execution_options(populate_existing=True)
            .options(selectinload(Report.sections))
            .where(
                Report.id == report_id,
                Report.organization_id == organization_id,
                Report.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()
