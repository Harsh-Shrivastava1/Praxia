"""Service and cross-module helpers for recording and querying activity/audit events."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import ActivityLog, AuditLog
from app.modules.activity.repository import ActivityRepository


class ActivityService:
    """Domain service for activity timeline and immutable audit events."""

    def __init__(self, db: AsyncSession) -> None:
        self.repo = ActivityRepository(db)

    async def record_activity(
        self,
        *,
        organization_id: uuid.UUID,
        actor_user_id: uuid.UUID | None,
        actor_name: str,
        action: str,
        resource: str,
        resource_type: str,
        module: str,
        project_id: uuid.UUID | None = None,
        resource_id: uuid.UUID | None = None,
        status: str = "success",
        metadata_json: dict[str, Any] | None = None,
    ) -> ActivityLog:
        return await self.repo.create_activity(
            organization_id=organization_id,
            project_id=project_id,
            actor_user_id=actor_user_id,
            actor_name=actor_name,
            action=action,
            resource=resource,
            resource_type=resource_type,
            resource_id=resource_id,
            module=module,
            status=status,
            metadata_json=metadata_json,
        )

    async def record_audit(
        self,
        *,
        event_type: str,
        resource_type: str,
        organization_id: uuid.UUID | None = None,
        user_id: uuid.UUID | None = None,
        resource_id: str | None = None,
        outcome: str = "success",
        ip_address: str | None = None,
        user_agent: str | None = None,
        details_json: dict[str, Any] | None = None,
    ) -> AuditLog:
        return await self.repo.create_audit(
            organization_id=organization_id,
            user_id=user_id,
            event_type=event_type,
            resource_type=resource_type,
            resource_id=resource_id,
            outcome=outcome,
            ip_address=ip_address,
            user_agent=user_agent,
            details_json=details_json,
        )

    async def list_activity(
        self,
        *,
        organization_id: uuid.UUID,
        module: str | None = None,
        project_id: uuid.UUID | None = None,
        page: int = 1,
        page_size: int = 25,
    ) -> tuple[list[ActivityLog], int]:
        offset = (page - 1) * page_size
        return await self.repo.list_activity(
            organization_id=organization_id,
            module=module,
            project_id=project_id,
            offset=offset,
            limit=page_size,
        )
