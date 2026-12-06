# Praxia — Project Status

**Last Updated:** 2026-12-06  
**Current Phase:** **Supabase PostgreSQL Integration, Schema Alignment & Mock-Free Verification**  
**Status:** Full-stack Praxia (`apps/frontend/` + `apps/backend/`) is integrated end-to-end against **Supabase PostgreSQL 17.12 (`pgvector` 0.8.2)** and live **Groq AI (`openai/gpt-oss-120b`)**, with all legacy frontend mock/seed modules removed (`apps/frontend/src/services/mock/` deleted). Static analysis (`tsc`, `eslint`, `vite build`, `ruff`, `mypy`, `pyrefly`), 3 Alembic migrations + `alembic check`, 16 offline pytest tests + live Groq integration test, 11-step HTTP E2E + RLS + post-restart persistence checks passed. Chrome DevTools UI automation remains blocked on host `DevToolsActivePort`.

---

## Completed Milestones

### Phase 1 — Monorepo Foundation & Architecture Documentation
- Established modular monolith monorepo (`apps/frontend/`, `apps/backend/`, `packages/`, `infrastructure/`, `docs/`).
- Authored architecture, database, API, security, AI/RAG/agent, and seven module specification documents.

### Phase 2A — Initial Enterprise Frontend & Layout Fixes
- Built React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui application shell and all 7 module UIs.
- Fixed viewport-locked scrolling layout (`AppLayout`) and top-bar/navigation polish.

### Phase 3 — Complete FastAPI Backend & Frontend Live Integration
- Implemented modular FastAPI backend in `apps/backend/` covering all 7 modules with 105 OpenAPI endpoints under `/api/v1`.
- Modeled 45 SQLAlchemy 2 async tables across 3 Alembic migrations (`initial_praxia_schema`, `postgresql_rls_policies`, `supabase_schema_alignment_and_rls`).
- Added Groq-ready `LLMProvider` abstraction returning honest unconfigured (`503`) status when `GROQ_API_KEY` is absent (zero fake AI answers).
- Connected `apps/frontend/` directly to `/api/v1` via `praxiaService` (all legacy mock data & `VITE_USE_MOCK_DATA` toggles subsequently removed).
- Added optional `--profile local-db` (`pgvector/pgvector:pg16`) to `docker-compose.yml`.

### Phase 3B — Complete UI/UX Simplification, Product Experience & Workflow Redesign
- Conducted 12-dimension audit in [docs/UX_AUDIT.md](docs/UX_AUDIT.md) and designed redesign in [docs/UX_REDESIGN_PLAN.md](docs/UX_REDESIGN_PLAN.md).
- Rebuilt navigation IA into **Home** (`Overview`, `My Work`, `Projects`), **Workspace** (`Documents`, `Data`, `Research`), **Automation** (`AI Agents`, `Workflows`), **Outputs** (`Reports & Dashboards`), **Management** (`Activity`, `Team`, `Notifications`), plus persistent **AI Assistant** (`AppSidebar` pill + `TopBar` slide-over drawer) and context-aware `+ Create` menu.
- Made Projects the central organizing hub (`activeProjectId` context, 8 project workspace tabs, auto-linked resource creation).
- Implemented Guided Workflows A–F (Docs, Data, Research, Agents 2-level wizard, Simple Workflow Wizard + React Flow canvas, Guided Report Dialog) and skippable 5-step `OnboardingDialog`.
- Added standardized shared UX primitives (`Breadcrumbs`, `FilterToolbar`, `DataTable`, `ResourceCard`, `ConfirmationDialog`, `ResourceDetailsPanel`, `ActivityTimeline`, `Stepper`, `ContextSelector`, `ProcessingNotice`, `StatusBadge`).

---

## Module & Platform Readiness Matrix

| Module / Layer | Design Docs | Database Schema | Backend API | Frontend UI (Live `/api/v1` + Guided UX) | Local Verification |
|---|---|---|---|---|---|
| **Praxia Workspace** (`Overview`, `My Work`, `Projects`, `Team`, `Activity`, `Notifications`, `Settings`) | Complete | Implemented (Alembic + RLS) | Implemented (RBAC, Projects, Search, Activity) | Complete (Redesigned hub + RBAC) | `typecheck`, `lint`, `build`, `ruff`, `mypy`, `pytest` |
| **Praxia Docs** | Complete | Implemented (5 tables) | Implemented (Upload, Parse, Chunk, Summarize) | Complete (5-tab detail + Upload wizard) | Verified via typecheck/lint/build & backend suite |
| **Praxia Data** | Complete | Implemented (4 tables) | Implemented (`pandas`/`scipy` deterministic stats) | Complete (Verified Stats vs AI Explanation + Charting) | Verified via typecheck/lint/build & backend suite |
| **Praxia Research** | Complete | Implemented (5 tables) | Implemented (Sessions, Sources, Findings, Synthesis) | Complete (5-stage `Stepper` + Guided Dialog) | Verified via typecheck/lint/build & backend suite |
| **Praxia Agents** | Complete | Implemented (6 tables) | Implemented (Agents, Versions, Runs, Approvals) | Complete (5-step Wizard + Advanced disclosure) | Verified via typecheck/lint/build & backend suite |
| **Praxia Flow** | Complete | Implemented (5 tables) | Implemented (DAGs, Runs, Logs, Approvals) | Complete (`SimpleWorkflowWizard` + Visual Canvas) | Verified via typecheck/lint/build & backend suite |
| **Praxia Insights** | Complete | Implemented (4 tables) | Implemented (Dashboards, Widgets, Reports, Exports) | Complete (`GuidedReportDialog` + Dashboard Builder) | Verified via typecheck/lint/build & backend suite |
| **Praxia AI Assistant** | Complete | Implemented (`conversations`, `messages`, `message_attachments`) | Implemented (Scoped context + streaming/honest status) | Complete (`AssistantPage` + Persistent `AssistantDrawer`) | Verified via typecheck/lint/build & backend suite |

---

## Environment & External Integration Status

1. **Supabase PostgreSQL 17.12 + `pgvector` 0.8.2:** Connected via Supabase IPv4 Session Pooler (`postgresql+psycopg://...sslmode=require`), all 3 Alembic migrations applied cleanly (`alembic check` = 0 diff), RLS active on all 46 `public` tables, and PostgREST `anon`/`authenticated` privileges revoked.
2. **Groq AI (`openai/gpt-oss-120b`):** Configured in `apps/backend/.env`; verified live via `/api/v1/ai/provider-status`, `/api/v1/ai/test`, Docs, Data, Research, Agents, Flow, Insights, and Assistant.
3. **Storage Backend (`local` vs `supabase`):** `SUPABASE_URL` & `SUPABASE_PUBLISHABLE_KEY` are configured; `STORAGE_BACKEND=local` remains active with PostgreSQL file metadata persistence until `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_STORAGE_BUCKET` are supplied.
4. **Redis + Celery / Email / OAuth:** Optional background worker & transactional email services remain inactive (`EMAIL_PROVIDER`, `REDIS_URL`) until configured.
5. **Interactive Chrome Browser QA:** Blocked in this environment because Chrome remote debugging (`DevToolsActivePort`) is unavailable (`browser` subagent could not attach).
