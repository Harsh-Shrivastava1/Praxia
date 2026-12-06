"""SQLAlchemy ORM models for Praxia Research (projects, questions, sources, findings, notes)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text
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


class ResearchProject(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Structured investigation workspace in Praxia Research."""

    __tablename__ = "research_projects"
    __table_args__ = (
        CheckConstraint(
            "status IN ('planning', 'active', 'completed', 'archived')",
            name="valid_research_status",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    topic: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    main_question: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    objective: Mapped[str] = mapped_column(Text, nullable=False, default="")
    scope: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="planning")
    report_json: Mapped[dict[str, Any]] = mapped_column(JSONBType(), nullable=False, default=dict)
    created_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    questions: Mapped[list[ResearchQuestion]] = relationship(
        back_populates="research_project",
        cascade="all, delete-orphan",
        order_by="ResearchQuestion.order_index",
    )
    sources: Mapped[list[ResearchSource]] = relationship(
        back_populates="research_project", cascade="all, delete-orphan"
    )
    findings: Mapped[list[ResearchFinding]] = relationship(
        back_populates="research_project", cascade="all, delete-orphan"
    )
    notes: Mapped[list[ResearchNote]] = relationship(
        back_populates="research_project", cascade="all, delete-orphan"
    )


class ResearchQuestion(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Subquestions breaking down the main investigation objective."""

    __tablename__ = "research_questions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'in_progress', 'completed')", name="valid_rq_status"
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    research_project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("research_projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    order_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    search_topics_json: Mapped[list[str]] = mapped_column(JSONBType(), nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="pending")
    answer_summary: Mapped[str | None] = mapped_column(Text, nullable=True)

    research_project: Mapped[ResearchProject] = relationship(back_populates="questions")


class ResearchSource(UUIDPrimaryKeyMixin, Base):
    """Authoritative external URL or internal Praxia document source attached to research."""

    __tablename__ = "research_sources"
    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('verified', 'partially_verified', "
            "'unverified', 'conflicting')",
            name="valid_source_verification",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    research_project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("research_projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False, default="")
    domain: Mapped[str] = mapped_column(String(255), nullable=False, default="internal")
    author: Mapped[str | None] = mapped_column(String(180), nullable=True)
    published_at: Mapped[str | None] = mapped_column(String(60), nullable=True)
    source_type: Mapped[str] = mapped_column(String(40), nullable=False, default="industry_report")
    verification_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="unverified"
    )
    excerpt: Mapped[str] = mapped_column(Text, nullable=False, default="")
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True
    )
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    research_project: Mapped[ResearchProject] = relationship(back_populates="sources")


class ResearchFinding(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Evidence-backed claim synthesized during research with explicit verification state."""

    __tablename__ = "research_findings"
    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('verified', 'partially_verified', "
            "'unverified', 'conflicting')",
            name="valid_finding_verification",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    research_project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("research_projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    evidence: Mapped[str] = mapped_column(Text, nullable=False)
    source_ids_json: Mapped[list[str]] = mapped_column(JSONBType(), nullable=False, default=list)
    verification_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="unverified"
    )
    conflict_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    research_project: Mapped[ResearchProject] = relationship(back_populates="findings")


class ResearchNote(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Freeform researcher notes tied to a research investigation."""

    __tablename__ = "research_notes"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    research_project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("research_projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False, default="Workspace Note")
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")

    research_project: Mapped[ResearchProject] = relationship(back_populates="notes")
