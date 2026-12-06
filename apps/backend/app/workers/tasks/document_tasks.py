"""Celery task definitions for Praxia Docs background ingestion."""

from __future__ import annotations

import asyncio
import uuid

from app.core.database.session import get_session_factory
from app.workers.celery_app import celery_app


@celery_app.task(
    name="praxia.documents.process_document",
    bind=True,
    max_retries=2,
    default_retry_delay=15,
)
def process_document_task(self: object, document_id: str, organization_id: str) -> dict[str, str]:
    """Process stored document binary: extract text, chunk, and check embeddings."""

    async def _run() -> dict[str, str]:
        factory = get_session_factory()
        if factory is None:
            return {"status": "skipped", "reason": "database_not_configured"}
        from app.modules.documents.service import DocumentService

        async with factory() as session:
            service = DocumentService(session)
            doc = await service.run_ingestion_pipeline(
                document_id=uuid.UUID(document_id),
                organization_id=uuid.UUID(organization_id),
            )
            await session.commit()
            return {"document_id": str(doc.id), "status": doc.processing_status}

    try:
        return asyncio.run(_run())
    except ValueError as exc:
        # Permanent input error should not retry indefinitely
        return {"document_id": document_id, "status": "failed", "error": str(exc)}
