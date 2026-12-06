"""HTTP routes for Praxia Agents."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.middleware.rate_limit import enforce_ai_rate_limit
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.agents.schemas import (
    AgentCreate,
    AgentExecuteRequest,
    AgentFeedbackRequest,
    AgentUpdate,
    AgentVersionCreate,
)
from app.modules.agents.service import AgentService
from app.shared.responses import ok

router = APIRouter(prefix="/agents", tags=["Agents"])


@router.get("")
async def list_agents(
    project_id: uuid.UUID | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("agents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    agents = await service.list_agents(ctx, project_id=project_id)
    return ok([a.model_dump(mode="json") for a in agents], message="Agents retrieved")


@router.post("", status_code=201)
async def create_agent(
    payload: AgentCreate,
    ctx: WorkspaceContext = Depends(require_permission("agents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    agent = await service.create_agent(ctx, payload)
    return ok(agent.model_dump(mode="json"), message="Agent created")


@router.get("/runs")
async def list_workspace_agent_runs(
    ctx: WorkspaceContext = Depends(require_permission("agents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    runs = await service.list_runs(ctx)
    return ok([r.model_dump(mode="json") for r in runs], message="Agent runs retrieved")


@router.get("/runs/{run_id}")
async def get_agent_run(
    run_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("agents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    run = await service.get_run(ctx, run_id)
    return ok(run.model_dump(mode="json"), message="Agent run retrieved")


@router.post("/runs/{run_id}/cancel")
async def cancel_agent_run(
    run_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("agents:execute")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    run = await service.cancel_run(ctx, run_id)
    return ok(run.model_dump(mode="json"), message="Agent run cancelled")


@router.post("/runs/{run_id}/approve", dependencies=[Depends(enforce_ai_rate_limit)])
async def approve_agent_run(
    run_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("agents:execute")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    run = await service.approve_run(ctx, run_id)
    return ok(run.model_dump(mode="json"), message="Agent run approved and resumed")


@router.post("/runs/{run_id}/feedback")
async def evaluate_agent_run(
    run_id: uuid.UUID,
    payload: AgentFeedbackRequest,
    ctx: WorkspaceContext = Depends(require_permission("agents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    run = await service.record_feedback(ctx, run_id, payload)
    return ok(run.model_dump(mode="json"), message="Evaluation feedback saved")


@router.get("/{agent_id}")
async def get_agent(
    agent_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("agents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    agent = await service.get_agent(ctx, agent_id)
    return ok(agent.model_dump(mode="json"), message="Agent retrieved")


@router.patch("/{agent_id}")
async def update_agent(
    agent_id: uuid.UUID,
    payload: AgentUpdate,
    ctx: WorkspaceContext = Depends(require_permission("agents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    agent = await service.update_agent(ctx, agent_id, payload)
    return ok(agent.model_dump(mode="json"), message="Agent updated")


@router.delete("/{agent_id}")
async def delete_agent(
    agent_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("agents:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    await service.delete_agent(ctx, agent_id)
    return ok({"deleted": True, "id": str(agent_id)}, message="Agent deleted")


@router.post("/{agent_id}/versions", status_code=201)
async def create_agent_version(
    agent_id: uuid.UUID,
    payload: AgentVersionCreate,
    ctx: WorkspaceContext = Depends(require_permission("agents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    res = await service.publish_version(ctx, agent_id, payload)
    return ok(res, message="Agent version published")


@router.get("/{agent_id}/versions")
async def list_agent_versions(
    agent_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("agents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    versions = await service.list_versions(ctx, agent_id)
    return ok(versions, message="Agent versions retrieved")


@router.post("/{agent_id}/execute", dependencies=[Depends(enforce_ai_rate_limit)])
async def execute_agent(
    agent_id: uuid.UUID,
    payload: AgentExecuteRequest,
    ctx: WorkspaceContext = Depends(require_permission("agents:execute")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    run = await service.execute_agent(ctx, agent_id, payload)
    return ok(run.model_dump(mode="json"), message="Agent executed")


@router.get("/{agent_id}/runs")
async def list_agent_runs(
    agent_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("agents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AgentService(db)
    runs = await service.list_runs(ctx, agent_id=agent_id)
    return ok([r.model_dump(mode="json") for r in runs], message="Agent runs retrieved")
