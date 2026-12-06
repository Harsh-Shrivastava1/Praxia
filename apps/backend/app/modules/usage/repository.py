"""Repository for metering usage_records and aggregating workspace quotas."""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.usage.models import UsageRecord


class UsageRepository:
    """Records and aggregates metered platform usage."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create(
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
        record = UsageRecord(
            organization_id=organization_id,
            project_id=project_id,
            user_id=user_id,
            module=module,
            usage_type=usage_type,
            request_type=request_type,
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
        self.db.add(record)
        await self.db.flush()
        return record

    async def sum_units(self, *, organization_id: uuid.UUID, usage_type: str) -> int:
        stmt = select(func.coalesce(func.sum(UsageRecord.total_units), 0)).where(
            UsageRecord.organization_id == organization_id,
            UsageRecord.usage_type == usage_type,
        )
        return int((await self.db.execute(stmt)).scalar_one())

    async def list_by_types(
        self,
        *,
        organization_id: uuid.UUID,
        usage_types: tuple[str, ...],
        limit: int = 50,
    ) -> list[UsageRecord]:
        stmt = (
            select(UsageRecord)
            .where(
                UsageRecord.organization_id == organization_id,
                UsageRecord.usage_type.in_(usage_types),
            )
            .order_by(UsageRecord.created_at.desc())
            .limit(limit)
        )
        return list((await self.db.execute(stmt)).scalars().all())
