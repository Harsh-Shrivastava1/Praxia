"""Global authorized cross-module workspace search endpoint."""

from __future__ import annotations

from contextlib import suppress
from typing import Any

from app.core.database.dependencies import get_db_session
from app.core.exceptions.errors import NotFoundError, PermissionDeniedError
from app.core.security.dependencies import (
    WorkspaceContext,
    get_workspace_context,
    verify_project_access,
)
from app.modules.agents.models import Agent
from app.modules.analytics.models import Dataset
from app.modules.documents.models import Document
from app.modules.projects.models import Project
from app.modules.reports.models import Report
from app.modules.research.models import ResearchProject
from app.modules.workflows.models import Workflow
from app.shared.responses import ok
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

router = APIRouter(prefix="/search", tags=["Search"])


@router.get("")
async def global_workspace_search(
    q: str = Query(default="", max_length=200),
    ctx: WorkspaceContext = Depends(get_workspace_context),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    """Search authorized workspace resources across all seven Praxia modules."""
    needle = q.strip().lower()
    if not needle:
        return ok([], message="Empty search query")

    results: list[dict[str, str]] = []
    org_id = ctx.organization_id

    for proj in (
        await db.execute(
            select(Project).where(Project.organization_id == org_id, Project.deleted_at.is_(None))
        )
    ).scalars():
        if needle in proj.name.lower() or needle in proj.description.lower():
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(db, ctx, proj.id)
                results.append(
                    {
                        "id": str(proj.id),
                        "title": proj.name,
                        "subtitle": proj.description[:100] or "Project",
                        "group": "projects",
                        "route": f"/projects/{proj.id}",
                    }
                )

    for doc in (
        await db.execute(
            select(Document).where(
                Document.organization_id == org_id, Document.deleted_at.is_(None)
            )
        )
    ).scalars():
        if needle in doc.title.lower() or needle in doc.original_filename.lower():
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(db, ctx, doc.project_id)
                results.append(
                    {
                        "id": str(doc.id),
                        "title": doc.title,
                        "subtitle": f"{doc.file_extension.upper()} · {doc.processing_status}",
                        "group": "documents",
                        "route": f"/docs/{doc.id}",
                    }
                )

    for ds in (
        await db.execute(
            select(Dataset).where(Dataset.organization_id == org_id, Dataset.deleted_at.is_(None))
        )
    ).scalars():
        if needle in ds.name.lower() or needle in ds.original_filename.lower():
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(db, ctx, ds.project_id)
                results.append(
                    {
                        "id": str(ds.id),
                        "title": ds.name,
                        "subtitle": f"{ds.row_count} rows · {ds.file_format.upper()}",
                        "group": "datasets",
                        "route": f"/data/{ds.id}",
                    }
                )

    for rp in (
        await db.execute(
            select(ResearchProject).where(
                ResearchProject.organization_id == org_id, ResearchProject.deleted_at.is_(None)
            )
        )
    ).scalars():
        if needle in rp.title.lower() or needle in rp.main_question.lower():
            if rp.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(db, ctx, rp.project_id)
                    allowed = True
                if not allowed:
                    continue
            results.append(
                {
                    "id": str(rp.id),
                    "title": rp.title,
                    "subtitle": f"Research · {rp.status}",
                    "group": "research",
                    "route": f"/research/{rp.id}",
                }
            )

    for ag in (
        await db.execute(
            select(Agent).where(Agent.organization_id == org_id, Agent.deleted_at.is_(None))
        )
    ).scalars():
        if needle in ag.name.lower() or needle in ag.description.lower():
            if ag.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(db, ctx, ag.project_id)
                    allowed = True
                if not allowed:
                    continue
            results.append(
                {
                    "id": str(ag.id),
                    "title": ag.name,
                    "subtitle": f"Agent · {ag.category}",
                    "group": "agents",
                    "route": f"/agents/{ag.id}",
                }
            )

    for wf in (
        await db.execute(
            select(Workflow).where(
                Workflow.organization_id == org_id, Workflow.deleted_at.is_(None)
            )
        )
    ).scalars():
        if needle in wf.name.lower() or needle in wf.description.lower():
            if wf.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(db, ctx, wf.project_id)
                    allowed = True
                if not allowed:
                    continue
            results.append(
                {
                    "id": str(wf.id),
                    "title": wf.name,
                    "subtitle": f"Workflow · {wf.status}",
                    "group": "workflows",
                    "route": f"/flow/{wf.id}/builder",
                }
            )

    for rep in (
        await db.execute(
            select(Report).where(Report.organization_id == org_id, Report.deleted_at.is_(None))
        )
    ).scalars():
        if needle in rep.title.lower():
            if rep.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(db, ctx, rep.project_id)
                    allowed = True
                if not allowed:
                    continue
            results.append(
                {
                    "id": str(rep.id),
                    "title": rep.title,
                    "subtitle": f"Report · {rep.report_type}",
                    "group": "reports",
                    "route": "/insights",
                }
            )

    return ok(results[:25], message="Workspace search completed")
