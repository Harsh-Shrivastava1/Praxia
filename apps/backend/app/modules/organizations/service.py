"""Service for workspace organizations, RBAC member management, and invitations."""

from __future__ import annotations

import uuid
from datetime import UTC, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings
from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    BadRequestError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
)
from app.core.security.dependencies import WorkspaceContext
from app.core.security.tokens import generate_opaque_token, hash_opaque_token
from app.integrations.email import get_email_provider
from app.modules.activity.service import ActivityService
from app.modules.notifications.service import NotificationService
from app.modules.organizations.models import (
    Organization,
    OrganizationInvitation,
    OrganizationMember,
)
from app.modules.organizations.repository import OrganizationRepository
from app.modules.organizations.schemas import (
    InvitationCreate,
    InvitationOut,
    MemberOut,
    MemberRoleUpdate,
    OrganizationCreate,
    OrganizationOut,
    OrganizationUpdate,
)
from app.modules.projects.models import ProjectMember
from app.modules.users.models import User, UserSettings
from app.modules.users.repository import UserRepository
from app.shared.enums import InvitationStatus, MemberStatus, OrganizationRole
from app.shared.utilities import normalize_email, slugify


class OrganizationService:
    """Organization CRUD, membership roles, and secure token invitations."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = OrganizationRepository(db)
        self.users = UserRepository(db)
        self.activity = ActivityService(db)
        self.notifications = NotificationService(db)

    async def list_for_user(self, user: User) -> list[OrganizationOut]:
        rows = await self.repo.list_user_organizations(user.id)
        return [
            OrganizationOut(
                id=org.id,
                name=org.name,
                slug=org.slug,
                description=org.description,
                owner_id=org.owner_id,
                plan_tier=org.plan_tier,
                current_user_role=mem.role,
                member_count=mem_count,
                project_count=proj_count,
                created_at=org.created_at,
            )
            for org, mem, mem_count, proj_count in rows
        ]

    async def create_organization(self, user: User, payload: OrganizationCreate) -> OrganizationOut:
        org = Organization(
            name=payload.name.strip(),
            slug=slugify(payload.name, add_suffix=True),
            description=payload.description.strip(),
            owner_id=user.id,
            plan_tier=payload.plan_tier,
        )
        self.db.add(org)
        await self.db.flush()

        member = OrganizationMember(
            organization_id=org.id,
            user_id=user.id,
            role=OrganizationRole.OWNER.value,
            status=MemberStatus.ACTIVE.value,
        )
        self.db.add(member)
        settings = await self.users.ensure_settings(user.id)
        if settings.default_organization_id is None:
            settings.default_organization_id = org.id
        await self.db.flush()

        await self.activity.record_activity(
            organization_id=org.id,
            actor_user_id=user.id,
            actor_name=user.full_name,
            action="organization.created",
            resource=org.name,
            resource_type="organization",
            resource_id=org.id,
            module="workspace",
        )

        return OrganizationOut(
            id=org.id,
            name=org.name,
            slug=org.slug,
            description=org.description,
            owner_id=org.owner_id,
            plan_tier=org.plan_tier,
            current_user_role=OrganizationRole.OWNER.value,
            member_count=1,
            project_count=0,
            created_at=org.created_at,
        )

    async def get_organization(self, ctx: WorkspaceContext) -> OrganizationOut:
        mem_count, proj_count = await self.repo.get_counts(ctx.organization_id)
        return OrganizationOut(
            id=ctx.organization.id,
            name=ctx.organization.name,
            slug=ctx.organization.slug,
            description=ctx.organization.description,
            owner_id=ctx.organization.owner_id,
            plan_tier=ctx.organization.plan_tier,
            current_user_role=ctx.role.value,
            member_count=mem_count,
            project_count=proj_count,
            created_at=ctx.organization.created_at,
        )

    async def update_organization(
        self, ctx: WorkspaceContext, payload: OrganizationUpdate
    ) -> OrganizationOut:
        if payload.name is not None:
            ctx.organization.name = payload.name.strip()
        if payload.description is not None:
            ctx.organization.description = payload.description.strip()
        if payload.plan_tier is not None:
            ctx.organization.plan_tier = payload.plan_tier
        await self.db.flush()

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="organization.updated",
            resource=ctx.organization.name,
            resource_type="organization",
            resource_id=ctx.organization_id,
            module="workspace",
        )
        return await self.get_organization(ctx)

    async def delete_organization(self, ctx: WorkspaceContext) -> None:
        ctx.organization.deleted_at = utc_now()
        await self.activity.record_audit(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            event_type="organization.archived",
            resource_type="organization",
            resource_id=str(ctx.organization_id),
        )
        await self.db.flush()

    async def list_members(self, ctx: WorkspaceContext) -> list[MemberOut]:
        rows = await self.repo.list_members(ctx.organization_id)
        return [
            MemberOut(
                id=mem.id,
                organization_id=mem.organization_id,
                user_id=mem.user_id,
                name=u.full_name,
                email=u.email,
                avatar_url=u.avatar_url,
                role=mem.role,
                status=mem.status,
                joined_at=mem.joined_at,
                last_active_at=mem.last_active_at,
            )
            for mem, u in rows
        ]

    async def update_member_role(
        self,
        ctx: WorkspaceContext,
        *,
        member_id: uuid.UUID,
        payload: MemberRoleUpdate,
    ) -> MemberOut:
        member = await self.repo.get_member_by_id(
            organization_id=ctx.organization_id, member_id=member_id
        )
        if member is None:
            raise NotFoundError("Workspace member not found")
        if member.role == OrganizationRole.OWNER.value:
            raise PermissionDeniedError(
                "Organization owner role cannot be modified via member update"
            )

        old_role = member.role
        member.role = payload.role
        await self.db.flush()
        user = await self.users.get_by_id(member.user_id)
        actor_label = user.full_name if user else str(member.user_id)

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="member.role_updated",
            resource=f"{actor_label} ({old_role} -> {payload.role})",
            resource_type="organization_member",
            resource_id=member.id,
            module="workspace",
        )
        await self.activity.record_audit(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            event_type="member.role_updated",
            resource_type="organization_member",
            resource_id=str(member.id),
            details_json={"target_user_id": str(member.user_id), "role": payload.role},
        )
        return MemberOut(
            id=member.id,
            organization_id=member.organization_id,
            user_id=member.user_id,
            name=user.full_name if user else "",
            email=user.email if user else "",
            avatar_url=user.avatar_url if user else None,
            role=member.role,
            status=member.status,
            joined_at=member.joined_at,
            last_active_at=member.last_active_at,
        )

    async def remove_member(self, ctx: WorkspaceContext, *, member_id: uuid.UUID) -> None:
        member = await self.repo.get_member_by_id(
            organization_id=ctx.organization_id, member_id=member_id
        )
        if member is None:
            raise NotFoundError("Workspace member not found")
        if (
            member.role == OrganizationRole.OWNER.value
            or member.user_id == ctx.organization.owner_id
        ):
            raise PermissionDeniedError("Organization owner cannot be removed")
        await self.db.execute(
            delete(ProjectMember).where(
                ProjectMember.organization_id == ctx.organization_id,
                ProjectMember.user_id == member.user_id,
            )
        )
        user_settings = (
            await self.db.execute(
                select(UserSettings).where(
                    UserSettings.user_id == member.user_id,
                    UserSettings.default_organization_id == ctx.organization_id,
                )
            )
        ).scalar_one_or_none()
        if user_settings is not None:
            user_settings.default_organization_id = None
        await self.db.delete(member)
        await self.db.flush()
        await self.activity.record_audit(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            event_type="member.removed",
            resource_type="organization_member",
            resource_id=str(member_id),
        )

    async def list_invitations(self, ctx: WorkspaceContext) -> list[InvitationOut]:
        rows = await self.repo.list_invitations(ctx.organization_id)
        now = utc_now()
        results: list[InvitationOut] = []
        for inv, inviter in rows:
            exp = inv.expires_at if inv.expires_at.tzinfo else inv.expires_at.replace(tzinfo=UTC)
            status = inv.status
            if status == InvitationStatus.PENDING.value and exp <= now:
                inv.status = InvitationStatus.EXPIRED.value
                status = inv.status
            results.append(
                InvitationOut(
                    id=inv.id,
                    organization_id=inv.organization_id,
                    email=inv.email,
                    role=inv.role,
                    message=inv.message,
                    status=status,
                    invited_by=inv.invited_by,
                    invited_by_name=inviter.full_name,
                    created_at=inv.created_at,
                    expires_at=inv.expires_at,
                )
            )
        return results

    async def invite_member(
        self, ctx: WorkspaceContext, payload: InvitationCreate
    ) -> InvitationOut:
        normalized_email = normalize_email(str(payload.email))
        existing_user = await self.users.get_by_email(normalized_email)
        if existing_user is not None:
            existing_mem = await self.repo.get_member_by_user(
                organization_id=ctx.organization_id, user_id=existing_user.id
            )
            if existing_mem is not None and existing_mem.status == MemberStatus.ACTIVE.value:
                raise ConflictError("User is already an active member of this workspace")

        pending_stmt = select(OrganizationInvitation).where(
            OrganizationInvitation.organization_id == ctx.organization_id,
            OrganizationInvitation.email == normalized_email,
            OrganizationInvitation.status == InvitationStatus.PENDING.value,
        )
        existing_pending = (await self.db.execute(pending_stmt)).scalar_one_or_none()
        if existing_pending is not None:
            now = utc_now()
            exp = (
                existing_pending.expires_at
                if existing_pending.expires_at.tzinfo
                else existing_pending.expires_at.replace(tzinfo=UTC)
            )
            if exp <= now:
                existing_pending.status = InvitationStatus.EXPIRED.value
                await self.db.flush()
            else:
                raise ConflictError("A pending invitation already exists for this email")

        raw_token = generate_opaque_token(32)
        expires_at = utc_now() + timedelta(days=7)
        inv = OrganizationInvitation(
            organization_id=ctx.organization_id,
            email=normalized_email,
            role=payload.role,
            message=payload.message,
            token_hash=hash_opaque_token(raw_token),
            invited_by=ctx.user_id,
            status=InvitationStatus.PENDING.value,
            expires_at=expires_at,
        )
        self.db.add(inv)
        await self.db.flush()

        delivery = await get_email_provider().send_email(
            to_email=normalized_email,
            subject=f"Invitation to join {ctx.organization.name} on Praxia",
            body_text=f"Accept invitation with token: {raw_token}",
        )

        if existing_user is not None:
            await self.notifications.notify(
                organization_id=ctx.organization_id,
                user_id=existing_user.id,
                category="team",
                title=f"Invitation to {ctx.organization.name}",
                body=f"{ctx.user.full_name} invited you as {payload.role}.",
                action_route="/team",
            )

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="member.invited",
            resource=f"{normalized_email} ({payload.role})",
            resource_type="organization_invitation",
            resource_id=inv.id,
            module="workspace",
        )

        cfg = get_settings()
        dev_token = (
            raw_token if (not delivery.sent and cfg.app_env in {"development", "test"}) else None
        )
        return InvitationOut(
            id=inv.id,
            organization_id=inv.organization_id,
            email=inv.email,
            role=inv.role,
            message=inv.message,
            status=inv.status,
            invited_by=inv.invited_by,
            invited_by_name=ctx.user.full_name,
            created_at=inv.created_at,
            expires_at=inv.expires_at,
            email_sent=delivery.sent,
            development_preview_token=dev_token,
        )

    async def revoke_invitation(self, ctx: WorkspaceContext, *, invitation_id: uuid.UUID) -> None:
        inv = await self.repo.get_invitation_by_id(
            organization_id=ctx.organization_id, invitation_id=invitation_id
        )
        if inv is None:
            raise NotFoundError("Invitation not found")
        if inv.status != InvitationStatus.PENDING.value:
            raise ConflictError(f"Cannot revoke invitation in '{inv.status}' state")
        inv.status = InvitationStatus.REVOKED.value
        await self.db.flush()

    async def accept_invitation(self, user: User, raw_token: str) -> OrganizationOut:
        inv = await self.repo.get_invitation_by_hash(hash_opaque_token(raw_token.strip()))
        if inv is None:
            raise NotFoundError("Invitation not found", code="INVALID_INVITATION_TOKEN")
        if inv.status != InvitationStatus.PENDING.value:
            raise ConflictError(f"Invitation is no longer active ({inv.status})")

        now = utc_now()
        exp = inv.expires_at if inv.expires_at.tzinfo else inv.expires_at.replace(tzinfo=UTC)
        if exp <= now:
            inv.status = InvitationStatus.EXPIRED.value
            raise BadRequestError("Invitation has expired", code="INVITATION_EXPIRED")

        if normalize_email(user.email) != normalize_email(inv.email):
            raise PermissionDeniedError(
                "Authenticated account email does not match this invitation"
            )

        existing_mem = await self.repo.get_member_by_user(
            organization_id=inv.organization_id, user_id=user.id
        )
        if existing_mem is None:
            member = OrganizationMember(
                organization_id=inv.organization_id,
                user_id=user.id,
                role=inv.role,
                status=MemberStatus.ACTIVE.value,
            )
            self.db.add(member)
        else:
            existing_mem.status = MemberStatus.ACTIVE.value
            existing_mem.role = inv.role

        inv.status = InvitationStatus.ACCEPTED.value
        inv.accepted_at = now
        await self.db.flush()

        org = (
            await self.db.execute(
                select(Organization).where(Organization.id == inv.organization_id)
            )
        ).scalar_one()
        mem_count, proj_count = await self.repo.get_counts(org.id)
        await self.activity.record_activity(
            organization_id=org.id,
            actor_user_id=user.id,
            actor_name=user.full_name,
            action="member.invitation_accepted",
            resource=user.email,
            resource_type="organization_invitation",
            resource_id=inv.id,
            module="workspace",
        )

        return OrganizationOut(
            id=org.id,
            name=org.name,
            slug=org.slug,
            description=org.description,
            owner_id=org.owner_id,
            plan_tier=org.plan_tier,
            current_user_role=inv.role,
            member_count=mem_count,
            project_count=proj_count,
            created_at=org.created_at,
        )

    async def reject_invitation(self, user: User, raw_token: str) -> None:
        inv = await self.repo.get_invitation_by_hash(hash_opaque_token(raw_token.strip()))
        if inv is None:
            raise NotFoundError("Invitation not found", code="INVALID_INVITATION_TOKEN")
        if inv.status != InvitationStatus.PENDING.value:
            raise ConflictError(f"Invitation is no longer active ({inv.status})")
        if normalize_email(user.email) != normalize_email(inv.email):
            raise PermissionDeniedError("Authenticated account email does not match invitation")
        inv.status = InvitationStatus.REJECTED.value
        await self.db.flush()
