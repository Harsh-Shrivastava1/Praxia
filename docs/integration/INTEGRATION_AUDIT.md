# Praxia — Pre-Fix Full-Stack Integration Audit

**Audit Date:** 2026-12-06  
**Repository:** `d:\Website\Praxia`  
**Scope:** Complete read-only audit of `apps/frontend/`, `apps/backend/`, `packages/`, `infrastructure/`, and `docs/` prior to integration fixes.

---

## 1. Executive Summary

Contrary to root documentation (`README.md`, `PROJECT_STATUS.md`, `DEVELOPMENT_LOG.md`) which describes the repository as **Phase 2A (Frontend Demo Mode, Backend Untouched)**, both applications are substantially implemented:

- **Backend (`apps/backend/`):** FastAPI modular monolith (`app/main.py`) with 17 mounted `/api/v1` routers across 14 domain modules plus `health`, `ai`, and `search` (145 routes total), SQLAlchemy 2.0 async models with dialect-portable types (`GUID`, `JSONBType`, `VectorType`), two Alembic migrations (44 tables + PostgreSQL RLS policies), Groq SDK integration (`groq.AsyncGroq`), bounded LangGraph agent orchestration, deterministic Pandas/NumPy analytics, PyMuPDF/python-docx/OpenPyXL/pytesseract document extraction, PDF/DOCX/CSV/XLSX report exports, and 12 passing SQLite-backed pytest tests.
- **Frontend (`apps/frontend/`):** React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui (37 primitives) + TanStack Query v5 + Zustand v5 + React Router v7, wired to FastAPI `/api/v1` by default (`VITE_USE_MOCK_DATA=false` in `apiClient.ts`) through 14 typed API services under `src/services/api/` and `src/services/adapters/praxiaService.ts`.

However, deep inspection uncovered critical contract mismatches, security/authorization gaps, incomplete Groq health/test endpoints, broken UI-to-API flows, and stale documentation that must be resolved before Supabase integration.

---

## 2. Implemented Frontend Functionality

- **App Shell & Routing (`src/app/router/AppRouter.tsx`, `src/app/layouts/AppLayout.tsx`):**
  - Public routes: `/login`, `/register`, `/forgot-password`.
  - Authenticated routes (`AuthSessionGuard`): `/dashboard`, `/my-work`, `/projects`, `/projects/:projectId`, `/assistant`, `/docs`, `/docs/:documentId`, `/data`, `/data/:datasetId`, `/research`, `/research/:researchId`, `/agents`, `/agents/:agentId`, `/flow`, `/flow/:workflowId/builder`, `/insights`, `/workspace`, `/team`, `/activity`, `/notifications`, `/settings`.
- **State & Networking (`src/lib/apiClient.ts`, `src/stores/useAppStore.ts`, `src/lib/queryKeys.ts`):**
  - In-memory JWT access token (`inMemoryAccessToken`) with single-flight cookie refresh (`POST /auth/refresh`, `credentials: "include"`).
  - Non-sensitive active org/project IDs, recent work items, and onboarding flag persisted in `localStorage`.
  - Standard `{ success, data, message }` envelope unwrapping and normalized `ApiClientError`.
- **Feature Pages (`src/features/`):**
  - Workspace & Governance: Auth flows, `DashboardPage`, `MyWorkPage`, `WorkspacePage`, `TeamPage`, `ActivityPage`, `NotificationsPage`, `SettingsPage`, `OnboardingDialog`.
  - Projects & Modules: `ProjectsPage`, `ProjectDetailPage`, `DocsPage`, `DocumentDetailPage`, `DocumentComparisonView`, `DataPage`, `DatasetDetailPage`, `ResearchPage`, `ResearchDetailPage`, `AgentsPage`, `AgentDetailPage`, `AgentWizardDialog`, `FlowPage`, `WorkflowBuilderPage`, `SimpleWorkflowWizard`, `InsightsPage`, `GuidedReportDialog`, `AssistantPage`, `AssistantDrawer`.

---

## 3. Implemented Backend Functionality & Registered API Endpoints

All routes are mounted under `/api/v1` (`app/api/v1/router.py`), with Swagger/ReDoc at `/docs` and `/redoc` when `DEBUG=true`:

| Group | Router Prefix | Route Count | Key Capabilities |
|---|---|---:|---|
| **Health** | `/api/v1/health` | 3 | Liveness (`""`), DB readiness (`/ready`), infra status (`/services`) |
| **AI Infrastructure** | `/api/v1/ai` | 1 | `GET /status` (missing `/provider-status` & `POST /test`) |
| **Authentication** | `/api/v1/auth` | 7 | Register, login, rotating HttpOnly refresh cookie, logout, `/me`, forgot/reset password |
| **Users** | `/api/v1/users` | 4 | Profile GET/PATCH, user settings GET/PATCH |
| **Organizations** | `/api/v1/organizations`, `/api/v1/invitations` | 13 | Org CRUD, member role/removal, invitations, accept/reject |
| **Projects** | `/api/v1/projects` | 9 | Project CRUD, project members, cross-module `/resources` |
| **Documents** | `/api/v1/documents` | 19 | Folders CRUD, validated upload + PyMuPDF/DOCX/XLSX/CSV/image extraction, chunk search, signed download, AI summarize/extract/chat/compare |
| **Analytics** | `/api/v1/analytics` | 14 | Dataset upload + profiling, preview/schema/quality/statistics/charts, deterministic `AnalysisOperationRegistry` + NL query with AI explanation |
| **Research** | `/api/v1/research` | 15 | Research CRUD, AI/manual plan, sources (incl. Praxia Docs attachment), findings, notes, report compile |
| **Agents** | `/api/v1/agents` | 14 | Versioned agents CRUD, bounded LangGraph execution, approval/cancel, feedback |
| **Workflows** | `/api/v1/workflows` | 15 | Templates, DAG CRUD, cycle/node validator, execution engine, retry/cancel/logs |
| **Reports & Dashboards** | `/api/v1/dashboards`, `/api/v1/reports` | 13 | Workspace metrics, dashboard/widget CRUD, cross-module report generation, PDF/DOCX/CSV/XLSX export |
| **Conversations** | `/api/v1/conversations` | 8 | Assistant threads, cross-module authorized context, sync + SSE streaming chat, feedback |
| **Notifications** | `/api/v1/notifications` | 4 | Paginated list, mark read, mark all read, delete |
| **Activity** | `/api/v1/activity` | 1 | Paginated audit/activity feed |
| **Usage** | `/api/v1/usage` | 4 | Plan quotas overview + AI/storage/execution records |
| **Search** | `/api/v1/search` | 1 | Cross-module workspace search |

---

## 4. Frontend-to-Backend Mapping & Discrepancies

| Area | Frontend Service | Backend Endpoint(s) | Audit Findings |
|---|---|---|---|
| **AI Status / Test** | `aiStatusService.ts` | `/api/v1/ai/status` | Missing `GET /api/v1/ai/provider-status` (real connectivity tracking) and `POST /api/v1/ai/test`; `SettingsPage` lets users pick unimplemented providers (`openai`, `gemini`, `anthropic`) and lacks `defaultModel` input & connectivity test. |
| **Auth** | `authService.ts` | `/api/v1/auth/*` | `apiClient` `refreshAccessTokenSingleFlight` `catch` block omits `unauthorizedHandler()`; Zod validation mismatches (`RegisterPage` `workspaceName` allows 1 char vs backend min 2; `ForgotPasswordPage` token min 6 vs backend min 16); `422 VALIDATION_ERROR` details are hidden under generic `"Input validation failed"`. |
| **Documents** | `documentService.ts` | `/api/v1/documents/*` | `mapDocument` drops `title`, `mime_type`, `embedding_status`, `error_message`; `DocumentUploadDialog` & `DocsPage` list folders from all projects (causing 404); `DocumentComparisonView` defaults both selectors to same doc when 2 docs exist; `DocumentDetailPage` has duplicate React keys; `downloadFile` passes `credentials: "include"` unconditionally and lacks 401 refresh retry. |
| **Analytics** | `analyticsService.ts` | `/api/v1/analytics/*` | `DatasetDetailPage` computes stats & histograms client-side from truncated `preview_rows_json` instead of full-dataset backend `/statistics`, `/charts`, `/preview`, `/analyses` endpoints; `analyticsService` drops `question`, `metrics`, `summary_stats`, `quality_report`. |
| **Research** | `researchService.ts` | `/api/v1/research/*` | Maps backend `"verified"` -> `"sample_verified"` (`"Sample verified"` badge on live records); `ResearchDetailPage` fires `PATCH /research/{id}` on every keystroke with `plan`/`notes`/`report` fields that `researchService.update` silently drops; fires optimistic success toast before mutation completes; AI plan & AI report summary toggles are hardcoded `false`. |
| **Agents** | `agentService.ts` | `/api/v1/agents/*` | `AgentDetailPage` `"Approve & finish"` calls `POST /agents/{id}/execute` instead of `POST /agents/runs/{runId}/approve`, leaving paused runs stuck; `AgentService.approve_run` on backend also creates a duplicate run instead of resuming the paused run; missing `queryKeys.agents.all` invalidation after run/update. |
| **Workflows** | `workflowService.ts` | `/api/v1/workflows/*` | `WorkflowBuilderPage` executes stale server graph when dirty; no UI for `node.config` (`agent_id`, AI node instructions, `document_id`, `dataset_id`, `send_email`, `condition`); `node.config` typed as `Record<string, string>`; missing `flow.all`/`flow.detail` invalidation after run; backend missing AI workflow nodes (`summarize_document`, `extract_information`, `classify_content`, `generate_text`), conditional branching, and `http_request`/`generate_report` implementations. |
| **Insights** | `reportService.ts` | `/api/v1/dashboards/*`, `/api/v1/reports/*` | `GuidedReportDialog` passes `sections: []` in live mode (ignoring user section checkboxes) and omits `source_references` & `use_ai_narrative`; `InsightsPage` fires optimistic toasts before `updateDashMutation` succeeds and `updateDashboard` strips widget `id`/`config`/`data_source`; duplicate dashboard loses `dateRange`. |
| **Assistant** | `conversationService.ts` | `/api/v1/conversations/*` | `AssistantPage` maps workflow citations to `/workflows` (404/redirect instead of `/flow`); selected conversation ID is not reset on org switch; `Regenerate` sends a canned prompt string; file upload only records filename without extracting/attaching document; backend `_build_authorized_context` ignores `context_resource_ids`, skips project access checks on research/agents, omits `reports`, and does not trigger Python dataset calculation for `Data -> Assistant`. |
| **Workspace / Settings** | `organizationService.ts`, `userService.ts` | `/api/v1/organizations/*`, `/api/v1/users/*` | `WorkspacePage` & `SettingsPage` use uncontrolled `defaultValue` inputs that go stale when switching orgs or refreshing queries; `SettingsPage` usage progress lacks zero-division/clamp guards; `OnboardingDialog` stepper allows skipping workspace creation; `CreateProjectDialog` has member-loading race condition. |
| **TanStack Query** | `queryKeys.ts` | All | Zero `isError` / `error` handling on `useQuery` calls (failed fetches show misleading `"not found"` or empty states); many mutations lack `onError` handlers; `queryKeys.flow.templates` is not scoped by `organizationId`. |

---

## 5. Missing Endpoints, Mock Leakage & Configuration Problems

- **Missing / Incomplete Backend Endpoints:**
  - `GET /api/v1/ai/provider-status` (real connectivity tracking, last successful check, last error category).
  - `POST /api/v1/ai/test` (authenticated real Groq connectivity test returning response & usage metadata).
  - Documented-only Phase 1 endpoints still unimplemented: Google OAuth (`/auth/oauth/google*`), WebSocket ticket/server (`/auth/ws-ticket`, `WS /ws`), multi-doc `/documents/chat`, `/datasets/{id}/clean`, `/research/{id}/{run,follow-up,export}`, `/agents/{id}/duplicate`, `/workflows/webhooks/{token}`.
- **Mock / Demo Artifacts Active in Live Mode:**
  - `apps/frontend/src/services/api/placeholderApiService.ts` leftover Phase 2A stub.
  - `praxiaService.ts` unconditionally bundles `mockDatabase` + `seedData.ts`, misses `USE_MOCK_DATA` checks on `research.*` sub-actions and `insights.getWorkspaceMetrics`, and exposes dead `runMock` / `uploadLocal` helpers.
  - `StatusBadge` displays `"Sample verified"` for live verified research sources due to `researchService.ts:61`.
  - `AppSidebar` & `TopBar` fall back to `"EV"` initials while profile loads.
- **Configuration Problems:**
  - `apps/backend/app/core/config/settings.py` used relative `env_file=".env"` (fails if backend started outside `apps/backend/`).
  - `apps/frontend/src/vite-env.d.ts` missing `VITE_USE_MOCK_DATA`.
  - `ai_max_input_tokens` defined in settings but never enforced.
  - `GroqProvider` instantiates a new `groq.AsyncGroq` client on every request without reuse or closing.
  - Root `package.json` lacks backend test/lint/dev scripts; `Dockerfile.api` & `Dockerfile.web` have dependency installs commented out.

---

## 6. Database Dependencies & Limitations

- Backend uses portable SQLAlchemy `TypeDecorator`s (`GUID`, `JSONBType`, `VectorType`) allowing SQLite (`sqlite+aiosqlite`) isolated development/testing.
- **PostgreSQL / Supabase Features Not Exercised on SQLite:**
  - `pgvector` native `VECTOR(1536)` column & similarity operators (`document_embeddings` uses JSON fallback on SQLite).
  - PostgreSQL Row-Level Security (`8e4f9a2b1c3d_postgresql_rls_policies.py` no-ops on SQLite). Note: migration uses `ENABLE ROW LEVEL SECURITY` without `FORCE ROW LEVEL SECURITY`, and non-`WorkspaceContext` paths + Celery workers omit `set_rls_context()`.
  - `initial_praxia_schema.py` contains `use_alter=True` FK declarations on `user_settings.default_organization_id` and `agents.active_version_id` inside `create_table` without follow-up `create_foreign_key`.
- **Embeddings & Search:** No embedding provider (`EMBEDDING_PROVIDER`) or external web search provider is implemented yet; retrieval uses Python token-overlap scoring over `document_chunks`.

---

## 7. Security Issues Identified

1. **Restricted-Project Authorization Gaps:** `search.py` (research/agents/workflows/reports), `AnalyticsService.list_analyses`, `AgentService.{list_runs,cancel_run,approve_run,record_feedback}`, `WorkflowService.{list_runs,cancel_run,retry_run}`, `ReportService.{list_dashboards,get_dashboard,update_dashboard,delete_dashboard,get_workspace_metrics,_collect_authorized_sources(agents)}`, `ConversationService._build_authorized_context` (`research`, `agents`), and `AgentToolRegistry.research_search` omit `verify_project_access()`.
2. **Viewer Role Privilege Escalation on AI/Mutating Routes:** `documents/{summarize,extract,chat,compare}` and `analytics/datasets/{id}/{query,analyses}` only require `*:read`, allowing `viewer` members to mutate DB records and consume LLM quota.
3. **Middleware Ordering & CSRF Edge Cases:** `CSRFProtectionMiddleware` is outer to `CORSMiddleware` in `app/main.py` (403 CSRF responses lack CORS headers) and skips verification when both `Origin` and `Referer` are absent (`origin is None`).
4. **Lost Audit/Usage Logs on Exception Rollback:** `AIService` failed-usage records and `AuthService` failed-login audit rows are rolled back by `get_db_session()` when the handler raises an exception.
5. **Other Security Findings:** `research/service.py` accepts unvalidated URL schemes (`javascript:`) in sources; `reports/exporter.py` lacks CSV/XLSX formula-injection neutralization; `rate_limit.py` is process-local in-memory only and trusts `X-Forwarded-For`; `RequestContextMiddleware` does not clear user/org contextvars bound in dependencies; `conversations/router.py` SSE streaming starts 200 OK before checking auth/AI readiness and skips usage logging.

---

## 8. Testing Gaps

- **Backend:** 12 existing integration tests pass on SQLite with mocked Groq; missing tests for real Groq connectivity (gated on key presence), `/api/v1/ai/provider-status`, `/api/v1/ai/test`, `GroqProvider` SDK error mapping (`AuthenticationError`, `BadRequestError`, retries), AI workflow nodes, restricted-project access on runs/dashboards/search, `viewer` denial on AI mutations, and failed-login/failed-AI persistence.
- **Frontend:** Zero automated test runner/tests configured (only `tsc`, `eslint`, and `vite build`); no automated browser E2E verification of live frontend ↔ backend ↔ Groq flows yet.
