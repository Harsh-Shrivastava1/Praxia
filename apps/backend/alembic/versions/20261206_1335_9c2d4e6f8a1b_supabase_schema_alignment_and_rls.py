"""supabase_schema_alignment_and_rls

Revision ID: 9c2d4e6f8a1b
Revises: 8e4f9a2b1c3d
Create Date: 2026-12-06 13:35:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "9c2d4e6f8a1b"
down_revision: str | Sequence[str] | None = "8e4f9a2b1c3d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

USER_SCOPED_TABLES: tuple[tuple[str, str], ...] = (
    ("users", "id"),
    ("user_sessions", "user_id"),
    ("password_reset_tokens", "user_id"),
    ("user_settings", "user_id"),
)

ORG_SCOPED_TABLES: tuple[tuple[str, str], ...] = (
    ("organizations", "id"),
    ("organization_members", "organization_id"),
    ("organization_invitations", "organization_id"),
)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    # 1. Materialize deferred foreign keys skipped by CREATE TABLE use_alter=True
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_settings_default_org'
            ) THEN
                ALTER TABLE user_settings
                ADD CONSTRAINT fk_user_settings_default_org
                FOREIGN KEY (default_organization_id)
                REFERENCES organizations(id)
                ON DELETE SET NULL;
            END IF;
        END $$;
        """
    )
    op.execute(
        """
        DO $$
        BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = 'fk_agents_active_version_id'
            ) THEN
                ALTER TABLE agents
                ADD CONSTRAINT fk_agents_active_version_id
                FOREIGN KEY (active_version_id)
                REFERENCES agent_versions(id)
                ON DELETE SET NULL;
            END IF;
        END $$;
        """
    )

    # 2. Add pgvector HNSW cosine index for fast semantic retrieval when embeddings exist
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_document_embeddings_embedding_hnsw "
        "ON document_embeddings USING hnsw (embedding vector_cosine_ops)"
    )

    # 3. Lock down direct PostgREST access via anon/authenticated publishable keys
    op.execute("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated")
    op.execute("REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated")
    op.execute("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated")
    op.execute("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated")

    # 4. Complete RLS across remaining identity, workspace, audit, and Alembic metadata tables
    for table, user_col in USER_SCOPED_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"DROP POLICY IF EXISTS praxia_user_isolation ON {table}")
        op.execute(
            f"CREATE POLICY praxia_user_isolation ON {table} "
            f"USING ({user_col} = NULLIF(current_setting('app.current_user_id', true), '')::uuid) "
            f"WITH CHECK ({user_col} = NULLIF(current_setting('app.current_user_id', true), '')::uuid)"
        )

    for table, org_col in ORG_SCOPED_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"DROP POLICY IF EXISTS praxia_org_isolation ON {table}")
        op.execute(
            f"CREATE POLICY praxia_org_isolation ON {table} "
            f"USING ({org_col} = NULLIF(current_setting('app.current_org_id', true), '')::uuid) "
            f"WITH CHECK ({org_col} = NULLIF(current_setting('app.current_org_id', true), '')::uuid)"
        )

    op.execute("ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY")
    op.execute("DROP POLICY IF EXISTS praxia_audit_isolation ON audit_logs")
    op.execute(
        "CREATE POLICY praxia_audit_isolation ON audit_logs "
        "USING ("
        "organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid "
        "OR (organization_id IS NULL AND user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid)"
        ") "
        "WITH CHECK ("
        "organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid "
        "OR (organization_id IS NULL AND user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid)"
        ")"
    )

    op.execute("ALTER TABLE alembic_version ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    op.execute("ALTER TABLE alembic_version DISABLE ROW LEVEL SECURITY")
    op.execute("DROP POLICY IF EXISTS praxia_audit_isolation ON audit_logs")
    op.execute("ALTER TABLE audit_logs DISABLE ROW LEVEL SECURITY")

    for table, _ in ORG_SCOPED_TABLES:
        op.execute(f"DROP POLICY IF EXISTS praxia_org_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    for table, _ in USER_SCOPED_TABLES:
        op.execute(f"DROP POLICY IF EXISTS praxia_user_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")

    op.execute("DROP INDEX IF EXISTS ix_document_embeddings_embedding_hnsw")
    op.execute(sa.text("ALTER TABLE agents DROP CONSTRAINT IF EXISTS fk_agents_active_version_id"))
    op.execute(sa.text("ALTER TABLE user_settings DROP CONSTRAINT IF EXISTS fk_user_settings_default_org"))
