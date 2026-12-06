"""Service layer for Praxia Insights dashboards, widgets, cross-module reports, and exports."""

from __future__ import annotations

import uuid
from contextlib import suppress
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.guardrails import extract_json_object
from app.ai.prompts import build_enterprise_report_messages
from app.ai.service import AIService
from app.core.database.base import utc_now
from app.core.exceptions.errors import NotFoundError, PermissionDeniedError
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.integrations.storage import get_storage_provider
from app.modules.activity.service import ActivityService
from app.modules.agents.models import Agent, AgentRun
from app.modules.analytics.interfaces import AnalyticsInterface
from app.modules.analytics.models import Dataset
from app.modules.documents.interfaces import DocumentsInterface
from app.modules.documents.models import Document
from app.modules.projects.models import Project
from app.modules.reports.models import (
    Dashboard,
    DashboardWidget,
    Report,
    ReportExport,
    ReportSection,
)
from app.modules.reports.repository import ReportRepository
from app.modules.reports.schemas import (
    DashboardCreate,
    DashboardOut,
    DashboardUpdate,
    ReportCreate,
    ReportExportOut,
    ReportGenerateRequest,
    ReportOut,
    ReportUpdate,
)
from app.modules.research.interfaces import ResearchInterface
from app.modules.research.models import ResearchProject
from app.modules.users.repository import UserRepository
from app.modules.workflows.models import Workflow, WorkflowRun
from app.processing.datasets.engine import AnalysisOperationRegistry
from app.processing.datasets.ingestion import load_universal_dataset
from app.processing.datasets.profiler import _json_cell, profile_dataframe
from app.processing.reports.exporter import _clean_plain_text, render_report_export
from app.shared.enums import OrganizationRole


class ReportService:
    """Manages Insights dashboards, widgets, cross-module report generation, and exports."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = ReportRepository(db)
        self.users = UserRepository(db)
        self.docs_if = DocumentsInterface(db)
        self.analytics_if = AnalyticsInterface(db)
        self.research_if = ResearchInterface(db)
        self.activity = ActivityService(db)
        self.ai = AIService(db)

    def _serialize_dashboard(self, dash: Dashboard) -> DashboardOut:
        return DashboardOut(
            id=dash.id,
            organization_id=dash.organization_id,
            project_id=dash.project_id,
            name=dash.name,
            description=dash.description,
            date_range=dash.date_range,
            widgets=[
                {
                    "id": str(w.id),
                    "title": w.title,
                    "type": w.widget_type,
                    "span": w.span,
                    "position_x": w.position_x,
                    "position_y": w.position_y,
                    "data_source": w.data_source,
                    "data_source_label": w.data_source_label,
                    "config": dict(w.config_json or {}),
                    "metric_value": w.metric_value,
                    "metric_delta": w.metric_delta,
                    "description": w.description,
                }
                for w in dash.widgets
            ],
            updated_at=dash.updated_at,
        )

    async def _serialize_report(self, rep: Report) -> ReportOut:
        owner = await self.users.get_by_id(rep.created_by)
        return ReportOut(
            id=rep.id,
            organization_id=rep.organization_id,
            project_id=rep.project_id,
            title=rep.title,
            report_type=rep.report_type,
            source_module=rep.source_module,
            source_references=list(rep.source_references_json or []),
            owner_name=owner.full_name if owner else "Workspace Member",
            status=rep.status,
            sections=[
                {
                    "id": str(s.id),
                    "kind": s.kind,
                    "title": s.title,
                    "content": s.content,
                    "metadata": dict(s.metadata_json or {}),
                }
                for s in rep.sections
            ],
            references=list(rep.references_json or []),
            export_format=rep.export_format,
            created_at=rep.created_at,
        )

    async def _accessible_project_ids(self, ctx: WorkspaceContext) -> set[uuid.UUID] | None:
        if ctx.role in {OrganizationRole.OWNER, OrganizationRole.ADMIN}:
            return None
        rows = (
            (
                await self.db.execute(
                    select(Project).where(
                        Project.organization_id == ctx.organization_id,
                        Project.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        allowed: set[uuid.UUID] = set()
        for proj in rows:
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(self.db, ctx, proj.id)
                allowed.add(proj.id)
        return allowed

    async def get_workspace_metrics(self, ctx: WorkspaceContext) -> dict[str, Any]:
        """Aggregate real database counts across authorized modules without leaking restricted."""
        org_id = ctx.organization_id
        allowed_projects = await self._accessible_project_ids(ctx)

        def _project_filter(col: Any, *, allow_null: bool = False) -> list[Any]:
            if allowed_projects is None:
                return []
            if not allowed_projects:
                return [col.is_(None)] if allow_null else [col == uuid.UUID(int=0)]
            if allow_null:
                return [col.is_(None) | col.in_(allowed_projects)]
            return [col.in_(allowed_projects)]

        proj_count = (
            len(allowed_projects)
            if allowed_projects is not None
            else int(
                (
                    await self.db.execute(
                        select(func.count(Project.id)).where(
                            Project.organization_id == org_id, Project.deleted_at.is_(None)
                        )
                    )
                ).scalar_one()
            )
        )
        doc_count = int(
            (
                await self.db.execute(
                    select(func.count(Document.id)).where(
                        Document.organization_id == org_id,
                        Document.deleted_at.is_(None),
                        *_project_filter(Document.project_id),
                    )
                )
            ).scalar_one()
        )
        ds_count = int(
            (
                await self.db.execute(
                    select(func.count(Dataset.id)).where(
                        Dataset.organization_id == org_id,
                        Dataset.deleted_at.is_(None),
                        *_project_filter(Dataset.project_id),
                    )
                )
            ).scalar_one()
        )
        res_count = int(
            (
                await self.db.execute(
                    select(func.count(ResearchProject.id)).where(
                        ResearchProject.organization_id == org_id,
                        ResearchProject.deleted_at.is_(None),
                        *_project_filter(ResearchProject.project_id, allow_null=True),
                    )
                )
            ).scalar_one()
        )
        agent_count = int(
            (
                await self.db.execute(
                    select(func.count(Agent.id)).where(
                        Agent.organization_id == org_id,
                        Agent.deleted_at.is_(None),
                        *_project_filter(Agent.project_id, allow_null=True),
                    )
                )
            ).scalar_one()
        )
        wf_count = int(
            (
                await self.db.execute(
                    select(func.count(Workflow.id)).where(
                        Workflow.organization_id == org_id,
                        Workflow.deleted_at.is_(None),
                        *_project_filter(Workflow.project_id, allow_null=True),
                    )
                )
            ).scalar_one()
        )
        rep_count = int(
            (
                await self.db.execute(
                    select(func.count(Report.id)).where(
                        Report.organization_id == org_id,
                        Report.deleted_at.is_(None),
                        *_project_filter(Report.project_id, allow_null=True),
                    )
                )
            ).scalar_one()
        )
        wf_runs = int(
            (
                await self.db.execute(
                    select(func.count(WorkflowRun.id)).where(
                        WorkflowRun.organization_id == org_id,
                        *_project_filter(WorkflowRun.project_id, allow_null=True),
                    )
                )
            ).scalar_one()
        )
        agent_runs = int(
            (
                await self.db.execute(
                    select(func.count(AgentRun.id)).where(
                        AgentRun.organization_id == org_id,
                        *_project_filter(AgentRun.project_id, allow_null=True),
                    )
                )
            ).scalar_one()
        )
        return {
            "projects": proj_count,
            "documents": doc_count,
            "datasets": ds_count,
            "research": res_count,
            "agents": agent_count,
            "workflows": wf_count,
            "reports": rep_count,
            "workflow_executions": wf_runs,
            "agent_executions": agent_runs,
            "module_mix": [
                {"name": "Docs", "value": doc_count},
                {"name": "Data", "value": ds_count},
                {"name": "Research", "value": res_count},
                {"name": "Agents", "value": agent_count},
                {"name": "Flows", "value": wf_count},
                {"name": "Reports", "value": rep_count},
            ],
        }

    # --- Dashboards ---

    async def list_dashboards(self, ctx: WorkspaceContext) -> list[DashboardOut]:
        items = await self.repo.list_dashboards(organization_id=ctx.organization_id)
        visible: list[DashboardOut] = []
        for d in items:
            if d.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, d.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(self._serialize_dashboard(d))
        return visible

    async def create_dashboard(
        self, ctx: WorkspaceContext, payload: DashboardCreate
    ) -> DashboardOut:
        if payload.project_id is not None:
            await verify_project_access(self.db, ctx, payload.project_id, require_write=True)
        dash = Dashboard(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            date_range=payload.date_range,
            created_by=ctx.user_id,
        )
        self.db.add(dash)
        await self.db.flush()

        for idx, w in enumerate(payload.widgets):
            self.db.add(
                DashboardWidget(
                    organization_id=ctx.organization_id,
                    dashboard_id=dash.id,
                    order_index=idx,
                    title=w.title.strip(),
                    widget_type=w.type,
                    span=w.span,
                    position_x=w.position_x,
                    position_y=w.position_y,
                    data_source=w.data_source,
                    data_source_label=w.data_source_label,
                    config_json=w.config,
                    metric_value=w.metric_value,
                    metric_delta=w.metric_delta,
                    description=w.description,
                )
            )
        await self.db.flush()
        reloaded = await self.repo.get_dashboard(
            organization_id=ctx.organization_id, dashboard_id=dash.id
        )
        assert reloaded is not None
        return self._serialize_dashboard(reloaded)

    async def get_dashboard(self, ctx: WorkspaceContext, dashboard_id: uuid.UUID) -> DashboardOut:
        dash = await self.repo.get_dashboard(
            organization_id=ctx.organization_id, dashboard_id=dashboard_id
        )
        if dash is None:
            raise NotFoundError("Dashboard not found")
        if dash.project_id is not None:
            await verify_project_access(self.db, ctx, dash.project_id)
        return self._serialize_dashboard(dash)

    async def update_dashboard(
        self, ctx: WorkspaceContext, dashboard_id: uuid.UUID, payload: DashboardUpdate
    ) -> DashboardOut:
        dash = await self.repo.get_dashboard(
            organization_id=ctx.organization_id, dashboard_id=dashboard_id
        )
        if dash is None:
            raise NotFoundError("Dashboard not found")
        if dash.project_id is not None:
            await verify_project_access(self.db, ctx, dash.project_id, require_write=True)
        if payload.name is not None:
            dash.name = payload.name.strip()
        if payload.description is not None:
            dash.description = payload.description.strip()
        if payload.date_range is not None:
            dash.date_range = payload.date_range

        if payload.widgets is not None:
            await self.db.execute(
                delete(DashboardWidget).where(
                    DashboardWidget.dashboard_id == dash.id,
                    DashboardWidget.organization_id == ctx.organization_id,
                )
            )
            for idx, w in enumerate(payload.widgets):
                self.db.add(
                    DashboardWidget(
                        organization_id=ctx.organization_id,
                        dashboard_id=dash.id,
                        order_index=idx,
                        title=w.title.strip(),
                        widget_type=w.type,
                        span=w.span,
                        position_x=w.position_x,
                        position_y=w.position_y,
                        data_source=w.data_source,
                        data_source_label=w.data_source_label,
                        config_json=w.config,
                        metric_value=w.metric_value,
                        metric_delta=w.metric_delta,
                        description=w.description,
                    )
                )
        await self.db.flush()
        reloaded = await self.repo.get_dashboard(
            organization_id=ctx.organization_id, dashboard_id=dash.id
        )
        assert reloaded is not None
        return self._serialize_dashboard(reloaded)

    async def delete_dashboard(self, ctx: WorkspaceContext, dashboard_id: uuid.UUID) -> None:
        dash = await self.repo.get_dashboard(
            organization_id=ctx.organization_id, dashboard_id=dashboard_id
        )
        if dash is None:
            raise NotFoundError("Dashboard not found")
        if dash.project_id is not None:
            await verify_project_access(self.db, ctx, dash.project_id, require_write=True)
        dash.deleted_at = utc_now()
        await self.db.flush()

    # --- Reports ---

    async def _extract_dataset_evidence(
        self,
        ds: Dataset,
        ctx: WorkspaceContext,
        metrics_notes: list[str],
        findings_notes: list[str],
        citations: list[str],
        bundle: dict[str, Any],
    ) -> None:
        analyses = await self.analytics_if.list_dataset_analyses(ctx, dataset_id=ds.id)
        q_report = dict(ds.quality_report_json or {})
        q_score = q_report.get("quality_score", ds.completeness_pct)
        citations.append(
            f"[Dataset] {ds.name} ({ds.file_format.upper()}, {ds.row_count:,} rows x {ds.column_count} cols, {ds.completeness_pct}% complete)"
        )
        metrics_notes.append(
            f"Dataset '{ds.name}' ({ds.file_format.upper()}): {ds.row_count:,} rows, {ds.column_count} columns, "
            f"completeness {ds.completeness_pct}%, duplicates {ds.duplicate_count:,}, quality score {q_score}/100."
        )

        with suppress(Exception):
            raw_bytes = await get_storage_provider().download(ds.storage_path)
            loaded = load_universal_dataset(
                raw_bytes, ds.file_format, selected_sheet=ds.selected_sheet
            )
            df = loaded.dataframe
            kpi_metrics, kpi_summary, overview_chart, _ = (
                AnalysisOperationRegistry.execute_plan_with_chart(
                    df, {"operation": "overview_kpis"}
                )
            )
            metrics_notes.append(f"  Overview KPIs: {kpi_summary}")
            kpis_dict = kpi_metrics.get("kpis") or {}
            if not bundle["kpis"]:
                bundle["kpis"].append(
                    {"label": "Total Records", "value": f"{ds.row_count:,}", "sublabel": ds.name}
                )
                bundle["kpis"].append(
                    {
                        "label": "Quality Score",
                        "value": f"{q_score}/100",
                        "sublabel": f"{ds.completeness_pct}% complete",
                    }
                )
                for k, v in list(kpis_dict.items())[2:6]:
                    clean_lbl = k.replace("_", " ").title()
                    formatted_v = f"{v:,.2f}" if isinstance(v, float) else str(v)
                    bundle["kpis"].append(
                        {"label": clean_lbl, "value": formatted_v, "sublabel": "Calculated"}
                    )

            if overview_chart and overview_chart.get("series"):
                bundle["charts"].append(overview_chart)
                xk = str(overview_chart.get("x_key") or "name")
                yk = str(overview_chart.get("y_key") or "value")
                for row in overview_chart["series"][:15]:
                    bundle["category_rows"].append(
                        {
                            "label": row.get(xk),
                            "value": row.get(yk),
                            "records": "",
                        }
                    )
                bundle["tables"].append(
                    {
                        "title": overview_chart.get("title") or "Category Performance",
                        "columns": [xk, yk],
                        "rows": [[r.get(xk), r.get(yk)] for r in overview_chart["series"][:12]],
                    }
                )

            date_cols = [c.name for c in ds.columns if c.inferred_type == "date"]
            if date_cols:
                with suppress(Exception):
                    ts_metrics, ts_summary, ts_chart, _ = (
                        AnalysisOperationRegistry.execute_plan_with_chart(
                            df,
                            {
                                "operation": "time_series",
                                "date_column": date_cols[0],
                                "granularity": "month",
                            },
                        )
                    )
                    metrics_notes.append(f"  Time Trend: {ts_summary}")
                    if ts_chart and ts_chart.get("series"):
                        bundle["charts"].append(ts_chart)
                        yk_t = str(ts_chart.get("y_key") or "value")
                        for tr in ts_metrics.get("time_series", [])[:36]:
                            bundle["trend_rows"].append(
                                {
                                    "period": tr.get("period"),
                                    "value": tr.get(yk_t),
                                    "moving_avg_3": tr.get("moving_avg_3"),
                                    "period_change_pct": tr.get("period_change_pct"),
                                }
                            )

            for c in ds.columns:
                if c.inferred_type == "number" and c.stats_json:
                    st = c.stats_json
                    bundle["stat_rows"].append(
                        {
                            "name": c.name,
                            "inferred_type": c.inferred_type,
                            "semantic_type": c.semantic_override or c.semantic_type or "numeric",
                            "count": ds.row_count - c.missing_count,
                            "sum": st.get("sum"),
                            "mean": st.get("mean"),
                            "median": st.get("median"),
                            "min": st.get("min"),
                            "max": st.get("max"),
                            "std_dev": st.get("std_dev"),
                            "missing_count": c.missing_count,
                        }
                    )
            if bundle["stat_rows"]:
                bundle["tables"].append(
                    {
                        "title": f"Statistical Summary ({ds.name})",
                        "columns": ["Column", "Mean", "Median", "Min", "Max", "Missing"],
                        "rows": [
                            [
                                r["name"],
                                r["mean"],
                                r["median"],
                                r["min"],
                                r["max"],
                                r["missing_count"],
                            ]
                            for r in bundle["stat_rows"][:12]
                        ],
                    }
                )

            for issue in q_report.get("issues", [])[:15]:
                bundle["quality_rows"].append(issue)
                findings_notes.append(
                    f"[Quality - {issue.get('severity', 'info').upper()}] {issue.get('message', '')}"
                )

            if not bundle["primary_dataset_id"]:
                bundle["primary_dataset_id"] = str(ds.id)

        for a, res, _ in analyses[:5]:
            if res:
                metrics_notes.append(
                    f"  Saved Analysis ({a.operation} - {a.name}): {res.calculated_summary}"
                )
                if res.chart_spec_json and len(bundle["charts"]) < 4:
                    bundle["charts"].append(res.chart_spec_json)

    async def _collect_authorized_sources(
        self,
        ctx: WorkspaceContext,
        source_refs: list[dict[str, Any]],
        *,
        project_id: uuid.UUID | None = None,
    ) -> tuple[list[str], list[str], list[str], dict[str, Any]]:
        metrics_notes: list[str] = []
        findings_notes: list[str] = []
        citations: list[str] = []
        bundle: dict[str, Any] = {
            "primary_dataset_id": None,
            "kpis": [],
            "charts": [],
            "tables": [],
            "stat_rows": [],
            "category_rows": [],
            "trend_rows": [],
            "quality_rows": [],
        }

        effective_refs = list(source_refs)
        if not effective_refs and project_id is not None:
            effective_refs = [{"module": "projects", "resource_id": str(project_id)}]

        seen_datasets: set[uuid.UUID] = set()
        seen_docs: set[uuid.UUID] = set()

        for ref in effective_refs:
            mod = str(ref.get("module", ""))
            rid_raw = ref.get("resource_id")
            if not rid_raw:
                continue
            rid = uuid.UUID(str(rid_raw))

            if mod == "docs" and rid not in seen_docs:
                seen_docs.add(rid)
                doc = await self.docs_if.get_authorized_document(ctx, rid)
                citations.append(f"[Doc] {doc.original_filename} ({doc.page_count} pages)")
                findings_notes.append(
                    f"Document '{doc.title}': {doc.summary or f'{doc.page_count} page(s) indexed.'}"
                )
            elif mod == "data" and rid not in seen_datasets:
                seen_datasets.add(rid)
                ds = await self.analytics_if.get_authorized_dataset(ctx, rid)
                await self._extract_dataset_evidence(
                    ds, ctx, metrics_notes, findings_notes, citations, bundle
                )
            elif mod == "research":
                rp = await self.research_if.get_authorized_research(ctx, rid)
                citations.append(f"[Research] {rp.title} ({len(rp.sources)} sources)")
                for s in rp.sources:
                    citations.append(f"  Source: {s.title} ({s.domain})")
                for f in rp.findings:
                    findings_notes.append(f"[{f.verification_status}] {f.title}: {f.evidence}")
            elif mod == "projects":
                proj = await verify_project_access(self.db, ctx, rid)
                citations.append(f"[Project] {proj.name} ({proj.status})")

                proj_datasets = (
                    (
                        await self.db.execute(
                            select(Dataset).where(
                                Dataset.organization_id == ctx.organization_id,
                                Dataset.project_id == proj.id,
                                Dataset.deleted_at.is_(None),
                            )
                        )
                    )
                    .scalars()
                    .all()
                )
                for ds_row in proj_datasets[:6]:
                    if ds_row.id not in seen_datasets:
                        seen_datasets.add(ds_row.id)
                        ds_full = await self.analytics_if.get_authorized_dataset(ctx, ds_row.id)
                        await self._extract_dataset_evidence(
                            ds_full, ctx, metrics_notes, findings_notes, citations, bundle
                        )

                proj_docs = (
                    (
                        await self.db.execute(
                            select(Document).where(
                                Document.organization_id == ctx.organization_id,
                                Document.project_id == proj.id,
                                Document.deleted_at.is_(None),
                            )
                        )
                    )
                    .scalars()
                    .all()
                )
                for d_row in proj_docs[:8]:
                    if d_row.id in seen_docs:
                        continue
                    seen_docs.add(d_row.id)
                    citations.append(f"[Doc] {d_row.original_filename} ({d_row.page_count} pages)")
                    if d_row.file_extension.lower() in {"csv", "xlsx", "tsv", "json"}:
                        with suppress(Exception):
                            raw_doc_bytes = await get_storage_provider().download(
                                d_row.storage_path
                            )
                            loaded_doc_df = load_universal_dataset(
                                raw_doc_bytes, d_row.file_extension
                            ).dataframe
                            prof_doc = profile_dataframe(loaded_doc_df, preview_limit=5)
                            metrics_notes.append(
                                f"Tabular Document '{d_row.original_filename}': {prof_doc.row_count:,} rows x "
                                f"{prof_doc.column_count} cols, completeness {prof_doc.completeness_pct}%, "
                                f"quality {prof_doc.quality_report['quality_score']}/100."
                            )
                            _, kpi_sum, doc_chart, _ = (
                                AnalysisOperationRegistry.execute_plan_with_chart(
                                    loaded_doc_df, {"operation": "overview_kpis"}
                                )
                            )
                            metrics_notes.append(f"  Metrics: {kpi_sum}")
                            if doc_chart and doc_chart.get("series"):
                                bundle["charts"].append(doc_chart)
                    if d_row.summary:
                        findings_notes.append(f"Document '{d_row.title}': {d_row.summary}")
                    else:
                        findings_notes.append(
                            f"Document '{d_row.original_filename}': {d_row.page_count} page(s), format={d_row.file_extension}."
                        )

                proj_res = (
                    (
                        await self.db.execute(
                            select(ResearchProject).where(
                                ResearchProject.organization_id == ctx.organization_id,
                                ResearchProject.project_id == proj.id,
                                ResearchProject.deleted_at.is_(None),
                            )
                        )
                    )
                    .scalars()
                    .all()
                )
                for rp_row in proj_res[:4]:
                    rp_full = await self.research_if.get_authorized_research(ctx, rp_row.id)
                    citations.append(f"[Research] {rp_full.title} ({len(rp_full.sources)} sources)")
                    for f in rp_full.findings:
                        findings_notes.append(f"[{f.verification_status}] {f.title}: {f.evidence}")
            elif mod == "agents":
                agent = (
                    await self.db.execute(
                        select(Agent).where(
                            Agent.id == rid,
                            Agent.organization_id == ctx.organization_id,
                            Agent.deleted_at.is_(None),
                        )
                    )
                ).scalar_one_or_none()
                if agent is None:
                    raise NotFoundError("Referenced agent not found")
                if agent.project_id is not None:
                    await verify_project_access(self.db, ctx, agent.project_id)
                citations.append(f"[Agent] {agent.name} ({agent.execution_count} runs)")
                findings_notes.append(
                    f"Agent '{agent.name}': {agent.execution_count} run(s), status={agent.status}."
                )
            elif mod == "workflows":
                wf = (
                    await self.db.execute(
                        select(Workflow).where(
                            Workflow.id == rid,
                            Workflow.organization_id == ctx.organization_id,
                            Workflow.deleted_at.is_(None),
                        )
                    )
                ).scalar_one_or_none()
                if wf is None:
                    raise NotFoundError("Referenced workflow not found")
                if wf.project_id is not None:
                    await verify_project_access(self.db, ctx, wf.project_id)
                citations.append(f"[Workflow] {wf.name} ({wf.execution_count} runs)")
                metrics_notes.append(
                    f"Workflow '{wf.name}': {wf.execution_count} execution(s), status={wf.status}."
                )

        return metrics_notes, findings_notes, list(dict.fromkeys(citations)), bundle

    async def list_reports(
        self, ctx: WorkspaceContext, *, project_id: uuid.UUID | None = None
    ) -> list[ReportOut]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        items = await self.repo.list_reports(
            organization_id=ctx.organization_id, project_id=project_id
        )
        visible: list[ReportOut] = []
        for rep in items:
            if rep.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, rep.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(await self._serialize_report(rep))
        return visible

    async def create_report(self, ctx: WorkspaceContext, payload: ReportCreate) -> ReportOut:
        if payload.project_id is not None:
            await verify_project_access(self.db, ctx, payload.project_id, require_write=True)

        src_refs = [
            {"module": r.module, "resource_id": str(r.resource_id)}
            for r in payload.source_references
        ]
        # Verify access immediately across all linked resources
        _, _, verified_citations, _ = await self._collect_authorized_sources(
            ctx, src_refs, project_id=payload.project_id
        )

        rep = Report(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            title=payload.title.strip(),
            report_type=payload.report_type,
            source_module=payload.source_module,
            source_references_json=src_refs,
            references_json=list(dict.fromkeys([*payload.references, *verified_citations])),
            status="draft",
            created_by=ctx.user_id,
        )
        self.db.add(rep)
        await self.db.flush()

        for idx, sec in enumerate(payload.sections):
            self.db.add(
                ReportSection(
                    organization_id=ctx.organization_id,
                    report_id=rep.id,
                    order_index=idx,
                    kind=sec.kind,
                    title=sec.title,
                    content=sec.content,
                    metadata_json=dict(sec.metadata or {}),
                )
            )
        await self.db.flush()

        if payload.generate_immediately and not payload.sections:
            return await self.generate_report(
                ctx,
                rep.id,
                ReportGenerateRequest(
                    use_ai_narrative=payload.use_ai_narrative,
                    selected_sections=payload.selected_sections,
                ),
            )
        if payload.sections:
            rep.status = "ready"
            await self.db.flush()

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="report.created",
            resource=rep.title,
            resource_type="report",
            resource_id=rep.id,
            module="insights",
        )
        reloaded = await self.repo.get_report(organization_id=ctx.organization_id, report_id=rep.id)
        assert reloaded is not None
        return await self._serialize_report(reloaded)

    async def get_report(self, ctx: WorkspaceContext, report_id: uuid.UUID) -> ReportOut:
        rep = await self.repo.get_report(organization_id=ctx.organization_id, report_id=report_id)
        if rep is None:
            raise NotFoundError("Report not found")
        if rep.project_id is not None:
            await verify_project_access(self.db, ctx, rep.project_id)
        return await self._serialize_report(rep)

    async def update_report(
        self, ctx: WorkspaceContext, report_id: uuid.UUID, payload: ReportUpdate
    ) -> ReportOut:
        rep = await self.repo.get_report(organization_id=ctx.organization_id, report_id=report_id)
        if rep is None:
            raise NotFoundError("Report not found")
        if rep.project_id is not None:
            await verify_project_access(self.db, ctx, rep.project_id, require_write=True)
        if payload.title is not None:
            rep.title = payload.title.strip()
        if payload.report_type is not None:
            rep.report_type = payload.report_type
        if payload.status is not None:
            rep.status = payload.status
        if payload.sections is not None:
            await self.db.execute(
                delete(ReportSection).where(
                    ReportSection.report_id == rep.id,
                    ReportSection.organization_id == ctx.organization_id,
                )
            )
            for idx, sec in enumerate(payload.sections):
                self.db.add(
                    ReportSection(
                        organization_id=ctx.organization_id,
                        report_id=rep.id,
                        order_index=idx,
                        kind=sec.kind,
                        title=sec.title,
                        content=sec.content,
                        metadata_json=dict(sec.metadata or {}),
                    )
                )
        await self.db.flush()
        reloaded = await self.repo.get_report(organization_id=ctx.organization_id, report_id=rep.id)
        assert reloaded is not None
        return await self._serialize_report(reloaded)

    async def delete_report(self, ctx: WorkspaceContext, report_id: uuid.UUID) -> None:
        rep = await self.repo.get_report(organization_id=ctx.organization_id, report_id=report_id)
        if rep is None:
            raise NotFoundError("Report not found")
        if rep.project_id is not None:
            await verify_project_access(self.db, ctx, rep.project_id, require_write=True)
        rep.deleted_at = utc_now()
        await self.db.flush()

    async def generate_report(
        self, ctx: WorkspaceContext, report_id: uuid.UUID, payload: ReportGenerateRequest
    ) -> ReportOut:
        rep = await self.repo.get_report(organization_id=ctx.organization_id, report_id=report_id)
        if rep is None:
            raise NotFoundError("Report not found")
        if rep.project_id is not None:
            await verify_project_access(self.db, ctx, rep.project_id, require_write=True)

        metrics_notes, findings_notes, citations, bundle = await self._collect_authorized_sources(
            ctx, list(rep.source_references_json or []), project_id=rep.project_id
        )
        ws_metrics = await self.get_workspace_metrics(ctx)

        exec_summary = (
            f"{rep.title} ({rep.report_type.title()} report sourced from {rep.source_module}). "
            f"Compiled from {len(metrics_notes)} quantitative observation(s) and {len(findings_notes)} evidence note(s). "
            f"Active workspace scope spans {ws_metrics['projects']} project(s), {ws_metrics['datasets']} dataset(s), "
            f"{ws_metrics['documents']} document(s), and {ws_metrics['research']} research investigation(s)."
        )
        recommendations_text = (
            "1. Validate outliers and quality findings flagged in linked datasets before operational sign-off.\n"
            "2. Cross-reference key metrics against target benchmarks in the attached statistical summary."
            if metrics_notes
            else "1. Link a dataset, document, or research investigation to this project to include quantitative analysis."
        )
        structured_findings_text = "\n".join(findings_notes) or (
            "All quantitative metrics in this report were computed deterministically from verified project sources."
        )

        if payload.use_ai_narrative:
            raw_ctx = "\n".join(metrics_notes + findings_notes + citations)
            if raw_ctx.strip():
                ready, _ = self.ai.is_provider_configured(model=payload.model)
                if ready:
                    with suppress(Exception):
                        ai_resp = await self.ai.complete(
                            messages=build_enterprise_report_messages(
                                title=rep.title,
                                report_type=rep.report_type,
                                raw_evidence_context=raw_ctx,
                            ),
                            organization_id=ctx.organization_id,
                            user_id=ctx.user_id,
                            project_id=rep.project_id,
                            module="insights",
                            request_type="report_narrative",
                            model=payload.model,
                            json_mode=True,
                            reference_id=rep.id,
                        )
                        parsed = extract_json_object(ai_resp.content)
                        if parsed.get("executive_summary"):
                            exec_summary = _clean_plain_text(parsed["executive_summary"])
                        kf_list = parsed.get("key_findings")
                        if isinstance(kf_list, list) and kf_list:
                            blocks: list[str] = []
                            for idx, kf in enumerate(kf_list[:6], start=1):
                                if isinstance(kf, dict):
                                    blocks.append(
                                        f"Finding {idx}: {_clean_plain_text(kf.get('headline', ''))}\n"
                                        f"What Happened: {_clean_plain_text(kf.get('what_happened', ''))}\n"
                                        f"Evidence: {_clean_plain_text(kf.get('evidence', ''))}\n"
                                        f"Why It Matters: {_clean_plain_text(kf.get('why_it_matters', ''))}"
                                    )
                            if blocks:
                                structured_findings_text = "\n\n".join(blocks)
                        recs = parsed.get("recommendations")
                        risks = parsed.get("risks")
                        rec_lines: list[str] = []
                        if isinstance(recs, list) and recs:
                            rec_lines.extend(
                                f"{idx}. {_clean_plain_text(r)}"
                                for idx, r in enumerate(recs[:6], start=1)
                            )
                        if isinstance(risks, list) and risks:
                            rec_lines.append("")
                            rec_lines.append("Key Risks & Caveats:")
                            rec_lines.extend(f"- {_clean_plain_text(rk)}" for rk in risks[:4])
                        if parsed.get("limitations"):
                            rec_lines.append(
                                f"Methodology & Limitations: {_clean_plain_text(parsed['limitations'])}"
                            )
                        if rec_lines:
                            recommendations_text = "\n".join(rec_lines)

        await self.db.execute(
            delete(ReportSection).where(
                ReportSection.report_id == rep.id,
                ReportSection.organization_id == ctx.organization_id,
            )
        )
        charts_summary_lines = [
            f"- {ch.get('title', 'Chart')}: {len(ch.get('series') or [])} data point(s) ({ch.get('chart_type', 'bar')})"
            for ch in bundle.get("charts", [])
        ] or [
            f"- {item['name']}: {item['value']} record(s)"
            for item in ws_metrics.get("module_mix", [])
        ]

        all_sections: dict[str, tuple[str, str, dict[str, Any]]] = {
            "executive_summary": (
                "Executive Summary",
                _clean_plain_text(exec_summary),
                {
                    "kpis": bundle.get("kpis", []),
                    "primary_dataset_id": bundle.get("primary_dataset_id"),
                },
            ),
            "metrics": (
                "Calculated Metrics & Statistical Analysis",
                "\n".join(metrics_notes)
                or (
                    f"Active workspace totals: {ws_metrics['datasets']} dataset(s), "
                    f"{ws_metrics['documents']} document(s)."
                ),
                {
                    "stat_rows": bundle.get("stat_rows", []),
                    "category_rows": bundle.get("category_rows", []),
                    "trend_rows": bundle.get("trend_rows", []),
                    "quality_rows": bundle.get("quality_rows", []),
                    "tables": bundle.get("tables", []),
                },
            ),
            "charts": (
                "Visualizations & Trend Charts",
                "\n".join(charts_summary_lines),
                {"charts": bundle.get("charts", [])},
            ),
            "findings": (
                "Key Findings & Supporting Evidence",
                _clean_plain_text(structured_findings_text),
                {},
            ),
            "recommendations": (
                "Recommendations, Risks & Limitations",
                _clean_plain_text(recommendations_text),
                {},
            ),
            "appendix": (
                "Appendix & Source References",
                "\n".join(citations)
                or "No attached source citations were recorded for this report.",
                {},
            ),
        }
        requested_kinds = payload.selected_sections or [
            "executive_summary",
            "metrics",
            "charts",
            "findings",
            "recommendations",
        ]
        sections_to_save = [
            (kind, all_sections[kind][0], all_sections[kind][1], all_sections[kind][2])
            for kind in requested_kinds
            if kind in all_sections
        ]
        for idx, (kind, title, content, meta_payload) in enumerate(sections_to_save):
            self.db.add(
                ReportSection(
                    organization_id=ctx.organization_id,
                    report_id=rep.id,
                    order_index=idx,
                    kind=kind,
                    title=title,
                    content=content,
                    metadata_json=meta_payload,
                )
            )
        rep.references_json = list(dict.fromkeys([*(rep.references_json or []), *citations]))
        rep.status = "ready"
        await self.db.flush()

        reloaded = await self.repo.get_report(organization_id=ctx.organization_id, report_id=rep.id)
        assert reloaded is not None
        return await self._serialize_report(reloaded)

    async def _hydrate_raw_dataset_bundle(
        self, organization_id: uuid.UUID, rep: Report
    ) -> dict[str, Any] | None:
        primary_ds_id: str | None = None
        for s in rep.sections:
            if isinstance(s.metadata_json, dict) and s.metadata_json.get("primary_dataset_id"):
                primary_ds_id = str(s.metadata_json["primary_dataset_id"])
                break
        if not primary_ds_id:
            for ref in rep.source_references_json or []:
                if ref.get("module") == "data" and ref.get("resource_id"):
                    primary_ds_id = str(ref["resource_id"])
                    break
        if not primary_ds_id:
            return None
        with suppress(Exception):
            ds_uuid = uuid.UUID(primary_ds_id)
            ds = await self.db.get(Dataset, ds_uuid)
            if ds and ds.organization_id == organization_id and ds.deleted_at is None:
                raw_bytes = await get_storage_provider().download(ds.storage_path)
                df = load_universal_dataset(
                    raw_bytes, ds.file_format, selected_sheet=ds.selected_sheet
                ).dataframe
                raw_cols = list(df.columns)
                raw_rows = [
                    {str(k): _json_cell(v) for k, v in rec.items()}
                    for rec in df.head(10000).to_dict(orient="records")
                ]
                return {"raw_columns": raw_cols, "raw_rows": raw_rows}
        return None

    async def render_and_store_export(
        self,
        *,
        report_id: uuid.UUID,
        organization_id: uuid.UUID,
        export_format: str = "pdf",
    ) -> str:
        rep = await self.repo.get_report(organization_id=organization_id, report_id=report_id)
        if rep is None:
            raise NotFoundError("Report not found")
        owner = await self.users.get_by_id(rep.created_by)
        raw_bundle = await self._hydrate_raw_dataset_bundle(organization_id, rep)
        sections = [
            {
                "kind": s.kind,
                "title": s.title,
                "content": s.content,
                "metadata": dict(s.metadata_json or {}),
            }
            for s in rep.sections
        ]
        blob, mime_type, ext = render_report_export(
            title=rep.title,
            report_type=rep.report_type,
            sections=sections,
            references=list(rep.references_json or []),
            export_format=export_format,
            owner_name=owner.full_name if owner else "Workspace Member",
            created_label=rep.created_at.strftime("%Y-%m-%d"),
            raw_dataset_bundle=raw_bundle,
        )
        storage_path = f"orgs/{organization_id}/reports/{rep.id}/{rep.id}.{ext}"
        await get_storage_provider().upload(blob, storage_path, mime_type)
        rep.export_format = ext
        rep.export_storage_path = storage_path
        await self.db.flush()
        return storage_path

    async def export_report_bytes(
        self, ctx: WorkspaceContext, report_id: uuid.UUID, export_format: str
    ) -> tuple[bytes, str, str]:
        rep = await self.repo.get_report(organization_id=ctx.organization_id, report_id=report_id)
        if rep is None:
            raise NotFoundError("Report not found")
        if rep.project_id is not None:
            await verify_project_access(self.db, ctx, rep.project_id)

        owner = await self.users.get_by_id(rep.created_by)
        raw_bundle = await self._hydrate_raw_dataset_bundle(ctx.organization_id, rep)
        sections = [
            {
                "kind": s.kind,
                "title": s.title,
                "content": s.content,
                "metadata": dict(s.metadata_json or {}),
            }
            for s in rep.sections
        ]
        blob, mime_type, ext = render_report_export(
            title=rep.title,
            report_type=rep.report_type,
            sections=sections,
            references=list(rep.references_json or []),
            export_format=export_format,
            owner_name=owner.full_name if owner else "Workspace Member",
            created_label=rep.created_at.strftime("%Y-%m-%d"),
            raw_dataset_bundle=raw_bundle,
        )
        storage_path = f"orgs/{ctx.organization_id}/reports/{rep.id}/{rep.id}.{ext}"
        await get_storage_provider().upload(blob, storage_path, mime_type)
        rep.export_format = ext
        rep.export_storage_path = storage_path
        safe_title = "".join(ch if ch.isalnum() or ch in "-_ " else "_" for ch in rep.title).strip()
        filename = f"{safe_title or 'report'}.{ext}"

        self.db.add(
            ReportExport(
                organization_id=ctx.organization_id,
                report_id=rep.id,
                export_format=ext,
                filename=filename,
                size_bytes=len(blob),
                storage_path=storage_path,
                created_by=ctx.user_id,
            )
        )
        await self.db.flush()
        return blob, mime_type, filename

    async def list_exports(
        self, ctx: WorkspaceContext, report_id: uuid.UUID
    ) -> list[ReportExportOut]:
        rep = await self.repo.get_report(organization_id=ctx.organization_id, report_id=report_id)
        if rep is None:
            raise NotFoundError("Report not found")
        if rep.project_id is not None:
            await verify_project_access(self.db, ctx, rep.project_id)
        rows = (
            (
                await self.db.execute(
                    select(ReportExport)
                    .where(
                        ReportExport.organization_id == ctx.organization_id,
                        ReportExport.report_id == report_id,
                    )
                    .order_by(ReportExport.created_at.desc())
                )
            )
            .scalars()
            .all()
        )
        return [
            ReportExportOut(
                id=r.id,
                report_id=r.report_id,
                export_format=r.export_format,
                filename=r.filename,
                size_bytes=r.size_bytes,
                created_at=r.created_at,
            )
            for r in rows
        ]
