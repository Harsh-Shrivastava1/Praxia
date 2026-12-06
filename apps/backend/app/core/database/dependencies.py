"""FastAPI database session dependency with transaction boundary handling."""

from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.session import get_session_factory
from app.core.exceptions.errors import ServiceUnavailableError


async def get_db_session() -> AsyncIterator[AsyncSession]:
    """Provide a request-scoped async SQLAlchemy session with commit/rollback guarantees."""
    factory = get_session_factory()
    if factory is None:
        raise ServiceUnavailableError(
            "Database is not configured. Set DATABASE_URL in backend environment settings.",
            code="DATABASE_NOT_CONFIGURED",
        )

    async with factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
