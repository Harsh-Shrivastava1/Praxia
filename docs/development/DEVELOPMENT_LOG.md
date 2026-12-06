# Praxia Development Log

Chronological record of engineering milestones, structural changes, decisions, and next steps.

---

## 2026-12-03 — Phase 1: Project Structure & Documentation Foundation

### Phase
**Phase 1 — Foundation (Project Structure and Documentation Only)**

### Work Completed
1. **Workspace Inspection:** Verified `d:\Website\Praxia` was an empty directory with no prior repository or conflicting work.
2. **Monorepo Directory Structure Created:**
   - Established `apps/frontend` (React 19 + TypeScript + Vite skeleton with `app/`, `components/`, `features/` for all 11 UI areas, `hooks/`, `lib/`, `services/`, `stores/`, `types/`, `utils/`, `styles/`).
   - Established `apps/backend` (FastAPI modular monolith skeleton with `core/`, `api/v1/`, 13 bounded `modules/`, `ai/`, `processing/`, `workers/`, `integrations/`, `shared/`, `utils/`, `tests/`, `alembic/`).
   - Established `packages/` (`shared-types`, `shared-config`, `api-contracts`), `infrastructure/` (`docker`, `deployment`, `monitoring`, `scripts`), `docs/` (10 domain folders), and `.github/workflows/`.
3. **Configuration Templates & Manifests Created:**
   - Root: `.gitignore`, `.editorconfig`, `.prettierrc`, `.prettierignore`, `.env.example`, `package.json`, `docker-compose.yml`.
   - Packages: `tsconfig.base.json` in `@praxia/shared-config` and package manifests/READMEs across all three workspace packages.
   - Frontend (`apps/frontend`): `.env.example`, `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `README.md`, `src/features/README.md`.
   - Backend (`apps/backend`): `.env.example`, `pyproject.toml`, `requirements.txt`, `alembic.ini`, placeholder `app/main.py` and `app/api/v1/router.py`, and module/layer READMEs.
   - Infrastructure & CI: `Dockerfile.api`, `Dockerfile.web`, `.github/workflows/ci.yml.example`, and infrastructure READMEs.
4. **Comprehensive Documentation Authored:**
   - Root overview: `README.md`, `PROJECT_BLUEPRINT.md`, `PROJECT_STATUS.md`, `docs/README.md`.
   - Product: `PRODUCT_REQUIREMENTS.md`, `USER_FLOWS.md`.
   - Architecture: `SYSTEM_ARCHITECTURE.md` (addressing all 13 core platform design questions), `ARCHITECTURE_DECISIONS.md` (ADR-001 through ADR-010).
   - Database: `DATABASE_DESIGN.md` (including ER diagram, multi-tenancy, and RLS design) and `DATA_DICTIONARY.md` (24 core baseline entities + 6 supporting entities).
   - API: `API_DESIGN.md`, `API_ENDPOINT_CATALOG.md`.
   - Frontend & Backend: `FRONTEND_ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `BACKEND_ARCHITECTURE.md`, `BACKEND_CONVENTIONS.md`.
   - AI & Security: `AI_ARCHITECTURE.md`, `AGENT_ARCHITECTURE.md`, `RAG_ARCHITECTURE.md`, `SECURITY_GUIDELINES.md`.
   - Seven Module Specifications: `PRAXIA_DOCS.md`, `PRAXIA_DATA.md`, `PRAXIA_RESEARCH.md`, `PRAXIA_AGENTS.md`, `PRAXIA_FLOW.md`, `PRAXIA_INSIGHTS.md`, `PRAXIA_WORKSPACE.md`.
   - Development Governance: `DEVELOPMENT_ROADMAP.md` (Phases 1–10), `CONTRIBUTING.md`, `DEVELOPMENT_LOG.md`.
5. **Verification & Compliance Check:**
   - Verified zero application features, UI components, API handlers, DB tables, migrations, or AI integrations were implemented prematurely.
   - Verified zero real API keys, database secrets, or credentials exist in any file.

### Key Decisions Made
- Committed to a **Modular Monolith** (`ADR-001`) on FastAPI + PostgreSQL (`pgvector`) hosted on Supabase + Redis/Celery workers.
- Adopted **provider-independent AI routing** (`ADR-006`) and **LangGraph bounded orchestration** (`ADR-007`).
- Enforced **deterministic Python/DuckDB execution** for all Praxia Data calculations (zero LLM arithmetic, zero arbitrary host `exec`).
- Defined three-layer multi-tenancy combining API checks, repository tenant filters, and `SET LOCAL` PostgreSQL RLS.

### Pending Issues / Open Decisions
- Confirm `OD-1` (FastAPI-owned auth vs. Supabase Auth delegation) before starting Phase 2.
- Confirm `OD-4` (Transactional email provider) before Phase 3 invitations.
- Confirm `OD-2` (Embedding dimension lock), `OD-3` (Web search provider), and `OD-5` (PDF report renderer) ahead of Phases 4, 6, and 9 respectively.

### Next Steps
- **Stop and await user review/approval of Phase 1.**
- Upon explicit approval, initiate **Phase 2 — Core Platform** (Git init, dependency installation, Supabase & Redis wiring, Alembic initialization, auth/user/workspace foundation, and frontend shell).

---

## 2026-12-03 — Phase 1 Directory Naming Alignment

### Phase
**Phase 1 — Foundation (Directory Structure Refinement)**

### Work Completed
- Renamed `apps/web/` to `apps/frontend/` and `apps/api/` to `apps/backend/` while keeping all existing internal directories, manifests, configuration templates, and placeholders intact.
- Updated all workspace path references across root manifests, `.gitignore`, `.env.example` templates, `docker-compose.yml`, `infrastructure/docker/Dockerfile.*`, `.github/workflows/ci.yml.example`, `packages/api-contracts`, `README.md`, `PROJECT_BLUEPRINT.md`, `PROJECT_STATUS.md`, and `docs/`.
- Verified zero non-historical references to `apps/web` or `apps/api` remain and confirmed no application features were implemented.

---

## 2026-12-03 — Phase 2A: Complete Frontend Application (Demonstration Mode)

### Phase
**Phase 2A — Complete Enterprise SaaS Frontend (`apps/frontend/` Only)**

### Work Completed
1. **Dependencies & Tooling Setup:**
   - Configured Tailwind CSS v4 (`src/styles/globals.css`), `tsconfig.app.json` + `tsconfig.node.json` project references, `components.json` (`new-york`, `lucide`), and 36 `shadcn/ui` primitives under `src/components/ui/`.
   - Pinned `sonner.tsx` to `theme="light"` (light-mode-only initial release) and pointed all `shadcn/ui` `cn` imports to `@/lib/utils`.
   - Added `react-hook-form`, `@hookform/resolvers`, `zod`, `date-fns`, `sonner`, `cmdk`, `vaul`, `react-day-picker`, and `@xyflow/react`.
2. **Application Shell & Navigation:**
   - Implemented collapsible `AppSidebar` (with mobile `Sheet` drawer and collapsed `Tooltip` hints), `WorkspaceSwitcher`, `TopBar` (breadcrumbs, notifications popover, user menu), `CommandPalette` (`Ctrl+K`/`⌘K`), `GlobalSearchDialog`, `AppLayout`, and `ErrorBoundary`.
3. **Domain Types & Isolated Mock Layer:**
   - Created typed domain models in `src/types/`, deterministic CSV & descriptive statistics helpers in `src/utils/analytics.ts`, seed data (`seedData.ts`), stateful CRUD mock service (`mockDatabase.ts`), unified adapter (`praxiaService.ts`), and future REST foundation (`apiClient.ts`).
4. **Implemented Pages & All Seven Modules:**
   - Auth previews: `/login`, `/register`, `/forgot-password`.
   - Core: `/dashboard`, `/projects`, `/projects/:projectId`, `/assistant`.
   - Modules: `/docs`, `/docs/:documentId`, `/data`, `/data/:datasetId`, `/research`, `/research/:researchId`, `/agents`, `/agents/:agentId`, `/flow`, `/flow/:workflowId/builder`, `/insights`.
   - Management: `/workspace`, `/team`, `/activity`, `/notifications`, `/settings`.
5. **Documentation & Verification:**
   - Created `docs/frontend/FRONTEND_IMPLEMENTATION.md` and updated `README.md`, `PROJECT_STATUS.md`, `FRONTEND_ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `PRODUCT_REQUIREMENTS.md`, `DEVELOPMENT_ROADMAP.md`, and `docs/README.md`.
   - Passed `npm run typecheck:web`, `npm run lint:web` (0 errors, 0 warnings), and `npm run build:web`.

### Decisions & Deviations Documented
- Aligned sidebar navigation labels to Phase 2A specification (`Overview`, `Projects`, `AI Assistant`, six module entries, `Activity`, `Team`, `Notifications`, `Settings`).
- Kept `apps/backend/` completely untouched in Phase 2A; clearly labeled all analytics explanations, agent executions, workflow runs, and local uploads as demonstration data.

### Phase 3 — FastAPI Backend Engineering & Live Frontend Connection (2026-12-03)
- Implemented complete FastAPI modular monolith in `apps/backend/` covering Workspace, Docs, Data, Research, Agents, Flow, Insights, Search, Dashboard, and AI Assistant across 105 OpenAPI routes (`/api/v1`).
- Defined 45 SQLAlchemy 2 async models and created Alembic migrations `20261203_1336_74b637fa57b3_initial_praxia_schema.py` and `20261203_1338_8e4f9a2b1c3d_postgresql_rls_policies.py` (PostgreSQL RLS policies).
- Integrated Groq via `LLMProvider` abstraction; ensured unconfigured `GROQ_API_KEY` returns clean `503` provider-unavailable errors rather than fabricated AI text.
- Connected `apps/frontend/` to `/api/v1` via `praxiaService` with `VITE_USE_MOCK_DATA=false` default and updated `docker-compose.yml` with optional `--profile local-db` (`pgvector/pgvector:pg16`).
- Verified backend quality (`ruff`, `mypy` across 163 source files, `pytest`).

### Phase 3B — Complete UI/UX Simplification, Product Experience & Workflow Redesign (2026-12-03)
- Authored [docs/UX_AUDIT.md](../UX_AUDIT.md) (12-dimension UX critique) and [docs/UX_REDESIGN_PLAN.md](../UX_REDESIGN_PLAN.md).
- Restructured sidebar & top-bar IA (`Home`, `Workspace`, `Automation`, `Outputs`, `Management`), added `/my-work`, context-aware `GlobalCreateMenu`, `GlobalSearchDialog` & `CommandPalette` enhancements, resolved `Breadcrumbs`, and persistent `Ask AI` slide-over `AssistantDrawer`.
- Elevated Projects as the primary organizing workspace via `activeProjectId` (`useAppStore`, `useActiveProjectContext`), 8 workspace tabs on `ProjectDetailPage`, and automatic project association on resource creation.
- Delivered Guided Workflows A–F (`DocumentUploadDialog`, `DatasetUploadDialog` + verified/AI separation, 5-stage `ResearchDetailPage` stepper + `CreateResearchDialog`, 2-level `AgentWizardDialog`, `SimpleWorkflowWizard` + React Flow canvas, `GuidedReportDialog`), 5-step `OnboardingDialog`, and standardized shared primitives (`FilterToolbar`, `DataTable`, `ResourceCard`, `ConfirmationDialog`, `ResourceDetailsPanel`, `ActivityTimeline`, `Stepper`, `ContextSelector`, `ProcessingNotice`, `StatusBadge`).
- Updated frontend/backend/module/database/architecture documentation and re-verified full static + unit suites.

### Next Steps
- Provision live target-environment secrets (`DATABASE_URL`, `REDIS_URL`, `GROQ_API_KEY`, OAuth/email credentials) and run live browser E2E QA against a Chrome instance with remote debugging enabled.

---

## 2026-12-06 — Supabase PostgreSQL Integration, RLS Alignment, Mock Removal & Typing Cleanup

### Phase
**Supabase Production Database Integration & Full-Stack Verification**

### Work Completed
1. **Supabase PostgreSQL Connection & Windows Runtime Compatibility:**
   - Diagnosed IPv6-only resolution on `db.<ref>.supabase.co` (`OSError 10051` on IPv4-only Windows network) and connected via Supabase IPv4 Session Pooler (`aws-1-ap-southeast-1.pooler.supabase.com:5432`, PostgreSQL 17.12) in `apps/backend/.env`.
   - Added `apps/backend/app/core/runtime.py` (`selector_loop_factory`) and updated `alembic/env.py` and root `package.json` (`dev:api`) so async `psycopg` executes cleanly on Windows Python 3.14.
   - Added optional `supabase_publishable_key` field in `apps/backend/app/core/config/settings.py` and updated `.env.example`.
2. **Schema Inspection, Alignment & Security Hardening:**
   - Inspected Supabase `postgres` database prior to migrations (`0` existing tables in `public`; `vector 0.8.2` available).
   - Applied `74b637fa57b3_initial_praxia_schema.py` and `8e4f9a2b1c3d_postgresql_rls_policies.py`.
   - Detected 2 deferred `use_alter=True` foreign keys missing in PostgreSQL via `alembic check` (`fk_user_settings_default_org`, `fk_agents_active_version_id`) and created `20261206_1335_9c2d4e6f8a1b_supabase_schema_alignment_and_rls.py` to materialize both FKs, add the HNSW `pgvector` index, revoke PostgREST `anon`/`authenticated` `public` table/sequence privileges, and enable RLS on the remaining 8 application tables + `alembic_version`.
   - Verified `alembic check` reports zero pending changes and PostgREST queries with `sb_publishable_*` return `401` permission denied.
3. **Complete Mock & Legacy Demo Mode Removal:**
   - Deleted `apps/frontend/src/services/mock/mockDatabase.ts` and `apps/frontend/src/services/mock/seedData.ts`.
   - Removed `USE_MOCK_DATA`, `VITE_USE_MOCK_DATA`, `SAMPLE_SERIES`, `MODULE_MIX`, and demo fallbacks from `.env`, `.env.example`, `vite-env.d.ts`, `apiClient.ts`, `useAppStore.ts`, `AppRouter.tsx`, `praxiaService.ts`, and all 23 referencing UI/auth/navigation components.
4. **IDE / Python Typing Diagnostics Cleanup:**
   - Created `.vscode/settings.json` pointing to `apps/backend/.venv/Scripts/python.exe`.
   - Added `[tool.pyrefly]` and `[tool.pyrefly.errors]` to `apps/backend/pyproject.toml` and fixed type errors/deprecation warnings across `alembic/env.py`, `app/ai/orchestration/agent_graph.py`, `app/ai/providers/groq_provider.py`, `app/processing/datasets/profiler.py`, `app/processing/documents/extractor.py`, and `app/main.py`.
5. **Verification & Documentation:**
   - Verified frontend (`typecheck:web`, `lint:web`, `build:web`), backend static checks (`ruff`, `mypy`, `pyrefly` 0 errors / 0 warnings), automated tests (16 offline + live Groq test), 11-step HTTP E2E + RLS + post-restart persistence checks against live Supabase PostgreSQL + Groq, and authored `docs/quality/PRAXIA_COMPLETE_INTEGRATION_REPORT.md`.
