"""SQLAlchemy ORM models for Praxia Data (datasets, columns, QA threads, analyses, results)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database.base import (
    GUID,
    Base,
    JSONBType,
    SoftDeleteMixin,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    utc_now,
)

SUPPORTED_DATASET_FORMATS: tuple[str, ...] = (
    "csv",
    "tsv",
    "xls",
    "xlsx",
    "xlsm",
    "json",
    "jsonl",
    "parquet",
    "xml",
    "sqlite",
    "db",
    "sql",
    "pdf",
    "docx",
    "txt",
)

DATASET_STATUSES: tuple[str, ...] = (
    "uploaded",
    "validating",
    "processing",
    "queued",
    "profiling",
    "ready",
    "failed",
)


class Dataset(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Structured dataset metadata, multi-format profiling stats, versions, and storage ref."""

    __tablename__ = "datasets"
    __table_args__ = (
        CheckConstraint(
            "file_format IN ('csv', 'tsv', 'xls', 'xlsx', 'xlsm', 'json', 'jsonl', "
            "'parquet', 'xml', 'sqlite', 'db', 'sql', 'pdf', 'docx', 'txt')",
            name="valid_dataset_format",
        ),
        CheckConstraint(
            "processing_status IN ('uploaded', 'validating', 'processing', "
            "'queued', 'profiling', 'ready', 'failed')",
            name="valid_dataset_status",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_format: Mapped[str] = mapped_column(String(20), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    checksum_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_bucket: Mapped[str] = mapped_column(String(100), nullable=False)
    storage_path: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    selected_sheet: Mapped[str | None] = mapped_column(String(200), nullable=True)
    available_sheets_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBType(), nullable=False, default=list
    )
    row_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    column_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duplicate_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completeness_pct: Mapped[float] = mapped_column(Float, nullable=False, default=100.0)
    preview_rows_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBType(), nullable=False, default=list
    )
    summary_stats_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBType(), nullable=False, default=dict
    )
    quality_report_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBType(), nullable=False, default=dict
    )
    source_metadata_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBType(), nullable=False, default=dict
    )
    parent_dataset_id: Mapped[uuid.UUID | None] = mapped_column(GUID(), nullable=True, index=True)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    processing_status: Mapped[str] = mapped_column(String(30), nullable=False, default="uploaded")
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    columns: Mapped[list[DatasetColumn]] = relationship(
        back_populates="dataset",
        cascade="all, delete-orphan",
        order_by="DatasetColumn.column_index",
    )
    analyses: Mapped[list[DatasetAnalysis]] = relationship(
        back_populates="dataset", cascade="all, delete-orphan"
    )
    qa_threads: Mapped[list[DatasetQAThread]] = relationship(
        back_populates="dataset", cascade="all, delete-orphan"
    )


class DatasetColumn(UUIDPrimaryKeyMixin, Base):
    """Profiled schema, semantic role, and deterministic stats for a single dataset column."""

    __tablename__ = "dataset_columns"
    __table_args__ = (UniqueConstraint("dataset_id", "column_index"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dataset_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    column_index: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    inferred_type: Mapped[str] = mapped_column(String(30), nullable=False)
    semantic_type: Mapped[str | None] = mapped_column(String(50), nullable=True)
    semantic_override: Mapped[str | None] = mapped_column(String(50), nullable=True)
    is_identifier: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_sensitive: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    missing_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    invalid_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    unique_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    null_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    duplicate_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    stats_json: Mapped[dict[str, Any]] = mapped_column(JSONBType(), nullable=False, default=dict)
    distribution_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBType(), nullable=False, default=dict
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    dataset: Mapped[Dataset] = relationship(back_populates="columns")


class DatasetQAThread(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Conversational multi-turn Q&A thread anchored to one or more project datasets."""

    __tablename__ = "dataset_qa_threads"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dataset_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    secondary_dataset_ids_json: Mapped[list[str]] = mapped_column(
        JSONBType(), nullable=False, default=list
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="Dataset Q&A")
    created_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    dataset: Mapped[Dataset] = relationship(back_populates="qa_threads")
    messages: Mapped[list[DatasetQAMessage]] = relationship(
        back_populates="thread",
        cascade="all, delete-orphan",
        order_by="DatasetQAMessage.created_at",
    )


class DatasetQAMessage(UUIDPrimaryKeyMixin, Base):
    """Turn inside a dataset Q&A conversation with structured evidence and chart specs."""

    __tablename__ = "dataset_qa_messages"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    thread_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("dataset_qa_threads.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    structured_payload_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSONBType(), nullable=True
    )
    chart_spec_json: Mapped[dict[str, Any] | None] = mapped_column(JSONBType(), nullable=True)
    analysis_id: Mapped[uuid.UUID | None] = mapped_column(GUID(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    thread: Mapped[DatasetQAThread] = relationship(back_populates="messages")


class DatasetAnalysis(UUIDPrimaryKeyMixin, Base):
    """Analytical execution request against a dataset via controlled operations."""

    __tablename__ = "dataset_analyses"
    __table_args__ = (
        CheckConstraint("status IN ('completed', 'failed')", name="valid_analysis_status"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dataset_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    thread_id: Mapped[uuid.UUID | None] = mapped_column(GUID(), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    operation: Mapped[str] = mapped_column(String(80), nullable=False)
    question: Mapped[str | None] = mapped_column(Text, nullable=True)
    plan_json: Mapped[dict[str, Any]] = mapped_column(JSONBType(), nullable=False, default=dict)
    filters_json: Mapped[dict[str, Any]] = mapped_column(JSONBType(), nullable=False, default=dict)
    is_saved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="completed")
    created_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    dataset: Mapped[Dataset] = relationship(back_populates="analyses")
    result: Mapped[DatasetAnalysisResult | None] = relationship(
        back_populates="analysis", uselist=False, cascade="all, delete-orphan"
    )


class DatasetAnalysisResult(UUIDPrimaryKeyMixin, Base):
    """Deterministic DuckDB/Pandas/NumPy metrics, charts, and structured AI commentary."""

    __tablename__ = "dataset_analysis_results"
    __table_args__ = (UniqueConstraint("analysis_id"),)

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    analysis_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("dataset_analyses.id", ondelete="CASCADE"), nullable=False
    )
    metrics_json: Mapped[dict[str, Any]] = mapped_column(JSONBType(), nullable=False, default=dict)
    chart_spec_json: Mapped[dict[str, Any] | None] = mapped_column(JSONBType(), nullable=True)
    structured_answer_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSONBType(), nullable=True
    )
    calculated_summary: Mapped[str] = mapped_column(Text, nullable=False)
    ai_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_provider: Mapped[str | None] = mapped_column(String(40), nullable=True)
    ai_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    execution_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    analysis: Mapped[DatasetAnalysis] = relationship(back_populates="result")
