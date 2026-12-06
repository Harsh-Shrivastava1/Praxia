# Praxia — Complete Database Integration, Mock Removal & QA Report

**Report Date:** 2026-12-06  
**Target Stack:** React 19 / TypeScript (`apps/frontend`) + FastAPI / SQLAlchemy 2.0 Async (`apps/backend`) + Supabase PostgreSQL 17.12 (`pgvector` 0.8.2) + Groq AI (`openai/gpt-oss-120b`)  

---

## 1. Status Legend & Executive Summary

| Verification Area | Status | Notes |
|---|---|---|
| Supabase PostgreSQL Connectivity & Session Pooler | **FIXED AND VERIFIED** | IPv6 direct host unreachable on IPv4 network (`10051`); configured IPv4 Session Pooler (`aws-1-ap-southeast-1.pooler.supabase.com:5432`, SSL required) + Windows `SelectorEventLoop` runtime adapter. |
| Schema Inspection & Alembic Alignment (`45` tables) | **FIXED AND VERIFIED** | Inspected clean `public` schema (`0` prior tables); applied 3 migrations; materialized 2 missing deferred FKs & pgvector HNSW index; `alembic check` returns zero diff. |
| RLS & PostgREST Security Lockdown | **FIXED AND VERIFIED** | Enabled RLS across all 46 `public` tables (45 domain tables + `alembic_version`), revoked `anon`/`authenticated` table privileges (`401` on PostgREST), verified cross-org API (`403`) & SQL `NOBYPASSRLS` row filtering. |
| Frontend Mock Data & `USE_MOCK_DATA` Removal | **FIXED AND VERIFIED** | Deleted `apps/frontend/src/services/mock/{mockDatabase.ts,seedData.ts}`, removed `VITE_USE_MOCK_DATA`, hardcoded `SAMPLE_SERIES`/`MODULE_MIX`, and demo fallbacks across 29 files. |
| Groq AI Service & All Module Integrations | **PASSED** | Verified live `/ai/provider-status`, `/ai/test`, Docs, Data, Research, Agents (LangGraph + approval), Workflows (AI node + DAG validate), Insights (metrics + PDF export), and Assistant against Supabase + Groq. |
| Persistence Across Application Restart | **PASSED** | Killed and restarted Uvicorn (`127.0.0.1:8000`); verified all 9 created entities across Supabase PostgreSQL still load accurately via fresh login. |
| Python IDE / Pyrefly & Build Tooling | **FIXED AND VERIFIED** | Added `.vscode/settings.json` & `[tool.pyrefly]`; resolved Pyrefly type errors & Ruff/Mypy/TSC/ESLint checks (`0` errors). |
| Live Interactive Chrome Browser Automation | **BLOCKED** | Chrome `DevToolsActivePort` is not active on the host (`C:\Users\hshri\AppData\Local\Google\Chrome\User Data\DevToolsActivePort` missing). Live HTTP + CORS + SPA HTML serving verified instead. |
| Supabase Storage (`STORAGE_BACKEND=supabase`) | **INCOMPLETE** | Only `SUPABASE_URL` & `SUPABASE_PUBLISHABLE_KEY` were provided; `SUPABASE_SERVICE_ROLE_KEY` & bucket name are required for remote bucket uploads. `STORAGE_BACKEND=local` persists file metadata in Supabase PostgreSQL cleanly. |

---

## 2. Existing Supabase Schema Inspection (Pre-Migration)

- **Extensions Present Before Migration:** `pg_stat_statements`, `pgcrypto`, `plpgsql`, `supabase_vault`, `uuid-ossp`; `vector` (`0.8.2`) available for installation.
- **`public` Schema State Before Migration:** `0` tables, `0` columns, `0` RLS policies.
- **Supabase Internal Schemas Observed:** `auth`, `realtime`, `storage` (`buckets = []`), `vault` — excluded cleanly from Alembic management via `apps/backend/alembic/env.py` (`include_object`).
- **Pre-existing Mock Records in DB:** None (`0` rows).

---

## 3. Tables Created, Modified & Migrated

All **45 application tables** (plus `alembic_version`) were provisioned safely via 3 sequential Alembic migrations:

1. `20261203_1336_74b637fa57b3_initial_praxia_schema.py`:
   - Installed `CREATE EXTENSION IF NOT EXISTS vector`.
   - Created Identity/Workspace tables (`users`, `user_sessions`, `password_reset_tokens`, `user_settings`, `organizations`, `organization_members`, `organization_invitations`, `audit_logs`, `projects`, `project_members`), Docs (`document_folders`, `documents`, `document_versions`, `document_chunks`, `document_embeddings`), Data (`datasets`, `dataset_columns`, `dataset_analyses`, `dataset_analysis_results`), Research (`research_projects`, `research_questions`, `research_sources`, `research_findings`, `research_notes`), Agents (`agents`, `agent_versions`, `agent_tools`, `agent_runs`, `agent_run_steps`, `agent_evaluations`), Flow (`workflows`, `workflow_nodes`, `workflow_edges`, `workflow_runs`, `workflow_execution_logs`), Insights (`dashboards`, `dashboard_widgets`, `reports`, `report_sections`), Conversations (`conversations`, `messages`, `message_attachments`), Governance (`notifications`, `activity_logs`, `usage_records`).
2. `20261203_1338_8e4f9a2b1c3d_postgresql_rls_policies.py`:
   - Enabled RLS (`praxia_org_isolation`) on all 37 tenant module tables keyed on `current_setting('app.current_org_id', true)::uuid`.
3. `20261206_1335_9c2d4e6f8a1b_supabase_schema_alignment_and_rls.py`:
   - **Aligned 2 missing deferred foreign keys** detected by `alembic check`: `fk_user_settings_default_org` (`user_settings.default_organization_id -> organizations.id ON DELETE SET NULL`) and `fk_agents_active_version_id` (`agents.active_version_id -> agent_versions.id ON DELETE SET NULL`).
   - Added `ix_document_embeddings_embedding_hnsw` (`USING hnsw (embedding vector_cosine_ops)`).
   - Revoked `anon` and `authenticated` table/sequence privileges in schema `public` (+ `ALTER DEFAULT PRIVILEGES`).
   - Enabled RLS on the remaining 8 tables (`users`, `user_sessions`, `password_reset_tokens`, `user_settings`, `organizations`, `organization_members`, `organization_invitations`, `audit_logs`) and `alembic_version` (all `46` `public` tables have `rowsecurity = true`).

---

## 4. Backend & Frontend Synchronization Changes

### Backend Changes (`apps/backend/`)
- `app/core/runtime.py` (**created**): Provides `selector_loop_factory()` so `uvicorn` on Windows runs `asyncio.SelectorEventLoop` cleanly with async `psycopg` (`postgresql+psycopg://...`).
- `alembic/env.py`: Uses `asyncio.SelectorEventLoop` on Windows (`win32`), ignores `ix_document_embeddings_embedding_hnsw` during SQLite/ORM checks, and fixes `_render_item` return annotation (`str | Literal[False]`).
- `app/core/config/settings.py` & `.env.example`: Added `supabase_publishable_key` setting; updated `apps/backend/.env` securely (`DATABASE_URL` pointing to Supabase IPv4 Session Pooler with `?sslmode=require`, `ENABLE_RLS_CONTEXT=true`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`; zero hardcoded secrets).
- `app/ai/providers/groq_provider.py`, `app/ai/orchestration/agent_graph.py`, `app/processing/datasets/profiler.py`, `app/processing/documents/extractor.py`, `app/main.py`: Resolved Pyrefly type errors, `AsyncGenerator[None]` lifespan annotation, and `mypy`/Ruff alignment.
- `pyproject.toml` & root `.vscode/settings.json`, `package.json`: Configured Pyrefly interpreter (`apps/backend/.venv/Scripts/python.exe`) and updated `dev:api`, `lint:api`, `typecheck:api`, `test:api` scripts.

### Frontend Mock Data Removal & API Wiring (`apps/frontend/`)
- **Removed Files:** `apps/frontend/src/services/mock/mockDatabase.ts`, `apps/frontend/src/services/mock/seedData.ts`.
- **Modified Config/Core:** Removed `VITE_USE_MOCK_DATA` & `USE_MOCK_DATA` from `.env`, `.env.example`, `src/vite-env.d.ts`, `src/lib/apiClient.ts`, `src/stores/useAppStore.ts`, `src/app/router/AppRouter.tsx`, and rewrote `src/services/adapters/praxiaService.ts` to route exclusively to FastAPI REST services.
- **Modified Pages & Components (zero mock fallbacks / zero hardcoded charts):** `AppSidebar.tsx`, `TopBar.tsx`, `WorkspaceSwitcher.tsx`, `AuthLayout.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `ForgotPasswordPage.tsx`, `DashboardPage.tsx`, `MyWorkPage.tsx`, `ProjectsPage.tsx`, `DocsPage.tsx`, `DocumentDetailPage.tsx`, `DocumentUploadDialog.tsx`, `DocumentComparisonView.tsx`, `DataPage.tsx`, `DatasetDetailPage.tsx`, `DatasetUploadDialog.tsx`, `ResearchPage.tsx`, `ResearchDetailPage.tsx`, `AgentsPage.tsx`, `AgentDetailPage.tsx`, `AgentWizardDialog.tsx`, `FlowPage.tsx`, `WorkflowBuilderPage.tsx`, `InsightsPage.tsx` (removed `SAMPLE_SERIES`, `MODULE_MIX`), `GuidedReportDialog.tsx`, `AssistantPage.tsx`, `AssistantDrawer.tsx`, `ActivityPage.tsx`, and `SettingsPage.tsx`.

---

## 5. Verification Results & Security Checks Executed

| Check / Test Suite | Outcome | Observed Result Summary |
|---|---|---|
| `alembic upgrade head && alembic check` | **PASSED** | Applied `74b637fa57b3` -> `8e4f9a2b1c3d` -> `9c2d4e6f8a1b` to Supabase PostgreSQL 17.12; `No new upgrade operations detected.` |
| Supabase Schema & PostgREST Inspection | **PASSED** | `vector 0.8.2` active; `46/46` `public` tables have RLS enabled (`45` policies); PostgREST `/rest/v1/users` & `/rest/v1/projects` with publishable key return `401 permission denied`. |
| Direct PostgreSQL RLS Policy Isolation | **PASSED** | Verified via transaction-scoped `NOBYPASSRLS` role (`ROLLBACK` cleanly): empty GUC -> `0` rows; `org_a` GUC -> `>= 1` rows; `org_b` GUC -> `0` rows. |
| Frontend Build (`typecheck:web`, `lint:web`, `build:web`) | **PASSED** | `tsc --noEmit` (`0` errors), `eslint .` (`0` errors/warnings), `vite build` (`3132` modules built in `6.79s`). |
| Backend Static Analysis (`ruff`, `mypy`, `pyrefly`) | **PASSED** | `ruff check app tests` (`All checks passed!`), `mypy app` (`Success: no issues found in 164 source files`), `pyrefly check` (`0` errors, `0` warnings). |
| Backend Automated Tests (`pytest`) | **PASSED** | Offline suite: `16 passed, 1 skipped` (`11.73s`); live Groq suite (`PRAXIA_LIVE_GROQ_TEST=1` on `test_integration_and_groq.py`): `5 passed` (`4.40s`). |
| Live Full-Stack HTTP E2E on Supabase + Groq | **PASSED** | Verified `/health/ready` (`dialect=postgresql`), `401`/`403` isolation, `/ai/test` (`openai/gpt-oss-120b`), Docs upload/summarize/extract/chat/download, Data upload/stats/charts/Python analysis/query, Research AI plan/source/finding/AI report, Agent LangGraph + approval + feedback, Workflow DAG validate + `summarize_document` execution, Insights workspace metrics + dashboard + report + `%PDF` export, Assistant grounded doc chat, Notifications, Activity, and Search; cleaned up isolated test records afterward. |
| Post-Restart Supabase Persistence | **PASSED** | Restarted Uvicorn daemon cleanly; logged back in and retrieved all `9` test entities cleanly across Supabase before teardown. |
| Interactive Chrome DevTools Browser QA | **BLOCKED** | Subagent `browser` could not attach because `DevToolsActivePort` is not active on host Chrome. |

---

## 6. Remaining Gaps / Configuration Notes

1. **Chrome Remote Debugging (`BLOCKED` in agent session):** Start Chrome with remote debugging enabled (`chrome://inspect/#remote-debugging` / `DevToolsActivePort`) to run interactive automated browser QA, or sign up directly via `http://localhost:5173/register` and inspect manually.
2. **Supabase Private Object Storage (`INCOMPLETE` until service key provided):** Supply `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_STORAGE_BUCKET` in `apps/backend/.env` and set `STORAGE_BACKEND=supabase` when migrating binary uploads from `./storage` to Supabase Storage.
3. **Optional Services (`INCOMPLETE` until provisioned):** Configure `REDIS_URL`/`CELERY_BROKER_URL` for async Celery worker queues, `EMAIL_PROVIDER`/`EMAIL_API_KEY`/`EMAIL_FROM` for transactional emails, and `EMBEDDING_PROVIDER`/`EMBEDDING_MODEL` to populate dense `pgvector` embeddings.
