"""postgresql_rls_policies

Revision ID: 8e4f9a2b1c3d
Revises: 74b637fa57b3
Create Date: 2026-12-03 13:38:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "8e4f9a2b1c3d"
down_revision: str | Sequence[str] | None = "74b637fa57b3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TENANT_SCOPED_TABLES: tuple[str, ...] = (
    "projects",
    "project_members",
    "conversations",
    "messages",
    "message_attachments",
    "document_folders",
    "documents",
    "document_versions",
    "document_chunks",
    "document_embeddings",
    "datasets",
    "dataset_columns",
    "dataset_analyses",
    "dataset_analysis_results",
    "research_projects",
    "research_questions",
    "research_sources",
    "research_findings",
    "research_notes",
    "agents",
    "agent_versions",
    "agent_tools",
    "agent_runs",
    "agent_run_steps",
    "agent_evaluations",
    "workflows",
    "workflow_nodes",
    "workflow_edges",
    "workflow_runs",
    "workflow_execution_logs",
    "reports",
    "report_sections",
    "dashboards",
    "dashboard_widgets",
    "notifications",
    "activity_logs",
    "usage_records",
)


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    for table in TENANT_SCOPED_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY praxia_org_isolation ON {table} "
            "USING (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid) "
            "WITH CHECK (organization_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    for table in reversed(TENANT_SCOPED_TABLES):
        op.execute(f"DROP POLICY IF EXISTS praxia_org_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
