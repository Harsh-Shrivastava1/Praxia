"""HTTP routes for authentication, HttpOnly refresh-token cookies, and password resets."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings
from app.core.database.dependencies import get_db_session
from app.core.middleware.rate_limit import client_identifier, enforce_auth_rate_limit
from app.core.security.dependencies import get_current_user
from app.modules.authentication.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.modules.authentication.service import AuthService
from app.modules.users.models import User
from app.shared.responses import ok

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_refresh_cookie(response: Response, raw_refresh_token: str) -> None:
    cfg = get_settings()
    response.set_cookie(
        key=cfg.refresh_cookie_name,
        value=raw_refresh_token,
        httponly=True,
        secure=cfg.cookie_secure,
        samesite=cfg.cookie_samesite,
        domain=cfg.cookie_domain,
        path=f"{cfg.api_v1_prefix}/auth",
        max_age=cfg.refresh_token_expire_days * 24 * 60 * 60,
    )


def _clear_refresh_cookie(response: Response) -> None:
    cfg = get_settings()
    response.delete_cookie(
        key=cfg.refresh_cookie_name,
        domain=cfg.cookie_domain,
        path=f"{cfg.api_v1_prefix}/auth",
        httponly=True,
        secure=cfg.cookie_secure,
        samesite=cfg.cookie_samesite,
    )


@router.post("/register", status_code=201, dependencies=[Depends(enforce_auth_rate_limit)])
async def register_user(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AuthService(db)
    bundle, raw_refresh = await service.register(
        payload,
        ip_address=client_identifier(request),
        user_agent=request.headers.get("User-Agent"),
    )
    _set_refresh_cookie(response, raw_refresh)
    return ok(bundle.model_dump(mode="json"), message="Account registered successfully")


@router.post("/login", dependencies=[Depends(enforce_auth_rate_limit)])
async def login_user(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AuthService(db)
    bundle, raw_refresh = await service.login(
        payload,
        ip_address=client_identifier(request),
        user_agent=request.headers.get("User-Agent"),
    )
    _set_refresh_cookie(response, raw_refresh)
    return ok(bundle.model_dump(mode="json"), message="Signed in successfully")


@router.post("/refresh", dependencies=[Depends(enforce_auth_rate_limit)])
async def refresh_tokens(
    request: Request,
    response: Response,
    payload: RefreshRequest | None = Body(default=None),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    cfg = get_settings()
    raw_refresh = (
        payload.refresh_token if (payload and payload.refresh_token) else None
    ) or request.cookies.get(cfg.refresh_cookie_name)
    service = AuthService(db)
    bundle, new_refresh = await service.refresh(
        raw_refresh,
        ip_address=client_identifier(request),
        user_agent=request.headers.get("User-Agent"),
    )
    _set_refresh_cookie(response, new_refresh)
    return ok(bundle.model_dump(mode="json"), message="Session refreshed")


@router.post("/logout")
async def logout_user(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    cfg = get_settings()
    raw_refresh = request.cookies.get(cfg.refresh_cookie_name)
    service = AuthService(db)
    await service.logout(
        raw_refresh_token=raw_refresh,
        ip_address=client_identifier(request),
        user_agent=request.headers.get("User-Agent"),
    )
    _clear_refresh_cookie(response)
    return ok({"logged_out": True}, message="Logged out successfully")


@router.get("/me")
async def get_authenticated_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AuthService(db)
    me = await service.get_me(current_user)
    return ok(me.model_dump(mode="json"), message="Authenticated user context retrieved")


@router.post("/forgot-password", dependencies=[Depends(enforce_auth_rate_limit)])
async def forgot_password(
    payload: ForgotPasswordRequest,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AuthService(db)
    result = await service.forgot_password(str(payload.email))
    return ok(result, message=result["message"])


@router.post("/reset-password", dependencies=[Depends(enforce_auth_rate_limit)])
async def reset_password(
    payload: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AuthService(db)
    await service.reset_password(payload)
    return ok({"password_reset": True}, message="Password updated successfully")
