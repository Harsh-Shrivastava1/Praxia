"""Transaction helpers and PostgreSQL Row Level Security (RLS) session context."""

from __future__ import annotations

import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings


async def set_rls_context(
    session: AsyncSession,
    *,
    user_id: uuid.UUID | str | None = None,
    organization_id: uuid.UUID | str | None = None,
) -> None:
    """Bind transaction-local user and organization GUCs on PostgreSQL connections."""
    settings = get_settings()
    if not settings.enable_rls_context:
        return
    bind = session.get_bind()
    if bind is None or bind.dialect.name != "postgresql":
        return

    uid_val = str(user_id) if user_id is not None else ""
    org_val = str(organization_id) if organization_id is not None else ""
    await session.execute(
        text(
            "SELECT set_config('app.current_user_id', :uid, true), "
            "set_config('app.current_org_id', :org_id, true)"
        ),
        {"uid": uid_val, "org_id": org_val},
    )
