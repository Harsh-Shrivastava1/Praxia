"""Repository for ActivityLog and AuditLog."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.activity.models import ActivityLog, AuditLog


class ActivityRepository:
    """Data-access layer for workspace activity and security audit logs."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_activity(
        self,
        *,
        organization_id: uuid.UUID,
        project_id: uuid.UUID | None,
        actor_user_id: uuid.UUID | None,
        actor_name: str,
        action: str,
        resource: str,
        resource_type: str,
        resource_id: uuid.UUID | None,
        module: str,
        status: str = "success",
        metadata_json: dict[str, Any] | None = None,
    ) -> ActivityLog:
        entry = ActivityLog(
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
            metadata_json=metadata_json or {},
        )
        self.db.add(entry)
        await self.db.flush()
        return entry

    async def create_audit(
        self,
        *,
        organization_id: uuid.UUID | None,
        user_id: uuid.UUID | None,
        event_type: str,
        resource_type: str,
        resource_id: str | None = None,
        outcome: str = "success",
        ip_address: str | None = None,
        user_agent: str | None = None,
        details_json: dict[str, Any] | None = None,
    ) -> AuditLog:
        entry = AuditLog(
            organization_id=organization_id,
            user_id=user_id,
            event_type=event_type,
            resource_type=resource_type,
            resource_id=resource_id,
            outcome=outcome,
            ip_address=ip_address,
            user_agent=user_agent,
            details_json=details_json or {},
        )
        self.db.add(entry)
        await self.db.flush()
        return entry

    async def list_activity(
        self,
        *,
        organization_id: uuid.UUID,
        module: str | None = None,
        project_id: uuid.UUID | None = None,
        offset: int = 0,
        limit: int = 25,
    ) -> tuple[list[ActivityLog], int]:
        filters = [ActivityLog.organization_id == organization_id]
        if module:
            filters.append(ActivityLog.module == module)
        if project_id:
            filters.append(ActivityLog.project_id == project_id)

        count_stmt = select(func.count(ActivityLog.id)).where(*filters)
        total = int((await self.db.execute(count_stmt)).scalar_one())

        stmt = (
            select(ActivityLog)
            .where(*filters)
            .order_by(ActivityLog.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        items = list((await self.db.execute(stmt)).scalars().all())
        return items, total
