"""Pydantic schemas for Praxia Research."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ResearchCreate(BaseModel):
    project_id: uuid.UUID | None = None
    title: str = Field(min_length=2, max_length=200)
    topic: str = Field(default="", max_length=255)
    main_question: str = Field(min_length=3, max_length=2000)
    description: str = Field(default="", max_length=2000)
    objective: str = Field(default="", max_length=2000)
    scope: str = Field(default="", max_length=1000)
    subquestions: list[dict[str, Any]] = Field(default_factory=list)


class ResearchUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    topic: str | None = Field(default=None, max_length=255)
    main_question: str | None = Field(default=None, max_length=2000)
    description: str | None = Field(default=None, max_length=2000)
    objective: str | None = Field(default=None, max_length=2000)
    scope: str | None = Field(default=None, max_length=1000)
    status: Literal["planning", "active", "completed", "archived"] | None = None


class ResearchPlanRequest(BaseModel):
    use_ai: bool = True
    model: str | None = None
    subquestions: list[dict[str, Any]] | None = None


class ResearchSourceCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    url: str = Field(default="", max_length=2000)
    domain: str = Field(default="internal", max_length=255)
    author: str | None = Field(default=None, max_length=180)
    published_at: str | None = Field(default=None, max_length=60)
    source_type: str = Field(default="industry_report", max_length=40)
    verification_status: Literal["verified", "partially_verified", "unverified", "conflicting"] = (
        "unverified"
    )
    excerpt: str = Field(default="", max_length=8000)
    document_id: uuid.UUID | None = None


class ResearchSourceUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=255)
    verification_status: (
        Literal["verified", "partially_verified", "unverified", "conflicting"] | None
    ) = None
    excerpt: str | None = Field(default=None, max_length=8000)


class ResearchFindingCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    evidence: str = Field(min_length=2, max_length=8000)
    source_ids: list[uuid.UUID] = Field(default_factory=list)
    verification_status: Literal["verified", "partially_verified", "unverified", "conflicting"] = (
        "unverified"
    )
    conflict_notes: str | None = Field(default=None, max_length=2000)


class ResearchFindingUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=255)
    evidence: str | None = Field(default=None, max_length=8000)
    source_ids: list[uuid.UUID] | None = None
    verification_status: (
        Literal["verified", "partially_verified", "unverified", "conflicting"] | None
    ) = None
    conflict_notes: str | None = Field(default=None, max_length=2000)


class ResearchNoteCreate(BaseModel):
    title: str = Field(default="Workspace Note", max_length=200)
    content: str = Field(min_length=1, max_length=16000)


class ResearchReportRequest(BaseModel):
    use_ai_summary: bool = False
    model: str | None = None


class ResearchOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    title: str
    topic: str
    main_question: str
    description: str
    objective: str
    scope: str
    status: str
    plan: list[dict[str, Any]]
    sources: list[dict[str, Any]]
    findings: list[dict[str, Any]]
    notes: list[dict[str, Any]]
    report: dict[str, Any]
    updated_at: datetime
