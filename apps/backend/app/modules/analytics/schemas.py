"""Pydantic schemas for Praxia Data Intelligence analytics module."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class DatasetColumnOut(BaseModel):
    name: str
    inferred_type: str
    semantic_type: str | None = None
    semantic_override: str | None = None
    is_identifier: bool = False
    is_sensitive: bool = False
    missing_count: int
    null_pct: float = 0.0
    invalid_count: int
    unique_count: int
    duplicate_count: int = 0
    stats: dict[str, Any]
    distribution: dict[str, Any] = Field(default_factory=dict)


class DatasetOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID
    name: str
    description: str | None = None
    original_filename: str
    file_type: str
    size_bytes: int
    selected_sheet: str | None = None
    available_sheets: list[dict[str, Any]] = Field(default_factory=list)
    row_count: int
    column_count: int
    duplicate_count: int
    completeness_pct: float
    owner_name: str
    status: str
    error_message: str | None = None
    parent_dataset_id: uuid.UUID | None = None
    version_number: int = 1
    columns: list[DatasetColumnOut]
    rows: list[dict[str, Any]]
    summary_stats: dict[str, Any]
    quality_report: dict[str, Any]
    source_metadata: dict[str, Any] = Field(default_factory=dict)
    uploaded_at: datetime
    updated_at: datetime


class DatasetColumnUpdateRequest(BaseModel):
    semantic_override: str | None = Field(default=None, max_length=50)
    is_identifier: bool | None = None
    is_sensitive: bool | None = None


class DatasetSheetSelectRequest(BaseModel):
    sheet_name: str = Field(min_length=1, max_length=200)


class DatasetCleanRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    drop_duplicates: bool = True
    trim_strings: bool = True
    fill_numeric_median: bool = False
    fill_categorical_unknown: bool = False
    drop_rows_missing_required: list[str] = Field(default_factory=list)


class DatasetCompareMergeRequest(BaseModel):
    left_dataset_id: uuid.UUID
    right_dataset_id: uuid.UUID
    mode: Literal["compare", "append", "join"] = "compare"
    join_key: str | None = None
    join_type: Literal["inner", "left", "outer"] = "inner"
    merged_name: str | None = Field(default=None, max_length=200)


class DatasetFilterRule(BaseModel):
    column: str
    op: Literal["eq", "neq", "gt", "gte", "lt", "lte", "contains"] = "eq"
    value: str | int | float


class DatasetAnalysisRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    operation: str = Field(default="describe", max_length=80)
    group_by: str | None = None
    secondary_group: str | None = None
    metric: str | None = None
    date_column: str | None = None
    granularity: str | None = None
    agg: str | None = None
    limit: int = Field(default=15, ge=1, le=50)
    columns: list[str] = Field(default_factory=list)
    filters: list[DatasetFilterRule] = Field(default_factory=list)
    is_saved: bool = False


class DatasetAnalysisUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    is_saved: bool | None = None


class DatasetNLQueryRequest(BaseModel):
    question: str = Field(min_length=2, max_length=2000)
    thread_id: uuid.UUID | None = None
    secondary_dataset_ids: list[uuid.UUID] = Field(default_factory=list)
    filters: list[DatasetFilterRule] = Field(default_factory=list)
    include_ai_explanation: bool = True
    model: str | None = None


class DatasetAnalysisOut(BaseModel):
    id: uuid.UUID
    dataset_id: uuid.UUID
    dataset_name: str
    thread_id: uuid.UUID | None = None
    name: str
    operation: str
    question: str | None
    is_saved: bool = False
    filters: list[dict[str, Any]] = Field(default_factory=list)
    status: str
    metrics: dict[str, Any]
    chart_spec: dict[str, Any] | None = None
    structured_answer: dict[str, Any] | None = None
    calculated_summary: str
    ai_explanation: str | None
    explanation_status: str
    created_at: datetime


class DatasetQAThreadCreate(BaseModel):
    title: str = Field(default="Dataset Q&A", min_length=1, max_length=200)
    secondary_dataset_ids: list[uuid.UUID] = Field(default_factory=list)


class DatasetQAMessageOut(BaseModel):
    id: uuid.UUID
    thread_id: uuid.UUID
    role: str
    content: str
    structured_payload: dict[str, Any] | None = None
    chart_spec: dict[str, Any] | None = None
    analysis_id: uuid.UUID | None = None
    created_at: datetime


class DatasetQAThreadOut(BaseModel):
    id: uuid.UUID
    dataset_id: uuid.UUID
    project_id: uuid.UUID
    title: str
    secondary_dataset_ids: list[str] = Field(default_factory=list)
    messages: list[DatasetQAMessageOut] = Field(default_factory=list)
    updated_at: datetime
