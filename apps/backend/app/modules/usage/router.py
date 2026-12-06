"""HTTP routes for workspace usage and quota metrics."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.usage.schemas import UsageRecordOut
from app.modules.usage.service import UsageService
from app.shared.responses import ok

router = APIRouter(prefix="/usage", tags=["Usage"])


@router.get("/overview")
async def get_usage_overview(
    ctx: WorkspaceContext = Depends(require_permission("usage:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UsageService(db)
    overview = await service.get_overview(
        organization_id=ctx.organization_id,
        plan_tier=ctx.organization.plan_tier,
    )
    return ok(overview.model_dump(mode="json"), message="Usage overview retrieved")


@router.get("/ai")
async def get_ai_usage(
    ctx: WorkspaceContext = Depends(require_permission("usage:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UsageService(db)
    records = await service.list_ai_usage(organization_id=ctx.organization_id)
    return ok(
        [UsageRecordOut.model_validate(r).model_dump(mode="json") for r in records],
        message="AI usage records retrieved",
    )


@router.get("/storage")
async def get_storage_usage(
    ctx: WorkspaceContext = Depends(require_permission("usage:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UsageService(db)
    records = await service.list_storage_usage(organization_id=ctx.organization_id)
    return ok(
        [UsageRecordOut.model_validate(r).model_dump(mode="json") for r in records],
        message="Storage usage records retrieved",
    )


@router.get("/executions")
async def get_execution_usage(
    ctx: WorkspaceContext = Depends(require_permission("usage:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UsageService(db)
    records = await service.list_execution_usage(organization_id=ctx.organization_id)
    return ok(
        [UsageRecordOut.model_validate(r).model_dump(mode="json") for r in records],
        message="Execution usage records retrieved",
    )
