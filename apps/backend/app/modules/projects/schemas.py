"""Pydantic schemas for Projects, project members, and project resource aggregation."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    description: str = Field(default="", max_length=1000)
    color: str = Field(default="#1d4ed8", max_length=30)
    visibility: Literal["workspace", "restricted"] = "workspace"
    member_ids: list[uuid.UUID] = Field(default_factory=list)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    color: str | None = Field(default=None, max_length=30)
    status: Literal["active", "in_review", "archived"] | None = None
    visibility: Literal["workspace", "restricted"] | None = None
    member_ids: list[uuid.UUID] | None = None


class ProjectMemberAdd(BaseModel):
    user_id: uuid.UUID
    project_role: Literal["admin", "member", "viewer"] = "member"


class ProjectMemberOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    user_id: uuid.UUID
    name: str
    email: str
    project_role: str
    created_at: datetime


class ProjectOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    description: str
    color: str
    owner_id: uuid.UUID
    owner_name: str
    status: str
    visibility: str
    member_ids: list[uuid.UUID]
    document_count: int
    dataset_count: int
    research_count: int
    agent_count: int
    workflow_count: int
    report_count: int
    created_at: datetime
    updated_at: datetime


class ProjectResourcesOut(BaseModel):
    project_id: uuid.UUID
    documents: list[dict[str, Any]]
    datasets: list[dict[str, Any]]
    research: list[dict[str, Any]]
    agents: list[dict[str, Any]]
    workflows: list[dict[str, Any]]
    reports: list[dict[str, Any]]
