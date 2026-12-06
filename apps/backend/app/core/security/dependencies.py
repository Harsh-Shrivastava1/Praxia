"""FastAPI authentication, multi-tenant workspace isolation, and RBAC dependencies."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from fastapi import Depends, Header, Path
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.logging_config import bind_log_context
from app.core.database.dependencies import get_db_session
from app.core.database.transaction import set_rls_context
from app.core.exceptions.errors import (
    AuthenticationError,
    BadRequestError,
    NotFoundError,
    PermissionDeniedError,
)
from app.core.security.permissions import has_permission
from app.core.security.tokens import decode_access_token
from app.modules.organizations.models import Organization, OrganizationMember
from app.modules.projects.models import Project, ProjectMember
from app.modules.users.models import User
from app.shared.enums import MemberStatus, OrganizationRole

_bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True, slots=True)
class WorkspaceContext:
    """Verified user + active organization membership context for a request."""

    user: User
    organization: Organization
    member: OrganizationMember
    role: OrganizationRole

    @property
    def user_id(self) -> uuid.UUID:
        return self.user.id

    @property
    def organization_id(self) -> uuid.UUID:
        return self.organization.id

    def has_perm(self, permission: str) -> bool:
        return has_permission(self.role, permission)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: AsyncSession = Depends(get_db_session),
) -> User:
    """Authenticate Bearer JWT and load active user account."""
    if credentials is None or not credentials.credentials:
        raise AuthenticationError("Missing Bearer authentication token")

    payload = decode_access_token(credentials.credentials)
    raw_sub = str(payload.get("sub", ""))
    try:
        user_id = uuid.UUID(raw_sub)
    except ValueError as exc:
        raise AuthenticationError("Malformed token subject") from exc

    stmt = select(User).where(User.id == user_id)
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None or not user.is_active:
        raise AuthenticationError("User account is inactive or does not exist")

    bind_log_context(user_id=str(user.id))
    return user


def _parse_org_uuid(raw_id: str | None) -> uuid.UUID:
    if not raw_id or not raw_id.strip():
        raise BadRequestError(
            "Organization context is required via X-Organization-Id header",
            code="MISSING_ORGANIZATION_CONTEXT",
        )
    try:
        return uuid.UUID(raw_id.strip())
    except ValueError as exc:
        raise BadRequestError(
            "Invalid X-Organization-Id UUID format",
            code="INVALID_ORGANIZATION_ID",
        ) from exc


async def get_workspace_context(
    x_organization_id: str | None = Header(default=None, alias="X-Organization-Id"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> WorkspaceContext:
    """Verify current user is an active member of the requested X-Organization-Id workspace."""
    org_id = _parse_org_uuid(x_organization_id)
    return await _resolve_workspace_context(db=db, user=current_user, org_id=org_id)


async def get_path_workspace_context(
    organization_id: uuid.UUID = Path(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> WorkspaceContext:
    """Verify current user is an active member of the {organization_id} path organization."""
    return await _resolve_workspace_context(db=db, user=current_user, org_id=organization_id)


async def _resolve_workspace_context(
    *,
    db: AsyncSession,
    user: User,
    org_id: uuid.UUID,
) -> WorkspaceContext:
    stmt = (
        select(Organization, OrganizationMember)
        .join(
            OrganizationMember,
            and_(
                OrganizationMember.organization_id == Organization.id,
                OrganizationMember.user_id == user.id,
            ),
        )
        .where(
            Organization.id == org_id,
            Organization.deleted_at.is_(None),
            OrganizationMember.status == MemberStatus.ACTIVE.value,
        )
    )
    row = (await db.execute(stmt)).first()
    if row is None:
        raise PermissionDeniedError("You do not have active membership in this organization")

    organization, member = row[0], row[1]
    await set_rls_context(db, user_id=user.id, organization_id=organization.id)
    bind_log_context(user_id=str(user.id), organization_id=str(organization.id))

    return WorkspaceContext(
        user=user,
        organization=organization,
        member=member,
        role=OrganizationRole(member.role),
    )


def require_permission(permission: str, *, from_path: bool = False) -> Any:
    """Build a FastAPI dependency asserting the given RBAC permission in the workspace."""
    ctx_dep = get_path_workspace_context if from_path else get_workspace_context

    async def _dependency(ctx: WorkspaceContext = Depends(ctx_dep)) -> WorkspaceContext:
        if not ctx.has_perm(permission):
            raise PermissionDeniedError(
                f"Role '{ctx.role.value}' lacks required permission '{permission}'"
            )
        return ctx

    return _dependency


async def verify_project_access(
    db: AsyncSession,
    ctx: WorkspaceContext,
    project_id: uuid.UUID,
    *,
    require_write: bool = False,
) -> Project:
    """Verify project belongs to the workspace and user has access to restricted projects."""
    stmt = select(Project).where(
        Project.id == project_id,
        Project.organization_id == ctx.organization_id,
        Project.deleted_at.is_(None),
    )
    project = (await db.execute(stmt)).scalar_one_or_none()
    if project is None:
        raise NotFoundError("Project not found in active organization")

    if project.visibility == "restricted" and ctx.role not in {
        OrganizationRole.OWNER,
        OrganizationRole.ADMIN,
    }:
        pm_stmt = select(ProjectMember).where(
            ProjectMember.project_id == project.id,
            ProjectMember.user_id == ctx.user_id,
            ProjectMember.organization_id == ctx.organization_id,
        )
        pm = (await db.execute(pm_stmt)).scalar_one_or_none()
        if pm is None:
            raise PermissionDeniedError("Access denied to restricted project")
        if require_write and pm.project_role == "viewer":
            raise PermissionDeniedError("Project viewer role cannot modify resources")

    return project
