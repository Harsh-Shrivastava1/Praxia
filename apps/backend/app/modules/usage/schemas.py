"""Pydantic schemas for usage metering endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class UsageRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    user_id: uuid.UUID | None
    module: str
    usage_type: str
    request_type: str
    provider: str | None
    model_name: str | None
    input_units: int
    output_units: int
    total_units: int
    duration_ms: int
    status: str
    created_at: datetime


class UsageOverviewOut(BaseModel):
    storage_used_bytes: int
    storage_used_gb: float
    storage_limit_gb: float
    ai_tokens_used: int
    ai_tokens_limit: int
    documents_processed: int
    documents_limit: int
    workflow_executions: int
    workflow_limit: int
    agent_executions: int
