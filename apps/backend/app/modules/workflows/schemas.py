"""Pydantic schemas for Praxia Flow workflows, nodes, edges, validation, and runs."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class WorkflowNodePayload(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    category: Literal["trigger", "action", "logic"]
    kind: str = Field(min_length=1, max_length=50)
    label: str = Field(min_length=1, max_length=150)
    description: str = Field(default="", max_length=500)
    config: dict[str, Any] = Field(default_factory=dict)
    input_mapping: str = Field(default="", max_length=500)
    output_mapping: str = Field(default="", max_length=500)
    retry_policy: dict[str, Any] = Field(default_factory=dict)
    is_valid: bool = True
    position: dict[str, int | float] = Field(default_factory=lambda: {"x": 100.0, "y": 100.0})


class WorkflowEdgePayload(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    source: str = Field(min_length=1, max_length=80)
    target: str = Field(min_length=1, max_length=80)
    label: str | None = Field(default=None, max_length=120)
    condition_expr: dict[str, Any] = Field(default_factory=dict)


class WorkflowCreate(BaseModel):
    project_id: uuid.UUID | None = None
    name: str = Field(min_length=2, max_length=150)
    description: str = Field(default="", max_length=1000)
    trigger_type: Literal[
        "manual", "schedule", "webhook", "document_uploaded", "dataset_created"
    ] = "manual"
    trigger_config: dict[str, Any] = Field(default_factory=dict)
    status: Literal["active", "paused", "draft"] = "draft"
    nodes: list[WorkflowNodePayload] = Field(default_factory=list)
    edges: list[WorkflowEdgePayload] = Field(default_factory=list)


class WorkflowUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    trigger_type: (
        Literal["manual", "schedule", "webhook", "document_uploaded", "dataset_created"] | None
    ) = None
    trigger_config: dict[str, Any] | None = None
    status: Literal["active", "paused", "draft"] | None = None
    nodes: list[WorkflowNodePayload] | None = None
    edges: list[WorkflowEdgePayload] | None = None


class WorkflowExecuteRequest(BaseModel):
    trigger_payload: dict[str, Any] = Field(default_factory=dict)
    idempotency_key: str | None = Field(default=None, max_length=120)
    async_mode: bool = False


class WorkflowOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    name: str
    description: str
    trigger_type: str
    trigger_config: dict[str, Any]
    status: str
    version: int
    owner_name: str
    execution_count: int
    last_execution_at: datetime | None
    nodes: list[dict[str, Any]]
    edges: list[dict[str, Any]]


class WorkflowRunOut(BaseModel):
    id: uuid.UUID
    workflow_id: uuid.UUID
    workflow_name: str
    status: str
    triggered_by_type: str
    started_at: datetime | None
    duration_ms: int
    logs: list[dict[str, Any]]
    context_state: dict[str, Any]
    error: str | None
