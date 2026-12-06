"""Pydantic schemas for Praxia Docs folders, documents, chat, summaries, and comparisons."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class FolderCreate(BaseModel):
    project_id: uuid.UUID
    parent_folder_id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=150)


class FolderUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=150)


class FolderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID
    parent_folder_id: uuid.UUID | None
    name: str
    created_at: datetime


class DocumentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    folder_id: uuid.UUID | None = None
    category: str | None = Field(default=None, max_length=60)
    tags: list[str] | None = None
    processing_status: str | None = None


class DocumentMoveRequest(BaseModel):
    folder_id: uuid.UUID | None = None


class DocumentChunkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chunk_index: int
    page_number: int | None
    section_heading: str | None
    content: str
    token_count: int
    metadata_json: dict[str, Any]


class DocumentOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID
    folder_id: uuid.UUID | None
    title: str
    filename: str
    format: str
    mime_type: str
    size_bytes: int
    owner_name: str
    category: str
    tags: list[str]
    status: str
    embedding_status: str
    error_message: str | None
    page_count: int
    ocr_applied: bool
    summary: str
    key_points: list[str]
    entities: list[dict[str, Any]]
    outline: list[dict[str, Any]]
    preview_pages: list[dict[str, Any]]
    uploaded_at: datetime
    updated_at: datetime


class DocumentChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=4000)
    conversation_id: uuid.UUID | None = None
    model: str | None = None


class DocumentCompareRequest(BaseModel):
    left_document_id: uuid.UUID
    right_document_id: uuid.UUID
    model: str | None = None


class DocumentExtractRequest(BaseModel):
    instructions: str | None = Field(default=None, max_length=1000)
    model: str | None = None
