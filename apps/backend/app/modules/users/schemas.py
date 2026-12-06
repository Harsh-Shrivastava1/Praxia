"""Pydantic schemas for User profile and UserSettings."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    avatar_url: str | None
    job_title: str
    auth_provider: str
    is_email_verified: bool
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime


class UserProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    avatar_url: str | None = Field(default=None, max_length=1000)
    job_title: str | None = Field(default=None, min_length=2, max_length=120)
    timezone: str | None = Field(default=None, min_length=2, max_length=60)


class UserSettingsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    default_organization_id: uuid.UUID | None
    theme: str
    timezone: str
    default_ai_provider: str
    default_ai_model: str
    notification_prefs_json: dict[str, Any]
    updated_at: datetime


class UserSettingsUpdate(BaseModel):
    default_organization_id: uuid.UUID | None = None
    theme: str | None = Field(default=None, max_length=20)
    timezone: str | None = Field(default=None, min_length=2, max_length=60)
    default_ai_provider: str | None = Field(default=None, max_length=40)
    default_ai_model: str | None = Field(default=None, max_length=120)
    notification_prefs_json: dict[str, Any] | None = None
