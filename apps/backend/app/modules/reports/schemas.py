"""Pydantic schemas for Praxia Insights Dashboards, Widgets, and Cross-Module Reports."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

VALID_WIDGET_TYPES = {
    "kpi",
    "bar_chart",
    "line_chart",
    "pie_chart",
    "table",
    "activity_feed",
    "trend",
    "dataset_summary",
}


class DashboardWidgetPayload(BaseModel):
    id: uuid.UUID | None = None
    title: str = Field(min_length=1, max_length=150)
    type: Literal[
        "kpi",
        "bar_chart",
        "line_chart",
        "pie_chart",
        "table",
        "activity_feed",
        "trend",
        "dataset_summary",
    ]
    span: Literal[1, 2, 3] = 1
    position_x: int = 0
    position_y: int = 0
    data_source: str = Field(default="workspace", max_length=120)
    data_source_label: str = Field(default="Workspace Telemetry", max_length=150)
    config: dict[str, Any] = Field(default_factory=dict)
    metric_value: str | None = None
    metric_delta: str | None = None
    description: str = Field(default="", max_length=500)


class DashboardCreate(BaseModel):
    project_id: uuid.UUID | None = None
    name: str = Field(min_length=2, max_length=150)
    description: str = Field(default="", max_length=1000)
    date_range: Literal["7d", "30d", "90d"] = "30d"
    widgets: list[DashboardWidgetPayload] = Field(default_factory=list)


class DashboardUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=1000)
    date_range: Literal["7d", "30d", "90d"] | None = None
    widgets: list[DashboardWidgetPayload] | None = None


class DashboardOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    name: str
    description: str
    date_range: str
    widgets: list[dict[str, Any]]
    updated_at: datetime


class ReportSectionPayload(BaseModel):
    kind: Literal[
        "executive_summary",
        "metrics",
        "charts",
        "findings",
        "recommendations",
        "appendix",
    ]
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(default="", max_length=20000)
    metadata: dict[str, Any] = Field(default_factory=dict)


class ReportSourceReference(BaseModel):
    module: Literal["docs", "data", "research", "agents", "workflows", "projects"]
    resource_id: uuid.UUID


class ReportCreate(BaseModel):
    project_id: uuid.UUID | None = None
    title: str = Field(min_length=2, max_length=200)
    report_type: Literal["executive", "analytical", "research", "operational"] = "executive"
    source_module: Literal[
        "docs", "data", "research", "projects", "agents", "workflows", "insights"
    ] = "projects"
    source_references: list[ReportSourceReference] = Field(default_factory=list)
    sections: list[ReportSectionPayload] = Field(default_factory=list)
    selected_sections: list[
        Literal[
            "executive_summary",
            "metrics",
            "charts",
            "findings",
            "recommendations",
            "appendix",
        ]
    ] = Field(default_factory=list)
    references: list[str] = Field(default_factory=list)
    generate_immediately: bool = True
    use_ai_narrative: bool = False


class ReportUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    report_type: Literal["executive", "analytical", "research", "operational"] | None = None
    status: Literal["draft", "generating", "ready", "failed", "scheduled"] | None = None
    sections: list[ReportSectionPayload] | None = None


class ReportGenerateRequest(BaseModel):
    use_ai_narrative: bool = False
    model: str | None = None
    selected_sections: list[
        Literal[
            "executive_summary",
            "metrics",
            "charts",
            "findings",
            "recommendations",
            "appendix",
        ]
    ] = Field(default_factory=list)


class ReportOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    project_id: uuid.UUID | None
    title: str
    report_type: str
    source_module: str
    source_references: list[dict[str, Any]]
    owner_name: str
    status: str
    sections: list[dict[str, Any]]
    references: list[str]
    export_format: str | None
    created_at: datetime


class ReportExportOut(BaseModel):
    id: uuid.UUID
    report_id: uuid.UUID
    export_format: str
    filename: str
    size_bytes: int
    created_at: datetime
