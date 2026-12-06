"""HTTP routes for Projects and project-scoped membership/resources."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.projects.schemas import ProjectCreate, ProjectMemberAdd, ProjectUpdate
from app.modules.projects.service import ProjectService
from app.shared.responses import ok

router = APIRouter(prefix="/projects", tags=["Projects"])


@router.get("")
async def list_projects(
    status: str | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("projects:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    projects = await service.list_projects(ctx, status_filter=status)
    return ok([p.model_dump(mode="json") for p in projects], message="Projects retrieved")


@router.post("", status_code=201)
async def create_project(
    payload: ProjectCreate,
    ctx: WorkspaceContext = Depends(require_permission("projects:create")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    project = await service.create_project(ctx, payload)
    return ok(project.model_dump(mode="json"), message="Project created")


@router.get("/{project_id}")
async def get_project(
    project_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("projects:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    project = await service.get_project(ctx, project_id)
    return ok(project.model_dump(mode="json"), message="Project retrieved")


@router.patch("/{project_id}")
async def update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    ctx: WorkspaceContext = Depends(require_permission("projects:update")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    project = await service.update_project(ctx, project_id, payload)
    return ok(project.model_dump(mode="json"), message="Project updated")


@router.delete("/{project_id}")
async def delete_project(
    project_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("projects:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    await service.delete_project(ctx, project_id)
    return ok({"deleted": True, "id": str(project_id)}, message="Project deleted")


@router.get("/{project_id}/members")
async def list_project_members(
    project_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("projects:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    members = await service.list_members(ctx, project_id)
    return ok([m.model_dump(mode="json") for m in members], message="Project members retrieved")


@router.post("/{project_id}/members", status_code=201)
async def add_project_member(
    project_id: uuid.UUID,
    payload: ProjectMemberAdd,
    ctx: WorkspaceContext = Depends(require_permission("projects:manage_members")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    member = await service.add_member(ctx, project_id, payload)
    return ok(member.model_dump(mode="json"), message="Member added to project")


@router.delete("/{project_id}/members/{member_id}")
async def remove_project_member(
    project_id: uuid.UUID,
    member_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("projects:manage_members")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    await service.remove_member(ctx, project_id, member_id)
    return ok({"removed": True, "id": str(member_id)}, message="Member removed from project")


@router.get("/{project_id}/resources")
async def get_project_resources(
    project_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("projects:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ProjectService(db)
    resources = await service.list_resources(ctx, project_id)
    return ok(resources.model_dump(mode="json"), message="Project resources retrieved")
