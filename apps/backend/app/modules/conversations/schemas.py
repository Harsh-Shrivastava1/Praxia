"""Pydantic schemas for Praxia Assistant conversations, messages, and feedback."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ConversationCreate(BaseModel):
    project_id: uuid.UUID | None = None
    title: str = Field(default="New Workspace Thread", min_length=1, max_length=200)
    module_context: str = Field(default="assistant", max_length=30)
    context_modules: list[str] = Field(default_factory=lambda: ["docs", "data"])
    context_resource_ids: list[uuid.UUID] = Field(default_factory=list)


class ConversationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    project_id: uuid.UUID | None = None
    context_modules: list[str] | None = None
    context_resource_ids: list[uuid.UUID] | None = None


class SendMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=8000)
    context_modules: list[str] | None = None
    context_resource_ids: list[uuid.UUID] | None = None
    attachment_filename: str | None = None
    model: str | None = None
    stream: bool = False


class MessageFeedbackUpdate(BaseModel):
    feedback: Literal["up", "down"] | None = None


class MessageOut(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: str
    content: str
    sources: list[dict[str, Any]]
    feedback: str | None
    token_count: int | None
    created_at: datetime


class ConversationOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    title: str
    module_context: str
    context_modules: list[str]
    context_resource_ids: list[str]
    messages: list[MessageOut]
    updated_at: datetime
