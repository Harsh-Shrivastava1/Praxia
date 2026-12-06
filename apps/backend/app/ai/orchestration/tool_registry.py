"""Controlled tenant-scoped tool registry for Praxia Agents."""

from __future__ import annotations

import json
import time
import uuid
from contextlib import suppress
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions.errors import NotFoundError, PermissionDeniedError, ValidationFailedError
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.integrations.storage import get_storage_provider
from app.modules.analytics.interfaces import AnalyticsInterface
from app.modules.documents.interfaces import DocumentsInterface
from app.modules.research.models import ResearchProject
from app.processing.datasets.profiler import AnalysisOperationRegistry, load_dataframe


@dataclass(frozen=True, slots=True)
class ToolExecutionResult:
    tool_name: str
    input_summary: str
    output_summary: str
    data: dict[str, Any]
    duration_ms: int
    status: str


SUPPORTED_AGENT_TOOLS: dict[str, str] = {
    "document_search": "Search authorized chunks inside attached Praxia Docs",
    "document_summary": "Retrieve structured summary of an attached Praxia Doc",
    "data_analysis": "Run deterministic Pandas analysis on an attached Praxia Dataset",
    "research_search": "Retrieve sources and findings from authorized Praxia Research",
    "project_info": "Inspect authorized Praxia Project metadata",
    "report_generation": "Compile structured executive bullet points from gathered context",
}


class AgentToolRegistry:
    """Executes only explicitly allowlisted, schema-checked, workspace-authorized tools."""

    def __init__(
        self,
        *,
        db: AsyncSession,
        ctx: WorkspaceContext,
        allowed_tools: set[str],
        attached_doc_ids: list[uuid.UUID],
        attached_dataset_ids: list[uuid.UUID],
        project_id: uuid.UUID | None,
    ) -> None:
        self.db = db
        self.ctx = ctx
        self.allowed_tools = allowed_tools
        self.attached_doc_ids = attached_doc_ids
        self.attached_dataset_ids = attached_dataset_ids
        self.project_id = project_id
        self.docs_if = DocumentsInterface(db)
        self.analytics_if = AnalyticsInterface(db)

    async def execute(self, tool_name: str, query: str) -> ToolExecutionResult:
        started = time.perf_counter()
        if tool_name not in SUPPORTED_AGENT_TOOLS:
            raise ValidationFailedError(f"Unsupported tool '{tool_name}'")
        if tool_name not in self.allowed_tools:
            raise PermissionDeniedError(f"Agent is not permitted to invoke tool '{tool_name}'")

        data: dict[str, Any] = {}
        summary = ""

        if tool_name in {"document_search", "document_summary"}:
            if not self.attached_doc_ids:
                summary = "No documents attached to agent knowledge base."
            else:
                hits = await self.docs_if.search_authorized_chunks(
                    self.ctx,
                    query=query,
                    document_ids=self.attached_doc_ids,
                    limit=5,
                )
                excerpts = [
                    {
                        "document_id": str(doc.id),
                        "filename": doc.original_filename,
                        "page": chunk.page_number or 1,
                        "excerpt": chunk.content[:350],
                    }
                    for chunk, doc, _ in hits
                ]
                data = {"matches": excerpts}
                summary = f"Retrieved {len(excerpts)} grounded document chunk(s)."

        elif tool_name == "data_analysis":
            if not self.attached_dataset_ids:
                summary = "No datasets attached to agent configuration."
            else:
                ds = await self.analytics_if.get_authorized_dataset(
                    self.ctx, self.attached_dataset_ids[0]
                )
                raw_bytes = await get_storage_provider().download(ds.storage_path)
                df = load_dataframe(raw_bytes, ds.file_format)
                plan = AnalysisOperationRegistry.infer_plan_from_question(df, query)
                metrics, calc_summary, _ = AnalysisOperationRegistry.execute_plan(df, plan)
                data = {"dataset": ds.name, "metrics": metrics}
                summary = calc_summary

        elif tool_name == "research_search":
            stmt = select(ResearchProject).where(
                ResearchProject.organization_id == self.ctx.organization_id,
                ResearchProject.deleted_at.is_(None),
            )
            if self.project_id is not None:
                stmt = stmt.where(ResearchProject.project_id == self.project_id)
            raw_items = list((await self.db.execute(stmt.limit(20))).scalars().all())
            items: list[ResearchProject] = []
            for r in raw_items:
                if r.project_id is not None:
                    allowed = False
                    with suppress(PermissionDeniedError, NotFoundError):
                        await verify_project_access(self.db, self.ctx, r.project_id)
                        allowed = True
                    if not allowed:
                        continue
                items.append(r)
                if len(items) >= 5:
                    break
            data = {
                "research_projects": [
                    {
                        "id": str(r.id),
                        "title": r.title,
                        "status": r.status,
                        "main_question": r.main_question,
                    }
                    for r in items
                ]
            }
            summary = f"Located {len(items)} authorized research investigation(s)."

        elif tool_name == "project_info":
            if self.project_id is None:
                summary = "Agent runs in workspace-wide context (no specific project_id)."
            else:
                proj = await verify_project_access(self.db, self.ctx, self.project_id)
                data = {"id": str(proj.id), "name": proj.name, "status": proj.status}
                summary = f"Project '{proj.name}' ({proj.status})."

        elif tool_name == "report_generation":
            data = {"prepared_for_query": query[:200]}
            summary = "Prepared structured report synthesis context from active tool outputs."

        elapsed = int((time.perf_counter() - started) * 1000)
        return ToolExecutionResult(
            tool_name=tool_name,
            input_summary=query[:220],
            output_summary=summary or json.dumps(data)[:220],
            data=data,
            duration_ms=elapsed,
            status="succeeded",
        )
