"""SQLAlchemy ORM models for Praxia Insights (reports, report sections, dashboards, widgets)."""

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


class Report(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Cross-module analytical/executive report generated in Praxia Insights."""

    __tablename__ = "reports"
    __table_args__ = (
        CheckConstraint(
            "report_type IN ('executive', 'analytical', 'research', 'operational')",
            name="valid_report_type",
        ),
        CheckConstraint(
            "status IN ('draft', 'generating', 'ready', 'failed', 'scheduled')",
            name="valid_report_status",
        ),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    report_type: Mapped[str] = mapped_column(String(40), nullable=False, default="executive")
    source_module: Mapped[str] = mapped_column(String(40), nullable=False, default="projects")
    source_references_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONBType(), nullable=False, default=list
    )
    references_json: Mapped[list[str]] = mapped_column(JSONBType(), nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="ready")
    export_format: Mapped[str | None] = mapped_column(String(16), nullable=True)
    export_storage_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    sections: Mapped[list[ReportSection]] = relationship(
        back_populates="report",
        cascade="all, delete-orphan",
        order_by="ReportSection.order_index",
    )


class ReportSection(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Structured section inside an Insights Report."""

    __tablename__ = "report_sections"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    report_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("reports.id", ondelete="CASCADE"), nullable=False, index=True
    )
    order_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    kind: Mapped[str] = mapped_column(String(40), nullable=False, default="executive_summary")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSONBType(), nullable=False, default=dict)

    report: Mapped[Report] = relationship(back_populates="sections")


class Dashboard(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Customizable BI dashboard container in Praxia Insights."""

    __tablename__ = "dashboards"
    __table_args__ = (
        CheckConstraint("date_range IN ('7d', '30d', '90d')", name="valid_dashboard_range"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    date_range: Mapped[str] = mapped_column(String(10), nullable=False, default="30d")
    created_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    widgets: Mapped[list[DashboardWidget]] = relationship(
        back_populates="dashboard",
        cascade="all, delete-orphan",
        order_by="DashboardWidget.order_index",
    )


class DashboardWidget(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configured KPI/Chart/Table/Summary widget bound to an Insights Dashboard."""

    __tablename__ = "dashboard_widgets"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dashboard_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("dashboards.id", ondelete="CASCADE"), nullable=False, index=True
    )
    order_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    widget_type: Mapped[str] = mapped_column(String(40), nullable=False)
    span: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    position_x: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    position_y: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    data_source: Mapped[str] = mapped_column(String(120), nullable=False, default="workspace")
    data_source_label: Mapped[str] = mapped_column(
        String(150), nullable=False, default="Workspace Telemetry"
    )
    config_json: Mapped[dict[str, Any]] = mapped_column(JSONBType(), nullable=False, default=dict)
    metric_value: Mapped[str | None] = mapped_column(String(80), nullable=True)
    metric_delta: Mapped[str | None] = mapped_column(String(80), nullable=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")

    dashboard: Mapped[Dashboard] = relationship(back_populates="widgets")


class ReportExport(UUIDPrimaryKeyMixin, Base):
    """Tracks generated report file downloads for audit and export history."""

    __tablename__ = "report_exports"

    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    report_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("reports.id", ondelete="CASCADE"), nullable=False, index=True
    )
    export_format: Mapped[str] = mapped_column(String(16), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    storage_path: Mapped[str] = mapped_column(Text, nullable=False)
    created_by: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
