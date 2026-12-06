"""HTTP routes for organizations, members, and token invitations."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.security.dependencies import (
    WorkspaceContext,
    get_current_user,
    require_permission,
)
from app.modules.organizations.schemas import (
    InvitationCreate,
    MemberRoleUpdate,
    OrganizationCreate,
    OrganizationUpdate,
)
from app.modules.organizations.service import OrganizationService
from app.modules.users.models import User
from app.shared.responses import ok

router = APIRouter(tags=["Organizations"])


@router.get("/organizations")
async def list_organizations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    orgs = await service.list_for_user(current_user)
    return ok([o.model_dump(mode="json") for o in orgs], message="Organizations retrieved")


@router.post("/organizations", status_code=201)
async def create_organization(
    payload: OrganizationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    org = await service.create_organization(current_user, payload)
    return ok(org.model_dump(mode="json"), message="Organization created")


@router.get("/organizations/{organization_id}")
async def get_organization(
    ctx: WorkspaceContext = Depends(require_permission("org:read", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    org = await service.get_organization(ctx)
    return ok(org.model_dump(mode="json"), message="Organization retrieved")


@router.patch("/organizations/{organization_id}")
async def update_organization(
    payload: OrganizationUpdate,
    ctx: WorkspaceContext = Depends(require_permission("org:manage_settings", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    org = await service.update_organization(ctx, payload)
    return ok(org.model_dump(mode="json"), message="Organization updated")


@router.delete("/organizations/{organization_id}")
async def delete_organization(
    ctx: WorkspaceContext = Depends(require_permission("org:delete", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    await service.delete_organization(ctx)
    return ok({"deleted": True, "id": str(ctx.organization_id)}, message="Organization archived")


@router.get("/organizations/{organization_id}/members")
async def list_organization_members(
    ctx: WorkspaceContext = Depends(require_permission("org:read_members", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    members = await service.list_members(ctx)
    return ok([m.model_dump(mode="json") for m in members], message="Members retrieved")


@router.patch("/organizations/{organization_id}/members/{member_id}")
async def update_organization_member_role(
    member_id: uuid.UUID,
    payload: MemberRoleUpdate,
    ctx: WorkspaceContext = Depends(require_permission("org:manage_members", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    member = await service.update_member_role(ctx, member_id=member_id, payload=payload)
    return ok(member.model_dump(mode="json"), message="Member role updated")


@router.delete("/organizations/{organization_id}/members/{member_id}")
async def remove_organization_member(
    member_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("org:manage_members", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    await service.remove_member(ctx, member_id=member_id)
    return ok({"removed": True, "id": str(member_id)}, message="Member removed")


@router.get("/organizations/{organization_id}/invitations")
async def list_organization_invitations(
    ctx: WorkspaceContext = Depends(require_permission("org:read_members", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    invites = await service.list_invitations(ctx)
    return ok([i.model_dump(mode="json") for i in invites], message="Invitations retrieved")


@router.post("/organizations/{organization_id}/invitations", status_code=201)
async def create_organization_invitation(
    payload: InvitationCreate,
    ctx: WorkspaceContext = Depends(require_permission("org:invite_members", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    invite = await service.invite_member(ctx, payload)
    return ok(invite.model_dump(mode="json"), message="Invitation created")


@router.delete("/organizations/{organization_id}/invitations/{invitation_id}")
async def revoke_organization_invitation(
    invitation_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("org:manage_members", from_path=True)),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    await service.revoke_invitation(ctx, invitation_id=invitation_id)
    return ok({"revoked": True, "id": str(invitation_id)}, message="Invitation revoked")


@router.post("/invitations/{token}/accept")
async def accept_invitation(
    token: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    org = await service.accept_invitation(current_user, token)
    return ok(org.model_dump(mode="json"), message="Invitation accepted")


@router.post("/invitations/{token}/reject")
async def reject_invitation(
    token: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = OrganizationService(db)
    await service.reject_invitation(current_user, token)
    return ok({"rejected": True}, message="Invitation rejected")
