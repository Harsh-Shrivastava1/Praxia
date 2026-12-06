"""Service layer for Praxia Agents CRUD, versioning, LangGraph runs, approval, and evaluation."""

from __future__ import annotations

import time
import uuid
from contextlib import suppress
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.orchestration.agent_graph import execute_langgraph_agent
from app.ai.orchestration.tool_registry import SUPPORTED_AGENT_TOOLS
from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    ValidationFailedError,
)
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.modules.activity.service import ActivityService
from app.modules.agents.models import (
    Agent,
    AgentEvaluation,
    AgentRun,
    AgentRunStep,
    AgentTool,
    AgentVersion,
)
from app.modules.agents.repository import AgentRepository
from app.modules.agents.schemas import (
    AgentCreate,
    AgentExecuteRequest,
    AgentFeedbackRequest,
    AgentOut,
    AgentRunOut,
    AgentUpdate,
    AgentVersionCreate,
)
from app.modules.analytics.interfaces import AnalyticsInterface
from app.modules.documents.interfaces import DocumentsInterface
from app.modules.notifications.service import NotificationService


class AgentService:
    """Manages versioned AI agents, permissions, LangGraph executions, and evaluations."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = AgentRepository(db)
        self.docs_if = DocumentsInterface(db)
        self.analytics_if = AnalyticsInterface(db)
        self.activity = ActivityService(db)
        self.notifications = NotificationService(db)

    def _active_version(self, agent: Agent) -> AgentVersion | None:
        if agent.active_version_id:
            for v in agent.versions:
                if v.id == agent.active_version_id:
                    return v
        return agent.versions[0] if agent.versions else None

    def _serialize_agent(self, agent: Agent) -> AgentOut:
        ver = self._active_version(agent)
        kn = dict(ver.knowledge_sources_json or {}) if ver else {}
        success_rate = (
            round((agent.success_count / agent.execution_count) * 100.0, 1)
            if agent.execution_count > 0
            else 100.0
        )
        return AgentOut(
            id=agent.id,
            organization_id=agent.organization_id,
            project_id=agent.project_id,
            name=agent.name,
            description=agent.description,
            category=agent.category,
            icon_name=agent.icon_name,
            role_title=agent.role_title,
            objectives=ver.objectives if ver else "",
            system_instructions=ver.system_instructions if ver else "",
            response_behavior=ver.response_behavior if ver else "",
            provider=ver.provider if ver else "groq",
            model=ver.model_identifier if ver else "",
            temperature=ver.temperature if ver else 0.2,
            max_tokens=ver.max_tokens if ver else 2048,
            attached_document_ids=[str(x) for x in kn.get("attached_document_ids", [])],
            attached_dataset_ids=[str(x) for x in kn.get("attached_dataset_ids", [])],
            allowed_tools=[t.tool_name for t in (ver.tools if ver else []) if t.is_enabled],
            workspace_access=ver.workspace_access if ver else "project_only",
            requires_approval=ver.requires_approval if ver else True,
            status=agent.status,
            version=ver.version_number if ver else 1,
            execution_count=agent.execution_count,
            success_rate=success_rate,
            last_execution_at=agent.last_execution_at,
            created_at=agent.created_at,
        )

    def _serialize_run(self, run: AgentRun, agent: Agent) -> AgentRunOut:
        return AgentRunOut(
            id=run.id,
            organization_id=run.organization_id,
            agent_id=run.agent_id,
            agent_name=agent.name,
            task=run.task,
            status=run.status,
            started_at=run.started_at,
            duration_ms=run.duration_ms,
            token_usage=run.total_tokens,
            tool_calls=[
                {
                    "id": str(s.id),
                    "tool_name": s.tool_name,
                    "input_summary": s.input_summary,
                    "output_summary": s.output_summary,
                    "duration_ms": s.duration_ms,
                    "status": s.status,
                }
                for s in run.steps
            ],
            output=run.output,
            error=run.error_message,
            evaluation_score=run.evaluation.score if run.evaluation else None,
            evaluation_feedback=run.evaluation.feedback if run.evaluation else None,
        )

    async def _validate_knowledge_attachments(
        self,
        ctx: WorkspaceContext,
        doc_ids: list[uuid.UUID],
        dataset_ids: list[uuid.UUID],
    ) -> None:
        for doc_id in doc_ids:
            await self.docs_if.get_authorized_document(ctx, doc_id)
        for ds_id in dataset_ids:
            await self.analytics_if.get_authorized_dataset(ctx, ds_id)

    def _validate_tools(self, tool_names: list[str]) -> list[str]:
        invalid = [t for t in tool_names if t not in SUPPORTED_AGENT_TOOLS]
        if invalid:
            raise ValidationFailedError(f"Unsupported agent tools requested: {', '.join(invalid)}")
        return list(dict.fromkeys(tool_names))

    async def list_agents(
        self, ctx: WorkspaceContext, *, project_id: uuid.UUID | None = None
    ) -> list[AgentOut]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        agents = await self.repo.list_agents(
            organization_id=ctx.organization_id, project_id=project_id
        )
        visible: list[AgentOut] = []
        for agent in agents:
            if agent.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, agent.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(self._serialize_agent(agent))
        return visible

    async def create_agent(self, ctx: WorkspaceContext, payload: AgentCreate) -> AgentOut:
        if payload.project_id is not None:
            await verify_project_access(self.db, ctx, payload.project_id, require_write=True)
        await self._validate_knowledge_attachments(
            ctx, payload.attached_document_ids, payload.attached_dataset_ids
        )
        valid_tools = self._validate_tools(payload.allowed_tools)

        agent = Agent(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            category=payload.category,
            icon_name=payload.icon_name,
            role_title=payload.role_title,
            status=payload.status,
            created_by=ctx.user_id,
        )
        self.db.add(agent)
        await self.db.flush()

        ver = AgentVersion(
            organization_id=ctx.organization_id,
            agent_id=agent.id,
            version_number=1,
            objectives=payload.objectives,
            system_instructions=payload.system_instructions,
            response_behavior=payload.response_behavior,
            provider=payload.provider,
            model_identifier=payload.model,
            temperature=payload.temperature,
            max_tokens=payload.max_tokens,
            max_steps=payload.max_steps,
            knowledge_sources_json={
                "attached_document_ids": [str(x) for x in payload.attached_document_ids],
                "attached_dataset_ids": [str(x) for x in payload.attached_dataset_ids],
            },
            workspace_access=payload.workspace_access,
            requires_approval=payload.requires_approval,
            created_by=ctx.user_id,
        )
        self.db.add(ver)
        await self.db.flush()

        for tool_name in valid_tools:
            self.db.add(
                AgentTool(
                    organization_id=ctx.organization_id,
                    agent_version_id=ver.id,
                    tool_name=tool_name,
                    is_enabled=True,
                    requires_approval=payload.requires_approval,
                )
            )
        agent.active_version_id = ver.id
        await self.db.flush()

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="agent.created",
            resource=agent.name,
            resource_type="agent",
            resource_id=agent.id,
            module="agents",
        )
        reloaded = await self.repo.get_agent(organization_id=ctx.organization_id, agent_id=agent.id)
        assert reloaded is not None
        return self._serialize_agent(reloaded)

    async def get_agent(self, ctx: WorkspaceContext, agent_id: uuid.UUID) -> AgentOut:
        agent = await self.repo.get_agent(organization_id=ctx.organization_id, agent_id=agent_id)
        if agent is None:
            raise NotFoundError("Agent not found")
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id)
        return self._serialize_agent(agent)

    async def update_agent(
        self, ctx: WorkspaceContext, agent_id: uuid.UUID, payload: AgentUpdate
    ) -> AgentOut:
        agent = await self.repo.get_agent(organization_id=ctx.organization_id, agent_id=agent_id)
        if agent is None:
            raise NotFoundError("Agent not found")
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id, require_write=True)

        if payload.name is not None:
            agent.name = payload.name.strip()
        if payload.description is not None:
            agent.description = payload.description.strip()
        if payload.category is not None:
            agent.category = payload.category
        if payload.status is not None:
            agent.status = payload.status
        if payload.role_title is not None:
            agent.role_title = payload.role_title

        ver = self._active_version(agent)
        needs_new_version = any(
            getattr(payload, f) is not None
            for f in (
                "objectives",
                "system_instructions",
                "response_behavior",
                "provider",
                "model",
                "temperature",
                "max_tokens",
                "attached_document_ids",
                "attached_dataset_ids",
                "allowed_tools",
                "workspace_access",
                "requires_approval",
            )
        )
        if needs_new_version and ver is not None:
            doc_ids = (
                payload.attached_document_ids
                if payload.attached_document_ids is not None
                else [
                    uuid.UUID(x)
                    for x in ver.knowledge_sources_json.get("attached_document_ids", [])
                ]
            )
            ds_ids = (
                payload.attached_dataset_ids
                if payload.attached_dataset_ids is not None
                else [
                    uuid.UUID(x) for x in ver.knowledge_sources_json.get("attached_dataset_ids", [])
                ]
            )
            await self._validate_knowledge_attachments(ctx, doc_ids, ds_ids)
            tool_list = (
                self._validate_tools(payload.allowed_tools)
                if payload.allowed_tools is not None
                else [t.tool_name for t in ver.tools if t.is_enabled]
            )
            next_num = max(v.version_number for v in agent.versions) + 1
            new_ver = AgentVersion(
                organization_id=ctx.organization_id,
                agent_id=agent.id,
                version_number=next_num,
                objectives=payload.objectives if payload.objectives is not None else ver.objectives,
                system_instructions=(
                    payload.system_instructions
                    if payload.system_instructions is not None
                    else ver.system_instructions
                ),
                response_behavior=(
                    payload.response_behavior
                    if payload.response_behavior is not None
                    else ver.response_behavior
                ),
                provider=payload.provider if payload.provider is not None else ver.provider,
                model_identifier=payload.model
                if payload.model is not None
                else ver.model_identifier,
                temperature=payload.temperature
                if payload.temperature is not None
                else ver.temperature,
                max_tokens=payload.max_tokens if payload.max_tokens is not None else ver.max_tokens,
                max_steps=ver.max_steps,
                knowledge_sources_json={
                    "attached_document_ids": [str(x) for x in doc_ids],
                    "attached_dataset_ids": [str(x) for x in ds_ids],
                },
                workspace_access=(
                    payload.workspace_access
                    if payload.workspace_access is not None
                    else ver.workspace_access
                ),
                requires_approval=(
                    payload.requires_approval
                    if payload.requires_approval is not None
                    else ver.requires_approval
                ),
                created_by=ctx.user_id,
            )
            self.db.add(new_ver)
            await self.db.flush()
            for tname in tool_list:
                self.db.add(
                    AgentTool(
                        organization_id=ctx.organization_id,
                        agent_version_id=new_ver.id,
                        tool_name=tname,
                        is_enabled=True,
                        requires_approval=new_ver.requires_approval,
                    )
                )
            agent.active_version_id = new_ver.id

        await self.db.flush()
        reloaded = await self.repo.get_agent(organization_id=ctx.organization_id, agent_id=agent.id)
        assert reloaded is not None
        return self._serialize_agent(reloaded)

    async def publish_version(
        self, ctx: WorkspaceContext, agent_id: uuid.UUID, payload: AgentVersionCreate
    ) -> dict[str, Any]:
        updated = await self.update_agent(
            ctx,
            agent_id,
            AgentUpdate(**payload.model_dump(exclude_none=True)),
        )
        return {"agent_id": str(agent_id), "version": updated.version}

    async def list_versions(
        self, ctx: WorkspaceContext, agent_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        agent = await self.repo.get_agent(organization_id=ctx.organization_id, agent_id=agent_id)
        if agent is None:
            raise NotFoundError("Agent not found")
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id)
        return [
            {
                "id": str(v.id),
                "version_number": v.version_number,
                "provider": v.provider,
                "model": v.model_identifier,
                "requires_approval": v.requires_approval,
                "allowed_tools": [t.tool_name for t in v.tools if t.is_enabled],
                "created_at": v.created_at.isoformat(),
            }
            for v in agent.versions
        ]

    async def delete_agent(self, ctx: WorkspaceContext, agent_id: uuid.UUID) -> None:
        agent = await self.repo.get_agent(organization_id=ctx.organization_id, agent_id=agent_id)
        if agent is None:
            raise NotFoundError("Agent not found")
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id, require_write=True)
        agent.deleted_at = utc_now()
        await self.db.flush()

    async def execute_agent(
        self,
        ctx: WorkspaceContext,
        agent_id: uuid.UUID,
        payload: AgentExecuteRequest,
        *,
        workflow_run_id: uuid.UUID | None = None,
    ) -> AgentRunOut:
        agent = await self.repo.get_agent(organization_id=ctx.organization_id, agent_id=agent_id)
        if agent is None:
            raise NotFoundError("Agent not found")
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id)

        ver = self._active_version(agent)
        if ver is None:
            raise ConflictError("Agent has no published version")
        if agent.status == "paused":
            raise ConflictError("Agent is currently paused; activate or draft it before executing")

        run = AgentRun(
            organization_id=ctx.organization_id,
            project_id=agent.project_id,
            agent_id=agent.id,
            agent_version_id=ver.id,
            workflow_run_id=workflow_run_id,
            triggered_by=ctx.user_id,
            task=payload.task.strip(),
            status="running",
            started_at=utc_now(),
        )
        self.db.add(run)
        await self.db.flush()

        started = time.perf_counter()
        doc_ids = [
            uuid.UUID(x) for x in ver.knowledge_sources_json.get("attached_document_ids", [])
        ]
        ds_ids = [uuid.UUID(x) for x in ver.knowledge_sources_json.get("attached_dataset_ids", [])]
        tools = [t.tool_name for t in ver.tools if t.is_enabled]

        final_state = await execute_langgraph_agent(
            db=self.db,
            ctx=ctx,
            agent_name=agent.name,
            system_instructions=ver.system_instructions,
            objectives=ver.objectives,
            response_behavior=ver.response_behavior,
            provider=ver.provider,
            model=payload.model_override or ver.model_identifier or None,
            temperature=ver.temperature,
            max_tokens=ver.max_tokens,
            max_steps=ver.max_steps,
            allowed_tools=tools,
            attached_doc_ids=doc_ids,
            attached_dataset_ids=ds_ids,
            project_id=agent.project_id,
            task=payload.task.strip(),
            requires_approval=ver.requires_approval,
            approved=payload.approved,
            run_id=run.id,
        )

        duration_ms = int((time.perf_counter() - started) * 1000)
        run.duration_ms = duration_ms
        run.output = str(final_state.get("final_output", ""))
        run.input_tokens = int(final_state.get("input_tokens", 0))
        run.output_tokens = int(final_state.get("output_tokens", 0))
        run.total_tokens = int(final_state.get("total_tokens", 0))

        for idx, step in enumerate(final_state.get("steps_log", [])):
            self.db.add(
                AgentRunStep(
                    organization_id=ctx.organization_id,
                    agent_run_id=run.id,
                    step_index=idx,
                    step_type=str(step.get("step_type", "tool_call")),
                    tool_name=str(step.get("tool_name", "")),
                    input_summary=str(step.get("input_summary", "")),
                    output_summary=str(step.get("output_summary", "")),
                    status=str(step.get("status", "succeeded")),
                    duration_ms=int(step.get("duration_ms", 0)),
                )
            )

        if final_state.get("waiting_approval"):
            run.status = "waiting_approval"
        else:
            run.status = "completed"
            run.completed_at = utc_now()
            agent.execution_count += 1
            agent.success_count += 1
            agent.last_execution_at = run.completed_at

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=agent.project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="agent.executed",
            resource=f"{agent.name} ({run.status})",
            resource_type="agent_run",
            resource_id=run.id,
            module="agents",
        )
        await self.db.flush()
        reloaded = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run.id)
        assert reloaded is not None
        return self._serialize_run(reloaded[0], reloaded[1])

    async def list_runs(
        self, ctx: WorkspaceContext, *, agent_id: uuid.UUID | None = None
    ) -> list[AgentRunOut]:
        if agent_id is not None:
            await self.get_agent(ctx, agent_id)
        rows = await self.repo.list_runs(organization_id=ctx.organization_id, agent_id=agent_id)
        visible: list[AgentRunOut] = []
        for run, agent in rows:
            if agent.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, agent.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(self._serialize_run(run, agent))
        return visible

    async def get_run(self, ctx: WorkspaceContext, run_id: uuid.UUID) -> AgentRunOut:
        found = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Agent run not found")
        run, agent = found
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id)
        return self._serialize_run(run, agent)

    async def cancel_run(self, ctx: WorkspaceContext, run_id: uuid.UUID) -> AgentRunOut:
        found = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Agent run not found")
        run, agent = found
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id)
        if run.status in {"completed", "failed", "cancelled"}:
            raise ConflictError(f"Cannot cancel run in '{run.status}' state")
        run.status = "cancelled"
        run.completed_at = utc_now()
        await self.db.flush()
        return self._serialize_run(run, agent)

    async def approve_run(self, ctx: WorkspaceContext, run_id: uuid.UUID) -> AgentRunOut:
        found = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Agent run not found")
        run, agent_summary = found
        agent = await self.repo.get_agent(
            organization_id=ctx.organization_id, agent_id=agent_summary.id
        )
        if agent is None:
            raise NotFoundError("Agent not found")
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id)
        if run.status != "waiting_approval":
            raise ConflictError("Agent run is not waiting for approval")

        ver = self._active_version(agent)
        if ver is None:
            raise ConflictError("Agent has no published version")

        started = time.perf_counter()
        doc_ids = [
            uuid.UUID(x) for x in ver.knowledge_sources_json.get("attached_document_ids", [])
        ]
        ds_ids = [uuid.UUID(x) for x in ver.knowledge_sources_json.get("attached_dataset_ids", [])]
        tools = [t.tool_name for t in ver.tools if t.is_enabled]

        final_state = await execute_langgraph_agent(
            db=self.db,
            ctx=ctx,
            agent_name=agent.name,
            system_instructions=ver.system_instructions,
            objectives=ver.objectives,
            response_behavior=ver.response_behavior,
            provider=ver.provider,
            model=ver.model_identifier or None,
            temperature=ver.temperature,
            max_tokens=ver.max_tokens,
            max_steps=ver.max_steps,
            allowed_tools=tools,
            attached_doc_ids=doc_ids,
            attached_dataset_ids=ds_ids,
            project_id=agent.project_id,
            task=run.task,
            requires_approval=ver.requires_approval,
            approved=True,
            run_id=run.id,
        )

        run.duration_ms = (run.duration_ms or 0) + int((time.perf_counter() - started) * 1000)
        run.output = str(final_state.get("final_output", ""))
        run.input_tokens = int(final_state.get("input_tokens", 0))
        run.output_tokens = int(final_state.get("output_tokens", 0))
        run.total_tokens = int(final_state.get("total_tokens", 0))

        base_idx = len(run.steps)
        for offset, step in enumerate(final_state.get("steps_log", [])):
            self.db.add(
                AgentRunStep(
                    organization_id=ctx.organization_id,
                    agent_run_id=run.id,
                    step_index=base_idx + offset,
                    step_type=str(step.get("step_type", "tool_call")),
                    tool_name=str(step.get("tool_name", "")),
                    input_summary=str(step.get("input_summary", "")),
                    output_summary=str(step.get("output_summary", "")),
                    status=str(step.get("status", "succeeded")),
                    duration_ms=int(step.get("duration_ms", 0)),
                )
            )

        run.status = "completed"
        run.completed_at = utc_now()
        agent.execution_count += 1
        agent.success_count += 1
        agent.last_execution_at = run.completed_at

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=agent.project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="agent.approved_and_completed",
            resource=f"{agent.name} ({run.status})",
            resource_type="agent_run",
            resource_id=run.id,
            module="agents",
        )
        await self.db.flush()
        reloaded = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run.id)
        assert reloaded is not None
        return self._serialize_run(reloaded[0], reloaded[1])

    async def record_feedback(
        self, ctx: WorkspaceContext, run_id: uuid.UUID, payload: AgentFeedbackRequest
    ) -> AgentRunOut:
        found = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        if found is None:
            raise NotFoundError("Agent run not found")
        run, agent = found
        if agent.project_id is not None:
            await verify_project_access(self.db, ctx, agent.project_id)
        if run.evaluation is not None:
            run.evaluation.score = payload.score
            run.evaluation.criteria = payload.criteria
            run.evaluation.feedback = payload.feedback
            run.evaluation.outcome = payload.outcome
            run.evaluation.error_category = payload.error_category
        else:
            self.db.add(
                AgentEvaluation(
                    organization_id=ctx.organization_id,
                    agent_run_id=run.id,
                    evaluator_id=ctx.user_id,
                    score=payload.score,
                    criteria=payload.criteria,
                    feedback=payload.feedback,
                    outcome=payload.outcome,
                    error_category=payload.error_category,
                )
            )
        await self.db.flush()
        reloaded = await self.repo.get_run(organization_id=ctx.organization_id, run_id=run_id)
        assert reloaded is not None
        return self._serialize_run(reloaded[0], reloaded[1])
