"""Repository for projects, members, and cross-module resource counts."""

from __future__ import annotations

import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agents.models import Agent
from app.modules.analytics.models import Dataset
from app.modules.documents.models import Document
from app.modules.organizations.models import OrganizationMember
from app.modules.projects.models import Project, ProjectMember
from app.modules.reports.models import Report
from app.modules.research.models import ResearchProject
from app.modules.users.models import User
from app.modules.workflows.models import Workflow
from app.shared.enums import MemberStatus, OrganizationRole


class ProjectRepository:
    """Data access layer for workspace projects."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_accessible(
        self,
        *,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
        role: OrganizationRole,
        status_filter: str | None = None,
    ) -> list[Project]:
        filters = [
            Project.organization_id == organization_id,
            Project.deleted_at.is_(None),
        ]
        if status_filter:
            filters.append(Project.status == status_filter)

        if role not in {OrganizationRole.OWNER, OrganizationRole.ADMIN}:
            member_subq = select(ProjectMember.project_id).where(
                ProjectMember.organization_id == organization_id,
                ProjectMember.user_id == user_id,
            )
            filters.append(
                or_(
                    Project.visibility == "workspace",
                    Project.created_by == user_id,
                    Project.id.in_(member_subq),
                )
            )

        stmt = select(Project).where(*filters).order_by(Project.updated_at.desc())
        return list((await self.db.execute(stmt)).scalars().all())

    async def list_project_members(
        self, *, organization_id: uuid.UUID, project_id: uuid.UUID
    ) -> list[tuple[ProjectMember, User]]:
        stmt = (
            select(ProjectMember, User)
            .join(User, User.id == ProjectMember.user_id)
            .where(
                ProjectMember.organization_id == organization_id,
                ProjectMember.project_id == project_id,
            )
            .order_by(ProjectMember.created_at.asc())
        )
        return [(row[0], row[1]) for row in (await self.db.execute(stmt)).all()]

    async def verify_org_users(
        self, *, organization_id: uuid.UUID, user_ids: list[uuid.UUID]
    ) -> set[uuid.UUID]:
        if not user_ids:
            return set()
        stmt = select(OrganizationMember.user_id).where(
            OrganizationMember.organization_id == organization_id,
            OrganizationMember.status == MemberStatus.ACTIVE.value,
            OrganizationMember.user_id.in_(user_ids),
        )
        return set((await self.db.execute(stmt)).scalars().all())

    async def get_resource_counts(self, project_id: uuid.UUID) -> dict[str, int]:
        doc_count = int(
            (
                await self.db.execute(
                    select(func.count(Document.id)).where(
                        Document.project_id == project_id, Document.deleted_at.is_(None)
                    )
                )
            ).scalar_one()
        )
        ds_count = int(
            (
                await self.db.execute(
                    select(func.count(Dataset.id)).where(
                        Dataset.project_id == project_id, Dataset.deleted_at.is_(None)
                    )
                )
            ).scalar_one()
        )
        res_count = int(
            (
                await self.db.execute(
                    select(func.count(ResearchProject.id)).where(
                        ResearchProject.project_id == project_id,
                        ResearchProject.deleted_at.is_(None),
                    )
                )
            ).scalar_one()
        )
        agent_count = int(
            (
                await self.db.execute(
                    select(func.count(Agent.id)).where(
                        Agent.project_id == project_id, Agent.deleted_at.is_(None)
                    )
                )
            ).scalar_one()
        )
        wf_count = int(
            (
                await self.db.execute(
                    select(func.count(Workflow.id)).where(
                        Workflow.project_id == project_id, Workflow.deleted_at.is_(None)
                    )
                )
            ).scalar_one()
        )
        rep_count = int(
            (
                await self.db.execute(
                    select(func.count(Report.id)).where(
                        Report.project_id == project_id, Report.deleted_at.is_(None)
                    )
                )
            ).scalar_one()
        )
        return {
            "documents": doc_count,
            "datasets": ds_count,
            "research": res_count,
            "agents": agent_count,
            "workflows": wf_count,
            "reports": rep_count,
        }
