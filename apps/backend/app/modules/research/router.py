"""HTTP routes for Praxia Research."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Body, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.middleware.rate_limit import enforce_ai_rate_limit
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.research.schemas import (
    ResearchCreate,
    ResearchFindingCreate,
    ResearchFindingUpdate,
    ResearchNoteCreate,
    ResearchPlanRequest,
    ResearchReportRequest,
    ResearchSourceCreate,
    ResearchSourceUpdate,
    ResearchUpdate,
)
from app.modules.research.service import ResearchService
from app.shared.responses import ok

router = APIRouter(prefix="/research", tags=["Research"])


@router.get("")
async def list_research(
    project_id: uuid.UUID | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("research:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    items = await service.list_research(ctx, project_id=project_id)
    return ok([r.model_dump(mode="json") for r in items], message="Research projects retrieved")


@router.post("", status_code=201)
async def create_research(
    payload: ResearchCreate,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    item = await service.create_research(ctx, payload)
    return ok(item.model_dump(mode="json"), message="Research project created")


@router.get("/{research_id}")
async def get_research(
    research_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("research:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    item = await service.get_research(ctx, research_id)
    return ok(item.model_dump(mode="json"), message="Research project retrieved")


@router.patch("/{research_id}")
async def update_research(
    research_id: uuid.UUID,
    payload: ResearchUpdate,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    item = await service.update_research(ctx, research_id, payload)
    return ok(item.model_dump(mode="json"), message="Research project updated")


@router.delete("/{research_id}")
async def delete_research(
    research_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("research:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    await service.delete_research(ctx, research_id)
    return ok({"deleted": True, "id": str(research_id)}, message="Research project deleted")


@router.post("/{research_id}/plan", dependencies=[Depends(enforce_ai_rate_limit)])
async def plan_research(
    research_id: uuid.UUID,
    payload: ResearchPlanRequest,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    item = await service.plan_research(ctx, research_id, payload)
    return ok(item.model_dump(mode="json"), message="Research plan updated")


@router.get("/{research_id}/sources")
async def list_research_sources(
    research_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("research:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    sources = await service.list_sources(ctx, research_id)
    return ok(sources, message="Research sources retrieved")


@router.post("/{research_id}/sources", status_code=201)
async def add_research_source(
    research_id: uuid.UUID,
    payload: ResearchSourceCreate,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    src = await service.add_source(ctx, research_id, payload)
    return ok(src, message="Research source added")


@router.patch("/{research_id}/sources/{source_id}")
async def update_research_source(
    research_id: uuid.UUID,
    source_id: uuid.UUID,
    payload: ResearchSourceUpdate,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    src = await service.update_source(ctx, research_id, source_id, payload)
    return ok(src, message="Research source updated")


@router.delete("/{research_id}/sources/{source_id}")
async def delete_research_source(
    research_id: uuid.UUID,
    source_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    await service.delete_source(ctx, research_id, source_id)
    return ok({"deleted": True, "id": str(source_id)}, message="Research source deleted")


@router.get("/{research_id}/findings")
async def list_research_findings(
    research_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("research:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    findings = await service.list_findings(ctx, research_id)
    return ok(findings, message="Research findings retrieved")


@router.post("/{research_id}/findings", status_code=201)
async def create_research_finding(
    research_id: uuid.UUID,
    payload: ResearchFindingCreate,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    finding = await service.create_finding(ctx, research_id, payload)
    return ok(finding, message="Research finding created")


@router.patch("/{research_id}/findings/{finding_id}")
async def update_research_finding(
    research_id: uuid.UUID,
    finding_id: uuid.UUID,
    payload: ResearchFindingUpdate,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    finding = await service.update_finding(ctx, research_id, finding_id, payload)
    return ok(finding, message="Research finding updated")


@router.post("/{research_id}/notes", status_code=201)
async def add_research_note(
    research_id: uuid.UUID,
    payload: ResearchNoteCreate,
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    note = await service.add_note(ctx, research_id, payload)
    return ok(note, message="Research note saved")


@router.post(
    "/{research_id}/reports",
    status_code=201,
    dependencies=[Depends(enforce_ai_rate_limit)],
)
async def generate_research_report(
    research_id: uuid.UUID,
    payload: ResearchReportRequest | None = Body(default=None),
    ctx: WorkspaceContext = Depends(require_permission("research:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ResearchService(db)
    report = await service.generate_report(ctx, research_id, payload or ResearchReportRequest())
    return ok(report, message="Research report compiled")
