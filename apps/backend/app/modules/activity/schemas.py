"""Pydantic schemas for activity and security audit logs."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class ActivityLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    actor_user_id: uuid.UUID | None
    actor_name: str
    action: str
    resource: str
    resource_type: str
    resource_id: uuid.UUID | None
    module: str
    status: str
    metadata_json: dict[str, Any]
    created_at: datetime
