"""Pydantic schemas for Praxia Agents."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class AgentCreate(BaseModel):
    project_id: uuid.UUID | None = None
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)
    category: str = Field(default="custom", max_length=40)
    icon_name: str = Field(default="Bot", max_length=40)
    role_title: str = Field(default="Enterprise Specialist", max_length=120)
    objectives: str = Field(default="Execute bounded workspace tasks safely.", max_length=2000)
    system_instructions: str = Field(
        default="Operate strictly on authorized resources and cite outputs.", max_length=8000
    )
    response_behavior: str = Field(
        default="Structured response with source references.", max_length=1000
    )
    provider: str = Field(default="groq", max_length=40)
    model: str = Field(default="", max_length=120)
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=2048, ge=64, le=32768)
    max_steps: int = Field(default=5, ge=1, le=12)
    attached_document_ids: list[uuid.UUID] = Field(default_factory=list)
    attached_dataset_ids: list[uuid.UUID] = Field(default_factory=list)
    allowed_tools: list[str] = Field(default_factory=list)
    workspace_access: Literal["current", "project_only"] = "project_only"
    requires_approval: bool = True
    status: Literal["active", "paused", "draft"] = "draft"


class AgentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    category: str | None = Field(default=None, max_length=40)
    status: Literal["active", "paused", "draft"] | None = None
    role_title: str | None = None
    objectives: str | None = None
    system_instructions: str | None = None
    response_behavior: str | None = None
    provider: str | None = None
    model: str | None = None
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    max_tokens: int | None = Field(default=None, ge=64, le=32768)
    attached_document_ids: list[uuid.UUID] | None = None
    attached_dataset_ids: list[uuid.UUID] | None = None
    allowed_tools: list[str] | None = None
    workspace_access: Literal["current", "project_only"] | None = None
    requires_approval: bool | None = None


class AgentVersionCreate(BaseModel):
    objectives: str | None = None
    system_instructions: str | None = None
    response_behavior: str | None = None
    provider: str | None = None
    model: str | None = None
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    max_tokens: int | None = Field(default=None, ge=64, le=32768)
    allowed_tools: list[str] | None = None
    requires_approval: bool | None = None


class AgentExecuteRequest(BaseModel):
    task: str = Field(min_length=2, max_length=4000)
    approved: bool = False
    model_override: str | None = None


class AgentFeedbackRequest(BaseModel):
    score: int = Field(ge=1, le=5)
    criteria: str = Field(default="accuracy", max_length=120)
    feedback: str = Field(default="", max_length=2000)
    outcome: str = Field(default="accepted", max_length=40)
    error_category: str | None = Field(default=None, max_length=80)


class AgentOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    name: str
    description: str
    category: str
    icon_name: str
    role_title: str
    objectives: str
    system_instructions: str
    response_behavior: str
    provider: str
    model: str
    temperature: float
    max_tokens: int
    attached_document_ids: list[str]
    attached_dataset_ids: list[str]
    allowed_tools: list[str]
    workspace_access: str
    requires_approval: bool
    status: str
    version: int
    execution_count: int
    success_rate: float
    last_execution_at: datetime | None
    created_at: datetime


class AgentRunOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    agent_id: uuid.UUID
    agent_name: str
    task: str
    status: str
    started_at: datetime | None
    duration_ms: int
    token_usage: int
    tool_calls: list[dict[str, Any]]
    output: str
    error: str | None
    evaluation_score: int | None
    evaluation_feedback: str | None
