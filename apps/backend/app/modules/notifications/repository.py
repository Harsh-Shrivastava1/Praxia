"""Repository for user notifications."""

from __future__ import annotations

import uuid

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.base import utc_now
from app.modules.notifications.models import Notification


class NotificationRepository:
    """Tenant- and user-scoped data access for notifications."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create(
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
        notif = Notification(
            organization_id=organization_id,
            user_id=user_id,
            category=category,
            title=title,
            body=body,
            details=details,
            action_route=action_route,
        )
        self.db.add(notif)
        await self.db.flush()
        return notif

    async def list_for_user(
        self,
        *,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
        category: str | None = None,
        unread_only: bool = False,
        offset: int = 0,
        limit: int = 50,
    ) -> tuple[list[Notification], int]:
        filters = [
            Notification.organization_id == organization_id,
            Notification.user_id == user_id,
        ]
        if category:
            filters.append(Notification.category == category)
        if unread_only:
            filters.append(Notification.is_read.is_(False))

        total = int(
            (
                await self.db.execute(select(func.count(Notification.id)).where(*filters))
            ).scalar_one()
        )
        stmt = (
            select(Notification)
            .where(*filters)
            .order_by(Notification.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        items = list((await self.db.execute(stmt)).scalars().all())
        return items, total

    async def get_owned(
        self,
        *,
        notification_id: uuid.UUID,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
    ) -> Notification | None:
        stmt = select(Notification).where(
            Notification.id == notification_id,
            Notification.organization_id == organization_id,
            Notification.user_id == user_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def mark_all_read(self, *, organization_id: uuid.UUID, user_id: uuid.UUID) -> int:
        now = utc_now()
        stmt = (
            update(Notification)
            .where(
                Notification.organization_id == organization_id,
                Notification.user_id == user_id,
                Notification.is_read.is_(False),
            )
            .values(is_read=True, read_at=now)
        )
        result = await self.db.execute(stmt)
        return int(result.rowcount or 0)  # type: ignore[attr-defined]

    async def delete(self, notification: Notification) -> None:
        await self.db.delete(notification)
        await self.db.flush()
