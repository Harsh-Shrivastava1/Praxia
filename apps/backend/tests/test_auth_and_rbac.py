"""Authentication, token rotation, RBAC, organization isolation, and project scoping tests."""

from __future__ import annotations

from datetime import timedelta

import pytest
from app.core.security.tokens import create_access_token
from httpx import AsyncClient
from tests.conftest import register_and_login


@pytest.mark.asyncio
async def test_health_endpoints_work_without_groq_key(client: AsyncClient) -> None:
    res = await client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["success"] is True
    assert res.json()["data"]["status"] == "ok"

    ready = await client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["data"]["ready"] is True

    services = await client.get("/api/v1/health/services")
    assert services.status_code == 200
    assert services.json()["data"]["ai"]["ready"] is False
    assert services.json()["data"]["ai"]["groq_key_configured"] is False


@pytest.mark.asyncio
async def test_registration_login_refresh_rotation_and_logout(client: AsyncClient) -> None:
    # Weak password rejected
    bad_pw = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Elena Vance",
            "email": "elena@example.com",
            "password": "short",
            "confirm_password": "short",
        },
    )
    assert bad_pw.status_code == 422

    # Register succeeds and sets HttpOnly cookie
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Elena Vance",
            "email": "Elena@Example.com",
            "password": "Password123",
            "confirm_password": "Password123",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["data"]["user"]["email"] == "elena@example.com"
    assert "praxia_refresh_token" in reg.cookies
    old_cookie_val = reg.cookies["praxia_refresh_token"]

    # Duplicate email rejected
    dup = await client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Elena Duplicate",
            "email": "elena@example.com",
            "password": "Password123",
            "confirm_password": "Password123",
        },
    )
    assert dup.status_code == 409

    # Wrong login fails
    bad_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "elena@example.com", "password": "WrongPassword9"},
    )
    assert bad_login.status_code == 401

    # Valid login succeeds
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "elena@example.com", "password": "Password123"},
    )
    assert login.status_code == 200
    assert login.json()["data"]["access_token"]
    cookie_after_login = login.cookies["praxia_refresh_token"]
    assert cookie_after_login != old_cookie_val

    # Untrusted cross-origin CSRF POST to cookie-authenticated /auth/refresh blocked
    csrf_block = await client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "https://evil-attacker.example"},
    )
    assert csrf_block.status_code == 403
    assert csrf_block.json()["error"]["code"] == "CSRF_VALIDATION_FAILED"

    # Trusted origin refresh rotates token cleanly
    refreshed = await client.post(
        "/api/v1/auth/refresh",
        headers={"Origin": "http://localhost:5173"},
    )
    assert refreshed.status_code == 200
    new_access = refreshed.json()["data"]["access_token"]
    assert new_access

    # Replay of ALREADY ROTATED refresh token triggers reuse revocation across family
    replay = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": cookie_after_login},
        headers={"Origin": "http://localhost:5173"},
    )
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "REFRESH_TOKEN_REVOKED"

    # Logout clears cookie
    logout = await client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://localhost:5173"},
    )
    assert logout.status_code == 200

    # Expired access token rejected
    expired_jwt, _ = create_access_token(
        subject_user_id=login.json()["data"]["user"]["id"],
        expires_delta=timedelta(seconds=-10),
    )
    me_expired = await client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_jwt}"}
    )
    assert me_expired.status_code == 401
    assert me_expired.json()["error"]["code"] == "TOKEN_EXPIRED"

    # Password reset reports email provider unconfigured honestly
    forgot = await client.post("/api/v1/auth/forgot-password", json={"email": "elena@example.com"})
    assert forgot.status_code == 200
    assert forgot.json()["data"]["email_sent"] is False
    assert forgot.json()["data"]["email_configured"] is False


@pytest.mark.asyncio
async def test_multi_tenant_isolation_rbac_invitations_and_restricted_projects(
    client: AsyncClient,
) -> None:
    # User A creates Org A
    owner_a = await register_and_login(
        client,
        full_name="Owner Alpha",
        email="owner.a@example.com",
        workspace_name="Alpha Workspace",
    )
    # User B registers without belonging to Org A
    user_b = await register_and_login(
        client,
        full_name="Outsider Beta",
        email="beta@example.com",
        workspace_name="Beta Workspace",
    )

    # Unauthenticated request rejected
    unauth = await client.get("/api/v1/projects")
    assert unauth.status_code == 401

    # Cross-organization access blocked (User B cannot access Org A)
    cross_org = await client.get(
        "/api/v1/projects",
        headers={
            "Authorization": f"Bearer {user_b['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
    )
    assert cross_org.status_code == 403

    # Owner A invites Viewer User C -> C accepts invitation
    viewer_c = await register_and_login(
        client, full_name="Viewer Charlie", email="charlie@example.com"
    )
    invite = await client.post(
        f"/api/v1/organizations/{owner_a['organization_id']}/invitations",
        headers={"Authorization": f"Bearer {owner_a['access_token']}"},
        json={"email": "charlie@example.com", "role": "viewer", "message": "Read-only audit"},
    )
    assert invite.status_code == 201
    invite_token = invite.json()["data"]["development_preview_token"]
    assert invite_token

    accept = await client.post(
        f"/api/v1/invitations/{invite_token}/accept",
        headers={"Authorization": f"Bearer {viewer_c['access_token']}"},
    )
    assert accept.status_code == 200
    assert accept.json()["data"]["current_user_role"] == "viewer"

    # Viewer can read projects, but CANNOT create project (403 PERMISSION_DENIED)
    viewer_read = await client.get(
        "/api/v1/projects",
        headers={
            "Authorization": f"Bearer {viewer_c['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
    )
    assert viewer_read.status_code == 200

    viewer_create = await client.post(
        "/api/v1/projects",
        headers={
            "Authorization": f"Bearer {viewer_c['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
        json={"name": "Viewer Hack Attempt", "visibility": "workspace"},
    )
    assert viewer_create.status_code == 403

    # Owner creates a RESTRICTED project without Viewer Charlie
    restricted = await client.post(
        "/api/v1/projects",
        headers={
            "Authorization": f"Bearer {owner_a['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
        json={"name": "Confidential M&A", "visibility": "restricted", "member_ids": []},
    )
    assert restricted.status_code == 201
    proj_id = restricted.json()["data"]["id"]

    # Viewer Charlie cannot see restricted project in listing or fetch its detail
    charlie_list = await client.get(
        "/api/v1/projects",
        headers={
            "Authorization": f"Bearer {viewer_c['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
    )
    assert all(p["id"] != proj_id for p in charlie_list.json()["data"])

    charlie_detail = await client.get(
        f"/api/v1/projects/{proj_id}",
        headers={
            "Authorization": f"Bearer {viewer_c['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
    )
    assert charlie_detail.status_code == 403

    # Owner promotes Charlie to member and assigns Charlie to restricted project -> access granted!
    members_res = await client.get(
        f"/api/v1/organizations/{owner_a['organization_id']}/members",
        headers={"Authorization": f"Bearer {owner_a['access_token']}"},
    )
    charlie_member = next(
        m for m in members_res.json()["data"] if m["user_id"] == viewer_c["user_id"]
    )
    promote = await client.patch(
        f"/api/v1/organizations/{owner_a['organization_id']}/members/{charlie_member['id']}",
        headers={"Authorization": f"Bearer {owner_a['access_token']}"},
        json={"role": "member"},
    )
    assert promote.status_code == 200

    add_pm = await client.post(
        f"/api/v1/projects/{proj_id}/members",
        headers={
            "Authorization": f"Bearer {owner_a['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
        json={"user_id": viewer_c["user_id"], "project_role": "member"},
    )
    assert add_pm.status_code == 201

    charlie_detail_ok = await client.get(
        f"/api/v1/projects/{proj_id}",
        headers={
            "Authorization": f"Bearer {viewer_c['access_token']}",
            "X-Organization-Id": owner_a["organization_id"],
        },
    )
    assert charlie_detail_ok.status_code == 200
