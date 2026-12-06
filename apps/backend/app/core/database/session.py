"""Single managed async SQLAlchemy engine and session factory per process."""

from __future__ import annotations

from typing import Any

from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config.logging_config import get_logger
from app.core.config.settings import Settings, get_settings

logger = get_logger("app.database")


def _enable_sqlite_foreign_keys(dbapi_connection: Any, _connection_record: Any) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


class DatabaseManager:
    """Lifecycle-managed singleton wrapper holding one AsyncEngine per process."""

    def __init__(self) -> None:
        self._engine: AsyncEngine | None = None
        self._session_factory: async_sessionmaker[AsyncSession] | None = None
        self._configured_url: str | None = None

    def initialize(self, settings: Settings | None = None) -> AsyncEngine | None:
        cfg = settings or get_settings()
        url = cfg.normalized_database_url
        if not url:
            logger.warning("DATABASE_URL is not configured; database-dependent endpoints disabled")
            return None

        if self._engine is not None and self._configured_url == url:
            return self._engine

        engine_kwargs: dict[str, Any] = {
            "echo": cfg.db_echo,
            "future": True,
        }
        if cfg.is_postgres:
            engine_kwargs.update(
                pool_size=cfg.db_pool_size,
                max_overflow=cfg.db_max_overflow,
                pool_timeout=cfg.db_pool_timeout,
                pool_recycle=cfg.db_pool_recycle,
                pool_pre_ping=True,
            )

        engine = create_async_engine(url, **engine_kwargs)
        if url.startswith("sqlite"):
            event.listen(engine.sync_engine, "connect", _enable_sqlite_foreign_keys)

        self._engine = engine
        self._session_factory = async_sessionmaker(
            bind=engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
        self._configured_url = url
        return self._engine

    @property
    def engine(self) -> AsyncEngine | None:
        if self._engine is None:
            self.initialize()
        return self._engine

    @property
    def session_factory(self) -> async_sessionmaker[AsyncSession] | None:
        if self._session_factory is None:
            self.initialize()
        return self._session_factory

    async def dispose(self) -> None:
        if self._engine is not None:
            await self._engine.dispose()
        self._engine = None
        self._session_factory = None
        self._configured_url = None


db_manager = DatabaseManager()


def get_engine() -> AsyncEngine | None:
    return db_manager.engine


def get_session_factory() -> async_sessionmaker[AsyncSession] | None:
    return db_manager.session_factory
