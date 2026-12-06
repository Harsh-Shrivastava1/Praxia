"""Pydantic schemas for notifications."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID
    category: str
    title: str
    body: str
    details: str
    action_route: str | None
    is_read: bool
    read_at: datetime | None
    created_at: datetime
