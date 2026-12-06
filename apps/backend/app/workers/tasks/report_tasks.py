"""Celery task definitions for Praxia Insights report exports."""

from __future__ import annotations

import asyncio
import uuid

from app.core.database.session import get_session_factory
from app.workers.celery_app import celery_app


@celery_app.task(
    name="praxia.reports.export_report",
    bind=True,
    max_retries=2,
    default_retry_delay=10,
)
def export_report_task(
    self: object,
    report_id: str,
    organization_id: str,
    export_format: str = "pdf",
) -> dict[str, str]:
    """Render report export artifact (PDF/DOCX/CSV/XLSX) and persist private storage path."""

    async def _run() -> dict[str, str]:
        factory = get_session_factory()
        if factory is None:
            return {"status": "skipped", "reason": "database_not_configured"}
        from app.modules.reports.service import ReportService

        async with factory() as session:
            service = ReportService(session)
            path = await service.render_and_store_export(
                report_id=uuid.UUID(report_id),
                organization_id=uuid.UUID(organization_id),
                export_format=export_format,
            )
            await session.commit()
            return {"report_id": report_id, "storage_path": path}

    return asyncio.run(_run())
