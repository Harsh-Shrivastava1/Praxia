"""Celery application configuration, Redis broker checks, and task routing."""

from __future__ import annotations

from celery import Celery

from app.core.config.settings import get_settings

settings = get_settings()

celery_app = Celery(
    "praxia_workers",
    broker=settings.celery_broker_url or "redis://localhost:6379/1",
    backend=settings.celery_result_backend or "redis://localhost:6379/2",
    include=[
        "app.workers.tasks.document_tasks",
        "app.workers.tasks.workflow_tasks",
        "app.workers.tasks.report_tasks",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={
        "praxia.documents.*": {"queue": "ingestion"},
        "praxia.analytics.*": {"queue": "analytics"},
        "praxia.workflows.*": {"queue": "workflows"},
        "praxia.reports.*": {"queue": "reports"},
    },
    task_default_queue="default",
)


def is_redis_broker_available(timeout_seconds: float = 0.3) -> bool:
    """Probe Redis broker reachability without blocking API requests."""
    broker_url = get_settings().celery_broker_url.strip()
    if not broker_url:
        return False
    try:
        import redis

        client = redis.from_url(
            broker_url,
            socket_connect_timeout=timeout_seconds,
            socket_timeout=timeout_seconds,
        )
        try:
            return bool(client.ping())
        finally:
            client.close()
    except Exception:
        return False
