# Praxia Development Roadmap

> **Current Position:** **Phase 2A — Complete Frontend (Mock Mode)** completed. Next: **Phase 2B — Core Backend Platform** (awaiting approval).
> **Rule:** Each phase completes its deliverables and acceptance criteria cleanly before starting the next phase.

---

## Phase Overview

```mermaid
flowchart LR
    P1["Phase 1: Foundation"] --> P2["Phase 2: Core Platform"]
    P2 --> P3["Phase 3: Projects & Collaboration"]
    P3 --> P4["Phase 4: Praxia Docs"]
    P4 --> P5["Phase 5: Praxia Data"]
    P5 --> P6["Phase 6: Praxia Research"]
    P6 --> P7["Phase 7: Praxia Agents"]
    P7 --> P8["Phase 8: Praxia Flow"]
    P8 --> P9["Phase 9: Praxia Insights"]
    P9 --> P10["Phase 10: Production Readiness"]
```

---

## Phase 1 — Foundation *(Completed)*
- **Objectives:** Establish product blueprint, monorepo structure, config templates, and comprehensive interconnected technical documentation without writing application code prematurely.
- **Dependencies:** None.
- **Deliverables:** Monorepo directories (`apps/frontend`, `apps/backend`, `packages`, `infrastructure`, `docs`), `.env.example` templates, manifests (`package.json`, `pyproject.toml`, `requirements.txt`), Docker/CI templates, and all 30+ root & `docs/` specifications.
- **Acceptance Criteria:** Every module, DB entity, API contract, AI/RAG/Agent design, security rule, and roadmap phase is documented consistently; zero real credentials; zero premature feature implementations.

---

## Phase 2A — Complete Enterprise SaaS Frontend *(Completed — Mock Mode)*
- **Objectives:** Deliver the complete React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui application shell, authentication preview screens, dashboard, projects, all seven modules, AI Assistant, and Settings using isolated mock service adapters (`apps/backend/` untouched).
- **Dependencies:** Phase 1 approved.
- **Deliverables:** Complete SPA in `apps/frontend/` with 36 shadcn/ui primitives, React Flow canvas (`Praxia Flow`), Recharts visualizations (`Praxia Data` & `Praxia Insights`), deterministic sample dataset statistics, Zod-validated forms, and `FRONTEND_IMPLEMENTATION.md`.
- **Acceptance Criteria:** `typecheck`, `eslint`, and production `vite build` succeed; all navigation routes, forms, and interactions operate cleanly in demonstration mode.

---

## Phase 2B — Core Backend Platform *(Next Planned Phase)*
- **Objectives:** Stand up FastAPI backend core, Supabase PostgreSQL connection, Alembic setup, authentication, user profiles, and base workspace management, then wire frontend `services/api/` adapters.
- **Dependencies:** Phase 2A approved; Supabase project & Redis provisioned; ADR-009 (Auth strategy) confirmed.
- **Deliverables:**
  - Backend foundation (`core/config`, `core/database`, `core/security`, `core/logging`, `core/exceptions`, `/health` endpoints).
  - Initial Alembic migrations (`users`, `user_sessions`, `user_settings`, `organizations`, `organization_members`).
  - Auth endpoints (`/register`, `/login`, `/refresh`, `/logout`, `/oauth/google`, `/me`) + User settings + Workspace creation/switching.
- **Acceptance Criteria:** Users can register, log in (email + Google OAuth), refresh tokens safely, edit profile/settings, create/switch workspaces against live PostgreSQL, and pass baseline lint/typecheck/unit & integration tests.

---

## Phase 3 — Projects and Collaboration
- **Objectives:** Implement multi-tenant team collaboration, RBAC permissions, projects, notifications, activity audit trails, and WebSocket foundation.
- **Dependencies:** Phase 2 complete.
- **Deliverables:**
  - Alembic migrations for `organization_invitations`, `projects`, `project_members`, `activity_logs`, `notifications`, `usage_records` + PostgreSQL RLS policies.
  - Central RBAC policy enforcement (`Owner`, `Admin`, `Member`, `Viewer`) across API dependencies.
  - Team Management UI & API (invite, accept, change roles, remove member).
  - Projects CRUD + member scoping + Activity History view + WebSocket notification bell.
- **Acceptance Criteria:** Cross-organization isolation passes negative security tests; RBAC matrix enforced on every endpoint; invitation and notification flows work end to end.

---

## Phase 4 — Praxia Docs
- **Objectives:** Deliver document ingestion, OCR, hybrid `pgvector` + FTS RAG retrieval, summarization, comparison, and citation-grounded document chat.
- **Dependencies:** Phase 3 complete; Supabase Storage bucket + Celery + Redis workers active; AI provider keys configured backend-side.
- **Deliverables:**
  - AI Gateway baseline (`app/ai/providers`, `models`, `prompts`, `embeddings`, `retrieval`) + `usage_records` metering.
  - Alembic migrations for `document_folders`, `documents`, `document_chunks`, `embeddings`, `conversations`, `messages`.
  - Celery ingestion pipeline (`PyMuPDF`, `python-docx`, `OpenPyXL`, `Tesseract OCR`, `Unstructured`) + WebSocket progress events.
  - Praxia Docs UI (folder explorer, upload queue, split-pane document reader + cited Q&A + multi-doc compare) and general `AI Assistant` chat baseline.
- **Acceptance Criteria:** Uploaded PDFs, DOCX, and scanned images extract cleanly with page numbers; RAG responses cite valid retrieved document pages; zero cross-tenant retrieval leaks.

---

## Phase 5 — Praxia Data
- **Objectives:** Deliver dataset management, deterministic statistical profiling, cleaning, Recharts visualizations, and reproducible NL analytics.
- **Dependencies:** Phase 4 complete (shared AI Gateway, conversations, Celery workers, Supabase Storage).
- **Deliverables:**
  - Alembic migration for `datasets`.
  - Deterministic analytics engine (`Pandas`, `NumPy`, `DuckDB`, `Scikit-learn`, `OpenPyXL`) for schema profiling, cleaning, descriptive stats, correlations, outliers, regression, clustering, and forecasting.
  - Safe NL-to-Structured-Analytical-Plan translator (zero arbitrary host code execution).
  - Praxia Data UI (dataset preview grid, data quality summary, interactive chart builder, NL analytics chat with reproducible calculation details).
- **Acceptance Criteria:** All calculated figures match deterministic Python/DuckDB outputs 100%; LLM never invents arithmetic; charts render cleanly across CSV and XLSX files.

---

## Phase 6 — Praxia Research
- **Objectives:** Build structured research workspaces with planning, live web search, source extraction, conflict analysis, citation grounding, and PDF/DOCX exports.
- **Dependencies:** Phase 4 complete (AI Gateway, report export foundations); web search provider selected (Open Decision #3).
- **Deliverables:**
  - Alembic migrations for `research_sessions` and `research_sources`.
  - SSRF-safe web search & extraction pipeline running in Celery.
  - Multi-source comparison, verified vs. uncertain claim separation, and strict citation validation.
  - Praxia Research UI + PDF/DOCX export generator.
- **Acceptance Criteria:** Every claim citation resolves to a persisted retrieved URL in `research_sources`; conflicting sources are surfaced explicitly; exports preserve full bibliography.

---

## Phase 7 — Praxia Agents
- **Objectives:** Deliver controlled, versioned LangGraph agent management, scoped module tools, approval checkpoints, run inspection, and evaluations.
- **Dependencies:** Phases 4, 5, and 6 complete (providing Docs, Data, and Research tools).
- **Deliverables:**
  - Alembic migrations for `agents`, `agent_versions`, `agent_runs`.
  - LangGraph orchestration runtime (`app/ai/orchestration/`) with `ToolExecutionContext`, iteration/token caps, and human-in-the-loop pause/resume.
  - Praxia Agents UI (Agent Studio, version history, live run/tool-call trace viewer, approval controls, evaluation scoring).
- **Acceptance Criteria:** Agents enforce invoking user's RBAC and attached resource boundaries; approval interrupts pause/resume deterministically; run duration and tokens log to `usage_records`.

---

## Phase 8 — Praxia Flow
- **Objectives:** Build visual workflow automation with triggers, branching conditions, cross-module actions, approval nodes, retries, and live step monitoring.
- **Dependencies:** Phase 7 complete (supports `run_agent`, `process_document`, `analyze_dataset`, `generate_report` actions).
- **Deliverables:**
  - Alembic migrations for `workflows`, `workflow_nodes`, `workflow_edges`, `workflow_runs`, `workflow_execution_logs`.
  - Celery DAG executor + APScheduler cron trigger service + HMAC-signed webhook endpoint + safe condition evaluator.
  - Praxia Flow visual canvas UI and Run Trace / Retry / Approval inspector.
- **Acceptance Criteria:** Manual, scheduled, webhook, and document-upload triggers execute reliably; failed steps retry per policy and preserve step-level logs; SSRF protections block internal network targets on HTTP nodes.

---

## Phase 9 — Praxia Insights
- **Objectives:** Deliver unified executive dashboards, cross-module report composition, reusable templates, and PDF/XLSX/CSV export pipelines.
- **Dependencies:** Phases 4–8 complete (consumes metrics and artifacts from all modules).
- **Deliverables:**
  - Alembic migrations for `reports` and `report_templates`.
  - Cross-module dashboard KPI aggregation service and point-in-time report snapshot builder.
  - Background PDF, multi-sheet `.xlsx`, and CSV exporters (`app/processing/reports/`).
  - Executive Dashboard (`General -> Dashboard`) and Praxia Insights Report Builder UI.
- **Acceptance Criteria:** Dashboard KPIs accurately reflect organization metrics; custom reports combine Docs, Data, Research, and Agent artifacts deterministically; PDF/XLSX/CSV exports download cleanly without formula injection risks.

---

## Phase 10 — Production Readiness
- **Objectives:** Harden security, performance, test coverage, monitoring, backup drills, and production deployment.
- **Dependencies:** Phases 2–9 feature-complete.
- **Deliverables:**
  - Full Sentry & OpenTelemetry instrumentation across FastAPI, Celery, and React.
  - Load testing, database index tuning, HNSW recall/latency checks, and security/penetration checklist audit (OWASP API Top 10, RLS verification, upload fuzzing).
  - Production deployment pipelines (Vercel for `apps/frontend`, Render/Railway for `apps/backend` + workers, Supabase PITR backups & restore verification).
  - Finalized user & operator documentation.
- **Acceptance Criteria:** Zero critical/high security findings; CI suite green (`ruff`, `mypy`, `pytest`, `eslint`, `tsc`, build); backup/restore verified; observability dashboards and alerts operational.

---

## Current Delivery Snapshot (Updated 2026-12-03)

- **Phases 1–9 (Core Platform & Full-Stack Integration):** Implemented across `apps/backend/` (105 OpenAPI endpoints, 45 SQLAlchemy tables, 2 Alembic migrations, Groq-ready AI provider interface, deterministic data stats & report export services) and `apps/frontend/` (full TypeScript + React Query + Zustand client running live against `/api/v1`).
- **UX Simplification & Workflow Redesign (Phase 3B):** Completed full IA restructuring (`Home`, `Workspace`, `Automation`, `Outputs`, `Management`), Project-centric workspace (`activeProjectId`, 8 project tabs), `My Work` inbox, persistent `Ask AI` drawer, Guided Workflows A–F, skippable 5-step onboarding, and standardized shared UX components (`docs/UX_AUDIT.md`, `docs/UX_REDESIGN_PLAN.md`).
- **Phase 10 (Production Readiness):** Static quality gates (`tsc`, `eslint`, `vite build`, `ruff`, `mypy`) and backend test suite (`pytest`) are green locally; live cloud deployment (Supabase/PostgreSQL + Redis/Celery + `GROQ_API_KEY` + Sentry/OTel observability + live Chrome E2E validation) remains to be provisioned in target environments.
