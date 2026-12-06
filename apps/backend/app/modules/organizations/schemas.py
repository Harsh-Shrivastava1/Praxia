"""Pydantic schemas for organizations, workspace members, and invitations."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class OrganizationCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    description: str = Field(default="", max_length=500)
    plan_tier: Literal["starter", "growth", "enterprise"] = "starter"


class OrganizationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=500)
    plan_tier: Literal["starter", "growth", "enterprise"] | None = None


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    description: str
    owner_id: uuid.UUID
    plan_tier: str
    current_user_role: str
    member_count: int
    project_count: int
    created_at: datetime


class MemberOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID
    name: str
    email: str
    avatar_url: str | None
    role: str
    status: str
    joined_at: datetime
    last_active_at: datetime


class MemberRoleUpdate(BaseModel):
    role: Literal["admin", "member", "viewer"]


class InvitationCreate(BaseModel):
    email: EmailStr
    role: Literal["admin", "member", "viewer"] = "member"
    message: str | None = Field(default=None, max_length=500)


class InvitationOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    email: str
    role: str
    message: str | None
    status: str
    invited_by: uuid.UUID
    invited_by_name: str
    created_at: datetime
    expires_at: datetime
    email_sent: bool = False
    development_preview_token: str | None = None
