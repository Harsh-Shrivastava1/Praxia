# Praxia — Database Design

**Database Engine:** PostgreSQL 17 + `pgvector` 0.8.2 (Supabase PostgreSQL via IPv4 Session Pooler / direct IPv6); async SQLAlchemy 2 compatible isolated SQLite test support  
**Schema Status:** **Implemented & Verified on Supabase — 45 SQLAlchemy tables** registered in `app/core/database/models_registry.py` and managed via Alembic (`apps/backend/alembic/versions/`)

---

## 1. Schema & Migration Foundation

- **Initial Schema Migration:** `apps/backend/alembic/versions/20261203_1336_74b637fa57b3_initial_praxia_schema.py` creates all 45 relational and vector-ready tables across Core/Workspace, Docs, Data, Research, Agents, Flow, Insights, and Conversations (`CREATE EXTENSION IF NOT EXISTS vector`).
- **Tenant RLS Policies Migration:** `apps/backend/alembic/versions/20261203_1338_8e4f9a2b1c3d_postgresql_rls_policies.py` enables PostgreSQL Row-Level Security policies keyed by `app.current_org_id` across all 37 organization-scoped module tables.
- **Supabase Alignment & Security Lockdown Migration:** `apps/backend/alembic/versions/20261206_1335_9c2d4e6f8a1b_supabase_schema_alignment_and_rls.py` materializes the deferred foreign keys (`fk_user_settings_default_org`, `fk_agents_active_version_id`), creates the pgvector cosine HNSW index (`ix_document_embeddings_embedding_hnsw`), revokes direct PostgREST `anon`/`authenticated` privileges on `public.*`, and enables RLS across the remaining identity, organization, audit, and Alembic tables (all 46 `public` tables covered).
- **ORM Base & Session Layer:** Implemented in `apps/backend/app/core/database/` (`base.py`, `dependencies.py`, `models_registry.py`, `session.py`, `transaction.py`).

---

## 2. Multi-Tenant & Project-Centric Isolation Model

1. Every tenant-owned table stores `organization_id` referencing `organizations.id`.
2. Workspace modules (`documents`, `document_folders`, `document_embeddings`, `datasets`, `dataset_analyses`, `research_projects`, `agents`, `agent_runs`, `workflows`, `workflow_runs`, `dashboards`, `reports`, `conversations`, `activity_logs`, `usage_records`) also carry `project_id` referencing `projects.id` so projects act as the primary organizing workspace hub (`activeProjectId` in the frontend).
3. Soft deletion via `deleted_at` is applied on primary user-created workspace assets (`organizations`, `projects`, `document_folders`, `documents`, `datasets`, `research_projects`, `agents`, `workflows`, `dashboards`, `reports`, `conversations`).

---

## 3. Entity-Relationship Overview (45 Tables)

```mermaid
erDiagram
    users ||--o{ user_sessions : has
    users ||--o| user_settings : configures
    users ||--o{ password_reset_tokens : requests
    users ||--o{ organizations : owns
    organizations ||--o{ organization_members : has
    users ||--o{ organization_members : joins
    organizations ||--o{ organization_invitations : sends
    organizations ||--o{ projects : contains
    projects ||--o{ project_members : has
    organizations ||--o{ activity_logs : logs
    organizations ||--o{ audit_logs : audits
    organizations ||--o{ notifications : notifies
    organizations ||--o{ usage_records : meters

    projects ||--o{ document_folders : organizes
    projects ||--o{ documents : stores
    documents ||--o{ document_versions : versions
    documents ||--o{ document_chunks : splits
    document_chunks ||--o{ document_embeddings : embeds

    projects ||--o{ datasets : holds
    datasets ||--o{ dataset_columns : profiles
    datasets ||--o{ dataset_analyses : runs
    dataset_analyses ||--o{ dataset_analysis_results : produces

    projects ||--o{ research_projects : tracks
    research_projects ||--o{ research_questions : investigates
    research_projects ||--o{ research_sources : cites
    research_projects ||--o{ research_findings : records
    research_projects ||--o{ research_notes : documents

    projects ||--o{ agents : defines
    agents ||--o{ agent_versions : versions
    agent_versions ||--o{ agent_tools : binds
    agents ||--o{ agent_runs : executes
    agent_runs ||--o{ agent_run_steps : traces
    agent_runs ||--o{ agent_evaluations : scores

    projects ||--o{ workflows : automates
    workflows ||--o{ workflow_nodes : contains
    workflows ||--o{ workflow_edges : connects
    workflows ||--o{ workflow_runs : executes
    workflow_runs ||--o{ workflow_execution_logs : logs

    projects ||--o{ dashboards : hosts
    dashboards ||--o{ dashboard_widgets : renders
    projects ||--o{ reports : generates
    reports ||--o{ report_sections : composes

    projects ||--o{ conversations : scopes
    conversations ||--o{ messages : contains
    messages ||--o{ message_attachments : links
```

---

## 4. Storage, Vector Search & Runtime Boundaries

- **Document Vector Storage:** `document_embeddings` stores chunk vectors linked to both `document_chunks` and `documents`/`projects`/`organizations`. Full vector similarity indexing (`pgvector`) requires a PostgreSQL 16 + `pgvector` database (`docker-compose --profile local-db` or managed Supabase).
- **Binary Artifact Paths:** `documents`, `document_versions`, `datasets`, and `reports` store `storage_bucket` / `storage_path` (plus SHA-256 checksums on uploads), served through `app/integrations/storage/` (`local_storage.py` or `supabase_storage.py`).
- **Deterministic vs AI Data Separation:** `dataset_analysis_results` persists deterministic server-computed fields (`metrics_json`, `chart_spec_json`, `calculated_summary`) separately from AI fields (`ai_explanation`, `ai_provider`, `ai_model`).
