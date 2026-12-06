"""data_intelligence_platform

Revision ID: a1b2c3d4e5f6
Revises: 9c2d4e6f8a1b
Create Date: 2026-12-06 17:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from app.core.database import base as app_types

revision: str = "a1b2c3d4e5f6"
down_revision: str | Sequence[str] | None = "9c2d4e6f8a1b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NEW_TENANT_TABLES: tuple[str, ...] = (
    "dataset_qa_threads",
    "dataset_qa_messages",
    "report_exports",
)


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    # 1. Expand datasets columns & constraints safely
    with op.batch_alter_table("datasets", schema=None) as batch_op:
        batch_op.add_column(sa.Column("description", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("selected_sheet", sa.String(length=200), nullable=True))
        batch_op.add_column(
            sa.Column(
                "available_sheets_json",
                app_types.JSONBType(),
                nullable=False,
                server_default=sa.text("'[]'::jsonb") if is_pg else "[]",
            )
        )
        batch_op.add_column(
            sa.Column(
                "source_metadata_json",
                app_types.JSONBType(),
                nullable=False,
                server_default=sa.text("'{}'::jsonb") if is_pg else "{}",
            )
        )
        batch_op.add_column(sa.Column("parent_dataset_id", app_types.GUID(), nullable=True))
        batch_op.add_column(
            sa.Column("version_number", sa.Integer(), nullable=False, server_default="1")
        )
        batch_op.create_index(
            batch_op.f("ix_datasets_parent_dataset_id"), ["parent_dataset_id"], unique=False
        )

    if is_pg:
        op.execute(
            "ALTER TABLE datasets DROP CONSTRAINT IF EXISTS ck_datasets_valid_dataset_format"
        )
        op.execute(
            "ALTER TABLE datasets DROP CONSTRAINT IF EXISTS ck_datasets_valid_dataset_status"
        )
        op.execute(
            "ALTER TABLE datasets ADD CONSTRAINT ck_datasets_valid_dataset_format CHECK "
            "(file_format IN ('csv', 'tsv', 'xls', 'xlsx', 'xlsm', 'json', 'jsonl', "
            "'parquet', 'xml', 'sqlite', 'db', 'sql', 'pdf', 'docx', 'txt'))"
        )
        op.execute(
            "ALTER TABLE datasets ADD CONSTRAINT ck_datasets_valid_dataset_status CHECK "
            "(processing_status IN ('uploaded', 'validating', 'processing', "
            "'queued', 'profiling', 'ready', 'failed'))"
        )

    # 2. Expand dataset_columns metadata
    with op.batch_alter_table("dataset_columns", schema=None) as batch_op:
        batch_op.add_column(sa.Column("semantic_type", sa.String(length=50), nullable=True))
        batch_op.add_column(sa.Column("semantic_override", sa.String(length=50), nullable=True))
        batch_op.add_column(
            sa.Column("is_identifier", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(
            sa.Column("is_sensitive", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(sa.Column("null_pct", sa.Float(), nullable=False, server_default="0.0"))
        batch_op.add_column(
            sa.Column("duplicate_count", sa.Integer(), nullable=False, server_default="0")
        )
        batch_op.add_column(
            sa.Column(
                "distribution_json",
                app_types.JSONBType(),
                nullable=False,
                server_default=sa.text("'{}'::jsonb") if is_pg else "{}",
            )
        )

    # 3. Expand dataset_analyses & dataset_analysis_results
    with op.batch_alter_table("dataset_analyses", schema=None) as batch_op:
        batch_op.add_column(sa.Column("thread_id", app_types.GUID(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "filters_json",
                app_types.JSONBType(),
                nullable=False,
                server_default=sa.text("'{}'::jsonb") if is_pg else "{}",
            )
        )
        batch_op.add_column(
            sa.Column("is_saved", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.create_index(
            batch_op.f("ix_dataset_analyses_thread_id"), ["thread_id"], unique=False
        )

    with op.batch_alter_table("dataset_analysis_results", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("structured_answer_json", app_types.JSONBType(), nullable=True)
        )

    # 4. Create dataset_qa_threads, dataset_qa_messages, report_exports
    op.create_table(
        "dataset_qa_threads",
        sa.Column("organization_id", app_types.GUID(), nullable=False),
        sa.Column("project_id", app_types.GUID(), nullable=False),
        sa.Column("dataset_id", app_types.GUID(), nullable=False),
        sa.Column(
            "secondary_dataset_ids_json",
            app_types.JSONBType(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb") if is_pg else "[]",
        ),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("created_by", app_types.GUID(), nullable=False),
        sa.Column("id", app_types.GUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["dataset_id"], ["datasets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("dataset_qa_threads", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_dataset_qa_threads_dataset_id"), ["dataset_id"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_dataset_qa_threads_organization_id"), ["organization_id"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_dataset_qa_threads_project_id"), ["project_id"], unique=False
        )

    op.create_table(
        "dataset_qa_messages",
        sa.Column("organization_id", app_types.GUID(), nullable=False),
        sa.Column("thread_id", app_types.GUID(), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("structured_payload_json", app_types.JSONBType(), nullable=True),
        sa.Column("chart_spec_json", app_types.JSONBType(), nullable=True),
        sa.Column("analysis_id", app_types.GUID(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", app_types.GUID(), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["thread_id"], ["dataset_qa_threads.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("dataset_qa_messages", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_dataset_qa_messages_organization_id"),
            ["organization_id"],
            unique=False,
        )
        batch_op.create_index(
            batch_op.f("ix_dataset_qa_messages_thread_id"), ["thread_id"], unique=False
        )

    op.create_table(
        "report_exports",
        sa.Column("organization_id", app_types.GUID(), nullable=False),
        sa.Column("report_id", app_types.GUID(), nullable=False),
        sa.Column("export_format", sa.String(length=16), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("storage_path", sa.Text(), nullable=False),
        sa.Column("created_by", app_types.GUID(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", app_types.GUID(), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["report_id"], ["reports.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("report_exports", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_report_exports_organization_id"), ["organization_id"], unique=False
        )
        batch_op.create_index(
            batch_op.f("ix_report_exports_report_id"), ["report_id"], unique=False
        )

    if is_pg:
        op.execute("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated")
        op.execute("REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated")
        for tbl in NEW_TENANT_TABLES:
            op.execute(f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY")
            op.execute(f"DROP POLICY IF EXISTS praxia_tenant_isolation ON {tbl}")
            op.execute(
                f"CREATE POLICY praxia_tenant_isolation ON {tbl} "
                "USING (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid) "
                "WITH CHECK (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)"
            )


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"
    if is_pg:
        for tbl in NEW_TENANT_TABLES:
            op.execute(f"DROP POLICY IF EXISTS praxia_tenant_isolation ON {tbl}")
            op.execute(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY")

    op.drop_table("report_exports")
    op.drop_table("dataset_qa_messages")
    op.drop_table("dataset_qa_threads")

    with op.batch_alter_table("dataset_analysis_results", schema=None) as batch_op:
        batch_op.drop_column("structured_answer_json")

    with op.batch_alter_table("dataset_analyses", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_dataset_analyses_thread_id"))
        batch_op.drop_column("is_saved")
        batch_op.drop_column("filters_json")
        batch_op.drop_column("thread_id")

    with op.batch_alter_table("dataset_columns", schema=None) as batch_op:
        batch_op.drop_column("distribution_json")
        batch_op.drop_column("duplicate_count")
        batch_op.drop_column("null_pct")
        batch_op.drop_column("is_sensitive")
        batch_op.drop_column("is_identifier")
        batch_op.drop_column("semantic_override")
        batch_op.drop_column("semantic_type")

    if is_pg:
        op.execute(
            "ALTER TABLE datasets DROP CONSTRAINT IF EXISTS ck_datasets_valid_dataset_format"
        )
        op.execute(
            "ALTER TABLE datasets DROP CONSTRAINT IF EXISTS ck_datasets_valid_dataset_status"
        )
        op.execute(
            "ALTER TABLE datasets ADD CONSTRAINT ck_datasets_valid_dataset_format CHECK "
            "(file_format IN ('csv', 'xlsx'))"
        )
        op.execute(
            "ALTER TABLE datasets ADD CONSTRAINT ck_datasets_valid_dataset_status CHECK "
            "(processing_status IN ('queued', 'profiling', 'ready', 'failed'))"
        )

    with op.batch_alter_table("datasets", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_datasets_parent_dataset_id"))
        batch_op.drop_column("version_number")
        batch_op.drop_column("parent_dataset_id")
        batch_op.drop_column("source_metadata_json")
        batch_op.drop_column("available_sheets_json")
        batch_op.drop_column("selected_sheet")
        batch_op.drop_column("description")
