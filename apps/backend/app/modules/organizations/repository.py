"""Repository for organizations, members, and invitations."""

from __future__ import annotations

import uuid

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.organizations.models import (
    Organization,
    OrganizationInvitation,
    OrganizationMember,
)
from app.modules.projects.models import Project
from app.modules.users.models import User
from app.shared.enums import MemberStatus


class OrganizationRepository:
    """Data access layer for organizations, memberships, and invitations."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_user_organizations(
        self, user_id: uuid.UUID
    ) -> list[tuple[Organization, OrganizationMember, int, int]]:
        stmt = (
            select(Organization, OrganizationMember)
            .join(
                OrganizationMember,
                and_(
                    OrganizationMember.organization_id == Organization.id,
                    OrganizationMember.user_id == user_id,
                ),
            )
            .where(
                Organization.deleted_at.is_(None),
                OrganizationMember.status == MemberStatus.ACTIVE.value,
            )
            .order_by(Organization.created_at.asc())
        )
        rows = (await self.db.execute(stmt)).all()
        result: list[tuple[Organization, OrganizationMember, int, int]] = []
        for org, mem in rows:
            mem_count, proj_count = await self.get_counts(org.id)
            result.append((org, mem, mem_count, proj_count))
        return result

    async def get_counts(self, org_id: uuid.UUID) -> tuple[int, int]:
        mem_count = int(
            (
                await self.db.execute(
                    select(func.count(OrganizationMember.id)).where(
                        OrganizationMember.organization_id == org_id,
                        OrganizationMember.status == MemberStatus.ACTIVE.value,
                    )
                )
            ).scalar_one()
        )
        proj_count = int(
            (
                await self.db.execute(
                    select(func.count(Project.id)).where(
                        Project.organization_id == org_id,
                        Project.deleted_at.is_(None),
                    )
                )
            ).scalar_one()
        )
        return mem_count, proj_count

    async def list_members(
        self, organization_id: uuid.UUID
    ) -> list[tuple[OrganizationMember, User]]:
        stmt = (
            select(OrganizationMember, User)
            .join(User, User.id == OrganizationMember.user_id)
            .where(OrganizationMember.organization_id == organization_id)
            .order_by(OrganizationMember.joined_at.asc())
        )
        return [(row[0], row[1]) for row in (await self.db.execute(stmt)).all()]

    async def get_member_by_id(
        self, *, organization_id: uuid.UUID, member_id: uuid.UUID
    ) -> OrganizationMember | None:
        stmt = select(OrganizationMember).where(
            OrganizationMember.organization_id == organization_id,
            OrganizationMember.id == member_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_member_by_user(
        self, *, organization_id: uuid.UUID, user_id: uuid.UUID
    ) -> OrganizationMember | None:
        stmt = select(OrganizationMember).where(
            OrganizationMember.organization_id == organization_id,
            OrganizationMember.user_id == user_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_invitations(
        self, organization_id: uuid.UUID
    ) -> list[tuple[OrganizationInvitation, User]]:
        stmt = (
            select(OrganizationInvitation, User)
            .join(User, User.id == OrganizationInvitation.invited_by)
            .where(OrganizationInvitation.organization_id == organization_id)
            .order_by(OrganizationInvitation.created_at.desc())
        )
        return [(row[0], row[1]) for row in (await self.db.execute(stmt)).all()]

    async def get_invitation_by_hash(self, token_hash: str) -> OrganizationInvitation | None:
        stmt = select(OrganizationInvitation).where(OrganizationInvitation.token_hash == token_hash)
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_invitation_by_id(
        self, *, organization_id: uuid.UUID, invitation_id: uuid.UUID
    ) -> OrganizationInvitation | None:
        stmt = select(OrganizationInvitation).where(
            OrganizationInvitation.organization_id == organization_id,
            OrganizationInvitation.id == invitation_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()
