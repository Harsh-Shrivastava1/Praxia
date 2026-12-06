"""Usage aggregation and quota telemetry service."""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.agents.models import AgentRun
from app.modules.analytics.models import Dataset
from app.modules.documents.models import Document
from app.modules.usage.models import UsageRecord
from app.modules.usage.repository import UsageRepository
from app.modules.usage.schemas import UsageOverviewOut
from app.modules.workflows.models import WorkflowRun

_PLAN_QUOTAS: dict[str, dict[str, int | float]] = {
    "starter": {"storage_gb": 5.0, "ai_tokens": 500_000, "docs": 500, "workflows": 1000},
    "growth": {"storage_gb": 50.0, "ai_tokens": 5_000_000, "docs": 5000, "workflows": 10000},
    "enterprise": {
        "storage_gb": 500.0,
        "ai_tokens": 50_000_000,
        "docs": 50000,
        "workflows": 100000,
    },
}


class UsageService:
    """Records and summarizes AI, storage, document, and execution usage."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = UsageRepository(db)

    async def record(
        self,
        *,
        organization_id: uuid.UUID,
        module: str,
        usage_type: str,
        request_type: str,
        user_id: uuid.UUID | None = None,
        project_id: uuid.UUID | None = None,
        provider: str | None = None,
        model_name: str | None = None,
        input_units: int = 0,
        output_units: int = 0,
        total_units: int = 0,
        duration_ms: int = 0,
        status: str = "succeeded",
        estimated_cost_usd: Decimal = Decimal("0"),
        reference_id: uuid.UUID | None = None,
    ) -> UsageRecord:
        return await self.repo.create(
            organization_id=organization_id,
            module=module,
            usage_type=usage_type,
            request_type=request_type,
            user_id=user_id,
            project_id=project_id,
            provider=provider,
            model_name=model_name,
            input_units=input_units,
            output_units=output_units,
            total_units=total_units,
            duration_ms=duration_ms,
            status=status,
            estimated_cost_usd=estimated_cost_usd,
            reference_id=reference_id,
        )

    async def get_overview(
        self, *, organization_id: uuid.UUID, plan_tier: str = "starter"
    ) -> UsageOverviewOut:
        quotas = _PLAN_QUOTAS.get(plan_tier, _PLAN_QUOTAS["starter"])

        doc_bytes = int(
            (
                await self.db.execute(
                    select(func.coalesce(func.sum(Document.size_bytes), 0)).where(
                        Document.organization_id == organization_id,
                        Document.deleted_at.is_(None),
                    )
                )
            ).scalar_one()
        )
        ds_bytes = int(
            (
                await self.db.execute(
                    select(func.coalesce(func.sum(Dataset.size_bytes), 0)).where(
                        Dataset.organization_id == organization_id,
                        Dataset.deleted_at.is_(None),
                    )
                )
            ).scalar_one()
        )
        storage_bytes = doc_bytes + ds_bytes

        docs_count = int(
            (
                await self.db.execute(
                    select(func.count(Document.id)).where(
                        Document.organization_id == organization_id,
                        Document.deleted_at.is_(None),
                    )
                )
            ).scalar_one()
        )
        ai_tokens = await self.repo.sum_units(
            organization_id=organization_id, usage_type="llm_tokens"
        )
        workflow_execs = int(
            (
                await self.db.execute(
                    select(func.count(WorkflowRun.id)).where(
                        WorkflowRun.organization_id == organization_id
                    )
                )
            ).scalar_one()
        )
        agent_execs = int(
            (
                await self.db.execute(
                    select(func.count(AgentRun.id)).where(
                        AgentRun.organization_id == organization_id
                    )
                )
            ).scalar_one()
        )

        return UsageOverviewOut(
            storage_used_bytes=storage_bytes,
            storage_used_gb=round(storage_bytes / (1024**3), 4),
            storage_limit_gb=float(quotas["storage_gb"]),
            ai_tokens_used=ai_tokens,
            ai_tokens_limit=int(quotas["ai_tokens"]),
            documents_processed=docs_count,
            documents_limit=int(quotas["docs"]),
            workflow_executions=workflow_execs,
            workflow_limit=int(quotas["workflows"]),
            agent_executions=agent_execs,
        )

    async def list_ai_usage(self, *, organization_id: uuid.UUID) -> list[UsageRecord]:
        return await self.repo.list_by_types(
            organization_id=organization_id,
            usage_types=("llm_tokens", "embedding_tokens"),
        )

    async def list_storage_usage(self, *, organization_id: uuid.UUID) -> list[UsageRecord]:
        return await self.repo.list_by_types(
            organization_id=organization_id,
            usage_types=("storage_bytes", "ocr_pages"),
        )

    async def list_execution_usage(self, *, organization_id: uuid.UUID) -> list[UsageRecord]:
        records = await self.repo.list_by_types(
            organization_id=organization_id,
            usage_types=("workflow_compute", "agent_execution"),
        )
        if not records:
            agent_ai = await self.repo.list_by_types(
                organization_id=organization_id,
                usage_types=("llm_tokens",),
            )
            return [r for r in agent_ai if r.module == "agents"]
        return records
