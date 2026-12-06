"""HTTP routes for workspace activity timeline."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.activity.schemas import ActivityLogOut
from app.modules.activity.service import ActivityService
from app.shared.pagination import MAX_PAGE_SIZE, build_paginated_data
from app.shared.responses import ok

router = APIRouter(prefix="/activity", tags=["Activity"])


@router.get("")
async def list_activity_logs(
    module: str | None = Query(default=None),
    project_id: uuid.UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=MAX_PAGE_SIZE),
    ctx: WorkspaceContext = Depends(require_permission("activity:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """List paginated activity timeline entries for active organization."""
    service = ActivityService(db)
    items, total = await service.list_activity(
        organization_id=ctx.organization_id,
        module=module,
        project_id=project_id,
        page=page,
        page_size=page_size,
    )
    serialized = [ActivityLogOut.model_validate(item).model_dump(mode="json") for item in items]
    return ok(
        build_paginated_data(serialized, page=page, page_size=page_size, total=total),
        message="Activity logs retrieved",
    )
