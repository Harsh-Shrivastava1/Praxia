"""HTTP routes for Praxia Flow workflows and execution runs."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Body, Depends, Header, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.workflows.schemas import WorkflowCreate, WorkflowExecuteRequest, WorkflowUpdate
from app.modules.workflows.service import WorkflowService
from app.shared.responses import ok

router = APIRouter(prefix="/workflows", tags=["Workflows"])


@router.get("/templates")
async def list_workflow_templates(
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    return ok(service.list_templates(), message="Workflow templates retrieved")


@router.get("/runs")
async def list_workspace_workflow_runs(
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    runs = await service.list_runs(ctx)
    return ok([r.model_dump(mode="json") for r in runs], message="Workflow runs retrieved")


@router.get("/runs/{run_id}")
async def get_workflow_run(
    run_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    run = await service.get_run(ctx, run_id)
    return ok(run.model_dump(mode="json"), message="Workflow run retrieved")


@router.get("/runs/{run_id}/logs")
async def get_workflow_run_logs(
    run_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    run = await service.get_run(ctx, run_id)
    return ok(run.logs, message="Workflow execution logs retrieved")


@router.post("/runs/{run_id}/cancel")
async def cancel_workflow_run(
    run_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:execute")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    run = await service.cancel_run(ctx, run_id)
    return ok(run.model_dump(mode="json"), message="Workflow run cancelled")


@router.post("/runs/{run_id}/retry")
async def retry_workflow_run(
    run_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:execute")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    run = await service.retry_run(ctx, run_id)
    return ok(run.model_dump(mode="json"), message="Workflow run retried")


@router.get("")
async def list_workflows(
    project_id: uuid.UUID | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    items = await service.list_workflows(ctx, project_id=project_id)
    return ok([w.model_dump(mode="json") for w in items], message="Workflows retrieved")


@router.post("", status_code=201)
async def create_workflow(
    payload: WorkflowCreate,
    ctx: WorkspaceContext = Depends(require_permission("workflows:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    item = await service.create_workflow(ctx, payload)
    return ok(item.model_dump(mode="json"), message="Workflow created")


@router.get("/{workflow_id}")
async def get_workflow(
    workflow_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    item = await service.get_workflow(ctx, workflow_id)
    return ok(item.model_dump(mode="json"), message="Workflow retrieved")


@router.patch("/{workflow_id}")
async def update_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowUpdate,
    ctx: WorkspaceContext = Depends(require_permission("workflows:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    item = await service.update_workflow(ctx, workflow_id, payload)
    return ok(item.model_dump(mode="json"), message="Workflow updated")


@router.post("/{workflow_id}/duplicate", status_code=201)
async def duplicate_workflow(
    workflow_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    item = await service.duplicate_workflow(ctx, workflow_id)
    return ok(item.model_dump(mode="json"), message="Workflow duplicated")


@router.delete("/{workflow_id}")
async def delete_workflow(
    workflow_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    await service.delete_workflow(ctx, workflow_id)
    return ok({"deleted": True, "id": str(workflow_id)}, message="Workflow deleted")


@router.post("/{workflow_id}/validate")
async def validate_workflow(
    workflow_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    validation = await service.validate_workflow(ctx, workflow_id)
    return ok(validation, message="Workflow validated")


@router.post("/{workflow_id}/execute")
async def execute_workflow(
    workflow_id: uuid.UUID,
    payload: WorkflowExecuteRequest | None = Body(default=None),
    idempotency_key_header: str | None = Header(default=None, alias="Idempotency-Key"),
    ctx: WorkspaceContext = Depends(require_permission("workflows:execute")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    req = payload or WorkflowExecuteRequest()
    if idempotency_key_header and not req.idempotency_key:
        req = WorkflowExecuteRequest(
            trigger_payload=req.trigger_payload,
            idempotency_key=idempotency_key_header,
            async_mode=req.async_mode,
        )
    service = WorkflowService(db)
    run = await service.execute_workflow(ctx, workflow_id, req)
    return ok(run.model_dump(mode="json"), message="Workflow executed")


@router.get("/{workflow_id}/runs")
async def list_workflow_runs(
    workflow_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("workflows:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = WorkflowService(db)
    runs = await service.list_runs(ctx, workflow_id=workflow_id)
    return ok([r.model_dump(mode="json") for r in runs], message="Workflow runs retrieved")
