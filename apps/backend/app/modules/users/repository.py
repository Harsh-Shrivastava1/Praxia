"""Repository for User and UserSettings entities."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.users.models import User, UserSettings


class UserRepository:
    """Data-access layer for user accounts and preferences."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_by_id(self, user_id: uuid.UUID) -> User | None:
        return (await self.db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()

    async def get_by_email(self, email: str) -> User | None:
        return (await self.db.execute(select(User).where(User.email == email))).scalar_one_or_none()

    async def get_settings(self, user_id: uuid.UUID) -> UserSettings | None:
        return (
            await self.db.execute(select(UserSettings).where(UserSettings.user_id == user_id))
        ).scalar_one_or_none()

    async def ensure_settings(self, user_id: uuid.UUID) -> UserSettings:
        existing = await self.get_settings(user_id)
        if existing is not None:
            return existing
        settings = UserSettings(user_id=user_id)
        self.db.add(settings)
        await self.db.flush()
        return settings
