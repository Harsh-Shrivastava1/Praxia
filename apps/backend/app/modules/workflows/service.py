"""Service layer & deterministic DAG execution engine for Praxia Flow."""

from __future__ import annotations

import asyncio
import ipaddress
import time
import uuid
from contextlib import suppress
from typing import Any
from urllib.parse import urlparse

import httpx
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.guardrails import SYSTEM_INJECTION_GUARD, extract_json_object, wrap_untrusted_text
from app.ai.prompts import build_document_summary_messages
from app.ai.providers.base import AIChatMessage
from app.ai.service import AIService
from app.core.config.settings import get_settings
from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    ServiceUnavailableError,
    ValidationFailedError,
)
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.integrations.email import get_email_provider
from app.integrations.storage import get_storage_provider
from app.modules.activity.service import ActivityService
from app.modules.agents.interfaces import AgentsInterface
from app.modules.analytics.interfaces import AnalyticsInterface
from app.modules.documents.interfaces import DocumentsInterface
from app.modules.notifications.service import NotificationService
from app.modules.organizations.models import Organization, OrganizationMember
from app.modules.reports.models import Report, ReportSection
from app.modules.usage.service import UsageService
from app.modules.users.repository import UserRepository
from app.modules.workflows.models import (
    Workflow,
    WorkflowEdge,
    WorkflowExecutionLog,
    WorkflowNode,
    WorkflowRun,
)
from app.modules.workflows.repository import WorkflowRepository
from app.modules.workflows.schemas import (
    WorkflowCreate,
    WorkflowExecuteRequest,
    WorkflowOut,
    WorkflowRunOut,
    WorkflowUpdate,
)
from app.modules.workflows.validator import validate_workflow_graph
from app.processing.datasets.profiler import AnalysisOperationRegistry, load_dataframe
from app.shared.enums import OrganizationRole
from app.workers.celery_app import is_redis_broker_available

WORKFLOW_TEMPLATES: list[dict[str, Any]] = [
    {
        "id": "tpl_contract_intake",
        "name": "Vendor Contract Intake & Approval",
        "description": (
            "Extract document clauses, run review agent, require Admin approval, "
            "and compile summary."
        ),
        "trigger_type": "document_uploaded",
        "nodes": [
            {
                "id": "n_trig",
                "category": "trigger",
                "kind": "document_uploaded",
                "label": "Document Uploaded",
                "description": "Triggers on new contract upload",
                "config": {},
                "input_mapping": "",
                "output_mapping": "document_id",
                "is_valid": True,
                "position": {"x": 80, "y": 140},
            },
            {
                "id": "n_extract",
                "category": "action",
                "kind": "process_document",
                "label": "Verify Document Chunks",
                "description": "Verify extracted chunks from Praxia Docs",
                "config": {},
                "input_mapping": "document_id",
                "output_mapping": "chunks",
                "is_valid": True,
                "position": {"x": 340, "y": 140},
            },
            {
                "id": "n_approve",
                "category": "logic",
                "kind": "approval",
                "label": "Compliance Approval",
                "description": "Requires Admin or Owner approval",
                "config": {},
                "input_mapping": "chunks",
                "output_mapping": "approved",
                "is_valid": True,
                "position": {"x": 600, "y": 140},
            },
        ],
        "edges": [
            {"id": "e1", "source": "n_trig", "target": "n_extract"},
            {"id": "e2", "source": "n_extract", "target": "n_approve"},
        ],
    },
    {
        "id": "tpl_data_digest",
        "name": "Dataset Quality & Insights Digest",
        "description": "Inspect dataset metrics deterministically and compile executive briefing.",
        "trigger_type": "manual",
        "nodes": [
            {
                "id": "n_trig",
                "category": "trigger",
                "kind": "manual_trigger",
                "label": "Manual Trigger",
                "description": "Start digest run",
                "config": {},
                "input_mapping": "",
                "output_mapping": "",
                "is_valid": True,
                "position": {"x": 80, "y": 140},
            },
            {
                "id": "n_data",
                "category": "action",
                "kind": "run_analysis",
                "label": "Audit Dataset Quality",
                "description": "Inspect dataset completeness and stats",
                "config": {},
                "input_mapping": "dataset_id",
                "output_mapping": "metrics",
                "is_valid": True,
                "position": {"x": 340, "y": 140},
            },
            {
                "id": "n_rep",
                "category": "action",
                "kind": "generate_report",
                "label": "Compile Summary Report",
                "description": "Prepare Praxia Insights output",
                "config": {},
                "input_mapping": "metrics",
                "output_mapping": "report",
                "is_valid": True,
                "position": {"x": 600, "y": 140},
            },
        ],
        "edges": [
            {"id": "e1", "source": "n_trig", "target": "n_data"},
            {"id": "e2", "source": "n_data", "target": "n_rep"},
        ],
    },
]


class WorkflowService:
    """Manages DAG workflow definitions, validation, and deterministic execution."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = WorkflowRepository(db)
        self.users = UserRepository(db)
        self.activity = ActivityService(db)
        self.notifications = NotificationService(db)
        self.usage = UsageService(db)
        self.docs_if = DocumentsInterface(db)
        self.analytics_if = AnalyticsInterface(db)
        self.agents_if = AgentsInterface(db)
        self.ai = AIService(db)

    async def _serialize_workflow(self, wf: Workflow) -> WorkflowOut:
        owner = await self.users.get_by_id(wf.created_by)
        return WorkflowOut(
            id=wf.id,
            organization_id=wf.organization_id,
            project_id=wf.project_id,
            name=wf.name,
            description=wf.description,
            trigger_type=wf.trigger_type,
            trigger_config=dict(wf.trigger_config_json or {}),
            status=wf.status,
            version=wf.version,
            owner_name=owner.full_name if owner else "Workspace Member",
            execution_count=wf.execution_count,
            last_execution_at=wf.last_execution_at,
            nodes=[
                {
                    "id": n.node_key,
                    "category": n.category,
                    "kind": n.kind,
                    "label": n.label,
                    "description": n.description,
                    "config": dict(n.config_json or {}),
                    "input_mapping": n.input_mapping,
                    "output_mapping": n.output_mapping,
                    "retry_policy": dict(n.retry_policy_json or {}),
                    "is_valid": n.is_valid,
                    "position": {"x": n.position_x, "y": n.position_y},
                }
                for n in wf.nodes
            ],
            edges=[
                {
                    "id": e.edge_key,
                    "source": e.source_node_key,
                    "target": e.target_node_key,
                    "label": e.label,
                }
                for e in wf.edges
            ],
        )

    def _serialize_run(self, run: WorkflowRun, wf: Workflow) -> WorkflowRunOut:
        return WorkflowRunOut(
            id=run.id,
            workflow_id=run.workflow_id,
            workflow_name=wf.name,
            status=run.status,
            triggered_by_type=run.triggered_by_type,
            started_at=run.started_at,
            duration_ms=run.duration_ms,
            logs=[
                {
                    "node_id": log.node_key,
                    "node_label": log.node_label,
                    "attempt_number": log.attempt_number,
                    "status": log.status,
                    "duration_ms": log.duration_ms,
                    "message": log.message,
                    "timestamp": log.started_at.isoformat(),
                }
                for log in run.logs
            ],
            context_state=dict(run.context_state_json or {}),
            error=run.error_message,
        )

    def list_templates(self) -> list[dict[str, Any]]:
        return WORKFLOW_TEMPLATES

    async def list_workflows(
        self, ctx: WorkspaceContext, *, project_id: uuid.UUID | None = None
    ) -> list[WorkflowOut]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        items = await self.repo.list_workflows(
            organization_id=ctx.organization_id, project_id=project_id
        )
        visible: list[WorkflowOut] = []
        for wf in items:
            if wf.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, wf.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(await self._serialize_workflow(wf))
        return visible

    async def _replace_graph(
        self,
        wf: Workflow,
        nodes_payload: list[Any],
        edges_payload: list[Any],
    ) -> None:
        await self.db.execute(
            delete(WorkflowEdge).where(
                WorkflowEdge.workflow_id == wf.id,
                WorkflowEdge.organization_id == wf.organization_id,
            )
        )
        await self.db.execute(
            delete(WorkflowNode).where(
                WorkflowNode.workflow_id == wf.id,
                WorkflowNode.organization_id == wf.organization_id,
            )
        )
        for n in nodes_payload:
            pos = getattr(n, "position", None) or n.get("position", {"x": 100, "y": 100})
            node_id = getattr(n, "id", None) or n["id"]
            self.db.add(
                WorkflowNode(
                    organization_id=wf.organization_id,
                    workflow_id=wf.id,
                    node_key=str(node_id),
                    category=str(getattr(n, "category", None) or n["category"]),
                    kind=str(getattr(n, "kind", None) or n["kind"]),
                    label=str(getattr(n, "label", None) or n["label"]),
                    description=str(
                        getattr(n, "description", "")
                        if hasattr(n, "description")
                        else n.get("description", "")
                    ),
                    config_json=dict(
                        getattr(n, "config", {}) if hasattr(n, "config") else n.get("config", {})
                    ),
                    input_mapping=str(
                        getattr(n, "input_mapping", "")
                        if hasattr(n, "input_mapping")
                        else n.get("input_mapping", "")
                    ),
                    output_mapping=str(
                        getattr(n, "output_mapping", "")
                        if hasattr(n, "output_mapping")
                        else n.get("output_mapping", "")
                    ),
                    retry_policy_json=dict(
                        getattr(n, "retry_policy", {})
                        if hasattr(n, "retry_policy")
                        else n.get("retry_policy", {})
                    ),
                    is_valid=bool(
                        getattr(n, "is_valid", True)
                        if hasattr(n, "is_valid")
                        else n.get("is_valid", True)
                    ),
                    position_x=int(pos.get("x", 0)),
                    position_y=int(pos.get("y", 0)),
                )
            )
        for e in edges_payload:
            self.db.add(
                WorkflowEdge(
                    organization_id=wf.organization_id,
                    workflow_id=wf.id,
                    edge_key=str(getattr(e, "id", None) or e["id"]),
                    source_node_key=str(getattr(e, "source", None) or e["source"]),
                    target_node_key=str(getattr(e, "target", None) or e["target"]),
                    label=getattr(e, "label", None) if hasattr(e, "label") else e.get("label"),
                    condition_expr_json=dict(
                        getattr(e, "condition_expr", {})
                        if hasattr(e, "condition_expr")
                        else e.get("condition_expr", {})
                    ),
                )
            )
        await self.db.flush()

    async def create_workflow(self, ctx: WorkspaceContext, payload: WorkflowCreate) -> WorkflowOut:
        if payload.project_id is not None:
            await verify_project_access(self.db, ctx, payload.project_id, require_write=True)

        wf = Workflow(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            trigger_type=payload.trigger_type,
            trigger_config_json=payload.trigger_config,
            status=payload.status,
            created_by=ctx.user_id,
        )
        self.db.add(wf)
        await self.db.flush()
        if payload.nodes or payload.edges:
            await self._replace_graph(wf, payload.nodes, payload.edges)

        reloaded = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=wf.id
        )
        assert reloaded is not None
        return await self._serialize_workflow(reloaded)

    async def get_workflow(self, ctx: WorkspaceContext, workflow_id: uuid.UUID) -> WorkflowOut:
        wf = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=workflow_id
        )
        if wf is None:
            raise NotFoundError("Workflow not found")
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id)
        return await self._serialize_workflow(wf)

    async def update_workflow(
        self, ctx: WorkspaceContext, workflow_id: uuid.UUID, payload: WorkflowUpdate
    ) -> WorkflowOut:
        wf = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=workflow_id
        )
        if wf is None:
            raise NotFoundError("Workflow not found")
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id, require_write=True)

        if payload.name is not None:
            wf.name = payload.name.strip()
        if payload.description is not None:
            wf.description = payload.description.strip()
        if payload.trigger_type is not None:
            wf.trigger_type = payload.trigger_type
        if payload.trigger_config is not None:
            wf.trigger_config_json = payload.trigger_config
        if payload.status is not None:
            wf.status = payload.status

        if payload.nodes is not None or payload.edges is not None:
            nodes_data = (
                payload.nodes
                if payload.nodes is not None
                else [
                    {
                        "id": n.node_key,
                        "category": n.category,
                        "kind": n.kind,
                        "label": n.label,
                        "description": n.description,
                        "config": dict(n.config_json or {}),
                        "input_mapping": n.input_mapping,
                        "output_mapping": n.output_mapping,
                        "retry_policy": dict(n.retry_policy_json or {}),
                        "is_valid": n.is_valid,
                        "position": {"x": n.position_x, "y": n.position_y},
                    }
                    for n in wf.nodes
                ]
            )
            edges_data = (
                payload.edges
                if payload.edges is not None
                else [
                    {
                        "id": e.edge_key,
                        "source": e.source_node_key,
                        "target": e.target_node_key,
                        "label": e.label,
                        "condition_expr": dict(e.condition_expr_json or {}),
                    }
                    for e in wf.edges
                ]
            )
            await self._replace_graph(wf, nodes_data, edges_data)
            wf.version += 1

        await self.db.flush()
        reloaded = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=wf.id
        )
        assert reloaded is not None
        return await self._serialize_workflow(reloaded)

    async def duplicate_workflow(
        self, ctx: WorkspaceContext, workflow_id: uuid.UUID
    ) -> WorkflowOut:
        src = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=workflow_id
        )
        if src is None:
            raise NotFoundError("Workflow not found")
        if src.project_id is not None:
            await verify_project_access(self.db, ctx, src.project_id, require_write=True)

        copy_wf = Workflow(
            organization_id=ctx.organization_id,
            project_id=src.project_id,
            name=f"{src.name} (Copy)",
            description=src.description,
            trigger_type=src.trigger_type,
            trigger_config_json=dict(src.trigger_config_json or {}),
            status="draft",
            created_by=ctx.user_id,
        )
        self.db.add(copy_wf)
        await self.db.flush()

        nodes_copy = [
            {
                "id": n.node_key,
                "category": n.category,
                "kind": n.kind,
                "label": n.label,
                "description": n.description,
                "config": dict(n.config_json or {}),
                "input_mapping": n.input_mapping,
                "output_mapping": n.output_mapping,
                "is_valid": n.is_valid,
                "position": {"x": n.position_x, "y": n.position_y},
            }
            for n in src.nodes
        ]
        edges_copy = [
            {
                "id": e.edge_key,
                "source": e.source_node_key,
                "target": e.target_node_key,
                "label": e.label,
                "condition_expr": dict(e.condition_expr_json or {}),
            }
            for e in src.edges
        ]
        await self._replace_graph(copy_wf, nodes_copy, edges_copy)
        reloaded = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=copy_wf.id
        )
        assert reloaded is not None
        return await self._serialize_workflow(reloaded)

    async def delete_workflow(self, ctx: WorkspaceContext, workflow_id: uuid.UUID) -> None:
        wf = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=workflow_id
        )
        if wf is None:
            raise NotFoundError("Workflow not found")
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id, require_write=True)
        wf.deleted_at = utc_now()
        await self.db.flush()

    async def validate_workflow(
        self, ctx: WorkspaceContext, workflow_id: uuid.UUID
    ) -> dict[str, Any]:
        wf = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=workflow_id
        )
        if wf is None:
            raise NotFoundError("Workflow not found")
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id)

        valid, issues, order = validate_workflow_graph(wf, list(wf.nodes), list(wf.edges))
        return {
            "workflow_id": str(wf.id),
            "is_valid": valid,
            "execution_order": order,
            "issues": [
                {"code": i.code, "message": i.message, "node_key": i.node_key} for i in issues
            ],
        }

    async def execute_workflow(
        self,
        ctx: WorkspaceContext,
        workflow_id: uuid.UUID,
        payload: WorkflowExecuteRequest,
    ) -> WorkflowRunOut:
        wf = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=workflow_id
        )
        if wf is None:
            raise NotFoundError("Workflow not found")
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id)

        if payload.idempotency_key:
            existing = await self.repo.get_run_by_idempotency(
                organization_id=ctx.organization_id,
                workflow_id=wf.id,
                idempotency_key=payload.idempotency_key,
            )
            if existing is not None:
                return self._serialize_run(existing, wf)

        valid, issues, topo_order = validate_workflow_graph(wf, list(wf.nodes), list(wf.edges))
        if not valid:
            raise ValidationFailedError(
                "Workflow validation failed prior to execution",
                details=[
                    {"code": i.code, "message": i.message, "node_key": i.node_key} for i in issues
                ],
            )

        dispatch_async = False
        if payload.async_mode:
            if is_redis_broker_available():
                dispatch_async = True
            elif not get_settings().celery_eager_fallback:
                raise ServiceUnavailableError(
                    "Background Celery worker / Redis broker is unreachable for async workflow.",
                    code="BACKGROUND_WORKER_UNAVAILABLE",
                )

        run = WorkflowRun(
            organization_id=ctx.organization_id,
            project_id=wf.project_id,
            workflow_id=wf.id,
            workflow_version=wf.version,
            triggered_by_type=wf.trigger_type,
            triggered_by_user_id=ctx.user_id,
            idempotency_key=payload.idempotency_key,
            status="queued",
            trigger_payload_json=payload.trigger_payload,
            context_state_json=dict(payload.trigger_payload),
        )
        self.db.add(run)
        await self.db.flush()

        if dispatch_async:
            from app.workers.tasks.workflow_tasks import execute_workflow_run_task

            execute_workflow_run_task.delay(str(run.id), str(ctx.organization_id))
            reloaded = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run.id)
            assert reloaded is not None
            return self._serialize_run(reloaded[0], reloaded[1])

        await self._execute_dag_steps(
            ctx=ctx,
            wf=wf,
            run=run,
            topo_order=topo_order,
            attempt_number=1,
            approved=False,
        )
        reloaded = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run.id)
        assert reloaded is not None
        return self._serialize_run(reloaded[0], reloaded[1])

    async def execute_run_by_id(
        self, *, run_id: uuid.UUID, organization_id: uuid.UUID
    ) -> WorkflowRun:
        found = await self.repo.get_run(organization_id=organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Workflow run not found")
        run, wf = found
        if run.status in {"succeeded", "cancelled"}:
            return run
        user = (
            await self.users.get_by_id(run.triggered_by_user_id)
            if run.triggered_by_user_id
            else None
        )
        org = (
            await self.db.execute(select(Organization).where(Organization.id == organization_id))
        ).scalar_one_or_none()
        if user is None or org is None:
            run.status = "failed"
            run.error_message = "Triggering user or organization no longer exists"
            await self.db.flush()
            return run
        member = (
            await self.db.execute(
                select(OrganizationMember).where(
                    OrganizationMember.organization_id == organization_id,
                    OrganizationMember.user_id == user.id,
                )
            )
        ).scalar_one_or_none()
        if member is None:
            run.status = "failed"
            run.error_message = "Triggering user is no longer an active organization member"
            await self.db.flush()
            return run

        ctx = WorkspaceContext(
            user=user,
            organization=org,
            member=member,
            role=OrganizationRole(member.role),
        )
        valid, issues, topo_order = validate_workflow_graph(wf, list(wf.nodes), list(wf.edges))
        if not valid:
            run.status = "failed"
            run.error_message = "; ".join(i.message for i in issues)
            await self.db.flush()
            return run
        await self._execute_dag_steps(
            ctx=ctx,
            wf=wf,
            run=run,
            topo_order=topo_order,
            attempt_number=1,
            approved=False,
        )
        return run

    async def _execute_dag_steps(
        self,
        *,
        ctx: WorkspaceContext,
        wf: Workflow,
        run: WorkflowRun,
        topo_order: list[str],
        attempt_number: int,
        approved: bool,
        start_from_key: str | None = None,
    ) -> None:
        node_map = {n.node_key: n for n in wf.nodes}
        incoming_edges: dict[str, list[WorkflowEdge]] = {}
        for edge in wf.edges:
            incoming_edges.setdefault(edge.target_node_key, []).append(edge)
        run.status = "running"
        if run.started_at is None:
            run.started_at = utc_now()
        started = time.perf_counter()
        state: dict[str, Any] = dict(run.context_state_json or {})
        branch_decisions: dict[str, bool] = {}
        skipped_nodes: set[str] = set()
        skipping = start_from_key is not None

        for node_key in topo_order:
            if skipping:
                if node_key == start_from_key:
                    skipping = False
                else:
                    continue

            node = node_map[node_key]
            in_edges = incoming_edges.get(node_key, [])
            if in_edges:
                any_active_edge = False
                for edge in in_edges:
                    if edge.source_node_key in skipped_nodes:
                        continue
                    cond_val = dict(edge.condition_expr_json or {}).get("when")
                    lbl = (edge.label or "").strip().lower()
                    expected_branch: bool | None = None
                    if isinstance(cond_val, bool):
                        expected_branch = cond_val
                    elif lbl in {"true", "yes", "pass", "passed"}:
                        expected_branch = True
                    elif lbl in {"false", "no", "fail", "failed"}:
                        expected_branch = False
                    if (
                        expected_branch is not None
                        and edge.source_node_key in branch_decisions
                        and branch_decisions[edge.source_node_key] != expected_branch
                    ):
                        continue
                    any_active_edge = True
                    break
                if not any_active_edge:
                    skipped_nodes.add(node_key)
                    self.db.add(
                        WorkflowExecutionLog(
                            organization_id=ctx.organization_id,
                            workflow_run_id=run.id,
                            node_key=node.node_key,
                            node_label=node.label,
                            attempt_number=attempt_number,
                            status="skipped",
                            input_snapshot_json={},
                            message="Skipped due to conditional branch routing",
                            duration_ms=0,
                            completed_at=utc_now(),
                        )
                    )
                    continue

            cfg = dict(node.config_json or {})
            step_started = time.perf_counter()

            # Pause on human-in-the-loop approval nodes unless already approved
            if node.kind == "approval" and not approved:
                log = WorkflowExecutionLog(
                    organization_id=ctx.organization_id,
                    workflow_run_id=run.id,
                    node_key=node.node_key,
                    node_label=node.label,
                    attempt_number=attempt_number,
                    status="waiting_approval",
                    input_snapshot_json=dict(state),
                    message="Paused pending human approval",
                    duration_ms=int((time.perf_counter() - step_started) * 1000),
                    completed_at=utc_now(),
                )
                self.db.add(log)
                run.status = "waiting_approval"
                state["_paused_at_node"] = node.node_key
                run.context_state_json = state
                await self.notifications.notify(
                    organization_id=ctx.organization_id,
                    user_id=ctx.user_id,
                    category="workflows",
                    title=f"Approval needed: {wf.name}",
                    body=f"Step '{node.label}' is waiting for manual approval.",
                    action_route="/flow",
                )
                await self.db.flush()
                return

            try:
                output, msg = await self._run_single_node(
                    ctx=ctx, wf=wf, run=run, node=node, cfg=cfg, state=state
                )
                if node.kind in {"condition", "branch"} and "condition_passed" in output:
                    branch_decisions[node.node_key] = bool(output["condition_passed"])
                if output:
                    state[node.output_mapping or node.node_key] = output
                self.db.add(
                    WorkflowExecutionLog(
                        organization_id=ctx.organization_id,
                        workflow_run_id=run.id,
                        node_key=node.node_key,
                        node_label=node.label,
                        attempt_number=attempt_number,
                        status="succeeded",
                        input_snapshot_json=cfg,
                        output_snapshot_json=output,
                        message=msg,
                        duration_ms=int((time.perf_counter() - step_started) * 1000),
                        completed_at=utc_now(),
                    )
                )
            except Exception as exc:
                self.db.add(
                    WorkflowExecutionLog(
                        organization_id=ctx.organization_id,
                        workflow_run_id=run.id,
                        node_key=node.node_key,
                        node_label=node.label,
                        attempt_number=attempt_number,
                        status="failed",
                        input_snapshot_json=cfg,
                        message=str(exc),
                        error_code=getattr(exc, "code", type(exc).__name__),
                        duration_ms=int((time.perf_counter() - step_started) * 1000),
                        completed_at=utc_now(),
                    )
                )
                run.status = "failed"
                run.error_message = str(exc)
                run.context_state_json = {**state, "_failed_at_node": node.node_key}
                run.duration_ms = int((time.perf_counter() - started) * 1000)
                run.completed_at = utc_now()
                await self.notifications.notify(
                    organization_id=ctx.organization_id,
                    user_id=ctx.user_id,
                    category="workflows",
                    title=f"Workflow failed: {wf.name}",
                    body=f"Step '{node.label}' failed: {exc}",
                    action_route="/flow",
                )
                await self.activity.record_activity(
                    organization_id=ctx.organization_id,
                    project_id=wf.project_id,
                    actor_user_id=ctx.user_id,
                    actor_name=ctx.user.full_name,
                    action="workflow.failed",
                    resource=wf.name,
                    resource_type="workflow_run",
                    resource_id=run.id,
                    module="flow",
                    status="failed",
                )
                await self.db.flush()
                return

        run.status = "succeeded"
        run.error_message = None
        run.context_state_json = state
        run.duration_ms = int((time.perf_counter() - started) * 1000)
        run.completed_at = utc_now()
        wf.execution_count += 1
        wf.last_execution_at = run.completed_at

        await self.usage.record(
            organization_id=ctx.organization_id,
            project_id=wf.project_id,
            user_id=ctx.user_id,
            module="flow",
            usage_type="workflow_compute",
            request_type="workflow_run",
            total_units=len(topo_order),
            duration_ms=run.duration_ms,
            reference_id=run.id,
        )
        await self.notifications.notify(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            category="workflows",
            title=f"Workflow completed: {wf.name}",
            body=f"Executed {len(topo_order)} step(s) successfully.",
            action_route="/flow",
        )
        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=wf.project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="workflow.executed",
            resource=wf.name,
            resource_type="workflow_run",
            resource_id=run.id,
            module="flow",
        )
        await self.db.flush()

    async def _run_single_node(
        self,
        *,
        ctx: WorkspaceContext,
        wf: Workflow,
        run: WorkflowRun,
        node: WorkflowNode,
        cfg: dict[str, Any],
        state: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        if cfg.get("simulate_failure") is True and state.get("clear_simulated_failure") is not True:
            raise RuntimeError("Simulated node failure triggered by test configuration")

        if node.category == "trigger":
            return dict(run.trigger_payload_json or {}), f"Trigger '{node.label}' fired"

        if node.kind == "process_document":
            doc_id_raw = cfg.get("document_id") or state.get("document_id")
            if doc_id_raw:
                doc = await self.docs_if.get_authorized_document(ctx, uuid.UUID(str(doc_id_raw)))
                chunks = await self.docs_if.repo.get_chunks(
                    organization_id=ctx.organization_id, document_id=doc.id
                )
                return {
                    "document_id": str(doc.id),
                    "filename": doc.original_filename,
                    "status": doc.processing_status,
                    "chunk_count": len(chunks),
                    "excerpt": "\n\n".join(c.content for c in chunks[:5])[:3000],
                }, (
                    f"Processed document '{doc.title}' ({doc.page_count} page(s), "
                    f"{len(chunks)} chunks)"
                )
            return {"status": "no_document_id_supplied"}, "No document_id supplied; step passed"

        if node.kind == "summarize_document":
            doc_id_raw = cfg.get("document_id") or state.get("document_id")
            if not doc_id_raw:
                raise ValidationFailedError(
                    "summarize_document node requires document_id in node config or workflow state"
                )
            doc = await self.docs_if.get_authorized_document(ctx, uuid.UUID(str(doc_id_raw)))
            chunks = await self.docs_if.repo.get_chunks(
                organization_id=ctx.organization_id, document_id=doc.id
            )
            if not chunks:
                raise ValidationFailedError(
                    f"Document '{doc.original_filename}' has no extracted text chunks to summarize"
                )
            excerpt = "\n\n".join(c.content for c in chunks[:10])
            ai_resp = await self.ai.complete(
                messages=build_document_summary_messages(
                    filename=doc.original_filename, excerpt=excerpt
                ),
                organization_id=ctx.organization_id,
                user_id=ctx.user_id,
                project_id=wf.project_id,
                module="flow",
                request_type="workflow_summarize_document",
                model=str(cfg.get("model") or "") or None,
                json_mode=True,
                reference_id=run.id,
            )
            try:
                parsed = extract_json_object(ai_resp.content)
            except ValueError:
                parsed = {"summary": ai_resp.content, "key_points": [], "entities": []}
            return {
                "document_id": str(doc.id),
                "summary": parsed.get("summary", ai_resp.content),
                "key_points": parsed.get("key_points", []),
                "provider": ai_resp.provider,
                "model": ai_resp.model,
            }, f"Summarized document '{doc.title}' via {ai_resp.provider}"

        if node.kind == "extract_information":
            raw_text = str(cfg.get("text") or state.get("text") or "")
            doc_id_raw = cfg.get("document_id") or state.get("document_id")
            if not raw_text and doc_id_raw:
                doc = await self.docs_if.get_authorized_document(ctx, uuid.UUID(str(doc_id_raw)))
                chunks = await self.docs_if.repo.get_chunks(
                    organization_id=ctx.organization_id, document_id=doc.id
                )
                raw_text = "\n\n".join(c.content for c in chunks[:8])
            if not raw_text.strip():
                raise ValidationFailedError(
                    "extract_information node requires text or document_id with extracted content"
                )
            instructions = str(
                cfg.get("instructions")
                or "Extract key entities, dates, metrics, and actions as JSON."
            )
            ai_resp = await self.ai.complete(
                messages=[
                    AIChatMessage(
                        role="system",
                        content=f"{SYSTEM_INJECTION_GUARD}\nReturn valid JSON only.",
                    ),
                    AIChatMessage(
                        role="user",
                        content=(
                            f"Task: {instructions}\n"
                            f"{wrap_untrusted_text('workflow_input', raw_text)}"
                        ),
                    ),
                ],
                organization_id=ctx.organization_id,
                user_id=ctx.user_id,
                project_id=wf.project_id,
                module="flow",
                request_type="workflow_extract_information",
                model=str(cfg.get("model") or "") or None,
                json_mode=True,
                reference_id=run.id,
            )
            try:
                extracted = extract_json_object(ai_resp.content)
            except ValueError:
                extracted = {"raw_output": ai_resp.content}
            return {
                "extracted": extracted,
                "provider": ai_resp.provider,
                "model": ai_resp.model,
            }, f"Extracted structured fields via {ai_resp.provider}"

        if node.kind == "classify_content":
            raw_text = str(cfg.get("text") or state.get("text") or state.get("summary") or "")
            if not raw_text.strip():
                raw_text = str({k: v for k, v in state.items() if not k.startswith("_")})[:4000]
            categories = cfg.get("categories") or [
                "general",
                "action_required",
                "risk",
                "informational",
            ]
            ai_resp = await self.ai.complete(
                messages=[
                    AIChatMessage(
                        role="system",
                        content=(
                            f"{SYSTEM_INJECTION_GUARD}\n"
                            "Classify the content into one of the provided categories. "
                            'Return valid JSON only: {"category": string, '
                            '"confidence": string, "rationale": string}.'
                        ),
                    ),
                    AIChatMessage(
                        role="user",
                        content=(
                            f"Categories: {categories}\n"
                            f"{wrap_untrusted_text('classify_input', raw_text)}"
                        ),
                    ),
                ],
                organization_id=ctx.organization_id,
                user_id=ctx.user_id,
                project_id=wf.project_id,
                module="flow",
                request_type="workflow_classify_content",
                model=str(cfg.get("model") or "") or None,
                json_mode=True,
                reference_id=run.id,
            )
            try:
                classified = extract_json_object(ai_resp.content)
            except ValueError:
                classified = {"category": "unclassified", "rationale": ai_resp.content}
            return {
                "classification": classified,
                "provider": ai_resp.provider,
                "model": ai_resp.model,
            }, f"Classified content via {ai_resp.provider}"

        if node.kind == "generate_text":
            prompt_text = str(
                cfg.get("prompt")
                or state.get("prompt")
                or f"Summarize workflow '{wf.name}' progress."
            )
            safe_state = {k: v for k, v in state.items() if not k.startswith("_")}
            ai_resp = await self.ai.complete(
                messages=[
                    AIChatMessage(
                        role="system",
                        content=(
                            f"{SYSTEM_INJECTION_GUARD}\n"
                            "Generate clear, accurate output from provided context."
                        ),
                    ),
                    AIChatMessage(
                        role="user",
                        content=(
                            f"Instruction: {prompt_text}\n"
                            f"{wrap_untrusted_text('workflow_state', str(safe_state))}"
                        ),
                    ),
                ],
                organization_id=ctx.organization_id,
                user_id=ctx.user_id,
                project_id=wf.project_id,
                module="flow",
                request_type="workflow_generate_text",
                model=str(cfg.get("model") or "") or None,
                reference_id=run.id,
            )
            return {
                "text": ai_resp.content,
                "provider": ai_resp.provider,
                "model": ai_resp.model,
            }, f"Generated text via {ai_resp.provider}"

        if node.kind == "run_analysis":
            ds_id_raw = cfg.get("dataset_id") or state.get("dataset_id")
            if ds_id_raw:
                ds = await self.analytics_if.get_authorized_dataset(ctx, uuid.UUID(str(ds_id_raw)))
                raw_bytes = await get_storage_provider().download(ds.storage_path)
                df = load_dataframe(raw_bytes, ds.file_format)
                operation = str(cfg.get("operation") or "")
                if operation:
                    plan: dict[str, Any] = {
                        "operation": operation,
                        "columns": cfg.get("columns") or [],
                        "group_by": cfg.get("group_by"),
                        "metric": cfg.get("metric"),
                    }
                else:
                    question = str(cfg.get("question") or state.get("question") or "describe")
                    plan = AnalysisOperationRegistry.infer_plan_from_question(df, question)
                metrics, calc_summary, _ = AnalysisOperationRegistry.execute_plan(df, plan)
                return {
                    "dataset_id": str(ds.id),
                    "row_count": ds.row_count,
                    "operation": plan.get("operation"),
                    "metrics": metrics,
                    "summary": calc_summary,
                }, f"Analyzed dataset '{ds.name}': {calc_summary}"
            return {"status": "no_dataset_id_supplied"}, "No dataset_id supplied; step passed"

        if node.kind == "execute_agent":
            agent_id_raw = cfg.get("agent_id") or state.get("agent_id")
            if not agent_id_raw:
                raise ValidationFailedError(
                    "execute_agent node requires agent_id in node config or trigger payload"
                )
            task_text = str(cfg.get("task") or state.get("task") or f"Execute step for {wf.name}")
            agent_run = await self.agents_if.execute_for_workflow(
                ctx,
                agent_id=uuid.UUID(str(agent_id_raw)),
                task=task_text,
                workflow_run_id=run.id,
                approved=True,
            )
            return {
                "agent_run_id": str(agent_run.id),
                "output": agent_run.output,
            }, f"Agent '{agent_run.agent_name}' executed ({agent_run.status})"

        if node.kind == "send_email":
            recipient = str(cfg.get("to") or ctx.user.email)
            delivery = await get_email_provider().send_email(
                to_email=recipient,
                subject=str(cfg.get("subject") or f"Praxia Workflow Update: {wf.name}"),
                body_text=str(cfg.get("body") or "Workflow completed."),
            )
            return {"email_sent": delivery.sent, "status": delivery.status}, delivery.detail

        if node.kind == "http_request":
            url = str(cfg.get("url") or "").strip()
            parsed_url = urlparse(url)
            if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
                raise ValidationFailedError("http_request requires a valid http:// or https:// URL")
            host = (parsed_url.hostname or "").lower()
            if host in {"localhost", "127.0.0.1", "::1"}:
                raise ValidationFailedError("http_request blocks loopback/internal host targets")
            with suppress(ValueError):
                ip_obj = ipaddress.ip_address(host)
                if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local:
                    raise ValidationFailedError("http_request blocks private IP targets")
            method = str(cfg.get("method") or "GET").upper()
            if method not in {"GET", "POST"}:
                raise ValidationFailedError(f"Unsupported HTTP method '{method}' in workflow node")
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.request(method, url)
            if resp.status_code >= 400:
                raise ValidationFailedError(f"HTTP request failed with status {resp.status_code}")
            return {"status_code": resp.status_code, "body_preview": resp.text[:1000]}, (
                f"HTTP {method} returned {resp.status_code}"
            )

        if node.kind == "delay":
            seconds = min(2.0, max(0.0, float(cfg.get("seconds", 0.05))))
            await asyncio.sleep(seconds)
            return {"delayed_seconds": seconds}, f"Delayed {seconds}s"

        if node.kind in {"condition", "branch"}:
            key = str(cfg.get("field", ""))
            expected = cfg.get("equals")
            passed = (state.get(key) == expected) if key else True
            return {"condition_passed": passed}, f"Condition evaluated to {passed}"

        if node.kind == "generate_report":
            report_title = str(cfg.get("title") or f"{wf.name} — Workflow Report")
            summary_lines = [
                f"{k}: {str(v)[:600]}"
                for k, v in state.items()
                if not k.startswith("_")
            ]
            content_body = (
                "\n".join(summary_lines) or "Workflow run completed with no extra outputs."
            )
            rep = Report(
                organization_id=ctx.organization_id,
                project_id=wf.project_id,
                title=report_title[:200],
                report_type="operational",
                source_module="workflows",
                source_references_json=[{"module": "workflows", "resource_id": str(wf.id)}],
                references_json=[f"[Workflow] {wf.name} (Run {run.id})"],
                status="ready",
                created_by=ctx.user_id,
            )
            self.db.add(rep)
            await self.db.flush()
            self.db.add(
                ReportSection(
                    organization_id=ctx.organization_id,
                    report_id=rep.id,
                    order_index=0,
                    kind="executive_summary",
                    title="Workflow Output Summary",
                    content=content_body,
                )
            )
            await self.db.flush()
            return {
                "report_id": str(rep.id),
                "compiled_keys": [k for k in state.keys() if not k.startswith("_")],
            }, f"Created report '{rep.title}'"

        if node.kind == "approval":
            return {"approved": True}, "Approval granted"

        return {"status": "ok"}, f"Executed {node.kind}"

    async def list_runs(
        self, ctx: WorkspaceContext, *, workflow_id: uuid.UUID | None = None
    ) -> list[WorkflowRunOut]:
        if workflow_id is not None:
            await self.get_workflow(ctx, workflow_id)
        rows = await self.repo.list_runs(
            organization_id=ctx.organization_id, workflow_id=workflow_id
        )
        visible: list[WorkflowRunOut] = []
        for run, wf in rows:
            if wf.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, wf.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(self._serialize_run(run, wf))
        return visible

    async def get_run(self, ctx: WorkspaceContext, run_id: uuid.UUID) -> WorkflowRunOut:
        found = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Workflow run not found")
        run, wf = found
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id)
        return self._serialize_run(run, wf)

    async def cancel_run(self, ctx: WorkspaceContext, run_id: uuid.UUID) -> WorkflowRunOut:
        found = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Workflow run not found")
        run, wf = found
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id)
        if run.status in {"succeeded", "failed", "cancelled"}:
            raise ConflictError(f"Cannot cancel run in '{run.status}' state")
        run.status = "cancelled"
        run.completed_at = utc_now()
        await self.db.flush()
        return self._serialize_run(run, wf)

    async def retry_run(self, ctx: WorkspaceContext, run_id: uuid.UUID) -> WorkflowRunOut:
        found = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Workflow run not found")
        run, _ = found
        wf = await self.repo.get_workflow(
            organization_id=ctx.organization_id, workflow_id=run.workflow_id
        )
        if wf is None:
            raise NotFoundError("Workflow definition not found")
        if wf.project_id is not None:
            await verify_project_access(self.db, ctx, wf.project_id)
        if run.status not in {"failed", "waiting_approval", "cancelled"}:
            raise ConflictError("Only failed, cancelled, or approval-paused runs can be retried")

        valid, issues, topo_order = validate_workflow_graph(wf, list(wf.nodes), list(wf.edges))
        if not valid:
            raise ValidationFailedError(
                "Workflow graph is invalid", details=[i.message for i in issues]
            )

        was_waiting_approval = run.status == "waiting_approval"
        state = dict(run.context_state_json or {})
        state["clear_simulated_failure"] = True
        run.context_state_json = state
        start_node = state.get("_paused_at_node") or state.get("_failed_at_node")
        next_attempt = max((log.attempt_number for log in run.logs), default=1) + 1
        await self._execute_dag_steps(
            ctx=ctx,
            wf=wf,
            run=run,
            topo_order=topo_order,
            attempt_number=next_attempt,
            approved=was_waiting_approval,
            start_from_key=str(start_node) if start_node else None,
        )
        reloaded = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run.id)
        assert reloaded is not None
        return self._serialize_run(reloaded[0], reloaded[1])
