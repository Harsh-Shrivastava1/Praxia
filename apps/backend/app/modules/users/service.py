"""Service for managing user profiles and personal preferences."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions.errors import PermissionDeniedError
from app.modules.organizations.models import OrganizationMember
from app.modules.users.models import User, UserSettings
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import UserProfileUpdate, UserSettingsUpdate
from app.shared.enums import MemberStatus


class UserService:
    """User profile and preference management."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = UserRepository(db)

    async def get_profile_with_settings(self, user: User) -> tuple[User, UserSettings]:
        settings = await self.repo.ensure_settings(user.id)
        return user, settings

    async def update_profile(
        self, user: User, payload: UserProfileUpdate
    ) -> tuple[User, UserSettings]:
        settings = await self.repo.ensure_settings(user.id)
        if payload.full_name is not None:
            user.full_name = payload.full_name.strip()
        if payload.avatar_url is not None:
            user.avatar_url = payload.avatar_url.strip() or None
        if payload.job_title is not None:
            user.job_title = payload.job_title.strip()
        if payload.timezone is not None:
            settings.timezone = payload.timezone.strip()
        await self.db.flush()
        return user, settings

    async def update_settings(self, user: User, payload: UserSettingsUpdate) -> UserSettings:
        settings = await self.repo.ensure_settings(user.id)
        if payload.default_organization_id is not None:
            mem = (
                await self.db.execute(
                    select(OrganizationMember).where(
                        OrganizationMember.organization_id == payload.default_organization_id,
                        OrganizationMember.user_id == user.id,
                        OrganizationMember.status == MemberStatus.ACTIVE.value,
                    )
                )
            ).scalar_one_or_none()
            if mem is None:
                raise PermissionDeniedError("Default organization must be an active membership")
            settings.default_organization_id = payload.default_organization_id

        if payload.theme is not None:
            settings.theme = payload.theme
        if payload.timezone is not None:
            settings.timezone = payload.timezone
        if payload.default_ai_provider is not None:
            settings.default_ai_provider = payload.default_ai_provider
        if payload.default_ai_model is not None:
            settings.default_ai_model = payload.default_ai_model
        if payload.notification_prefs_json is not None:
            settings.notification_prefs_json = payload.notification_prefs_json

        await self.db.flush()
        return settings
