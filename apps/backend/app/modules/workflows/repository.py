"""Repository for Praxia Flow entities."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.workflows.models import Workflow, WorkflowRun


class WorkflowRepository:
    """Data access layer for workflows, graph nodes/edges, and execution runs."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_workflows(
        self, *, organization_id: uuid.UUID, project_id: uuid.UUID | None = None
    ) -> list[Workflow]:
        filters = [Workflow.organization_id == organization_id, Workflow.deleted_at.is_(None)]
        if project_id is not None:
            filters.append(Workflow.project_id == project_id)
        stmt = (
            select(Workflow)
            .options(selectinload(Workflow.nodes), selectinload(Workflow.edges))
            .where(*filters)
            .order_by(Workflow.updated_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_workflow(
        self, *, organization_id: uuid.UUID, workflow_id: uuid.UUID
    ) -> Workflow | None:
        stmt = (
            select(Workflow)
            .execution_options(populate_existing=True)
            .options(selectinload(Workflow.nodes), selectinload(Workflow.edges))
            .where(
                Workflow.id == workflow_id,
                Workflow.organization_id == organization_id,
                Workflow.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_runs(
        self, *, organization_id: uuid.UUID, workflow_id: uuid.UUID | None = None
    ) -> list[tuple[WorkflowRun, Workflow]]:
        stmt = (
            select(WorkflowRun, Workflow)
            .execution_options(populate_existing=True)
            .join(Workflow, Workflow.id == WorkflowRun.workflow_id)
            .options(selectinload(WorkflowRun.logs))
            .where(WorkflowRun.organization_id == organization_id, Workflow.deleted_at.is_(None))
        )
        if workflow_id is not None:
            stmt = stmt.where(WorkflowRun.workflow_id == workflow_id)
        stmt = stmt.order_by(WorkflowRun.created_at.desc())
        return [(row[0], row[1]) for row in (await self.db.execute(stmt)).all()]

    async def get_run(
        self, *, organization_id: uuid.UUID, run_id: uuid.UUID
    ) -> tuple[WorkflowRun, Workflow] | None:
        stmt = (
            select(WorkflowRun, Workflow)
            .execution_options(populate_existing=True)
            .join(Workflow, Workflow.id == WorkflowRun.workflow_id)
            .options(selectinload(WorkflowRun.logs))
            .where(
                WorkflowRun.id == run_id,
                WorkflowRun.organization_id == organization_id,
                Workflow.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return (row[0], row[1])

    async def get_run_by_idempotency(
        self, *, organization_id: uuid.UUID, workflow_id: uuid.UUID, idempotency_key: str
    ) -> WorkflowRun | None:
        stmt = (
            select(WorkflowRun)
            .options(selectinload(WorkflowRun.logs))
            .where(
                WorkflowRun.organization_id == organization_id,
                WorkflowRun.workflow_id == workflow_id,
                WorkflowRun.idempotency_key == idempotency_key,
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()
