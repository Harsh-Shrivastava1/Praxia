"""Service layer for Projects, membership scoping, and project resource aggregation."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    BadRequestError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
)
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.modules.activity.service import ActivityService
from app.modules.agents.models import Agent
from app.modules.analytics.models import Dataset
from app.modules.documents.models import Document
from app.modules.projects.models import Project, ProjectMember
from app.modules.projects.repository import ProjectRepository
from app.modules.projects.schemas import (
    ProjectCreate,
    ProjectMemberAdd,
    ProjectMemberOut,
    ProjectOut,
    ProjectResourcesOut,
    ProjectUpdate,
)
from app.modules.reports.models import Report
from app.modules.research.models import ResearchProject
from app.modules.users.repository import UserRepository
from app.modules.workflows.models import Workflow


class ProjectService:
    """Handles project lifecycle, restricted-project membership, and cross-module summaries."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = ProjectRepository(db)
        self.users = UserRepository(db)
        self.activity = ActivityService(db)

    async def _serialize_project(self, project: Project) -> ProjectOut:
        owner = await self.users.get_by_id(project.created_by)
        members = await self.repo.list_project_members(
            organization_id=project.organization_id, project_id=project.id
        )
        counts = await self.repo.get_resource_counts(project.id)
        return ProjectOut(
            id=project.id,
            organization_id=project.organization_id,
            name=project.name,
            description=project.description,
            color=project.color,
            owner_id=project.created_by,
            owner_name=owner.full_name if owner else "Workspace Member",
            status=project.status,
            visibility=project.visibility,
            member_ids=[pm.user_id for pm, _ in members],
            document_count=counts["documents"],
            dataset_count=counts["datasets"],
            research_count=counts["research"],
            agent_count=counts["agents"],
            workflow_count=counts["workflows"],
            report_count=counts["reports"],
            created_at=project.created_at,
            updated_at=project.updated_at,
        )

    async def list_projects(
        self, ctx: WorkspaceContext, *, status_filter: str | None = None
    ) -> list[ProjectOut]:
        projects = await self.repo.list_accessible(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            role=ctx.role,
            status_filter=status_filter,
        )
        return [await self._serialize_project(p) for p in projects]

    async def create_project(self, ctx: WorkspaceContext, payload: ProjectCreate) -> ProjectOut:
        project = Project(
            organization_id=ctx.organization_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            color=payload.color.strip() or "#1d4ed8",
            visibility=payload.visibility,
            status="active",
            created_by=ctx.user_id,
        )
        self.db.add(project)
        await self.db.flush()

        requested_ids = list({ctx.user_id, *payload.member_ids})
        valid_org_users = await self.repo.verify_org_users(
            organization_id=ctx.organization_id, user_ids=requested_ids
        )
        for uid in requested_ids:
            if uid in valid_org_users:
                pm = ProjectMember(
                    organization_id=ctx.organization_id,
                    project_id=project.id,
                    user_id=uid,
                    project_role="admin" if uid == ctx.user_id else "member",
                    assigned_by=ctx.user_id,
                )
                self.db.add(pm)

        await self.db.flush()
        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=project.id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="project.created",
            resource=project.name,
            resource_type="project",
            resource_id=project.id,
            module="projects",
        )
        return await self._serialize_project(project)

    async def get_project(self, ctx: WorkspaceContext, project_id: uuid.UUID) -> ProjectOut:
        project = await verify_project_access(self.db, ctx, project_id)
        return await self._serialize_project(project)

    async def update_project(
        self, ctx: WorkspaceContext, project_id: uuid.UUID, payload: ProjectUpdate
    ) -> ProjectOut:
        project = await verify_project_access(self.db, ctx, project_id, require_write=True)
        if payload.name is not None:
            project.name = payload.name.strip()
        if payload.description is not None:
            project.description = payload.description.strip()
        if payload.color is not None:
            project.color = payload.color.strip()
        if payload.status is not None:
            project.status = payload.status
        if payload.visibility is not None:
            project.visibility = payload.visibility

        if payload.member_ids is not None:
            valid_org_users = await self.repo.verify_org_users(
                organization_id=ctx.organization_id,
                user_ids=list({ctx.user_id, *payload.member_ids}),
            )
            current_rows = await self.repo.list_project_members(
                organization_id=ctx.organization_id, project_id=project.id
            )
            current_by_user = {pm.user_id: pm for pm, _ in current_rows}
            desired = {uid for uid in payload.member_ids if uid in valid_org_users}
            desired.add(project.created_by)
            for uid, pm in current_by_user.items():
                if uid not in desired:
                    await self.db.delete(pm)
            for uid in desired:
                if uid not in current_by_user:
                    self.db.add(
                        ProjectMember(
                            organization_id=ctx.organization_id,
                            project_id=project.id,
                            user_id=uid,
                            project_role="member",
                            assigned_by=ctx.user_id,
                        )
                    )

        await self.db.flush()
        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=project.id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="project.updated",
            resource=project.name,
            resource_type="project",
            resource_id=project.id,
            module="projects",
        )
        return await self._serialize_project(project)

    async def delete_project(self, ctx: WorkspaceContext, project_id: uuid.UUID) -> None:
        project = await verify_project_access(self.db, ctx, project_id, require_write=True)
        project.deleted_at = utc_now()
        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=project.id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="project.deleted",
            resource=project.name,
            resource_type="project",
            resource_id=project.id,
            module="projects",
        )
        await self.db.flush()

    async def list_members(
        self, ctx: WorkspaceContext, project_id: uuid.UUID
    ) -> list[ProjectMemberOut]:
        await verify_project_access(self.db, ctx, project_id)
        rows = await self.repo.list_project_members(
            organization_id=ctx.organization_id, project_id=project_id
        )
        return [
            ProjectMemberOut(
                id=pm.id,
                project_id=pm.project_id,
                user_id=pm.user_id,
                name=u.full_name,
                email=u.email,
                project_role=pm.project_role,
                created_at=pm.created_at,
            )
            for pm, u in rows
        ]

    async def add_member(
        self, ctx: WorkspaceContext, project_id: uuid.UUID, payload: ProjectMemberAdd
    ) -> ProjectMemberOut:
        await verify_project_access(self.db, ctx, project_id, require_write=True)
        valid_org_users = await self.repo.verify_org_users(
            organization_id=ctx.organization_id, user_ids=[payload.user_id]
        )
        if payload.user_id not in valid_org_users:
            raise BadRequestError("User must be an active member of the organization first")

        existing = (
            await self.db.execute(
                select(ProjectMember).where(
                    ProjectMember.project_id == project_id,
                    ProjectMember.user_id == payload.user_id,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            raise ConflictError("User is already assigned to this project")

        pm = ProjectMember(
            organization_id=ctx.organization_id,
            project_id=project_id,
            user_id=payload.user_id,
            project_role=payload.project_role,
            assigned_by=ctx.user_id,
        )
        self.db.add(pm)
        await self.db.flush()
        user = await self.users.get_by_id(payload.user_id)
        return ProjectMemberOut(
            id=pm.id,
            project_id=pm.project_id,
            user_id=pm.user_id,
            name=user.full_name if user else "",
            email=user.email if user else "",
            project_role=pm.project_role,
            created_at=pm.created_at,
        )

    async def remove_member(
        self, ctx: WorkspaceContext, project_id: uuid.UUID, member_or_user_id: uuid.UUID
    ) -> None:
        project = await verify_project_access(self.db, ctx, project_id, require_write=True)
        stmt = select(ProjectMember).where(
            ProjectMember.organization_id == ctx.organization_id,
            ProjectMember.project_id == project_id,
            (ProjectMember.id == member_or_user_id) | (ProjectMember.user_id == member_or_user_id),
        )
        pm = (await self.db.execute(stmt)).scalar_one_or_none()
        if pm is None:
            raise NotFoundError("Project member assignment not found")
        if pm.user_id == project.created_by:
            raise PermissionDeniedError("Project creator cannot be removed from project access")
        await self.db.delete(pm)
        await self.db.flush()

    async def list_resources(
        self, ctx: WorkspaceContext, project_id: uuid.UUID
    ) -> ProjectResourcesOut:
        await verify_project_access(self.db, ctx, project_id)
        docs = (
            (
                await self.db.execute(
                    select(Document).where(
                        Document.organization_id == ctx.organization_id,
                        Document.project_id == project_id,
                        Document.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        datasets = (
            (
                await self.db.execute(
                    select(Dataset).where(
                        Dataset.organization_id == ctx.organization_id,
                        Dataset.project_id == project_id,
                        Dataset.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        research = (
            (
                await self.db.execute(
                    select(ResearchProject).where(
                        ResearchProject.organization_id == ctx.organization_id,
                        ResearchProject.project_id == project_id,
                        ResearchProject.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        agents = (
            (
                await self.db.execute(
                    select(Agent).where(
                        Agent.organization_id == ctx.organization_id,
                        Agent.project_id == project_id,
                        Agent.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        workflows = (
            (
                await self.db.execute(
                    select(Workflow).where(
                        Workflow.organization_id == ctx.organization_id,
                        Workflow.project_id == project_id,
                        Workflow.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        reports = (
            (
                await self.db.execute(
                    select(Report).where(
                        Report.organization_id == ctx.organization_id,
                        Report.project_id == project_id,
                        Report.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )

        return ProjectResourcesOut(
            project_id=project_id,
            documents=[
                {
                    "id": str(d.id),
                    "title": d.title,
                    "filename": d.original_filename,
                    "status": d.processing_status,
                }
                for d in docs
            ],
            datasets=[
                {
                    "id": str(ds.id),
                    "name": ds.name,
                    "row_count": ds.row_count,
                    "status": ds.processing_status,
                }
                for ds in datasets
            ],
            research=[{"id": str(r.id), "title": r.title, "status": r.status} for r in research],
            agents=[{"id": str(a.id), "name": a.name, "status": a.status} for a in agents],
            workflows=[{"id": str(w.id), "name": w.name, "status": w.status} for w in workflows],
            reports=[
                {"id": str(rep.id), "title": rep.title, "status": rep.status} for rep in reports
            ],
        )
