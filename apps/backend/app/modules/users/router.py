"""HTTP routes for authenticated user profile and preferences."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.security.dependencies import get_current_user
from app.modules.users.models import User
from app.modules.users.schemas import (
    UserOut,
    UserProfileUpdate,
    UserSettingsOut,
    UserSettingsUpdate,
)
from app.modules.users.service import UserService
from app.shared.responses import ok

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me")
async def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UserService(db)
    user, settings = await service.get_profile_with_settings(current_user)
    data = UserOut.model_validate(user).model_dump(mode="json")
    data["timezone"] = settings.timezone
    return ok(data, message="User profile retrieved")


@router.patch("/me")
async def update_my_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UserService(db)
    user, settings = await service.update_profile(current_user, payload)
    data = UserOut.model_validate(user).model_dump(mode="json")
    data["timezone"] = settings.timezone
    return ok(data, message="User profile updated")


@router.get("/me/settings")
async def get_my_settings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UserService(db)
    _, settings = await service.get_profile_with_settings(current_user)
    return ok(
        UserSettingsOut.model_validate(settings).model_dump(mode="json"),
        message="User settings retrieved",
    )


@router.patch("/me/settings")
async def update_my_settings(
    payload: UserSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = UserService(db)
    settings = await service.update_settings(current_user, payload)
    return ok(
        UserSettingsOut.model_validate(settings).model_dump(mode="json"),
        message="User settings updated",
    )
