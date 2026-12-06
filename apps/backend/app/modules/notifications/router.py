"""HTTP routes for workspace notifications."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.security.dependencies import WorkspaceContext, get_workspace_context
from app.modules.notifications.schemas import NotificationOut
from app.modules.notifications.service import NotificationService
from app.shared.pagination import MAX_PAGE_SIZE, build_paginated_data
from app.shared.responses import ok

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
async def list_notifications(
    category: str | None = Query(default=None),
    unread_only: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=MAX_PAGE_SIZE),
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = NotificationService(db)
    items, total = await service.list_notifications(
        organization_id=ctx.organization_id,
        user_id=ctx.user_id,
        category=category,
        unread_only=unread_only,
        page=page,
        page_size=page_size,
    )
    serialized = [NotificationOut.model_validate(n).model_dump(mode="json") for n in items]
    return ok(
        build_paginated_data(serialized, page=page, page_size=page_size, total=total),
        message="Notifications retrieved",
    )


@router.patch("/{notification_id}/read")
async def mark_notification_read(
    notification_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = NotificationService(db)
    notif = await service.mark_read(
        notification_id=notification_id,
        organization_id=ctx.organization_id,
        user_id=ctx.user_id,
    )
    return ok(
        NotificationOut.model_validate(notif).model_dump(mode="json"),
        message="Notification marked as read",
    )


@router.post("/read-all")
async def mark_all_notifications_read(
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = NotificationService(db)
    updated_count = await service.mark_all_read(
        organization_id=ctx.organization_id,
        user_id=ctx.user_id,
    )
    return ok({"updated_count": updated_count}, message="All notifications marked as read")


@router.delete("/{notification_id}")
async def delete_notification(
    notification_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = NotificationService(db)
    await service.delete_notification(
        notification_id=notification_id,
        organization_id=ctx.organization_id,
        user_id=ctx.user_id,
    )
    return ok({"deleted": True, "id": str(notification_id)}, message="Notification deleted")
