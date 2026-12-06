"""Service for user notifications."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.base import utc_now
from app.core.exceptions.errors import NotFoundError
from app.modules.notifications.models import Notification
from app.modules.notifications.repository import NotificationRepository


class NotificationService:
    """Creates, lists, marks read, and deletes recipient-owned notifications."""

    def __init__(self, db: AsyncSession) -> None:
        self.repo = NotificationRepository(db)

    async def notify(
        self,
        *,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
        category: str,
        title: str,
        body: str,
        details: str = "",
        action_route: str | None = None,
    ) -> Notification:
        return await self.repo.create(
            organization_id=organization_id,
            user_id=user_id,
            category=category,
            title=title,
            body=body,
            details=details,
            action_route=action_route,
        )

    async def list_notifications(
        self,
        *,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
        category: str | None = None,
        unread_only: bool = False,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[Notification], int]:
        return await self.repo.list_for_user(
            organization_id=organization_id,
            user_id=user_id,
            category=category,
            unread_only=unread_only,
            offset=(page - 1) * page_size,
            limit=page_size,
        )

    async def mark_read(
        self,
        *,
        notification_id: uuid.UUID,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
    ) -> Notification:
        notif = await self.repo.get_owned(
            notification_id=notification_id,
            organization_id=organization_id,
            user_id=user_id,
        )
        if notif is None:
            raise NotFoundError("Notification not found")
        if not notif.is_read:
            notif.is_read = True
            notif.read_at = utc_now()
        return notif

    async def mark_all_read(self, *, organization_id: uuid.UUID, user_id: uuid.UUID) -> int:
        return await self.repo.mark_all_read(
            organization_id=organization_id,
            user_id=user_id,
        )

    async def delete_notification(
        self,
        *,
        notification_id: uuid.UUID,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
    ) -> None:
        notif = await self.repo.get_owned(
            notification_id=notification_id,
            organization_id=organization_id,
            user_id=user_id,
        )
        if notif is None:
            raise NotFoundError("Notification not found")
        await self.repo.delete(notif)
