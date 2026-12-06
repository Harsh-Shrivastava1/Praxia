"""Alembic async environment configuration reading DATABASE_URL dynamically."""

from __future__ import annotations

import asyncio
import os
import sys
from logging.config import fileConfig
from typing import Literal

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

import app.core.database.base as base_types
from app.core.config.settings import get_settings
from app.core.database.models_registry import Base

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _resolve_url() -> str:
    override = os.environ.get("ALEMBIC_DATABASE_URL", "").strip()
    if override:
        if override.startswith("postgresql://"):
            return "postgresql+psycopg://" + override.removeprefix("postgresql://")
        return override
    url = get_settings().normalized_database_url
    if url:
        return url
    fallback = config.get_main_option("sqlalchemy.url") or ""
    return fallback


def _render_item(type_: str, obj: object, autogen_context: object) -> str | Literal[False]:
    """Render custom TypeDecorators cleanly in Alembic autogenerate migrations."""
    if type_ == "type":
        if isinstance(obj, base_types.GUID):
            autogen_context.imports.add("import app.core.database.base as app_types")  # type: ignore[attr-defined]
            return "app_types.GUID()"
        if isinstance(obj, base_types.JSONBType):
            autogen_context.imports.add("import app.core.database.base as app_types")  # type: ignore[attr-defined]
            return "app_types.JSONBType()"
        if isinstance(obj, base_types.VectorType):
            autogen_context.imports.add("import app.core.database.base as app_types")  # type: ignore[attr-defined]
            return f"app_types.VectorType({obj.dimensions})"
    return False


def include_object(
    object_: object,
    name: str | None,
    type_: str,
    reflected: bool,
    compare_to: object,
) -> bool:
    """Exclude Supabase internal schemas from Alembic management."""
    schema = getattr(object_, "schema", None)
    if schema in {"auth", "storage", "realtime", "extensions", "vault"}:
        return False
    if type_ == "index" and name == "ix_document_embeddings_embedding_hnsw":
        return False
    return True


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode (useful for verifying PostgreSQL DDL generation)."""
    url = _resolve_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_object=include_object,
        render_item=_render_item,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    is_sqlite = connection.dialect.name == "sqlite"
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        include_object=include_object,
        render_item=_render_item,
        render_as_batch=is_sqlite,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create async engine from resolved DATABASE_URL and run migrations."""
    url = _resolve_url()
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = url

    connectable = async_engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode via async SQLAlchemy engine."""
    if sys.platform == "win32":
        asyncio.run(run_async_migrations(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
