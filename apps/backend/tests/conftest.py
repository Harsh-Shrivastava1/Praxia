"""Pytest fixtures providing an isolated test database, local storage, and AsyncClient."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from pathlib import Path

import pytest_asyncio
from httpx import ASGITransport, AsyncClient

# Enforce test settings BEFORE importing app modules
os.environ["APP_ENV"] = "test"
os.environ["SECRET_KEY"] = "test-signing-secret-praxia-phase3-32bytes-minimum"
os.environ["GROQ_API_KEY"] = ""
os.environ["GROQ_DEFAULT_MODEL"] = ""
os.environ["STORAGE_BACKEND"] = "local"
os.environ["ENABLE_RLS_CONTEXT"] = "false"

from app.ai.providers.registry import provider_registry  # noqa: E402
from app.core.config.settings import Settings, get_settings  # noqa: E402
from app.core.database.models_registry import Base  # noqa: E402
from app.core.database.session import db_manager  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest_asyncio.fixture
async def test_app(tmp_path: Path):
    """Create isolated FastAPI app backed by fresh per-test SQLite DB and storage dir."""
    db_file = tmp_path / "test_praxia.db"
    storage_dir = tmp_path / "storage"
    storage_dir.mkdir(parents=True, exist_ok=True)

    os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    os.environ["LOCAL_STORAGE_DIR"] = str(storage_dir)
    os.environ["GROQ_API_KEY"] = ""
    os.environ["GROQ_DEFAULT_MODEL"] = ""
    get_settings.cache_clear()

    settings: Settings = get_settings()
    await db_manager.dispose()
    engine = db_manager.initialize(settings)
    assert engine is not None

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    app = create_app(settings)
    yield app

    # Clean up test-registered AI providers if any
    if "groq" in provider_registry.list_provider_ids():
        from app.ai.providers.groq_provider import GroqProvider

        provider_registry.register("groq", GroqProvider())

    await db_manager.dispose()
    get_settings.cache_clear()


@pytest_asyncio.fixture
async def client(test_app) -> AsyncIterator[AsyncClient]:
    """HTTPX AsyncClient targeting isolated FastAPI ASGI app directly."""
    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url="http://localhost:5173") as ac:
        yield ac


async def register_and_login(
    client: AsyncClient,
    *,
    full_name: str,
    email: str,
    password: str = "StrongPass123",  # noqa: S107
    workspace_name: str | None = None,
) -> dict[str, str]:
    payload: dict[str, object] = {
        "full_name": full_name,
        "email": email,
        "password": password,
        "confirm_password": password,
    }
    if workspace_name:
        payload["workspace_name"] = workspace_name
    resp = await client.post("/api/v1/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    data = resp.json()["data"]
    result = {
        "access_token": data["access_token"],
        "user_id": data["user"]["id"],
    }
    if data.get("memberships"):
        result["organization_id"] = data["memberships"][0]["organization_id"]
    return result
