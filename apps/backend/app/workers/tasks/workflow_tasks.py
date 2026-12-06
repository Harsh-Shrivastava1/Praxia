"""Celery task definitions for Praxia Flow DAG execution."""

from __future__ import annotations

import asyncio
import uuid

from app.core.database.session import get_session_factory
from app.workers.celery_app import celery_app


@celery_app.task(
    name="praxia.workflows.execute_workflow_run",
    bind=True,
    max_retries=2,
    default_retry_delay=10,
)
def execute_workflow_run_task(
    self: object,
    run_id: str,
    organization_id: str,
) -> dict[str, str]:
    """Execute persisted WorkflowRun graph in worker context."""

    async def _run() -> dict[str, str]:
        factory = get_session_factory()
        if factory is None:
            return {"status": "skipped", "reason": "database_not_configured"}
        from app.modules.workflows.service import WorkflowService

        async with factory() as session:
            service = WorkflowService(session)
            run = await service.execute_run_by_id(
                run_id=uuid.UUID(run_id),
                organization_id=uuid.UUID(organization_id),
            )
            await session.commit()
            return {"run_id": str(run.id), "status": run.status}

    return asyncio.run(_run())
