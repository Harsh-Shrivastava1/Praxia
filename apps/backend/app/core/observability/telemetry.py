"""Optional Sentry and OpenTelemetry instrumentation boundary."""

from __future__ import annotations

from app.core.config.logging_config import get_logger
from app.core.config.settings import Settings

logger = get_logger("app.observability")


def configure_observability(settings: Settings) -> None:
    """Initialize Sentry / OTEL cleanly only when configured and packages are installed."""
    if settings.sentry_dsn.strip():
        try:
            import sentry_sdk  # type: ignore[import-not-found]

            sentry_sdk.init(
                dsn=settings.sentry_dsn.strip(),
                environment=settings.app_env,
                traces_sample_rate=0.1,
            )
            logger.info("Sentry SDK initialized")
        except ImportError:
            logger.warning("SENTRY_DSN is set but sentry-sdk optional package is not installed")
