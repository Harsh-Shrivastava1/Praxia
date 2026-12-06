"""HTTP routes for Praxia Insights reports and dashboards."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Body, Depends, Query
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.middleware.rate_limit import enforce_ai_rate_limit
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.reports.schemas import (
    DashboardCreate,
    DashboardUpdate,
    ReportCreate,
    ReportGenerateRequest,
    ReportUpdate,
)
from app.modules.reports.service import ReportService
from app.shared.responses import ok

router = APIRouter(tags=["Reports & Dashboards"])


# --- Dashboards ---


@router.get("/dashboards/workspace-metrics")
async def get_insights_workspace_metrics(
    ctx: WorkspaceContext = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    metrics = await service.get_workspace_metrics(ctx)
    return ok(metrics, message="Workspace metrics aggregated")


@router.get("/dashboards")
async def list_dashboards(
    ctx: WorkspaceContext = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    items = await service.list_dashboards(ctx)
    return ok([d.model_dump(mode="json") for d in items], message="Dashboards retrieved")


@router.post("/dashboards", status_code=201)
async def create_dashboard(
    payload: DashboardCreate,
    ctx: WorkspaceContext = Depends(require_permission("reports:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    item = await service.create_dashboard(ctx, payload)
    return ok(item.model_dump(mode="json"), message="Dashboard created")


@router.get("/dashboards/{dashboard_id}")
async def get_dashboard(
    dashboard_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    item = await service.get_dashboard(ctx, dashboard_id)
    return ok(item.model_dump(mode="json"), message="Dashboard retrieved")


@router.patch("/dashboards/{dashboard_id}")
async def update_dashboard(
    dashboard_id: uuid.UUID,
    payload: DashboardUpdate,
    ctx: WorkspaceContext = Depends(require_permission("reports:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    item = await service.update_dashboard(ctx, dashboard_id, payload)
    return ok(item.model_dump(mode="json"), message="Dashboard updated")


@router.delete("/dashboards/{dashboard_id}")
async def delete_dashboard(
    dashboard_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("reports:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    await service.delete_dashboard(ctx, dashboard_id)
    return ok({"deleted": True, "id": str(dashboard_id)}, message="Dashboard deleted")


# --- Reports ---


@router.get("/reports")
async def list_reports(
    project_id: uuid.UUID | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    items = await service.list_reports(ctx, project_id=project_id)
    return ok([r.model_dump(mode="json") for r in items], message="Reports retrieved")


@router.post("/reports", status_code=201)
async def create_report(
    payload: ReportCreate,
    ctx: WorkspaceContext = Depends(require_permission("reports:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    item = await service.create_report(ctx, payload)
    return ok(item.model_dump(mode="json"), message="Report created")


@router.get("/reports/{report_id}")
async def get_report(
    report_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    item = await service.get_report(ctx, report_id)
    return ok(item.model_dump(mode="json"), message="Report retrieved")


@router.patch("/reports/{report_id}")
async def update_report(
    report_id: uuid.UUID,
    payload: ReportUpdate,
    ctx: WorkspaceContext = Depends(require_permission("reports:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    item = await service.update_report(ctx, report_id, payload)
    return ok(item.model_dump(mode="json"), message="Report updated")


@router.delete("/reports/{report_id}")
async def delete_report(
    report_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("reports:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    await service.delete_report(ctx, report_id)
    return ok({"deleted": True, "id": str(report_id)}, message="Report deleted")


@router.post("/reports/{report_id}/generate", dependencies=[Depends(enforce_ai_rate_limit)])
async def generate_report(
    report_id: uuid.UUID,
    payload: ReportGenerateRequest | None = Body(default=None),
    ctx: WorkspaceContext = Depends(require_permission("reports:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    item = await service.generate_report(ctx, report_id, payload or ReportGenerateRequest())
    return ok(item.model_dump(mode="json"), message="Report generated")


@router.get("/reports/{report_id}/export")
async def export_report(
    report_id: uuid.UUID,
    format: str = Query(default="pdf", pattern="^(pdf|docx|csv|xlsx|zip)$"),
    ctx: WorkspaceContext = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    service = ReportService(db)
    content, media_type, filename = await service.export_report_bytes(ctx, report_id, format)
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/reports/{report_id}/exports")
async def list_report_exports(
    report_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("reports:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ReportService(db)
    items = await service.list_exports(ctx, report_id)
    return ok(
        [item.model_dump(mode="json") for item in items], message="Report export history retrieved"
    )
