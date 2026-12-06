"""Praxia FastAPI Modular Monolith application factory and lifespan hooks."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.ai.providers.registry import provider_registry
from app.api.v1.router import api_router
from app.core.config.logging_config import configure_logging, get_logger
from app.core.config.settings import Settings, get_settings
from app.core.database.session import db_manager
from app.core.exceptions.handlers import register_exception_handlers
from app.core.middleware import CSRFProtectionMiddleware, RequestContextMiddleware
from app.core.observability import configure_observability

logger = get_logger("app.main")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    """Manage process-wide startup validation and shutdown resource cleanup."""
    settings = get_settings()
    settings.validate_startup()
    configure_observability(settings)
    db_manager.initialize(settings)

    if settings.is_ephemeral_secret_active:
        logger.warning(
            "SECRET_KEY is not set; using an ephemeral per-process development signing secret"
        )
    if not settings.is_groq_key_present:
        logger.info("GROQ_API_KEY is not configured; started cleanly with AI generation disabled")
    if settings.storage_backend == "local":
        logger.info(
            "Using LocalStorageProvider adapter",
            extra={"extra_fields": {"directory": str(settings.resolved_local_storage_path)}},
        )

    yield

    await provider_registry.aclose()
    await db_manager.dispose()


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    """Create and configure the Praxia FastAPI application."""
    settings = custom_settings or get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title=f"{settings.app_name} API",
        version="0.2.0",
        description="Praxia Enterprise Information Intelligence & Workflow Automation Backend",
        docs_url="/docs" if settings.debug else None,
        redoc_url="/redoc" if settings.debug else None,
        openapi_url=(
            f"{settings.api_v1_prefix}/openapi.json"
            if (settings.debug or settings.app_env != "production")
            else None
        ),
        lifespan=lifespan,
    )

    register_exception_handlers(app)

    # Innermost middlewares run after CORS headers are applied to every response/error.
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(CSRFProtectionMiddleware)
    # Credentialed CORS outermost so 401/403/429/500 middleware responses carry CORS headers.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Organization-Id",
            "X-Request-Id",
            "X-CSRF-Token",
            "Idempotency-Key",
        ],
        expose_headers=["X-Request-Id"],
    )

    app.include_router(api_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
