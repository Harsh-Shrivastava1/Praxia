"""Authentication service: Argon2id credentials, JWT access tokens, rotating refresh families."""

from __future__ import annotations

import uuid
from contextlib import suppress
from datetime import UTC, timedelta
from typing import Any

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings
from app.core.database.base import utc_now
from app.core.database.session import get_session_factory
from app.core.exceptions.errors import AuthenticationError, BadRequestError, ConflictError
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password,
    needs_rehash,
    validate_password_strength,
    verify_password,
)
from app.integrations.email import get_email_provider
from app.modules.activity.service import ActivityService
from app.modules.authentication.repository import AuthRepository
from app.modules.authentication.schemas import (
    AuthMembershipSummary,
    AuthMeResponse,
    AuthTokenResponse,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.modules.organizations.models import Organization, OrganizationMember
from app.modules.users.models import User, UserSettings
from app.modules.users.repository import UserRepository
from app.modules.users.schemas import UserOut, UserSettingsOut
from app.shared.enums import MemberStatus, OrganizationRole
from app.shared.utilities import normalize_email, slugify


class AuthService:
    """Handles user registration, login, token rotation, logout, and password resets."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.users = UserRepository(db)
        self.auth_repo = AuthRepository(db)
        self.activity = ActivityService(db)

    async def _get_memberships(self, user_id: uuid.UUID) -> list[AuthMembershipSummary]:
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
        return [
            AuthMembershipSummary(
                organization_id=org.id,
                name=org.name,
                slug=org.slug,
                role=mem.role,
                plan_tier=org.plan_tier,
            )
            for org, mem in rows
        ]

    async def register(
        self,
        payload: RegisterRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[AuthTokenResponse, str]:
        normalized = normalize_email(str(payload.email))
        validate_password_strength(payload.password)

        existing = await self.users.get_by_email(normalized)
        if existing is not None:
            raise ConflictError(
                "An account with this email address already exists",
                code="EMAIL_ALREADY_REGISTERED",
            )

        user = User(
            email=normalized,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name.strip(),
            auth_provider="local",
            is_email_verified=False,
            is_active=True,
            last_login_at=utc_now(),
        )
        self.db.add(user)
        await self.db.flush()

        settings = UserSettings(user_id=user.id)
        self.db.add(settings)
        await self.db.flush()

        # Only create an organization if explicitly requested during onboarding.
        if payload.workspace_name and payload.workspace_name.strip():
            org_name = payload.workspace_name.strip()
            org = Organization(
                name=org_name,
                slug=slugify(org_name, add_suffix=True),
                description=f"Workspace created for {user.full_name}",
                owner_id=user.id,
                plan_tier="starter",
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
            settings.default_organization_id = org.id
            await self.db.flush()

        await self.activity.record_audit(
            user_id=user.id,
            event_type="auth.registered",
            resource_type="user",
            resource_id=str(user.id),
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return await self._issue_session_bundle(
            user=user,
            user_settings=settings,
            ip_address=ip_address,
            user_agent=user_agent,
        )

    async def login(
        self,
        payload: LoginRequest,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[AuthTokenResponse, str]:
        normalized = normalize_email(str(payload.email))
        user = await self.users.get_by_email(normalized)

        if user is None or not verify_password(payload.password, user.password_hash):
            persisted = False
            factory = get_session_factory()
            if factory is not None:
                with suppress(Exception):
                    async with factory() as iso_session:
                        await ActivityService(iso_session).record_audit(
                            user_id=user.id if user else None,
                            event_type="auth.login_failed",
                            resource_type="user",
                            outcome="denied",
                            ip_address=ip_address,
                            user_agent=user_agent,
                            details_json={"email": normalized},
                        )
                        await iso_session.commit()
                        persisted = True
            if not persisted:
                await self.activity.record_audit(
                    user_id=user.id if user else None,
                    event_type="auth.login_failed",
                    resource_type="user",
                    outcome="denied",
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details_json={"email": normalized},
                )
            raise AuthenticationError("Invalid email or password", code="INVALID_CREDENTIALS")

        if not user.is_active:
            raise AuthenticationError("Account is disabled", code="ACCOUNT_DISABLED")

        if user.password_hash and needs_rehash(user.password_hash):
            user.password_hash = hash_password(payload.password)

        user.last_login_at = utc_now()
        user_settings = await self.users.ensure_settings(user.id)

        await self.activity.record_audit(
            user_id=user.id,
            event_type="auth.login_succeeded",
            resource_type="user",
            resource_id=str(user.id),
            ip_address=ip_address,
            user_agent=user_agent,
        )

        return await self._issue_session_bundle(
            user=user,
            user_settings=user_settings,
            ip_address=ip_address,
            user_agent=user_agent,
        )

    async def refresh(
        self,
        raw_refresh_token: str | None,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> tuple[AuthTokenResponse, str]:
        if not raw_refresh_token or not raw_refresh_token.strip():
            raise AuthenticationError("Refresh token is missing", code="MISSING_REFRESH_TOKEN")

        token_hash = hash_opaque_token(raw_refresh_token.strip())
        existing = await self.auth_repo.get_session_by_hash(token_hash)
        if existing is None:
            raise AuthenticationError("Invalid refresh token", code="INVALID_REFRESH_TOKEN")

        now = utc_now()
        expires_at = (
            existing.expires_at
            if existing.expires_at.tzinfo is not None
            else existing.expires_at.replace(tzinfo=UTC)
        )

        # Reuse detection: if session already rotated/revoked, invalidate entire family.
        if existing.revoked_at is not None:
            await self.auth_repo.revoke_family(existing.family_id)
            await self.activity.record_audit(
                user_id=existing.user_id,
                event_type="auth.refresh_token_reuse_detected",
                resource_type="user_session",
                resource_id=str(existing.family_id),
                outcome="denied",
                ip_address=ip_address,
                user_agent=user_agent,
            )
            raise AuthenticationError(
                "Refresh token has already been revoked or rotated",
                code="REFRESH_TOKEN_REVOKED",
            )

        if expires_at <= now:
            existing.revoked_at = now
            raise AuthenticationError("Refresh token has expired", code="REFRESH_TOKEN_EXPIRED")

        user = await self.users.get_by_id(existing.user_id)
        if user is None or not user.is_active:
            raise AuthenticationError("User account is inactive", code="ACCOUNT_DISABLED")

        # Rotate session: issue replacement in same family_id
        new_raw_refresh = generate_opaque_token()
        cfg = get_settings()
        new_session = await self.auth_repo.create_session(
            user_id=user.id,
            refresh_token_hash=hash_opaque_token(new_raw_refresh),
            family_id=existing.family_id,
            expires_at=now + timedelta(days=cfg.refresh_token_expire_days),
            user_agent=user_agent,
            ip_address=ip_address,
        )
        existing.revoked_at = now
        existing.replaced_by_id = new_session.id

        user_settings = await self.users.ensure_settings(user.id)
        access_token, expires_in = create_access_token(subject_user_id=user.id)
        memberships = await self._get_memberships(user.id)
        bundle = AuthTokenResponse(
            access_token=access_token,
            expires_in=expires_in,
            user=UserOut.model_validate(user),
            timezone=user_settings.timezone,
            memberships=memberships,
            default_organization_id=user_settings.default_organization_id,
        )
        return bundle, new_raw_refresh

    async def logout(
        self,
        *,
        raw_refresh_token: str | None,
        current_user: User | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        if raw_refresh_token:
            session = await self.auth_repo.get_session_by_hash(
                hash_opaque_token(raw_refresh_token.strip())
            )
            if session is not None:
                await self.auth_repo.revoke_family(session.family_id)
                await self.activity.record_audit(
                    user_id=session.user_id,
                    event_type="auth.logout",
                    resource_type="user_session",
                    resource_id=str(session.family_id),
                    ip_address=ip_address,
                    user_agent=user_agent,
                )
                return

        if current_user is not None:
            await self.activity.record_audit(
                user_id=current_user.id,
                event_type="auth.logout",
                resource_type="user",
                resource_id=str(current_user.id),
                ip_address=ip_address,
                user_agent=user_agent,
            )

    async def get_me(self, user: User) -> AuthMeResponse:
        settings = await self.users.ensure_settings(user.id)
        memberships = await self._get_memberships(user.id)
        return AuthMeResponse(
            user=UserOut.model_validate(user),
            settings=UserSettingsOut.model_validate(settings),
            memberships=memberships,
        )

    async def forgot_password(self, email: str) -> dict[str, Any]:
        normalized = normalize_email(email)
        user = await self.users.get_by_email(normalized)
        email_provider = get_email_provider()

        if user is not None:
            raw_token = generate_opaque_token(32)
            await self.auth_repo.create_reset_token(
                user_id=user.id,
                token_hash=hash_opaque_token(raw_token),
                expires_at=utc_now() + timedelta(hours=1),
            )
            delivery = await email_provider.send_email(
                to_email=user.email,
                subject="Praxia Password Reset Request",
                body_text=f"Use token: {raw_token}",
            )
            if not delivery.sent:
                return {
                    "email_sent": False,
                    "email_configured": False,
                    "status": "email_provider_unavailable",
                    "message": (
                        "Password reset email delivery is currently unavailable because no email "
                        "provider is configured on the server. No email was sent."
                    ),
                }

        cfg = get_settings()
        return {
            "email_sent": cfg.is_email_configured,
            "email_configured": cfg.is_email_configured,
            "status": "queued" if cfg.is_email_configured else "email_provider_unavailable",
            "message": (
                "If an account exists for that email, password reset instructions have been queued."
                if cfg.is_email_configured
                else (
                    "Password reset email delivery is unavailable until an "
                    "email provider is configured."
                )
            ),
        }

    async def reset_password(self, payload: ResetPasswordRequest) -> None:
        validate_password_strength(payload.new_password)
        token_hash = hash_opaque_token(payload.token.strip())
        reset = await self.auth_repo.get_reset_token(token_hash)
        now = utc_now()

        if reset is None or reset.used_at is not None:
            raise BadRequestError(
                "Invalid or already used password reset token", code="INVALID_RESET_TOKEN"
            )

        exp = (
            reset.expires_at
            if reset.expires_at.tzinfo is not None
            else reset.expires_at.replace(tzinfo=UTC)
        )
        if exp <= now:
            raise BadRequestError("Password reset token has expired", code="RESET_TOKEN_EXPIRED")

        user = await self.users.get_by_id(reset.user_id)
        if user is None:
            raise BadRequestError("Account not found", code="INVALID_RESET_TOKEN")

        user.password_hash = hash_password(payload.new_password)
        reset.used_at = now
        await self.auth_repo.revoke_all_for_user(user.id)
        await self.activity.record_audit(
            user_id=user.id,
            event_type="auth.password_reset",
            resource_type="user",
            resource_id=str(user.id),
        )

    async def _issue_session_bundle(
        self,
        *,
        user: User,
        user_settings: UserSettings,
        ip_address: str | None,
        user_agent: str | None,
    ) -> tuple[AuthTokenResponse, str]:
        cfg = get_settings()
        raw_refresh = generate_opaque_token()
        family_id = uuid.uuid4()
        await self.auth_repo.create_session(
            user_id=user.id,
            refresh_token_hash=hash_opaque_token(raw_refresh),
            family_id=family_id,
            expires_at=utc_now() + timedelta(days=cfg.refresh_token_expire_days),
            user_agent=user_agent,
            ip_address=ip_address,
        )
        access_token, expires_in = create_access_token(subject_user_id=user.id)
        memberships = await self._get_memberships(user.id)
        bundle = AuthTokenResponse(
            access_token=access_token,
            expires_in=expires_in,
            user=UserOut.model_validate(user),
            timezone=user_settings.timezone,
            memberships=memberships,
            default_organization_id=user_settings.default_organization_id,
        )
        return bundle, raw_refresh
