"""AI telemetry and token usage ledger persistence helpers."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.providers.base import AIUsage
from app.modules.usage.service import UsageService


async def log_ai_usage(
    db: AsyncSession,
    *,
    organization_id: uuid.UUID,
    user_id: uuid.UUID | None,
    project_id: uuid.UUID | None,
    module: str,
    request_type: str,
    provider: str,
    model_name: str,
    usage: AIUsage | None,
    duration_ms: int,
    status: str,
    reference_id: uuid.UUID | None = None,
) -> None:
    """Persist AI usage event without claiming token counts if provider did not return them."""
    input_units = usage.input_tokens if (usage and usage.input_tokens is not None) else 0
    output_units = usage.output_tokens if (usage and usage.output_tokens is not None) else 0
    total_units = (
        usage.total_tokens
        if (usage and usage.total_tokens is not None)
        else (input_units + output_units)
    )
    service = UsageService(db)
    await service.record(
        organization_id=organization_id,
        project_id=project_id,
        user_id=user_id,
        module=module,
        usage_type="llm_tokens",
        request_type=request_type,
        provider=provider,
        model_name=model_name or None,
        input_units=input_units,
        output_units=output_units,
        total_units=total_units,
        duration_ms=duration_ms,
        status=status,
        reference_id=reference_id,
    )
