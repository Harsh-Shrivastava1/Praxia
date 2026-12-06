"""Health, readiness, and backing-service diagnostic endpoints."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from app.core.config.settings import get_settings
from app.core.database.session import get_session_factory
from app.shared.responses import ok
from fastapi import APIRouter
from sqlalchemy import text

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("")
async def health_liveness() -> dict[str, Any]:
    """Lightweight process liveness check requiring no external credentials."""
    settings = get_settings()
    return ok(
        {
            "status": "ok",
            "app": settings.app_name,
            "environment": settings.app_env,
            "timestamp": datetime.now(UTC).isoformat(),
        },
        message="Service is healthy",
    )


@router.get("/ready")
async def health_readiness() -> dict[str, Any]:
    """Database connectivity readiness check."""
    settings = get_settings()
    factory = get_session_factory()
    if not settings.is_database_configured or factory is None:
        return ok(
            {
                "ready": False,
                "database": {"configured": False, "reachable": False},
            },
            message="Database is not configured",
        )

    db_reachable = False
    dialect_name = "unknown"
    try:
        async with factory() as session:
            dialect_name = session.get_bind().dialect.name
            await session.execute(text("SELECT 1"))
            db_reachable = True
    except Exception:
        db_reachable = False

    return ok(
        {
            "ready": db_reachable,
            "database": {
                "configured": True,
                "reachable": db_reachable,
                "dialect": dialect_name,
            },
        },
        message="Readiness probe evaluated",
    )


@router.get("/services")
async def health_services() -> dict[str, Any]:
    """Report infrastructure config and reachability without exposing secrets."""
    settings = get_settings()

    # Check Redis connectivity cleanly with short timeout
    redis_status: dict[str, Any] = {
        "configured": bool(settings.redis_url.strip()),
        "reachable": False,
    }
    if settings.redis_url.strip():
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(
                settings.redis_url,
                socket_connect_timeout=0.5,
                socket_timeout=0.5,
            )
            try:
                redis_status["reachable"] = bool(await client.ping())
            finally:
                await client.aclose()
        except Exception:
            redis_status["reachable"] = False

    db_ready = await health_readiness()
    return ok(
        {
            "database": db_ready["data"]["database"],
            "ai": {
                "enabled": settings.ai_enabled,
                "default_provider": settings.ai_default_provider,
                "groq_key_configured": settings.is_groq_key_present,
                "groq_model_configured": bool(settings.groq_default_model.strip()),
                "default_model": settings.groq_default_model or None,
                "ready": settings.is_groq_configured,
            },
            "embeddings": {
                "configured": settings.is_embedding_configured,
                "provider": settings.embedding_provider or None,
                "model": settings.embedding_model or None,
            },
            "storage": {
                "backend": settings.storage_backend,
                "supabase_configured": settings.is_supabase_storage_configured,
            },
            "redis": redis_status,
            "workers": {
                "broker_configured": bool(settings.celery_broker_url.strip()),
                "broker_reachable": redis_status["reachable"],
            },
            "email": {
                "configured": settings.is_email_configured,
                "provider": settings.email_provider or None,
            },
        },
        message="Service status retrieved",
    )
