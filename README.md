<div align="center">

# PRAXIA

### Enterprise Information Intelligence, Data Analytics & Workflow Automation Platform

[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Python](https://img.shields.io/badge/Python-3.13%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase%20%2B%20pgvector-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://supabase.com/)
[![DuckDB](https://img.shields.io/badge/Analytics-DuckDB%20%2B%20Pandas-FFF000?style=flat-square&logo=duckdb&logoColor=black)](https://duckdb.org/)
[![License](https://img.shields.io/badge/License-Not%20Specified-lightgrey?style=flat-square)](#17-license)

Praxia unifies document intelligence, deterministic spreadsheet and dataset analysis, structured research, LangGraph-powered AI agents, visual workflow automation, and executive report generation inside project-scoped workspaces.

[**Explore Source Code**](https://github.com/Harsh-Shrivastava1/Praxia) · [**Architecture**](#5-architecture-overview) · [**Getting Started**](#7-getting-started) · [**API Reference**](#10-api-documentation) · [**Database Schema**](#11-database-and-data-model)

</div>

---

## Table of Contents

- [1. About Praxia](#1-about-praxia)
- [2. Key Features](#2-key-features)
- [3. Screenshots and Product Preview](#3-screenshots-and-product-preview)
- [4. Technology Stack](#4-technology-stack)
- [5. Architecture Overview](#5-architecture-overview)
- [6. Project Structure](#6-project-structure)
- [7. Getting Started](#7-getting-started)
- [8. Environment Variables](#8-environment-variables)
- [9. Application Usage](#9-application-usage)
- [10. API Documentation](#10-api-documentation)
- [11. Database and Data Model](#11-database-and-data-model)
- [12. Security](#12-security)
- [13. Testing and Quality](#13-testing-and-quality)
- [14. Deployment](#14-deployment)
- [15. Roadmap](#15-roadmap)
- [16. Contributing](#16-contributing)
- [17. License](#17-license)
- [18. Contact and Acknowledgements](#18-contact-and-acknowledgements)

---

## 1. About Praxia

**Praxia** is a modular-monolith enterprise SaaS platform built with **React 19 + TypeScript** and **FastAPI + SQLAlchemy Async** backed by **Supabase PostgreSQL (`pgvector` + Row-Level Security)**.

### The Problem It Solves
Teams typically juggle disconnected tools to read files, clean and calculate spreadsheets, organize research evidence, prompt AI assistants, automate tasks, and build management reports. This fragmentation leads to manual copy-pasting, lost citations, and hallucinated AI numbers.

### Who It Is Designed For
- **Analysts & Operations Teams:** Profile large spreadsheets reliably, run statistical checks, visualize trends, and ask plain-English questions without writing SQL or scripts.
- **Researchers, Students & Project Leads:** Organize reference PDFs, Word briefs, sources, and structured findings in one project workspace.
- **Builders & Administrators:** Configure specialized AI agents with human approval gates, automate cross-module pipelines, and govern access via multi-tenant Role-Based Access Control (RBAC).

### How the Modules Work Together

```
Create a Project ─▶ Upload Docs & Datasets ─▶ Explore via AI, Research & Analytics ─▶ Automate & Export Reports
```

Everything in Praxia centers on **Projects**: a document or dataset uploaded into a project becomes searchable by the **AI Assistant**, promotable between **Docs** and **Data**, inspectable by **AI Agents**, triggerable via **Workflows**, and compilable into exportable **Reports & Dashboards**. Crucially, numerical computation in Praxia runs deterministically in Python (`DuckDB`, `Pandas`, `NumPy`), so the LLM narrates and plans queries without fabricating numbers.

---

## 2. Key Features

> Features marked **Implemented** run end-to-end in the codebase today. Incomplete or external-provider-gated capabilities are explicitly marked **Optional / Planned**.

### 1. Praxia Docs (`apps/frontend/src/features/docs/`, `app/modules/documents/`)
- **Implemented:** Project folder hierarchy (`New folder`, rename, move, delete), multi-file upload with magic-byte signature validation (`PDF`, `DOCX`, `TXT`, `CSV`, `TSV`, `XLS`, `XLSX`, `XLSM`, `JSON`, `JSONL`, `XML`, `PNG`, `JPG`, `WEBP`), PyMuPDF page/outline extraction, optional Tesseract OCR fallback, AI summarization, entity extraction, document comparison, full-text knowledge search, and inline preview (**file-type-aware previewer** rendering interactive spreadsheet grids, JSON/XML expandable trees, embedded PDFs, formatted Word blocks, and zoomable images). Full-dataset Q&A runs deterministic analytics on uploaded CSV/Excel documents inside the **Ask Questions** tab.
- **Optional:** Automated vector embeddings require configuring `EMBEDDING_PROVIDER` and `EMBEDDING_API_KEY` (database `pgvector` HNSW index is in place).

### 2. Praxia Data (`apps/frontend/src/features/data/`, `app/modules/analytics/`)
- **Implemented:** Universal multi-format dataset ingestion (`CSV`, `TSV`, `XLS`, `XLSX`, `XLSM` with macros disabled, `JSON`, `JSONL`, `Parquet` via DuckDB, XXE-safe `XML`, read-only `SQLite`/`DB`, static non-executing `SQL` parser, `PDF` tables, `DOCX` tables, structured `TXT` tables), multi-worksheet switching, one-click **Import from Documents**, automatic column physical & semantic role profiling with override support, weighted `0–100` quality scoring, non-destructive cleaned copy generation, server-paginated preview (`25 / 50 / 100 / 250` rows, column search/filter/sort/resize/hide), deterministic `AnalysisOperationRegistry` (`overview_kpis`, `describe`, `correlations`, `outliers`, `group_sum`, `group_mean`, `group_count`, `top_bottom`, `time_series`, `cross_tab`, `waterfall_breakdown`, `funnel_breakdown`), 21+ interactive chart types rendered with Recharts plus `PNG`/`SVG`/`CSV` chart exports, persistent multi-turn Q&A threads via Groq, and schema compare/append/join operations.

### 3. Praxia Research (`apps/frontend/src/features/research/`, `app/modules/research/`)
- **Implemented:** Structured investigation workspaces featuring multi-stage management (`Research Plan` subquestions, `Sources` catalog with verification status badges, `Findings` synthesis, collaborative `Notes & Q&A`, and `Report` compilation from attached project documents and datasets).
- **Planned / Unconfigured:** External live web search (`app/integrations/search/__init__.py`) currently exposes `ResearchSearchProvider` (`UnconfiguredExternalSearchProvider`) returning empty hits until a third-party search provider adapter is connected; internal workspace document search is active.

### 4. Praxia AI Assistant (`apps/frontend/src/features/assistant/`, `app/modules/conversations/`)
- **Implemented:** Global **Ask AI** slide-over drawer available from every page plus a full-screen **AI Assistant** conversation workspace with thread history, rename/delete controls, message thumbs-up/down feedback, document/project scoping, and clickable citation badges linking back to source modules. Powered by Groq (`openai/gpt-oss-120b` default or configured model) and returns honest `503` provider errors rather than fake answers when unconfigured.

### 5. Praxia Agents (`apps/frontend/src/features/agents/`, `app/modules/agents/`)
- **Implemented:** Five-step guided Agent creation wizard (**Basics**, **Instructions**, **Knowledge**, **Tools & Access**, **Review & Test**), version snapshots (`agent_versions`), attachment of project Documents and Datasets, scoped tool execution (`document_search`, `data_analysis`, `research_search`, `report_generation`, `workflow_execution`), **LangGraph** stateful orchestration (`agent_graph.py`) with human-in-the-loop pause/approve checkpoints, run history traces (`agent_runs`, `agent_run_steps`), and evaluation feedback.

### 6. Praxia Flow (`apps/frontend/src/features/flow/`, `app/modules/workflows/`)
- **Implemented:** Guided workflow creation wizard plus an interactive **React Flow (`@xyflow/react`)** visual DAG canvas, built-in templates, DAG cycle & validation checks (`/validate`), triggers (`manual`, `document_uploaded`, `dataset_created`, `schedule`, `webhook`), actions (`process_document`, `run_analysis`, `execute_agent`, `generate_report`, `send_email`), topological execution engine with per-node logs (`workflow_execution_logs`), and run retry support.
- **Optional:** Asynchronous Celery + Redis worker dispatch requires `REDIS_URL`; without Redis, explicit synchronous execution is supported for manual/supported triggers.

### 7. Praxia Insights (`apps/frontend/src/features/insights/`, `app/modules/reports/`)
- **Implemented:** Custom multi-widget **Dashboards** (bar, line, pie, KPI, activity feed widgets backed by live workspace telemetry) and a guided **Report Builder** compiling real calculated KPIs, category & statistical tables, time trends, quality audits, and charts across Projects, Docs, Data, Research, Agents, and Workflows. Exports multi-page raster-charted **PDF** (`PyMuPDF`), styled **DOCX** (`python-docx`), multi-sheet formula-driven **Excel** workbooks (`openpyxl` with `=SUM()` / `=AVERAGE()` formulas and formula-injection escaping), **CSV**, and multi-CSV **ZIP** bundles with persisted export history (`report_exports`).

### 8. Praxia Workspace (`apps/frontend/src/features/workspace/`, `projects/`, `settings/`, `navigation/`)
- **Implemented:** Multi-tenant organizations with workspace switching, team invitations, Role-Based Access Control (`Owner`, `Admin`, `Member`, `Viewer`), project-level `workspace` / `restricted` visibility, **My Work** attention inbox, workspace **Activity** log, real-time/polled **Notifications**, global `Ctrl+K` / `⌘K` search, beginner-friendly 5-chapter interactive User Guide (`Help & quick guide`), first-login spotlight tour, and 8-tab **Settings** (`Profile`, `Account`, `Workspace`, `Members & Permissions`, `Appearance`, `Notifications`, `AI Preferences`, `Usage`).

---

## 3. Screenshots and Product Preview

Screenshot placeholders are prepared under [`docs/assets/screenshots/`](docs/assets/screenshots/). Capture and commit actual screenshots from the running application into these paths when ready:

| Screen | Expected Path | Description |
| :--- | :--- | :--- |
| **Login & Workspace Overview** | `docs/assets/screenshots/01-login-and-overview.png` | Split-screen Praxia authentication screen and **Overview / My Work** hub |
| **Project Workspace** | `docs/assets/screenshots/02-project-workspace.png` | Project detail view linking Documents, Datasets, Research, Agents, Flows, and Reports |
| **File & Spreadsheet Preview** | `docs/assets/screenshots/03-document-spreadsheet-preview.png` | File-aware CSV/Excel spreadsheet preview (`12,012 rows × 24 columns`) with filters and resizable columns |
| **Data Intelligence & Charts** | `docs/assets/screenshots/04-data-intelligence-charts.png` | Interactive Recharts studio, deterministic metrics, Quality tab, and AI Q&A thread |
| **Workflow Builder Canvas** | `docs/assets/screenshots/05-workflow-visual-canvas.png` | React Flow DAG canvas and execution run logs |
| **Insights Reports & Exports** | `docs/assets/screenshots/06-insights-report-preview.png` | Executive report preview with embedded KPIs, charts, and PDF/DOCX/Excel/ZIP exports |

---

## 4. Technology Stack

| Layer | Verified Technologies |
| :--- | :--- |
| **Frontend** | React 19 (`^19.0.0`), TypeScript (`^5.7.2`), Vite 7 (`@vitejs/plugin-react`), React Router (`^7.1.0`), Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI + shadcn/ui, TanStack Query (`^5.62.0`), Zustand (`^5.0.2`), React Hook Form + Zod, `@xyflow/react` (Workflow canvas), Recharts (`^2.15.0`), Lucide React |
| **Backend API** | Python 3.13+ (`3.14` verified locally), FastAPI (`>=0.115.0`), Uvicorn (`>=0.34.0`), Pydantic v2 (`>=2.10.0`), pydantic-settings (`>=2.7.0`), HTTPX |
| **Database & Migrations** | Supabase PostgreSQL (`postgresql+psycopg` via Psycopg 3 async), SQLAlchemy 2.0 Async (`>=2.0.36`), Alembic (`>=1.14.0`), `pgvector` (`>=0.3.6`), PostgreSQL Row-Level Security (RLS), `aiosqlite` (isolated test runs) |
| **AI & Agent Orchestration** | Groq API (`groq>=0.13.0`, OpenAI-compatible HTTP via `GroqProvider`, default `openai/gpt-oss-120b` configurable), LangGraph (`>=0.2.60`), LangChain Core (`>=0.3.28`) |
| **Data & Document Processing** | DuckDB (`>=1.1.3`), Pandas (`>=2.2.3`), NumPy (`>=2.2.0`), SciPy, Scikit-learn (`>=1.6.0`), PyMuPDF / `pymupdf` (`>=1.25.0`), `python-docx` (`>=1.1.2`), OpenPyXL (`>=3.1.5`), `lxml`, Pillow (`>=11.0.0`), `pytesseract` (optional host OCR binary) |
| **File Storage** | Pluggable storage interface (`LocalStorageProvider` active with HMAC-signed download URLs; `SupabaseStorageProvider` implemented for bucket deployment) |
| **Background Workers & Scheduling** | Celery (`>=5.4.0`), Redis (`>=5.2.0`), APScheduler (`>=3.11.0`) — *optional at runtime* |
| **Authentication & Security** | Argon2id password hashing (`argon2-cffi`), HS256 JWT access tokens + HTTP-only refresh cookie rotation (`pyjwt[crypto]`), CSRF origin validation middleware, sliding-window auth/AI rate limiting, multi-tenant RBAC + PostgreSQL GUC RLS context |
| **Tooling & Containers** | npm workspaces, ESLint 9, TypeScript strict, Prettier, Ruff, Mypy (`strict = true`), Pytest + pytest-asyncio, Docker & Docker Compose (`infrastructure/docker/`) |

---

## 5. Architecture Overview

Praxia uses a **Modular Monolith** backend paired with a strongly typed single-page frontend. Requests flow through authenticated, tenant-scoped REST endpoints under `/api/v1`, where domain services enforce organization/project RBAC and push PostgreSQL session context (`app.current_organization_id`, `app.current_user_id`) for Row-Level Security.

```mermaid
flowchart TB
    subgraph Client["Frontend SPA (apps/frontend — React 19 + TypeScript + Vite)"]
        UI["UI Modules: Projects, Docs, Data, Research, Agents, Flow, Insights, Ask AI"]
        State["TanStack Query + Zustand + apiClient (Bearer + Credentials)"]
        UI --> State
    end

    subgraph API["Backend Modular Monolith (apps/backend — FastAPI /api/v1)"]
        MW["Middleware: RequestContext, CORSMiddleware, CSRFOrigin, RateLimit"]
        Auth["Auth & RBAC Dependencies (JWT HS256 + Org/Project Access)"]
        Modules["Domain Modules: auth, users, orgs, projects, docs, analytics, research, agents, workflows, reports, conversations, notifications, activity, usage"]
        AI["AI Gateway & LangGraph Orchestration (GroqProvider + ToolRegistry)"]
        Proc["Deterministic Processing: DuckDB / Pandas / PyMuPDF / python-docx / OpenPyXL / Pillow"]
        MW --> Auth --> Modules
        Modules --> AI
        Modules --> Proc
    end

    subgraph DataInfra["Persistence & External Services"]
        PG["Supabase PostgreSQL + pgvector + RLS"]
        Store["File Storage (Local ./storage or Supabase Storage Bucket)"]
        Groq["Groq Cloud API (LLM Inference)"]
        Workers["Optional: Redis + Celery Workers (apps/backend/app/workers)"]
    end

    State -- "HTTPS / JSON" --> MW
    Modules -- "SQLAlchemy Async + RLS GUC" --> PG
    Proc -- "Stream Bytes" --> Store
    AI -- "Server-side Key Only" --> Groq
    Modules -. "Async Offload (when Redis configured)" .-> Workers
    Workers -.-> PG
```

---

## 6. Project Structure

```text
Praxia/
├── .github/workflows/           # CI workflow template (ci.yml.example)
├── docs/                        # Architecture, API, database, security & quality documentation
│   ├── assets/screenshots/      # Product screenshot placeholders
│   ├── architecture/            # System architecture & ADRs
│   ├── backend/ & frontend/     # Implementation specifications
│   ├── database/                # Schema & data dictionary
│   ├── modules/                 # Per-module functional specs
│   └── quality/                 # Integration & Data Intelligence verification reports
├── infrastructure/
│   ├── deployment/              # Deployment notes (Vercel / Render / Railway / Supabase)
│   ├── docker/                  # Dockerfile.api and Dockerfile.web
│   └── monitoring/ & scripts/   # Observability & utility placeholders
├── packages/
│   ├── api-contracts/           # Workspace package metadata
│   ├── shared-config/           # Base TypeScript configuration (tsconfig.base.json)
│   └── shared-types/            # Shared workspace types metadata
├── apps/
│   ├── frontend/                # React 19 + TypeScript + Vite SPA (@praxia/web)
│   │   ├── src/app/             # Layouts, providers, and React Router configuration
│   │   ├── src/components/      # Shared UI primitives, charts, spreadsheet viewer, navigation
│   │   ├── src/features/        # Domain views (auth, projects, docs, data, research, agents, flow, insights, assistant, workspace, settings)
│   │   ├── src/services/        # Typed REST API clients and unified praxiaService adapter
│   │   ├── src/stores/          # Zustand application & auth state store
│   │   └── src/types/           # Domain & API TypeScript definitions
│   └── backend/                 # FastAPI Modular Monolith (praxia-api)
│       ├── alembic/             # 4 sequential database migrations (up to data_intelligence_platform)
│       ├── app/
│       │   ├── ai/              # Groq provider, LangGraph runtime, prompts, guardrails, retrieval
│       │   ├── api/v1/          # Central router + health & global search endpoints
│       │   ├── core/            # Settings, async DB manager, security, middleware, runtime loop
│       │   ├── integrations/    # Storage (local/supabase), email, search & Supabase adapters
│       │   ├── modules/         # 14 domain packages (router, service, repository, models, schemas)
│       │   ├── processing/      # Universal dataset ingestion/profiler/DuckDB engine, doc extractor/previewer, report exporters
│       │   └── workers/         # Celery app & task modules
│       └── tests/               # Pytest E2E integration tests (conftest.py + 5 test suites)
├── docker-compose.yml           # Local container stack (redis, api, worker, web, optional postgres)
├── package.json                 # Root npm workspaces & cross-stack scripts
├── .env.example                 # Root Docker/monorepo env template
└── .gitignore                   # Secret, dependency, cache, build, and runtime artifact exclusions
```

---

## 7. Getting Started

### Prerequisites
- **Node.js** `>= 22.0.0` and **npm** `>= 10.0.0`
- **Python** `>= 3.13` (`pip` / `venv`)
- **PostgreSQL 16+** (Supabase PostgreSQL target recommended, or local Docker PostgreSQL via `docker-compose.yml --profile local-db`)
- *(Optional)* **Groq API key** for AI generation features (the app starts and deterministic features run without it)
- *(Optional)* **Redis 7+** for background Celery tasks; **Tesseract OCR** host binary for scanned image/PDF OCR

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/Harsh-Shrivastava1/Praxia.git
cd Praxia
npm install
```

### 2. Backend Setup (`apps/backend`)

<details>
<summary><strong>Windows (PowerShell)</strong></summary>

```powershell
cd apps\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install pytest pytest-asyncio ruff mypy
copy .env.example .env
# Edit apps\backend\.env with your DATABASE_URL, SECRET_KEY, and optional GROQ_API_KEY
alembic upgrade head
cd ..\..
```

</details>

<details>
<summary><strong>macOS / Linux (bash/zsh)</strong></summary>

```bash
cd apps/backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install pytest pytest-asyncio ruff mypy
cp .env.example .env
# Edit apps/backend/.env with your DATABASE_URL, SECRET_KEY, and optional GROQ_API_KEY
alembic upgrade head
cd ../..
```

</details>

### 3. Frontend Setup (`apps/frontend`)

```bash
# Windows: copy apps\frontend\.env.example apps\frontend\.env
# macOS/Linux: cp apps/frontend/.env.example apps/frontend/.env
```

`apps/frontend/.env` only needs public values such as `VITE_API_BASE_URL=http://localhost:8000/api/v1`.

### 4. Start Local Development Servers

Run backend and frontend in separate terminals from the repository root (`Praxia/`):

- **Windows:**
  ```powershell
  # Terminal 1 — FastAPI Backend (uses app.core.runtime:selector_loop_factory for async psycopg on Windows)
  npm run dev:api

  # Terminal 2 — Vite React Frontend
  npm run dev:web
  ```
- **macOS / Linux:**
  ```bash
  # Terminal 1 — FastAPI Backend
  cd apps/backend && .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

  # Terminal 2 — Vite React Frontend
  npm run dev:web
  ```

Once running:
- **Frontend Web App:** `http://localhost:5173`
- **Backend API Base:** `http://127.0.0.1:8000/api/v1`
- **Swagger / OpenAPI Docs (when `DEBUG=true` or non-production):** `http://127.0.0.1:8000/docs`
- **Health Check:** `http://127.0.0.1:8000/api/v1/health`

<details>
<summary><strong>Optional: Docker Compose Stack</strong></summary>

```bash
# Start full local stack including isolated pgvector PostgreSQL + Redis + Celery Worker
docker compose --profile app --profile local-db up --build
```

</details>

---

## 8. Environment Variables

> **Strict Security Boundary:** Backend secrets (`DATABASE_URL`, `SECRET_KEY`, `GROQ_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) belong **exclusively** in `apps/backend/.env` or your server secret manager. Only non-secret `VITE_*` variables belong in `apps/frontend/.env`.

### Frontend Variables (`apps/frontend/.env` — Public Only)

| Variable | Default / Example | Description |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `http://localhost:8000/api/v1` | Public URL of the Praxia FastAPI `/api/v1` backend |
| `VITE_APP_NAME` | `Praxia` | Application display name |
| `VITE_APP_ENV` | `development` | Environment label (`development`, `staging`, `production`) |

### Backend Variables (`apps/backend/.env` — Private)

| Category | Variable | Description |
| :--- | :--- | :--- |
| **Core API & CORS** | `APP_NAME`, `APP_ENV`, `DEBUG`, `LOG_LEVEL`, `FRONTEND_ORIGIN`, `CORS_ORIGINS`, `CSRF_TRUSTED_ORIGINS` | Runtime mode and strict credentialed CORS/CSRF origins (wildcard `*` rejected) |
| **Database** | `DATABASE_URL`, `ENABLE_RLS_CONTEXT`, `DB_POOL_SIZE` | Async PostgreSQL connection string (`postgresql+psycopg://<user>:<password>@<host>:<port>/postgres?sslmode=require`) and RLS GUC toggle |
| **Auth & Cookies** | `SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN` | Mandatory signing key (`>= 32` chars in production; generate via `python -c "import secrets; print(secrets.token_urlsafe(64))"`) and cookie policy |
| **Supabase & Storage** | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `STORAGE_BACKEND`, `LOCAL_STORAGE_DIR`, `MAX_UPLOAD_SIZE_MB` | Choose `local` (with `./storage`) or `supabase` (requires service-role key and bucket name server-side only) |
| **Groq AI** | `AI_ENABLED`, `AI_DEFAULT_PROVIDER`, `GROQ_API_KEY`, `GROQ_BASE_URL`, `GROQ_DEFAULT_MODEL`, `AI_REQUEST_TIMEOUT` | Server-side Groq credentials and model configuration (e.g., `openai/gpt-oss-120b`) |
| **Optional Services** | `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, `EMBEDDING_API_KEY`, `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`, `EMAIL_PROVIDER`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT` | Optional embeddings, Celery broker/results, email delivery, and observability integrations |

All templates ([`.env.example`](.env.example), [`apps/backend/.env.example`](apps/backend/.env.example), [`apps/backend/.env.production.example`](apps/backend/.env.production.example), [`apps/backend/.env.test.example`](apps/backend/.env.test.example), [`apps/frontend/.env.example`](apps/frontend/.env.example)) contain placeholder values only.

---

## 9. Application Usage

1. **Sign In or Register:** Visit `http://localhost:5173/register` to create your workspace account and organization, or sign in via `/login`.
2. **Create a Project:** Open **Projects** from the left sidebar → click **New project** → enter a name and click **Create & open project**.
3. **Upload Files or Spreadsheets:**
   - Open **Documents** → **Upload document** to upload PDFs, Word docs, text files, spreadsheets, JSON, XML, or images. Click any file to inspect its file-aware **Preview** (spreadsheet table viewer for CSV/Excel, expandable trees for JSON/XML, embedded PDF viewer, or formatted DOCX).
   - Open **Data** → **Add dataset** (or click **Analyze in Data Intelligence** on a tabular file in Documents) to unlock deep schema profiling, quality scores, data cleaning copies, multi-turn AI Q&A, statistical operations, and downloadable charts.
4. **Use Ask AI & Research:** Click **Ask AI** in the top bar (or **AI Assistant** in the sidebar) to ask questions across attached files, or open **Research** → **Start research** to organize subquestions, sources, and findings.
5. **Create AI Agents & Workflows:** Configure scoped assistants under **AI Agents** (**Test & Run** supports human approval checkpoints) and connect triggers to actions under **Workflows** (guided wizard or React Flow **Visual Canvas**).
6. **Generate & Export Reports:** Open **Reports & Dashboards** → **Generate report** (or **Reports** inside any Project/Dataset) to compile KPIs, findings, and charts, then export to **PDF**, **DOCX**, formula-enabled **Excel (`.xlsx`)**, **CSV**, or **ZIP**.
7. **In-App Help:** Click **Help & quick guide** at the bottom of the left sidebar for a beginner-friendly 5-chapter interactive tutorial and practice checklist.

---

## 10. API Documentation

The backend exposes a versioned REST API under `/api/v1` with standardized response envelopes (`{ "success": true, "data": ..., "message": "..." }`).

### Implemented Route Groups

| Module | Base Prefix | Core Capabilities |
| :--- | :--- | :--- |
| **Health** | `/api/v1/health` | Liveness (`/health`), database readiness (`/health/ready`), and service probes (`/health/services`) |
| **Authentication** | `/api/v1/auth` | `/register`, `/login`, `/refresh`, `/logout`, `/me`, `/forgot-password`, `/reset-password` |
| **Users & Orgs** | `/api/v1/users`, `/api/v1/organizations` | Profile/settings updates, workspace CRUD, member roles, invitations (`/invitations/{token}/accept`) |
| **Projects** | `/api/v1/projects` | Project CRUD, member access management, aggregated project resource inventory |
| **Documents** | `/api/v1/documents` | Folder CRUD, `/upload`, `/signed-download`, `/raw`, `/structured-preview`, `/chunks`, `/summarize`, `/extract`, `/chat`, `/compare`, `/search` |
| **Analytics (Data)** | `/api/v1/analytics` | `/datasets/upload`, `/datasets/from-document/{id}`, `/datasets/compare-or-merge`, `/select-sheet`, `/clean`, `/preview`, `/schema`, `/quality`, `/statistics`, `/charts`, `/charts/export`, `/threads`, `/query`, `/analyses` |
| **Research** | `/api/v1/research` | Research project CRUD, subquestions, sources, findings, notes, report synthesis |
| **AI Agents** | `/api/v1/agents` | Agent CRUD, version creation, `/execute`, `/runs/{run_id}/approve`, `/cancel`, `/feedback` |
| **Workflows (Flow)** | `/api/v1/workflows` | Workflow CRUD, `/templates`, `/duplicate`, `/validate`, `/execute`, `/runs`, `/logs`, `/cancel`, `/retry` |
| **Reports & Dashboards** | `/api/v1/reports` | `/dashboards/workspace-metrics`, Dashboard CRUD, Report CRUD, `/export` (`pdf`, `docx`, `xlsx`, `csv`, `zip`), `/exports` history |
| **Conversations & Utility** | `/api/v1/conversations`, `/ai`, `/activity`, `/notifications`, `/usage`, `/search` | Persistent AI chat threads, AI provider status & `/ai/test`, activity audit feed, notifications, metering, global search |

- **Interactive OpenAPI Docs:** Available at `http://127.0.0.1:8000/docs` when running locally.
- **Authentication:** Protected endpoints require `Authorization: Bearer <access_token>` and `X-Organization-Id: <org_uuid>`.

---

## 11. Database and Data Model

Praxia targets **PostgreSQL** (hosted via **Supabase** with `pgvector` and Row-Level Security policies enabled across all 46 `public` tables) managed via **SQLAlchemy 2.0 Async** and **Alembic** (`apps/backend/alembic/`).

### Migrations Applied (`alembic upgrade head`)
1. `20261203_1336_74b637fa57b3_initial_praxia_schema.py` — Core multi-tenant auth, workspace, modules, and analytics tables
2. `20261203_1338_8e4f9a2b1c3d_postgresql_rls_policies.py` — PostgreSQL Row-Level Security tenant isolation policies
3. `20261206_1335_9c2d4e6f8a1b_supabase_schema_alignment_and_rls.py` — Foreign key alignment, `pgvector` HNSW index, PostgREST privilege lockdown, and full-table RLS enforcement
4. `20261206_1700_a1b2c3d4e5f6_data_intelligence_platform.py` — Data Intelligence schema expansion (`DatasetQAThread`, `DatasetQAMessage`, `ReportExport`, semantic/quality columns)

### Core Entity Relationships

```mermaid
erDiagram
    organizations ||--o{ organization_members : "has"
    organizations ||--o{ projects : "owns"
    users ||--o{ organization_members : "belongs_to"
    projects ||--o{ documents : "contains"
    projects ||--o{ datasets : "contains"
    projects ||--o{ research_projects : "contains"
    projects ||--o{ agents : "scopes"
    projects ||--o{ workflows : "scopes"
    projects ||--o{ reports : "compiles"
    documents ||--o{ document_chunks : "splits_into"
    document_chunks ||--o| document_embeddings : "embeds"
    datasets ||--o{ dataset_columns : "profiles"
    datasets ||--o{ dataset_analyses : "runs"
    datasets ||--o{ dataset_qa_threads : "discusses"
    reports ||--o{ report_sections : "contains"
    reports ||--o{ report_exports : "exports"
```

---

## 12. Security

- **Environment & Secret Isolation:** Backend secrets live solely in `apps/backend/.env` or server env vars (`Pydantic Settings`). Frontend bundles only expose explicitly public `VITE_*` variables. `.gitignore` blocks all real `.env*`, key files, local databases, and runtime upload directories (`storage/`).
- **Authentication & Token Lifecycle:** Passwords are hashed with **Argon2id** (`argon2-cffi`). Short-lived HS256 JWT access tokens pair with HTTP-only rotated refresh cookies (`praxia_refresh_token`) tracked in `user_sessions`, plus CSRF origin checks on mutating requests.
- **Multi-Tenant Authorization & RLS:** API dependencies validate JWT identity, organization membership, RBAC role (`Owner`, `Admin`, `Member`, `Viewer`), and project visibility (`workspace` vs `restricted`). PostgreSQL RLS policies use transaction-scoped GUCs (`app.current_organization_id`), and PostgREST direct `anon`/`authenticated` table privileges are revoked.
- **File Upload & Data Safety:** Uploads enforce `25 MB` limits, extension allowlists, ZIP/magic-byte signature verification, XXE-disabled XML parsing (`resolve_entities=False, no_network=True`), static non-executing SQL dump parsing, macro-disabled Excel loading (`data_only=True`), formula-injection escaping (`=`, `+`, `-`, `@`) in CSV/Excel exports, and zero `eval`/`exec` on user datasets.
- **Scope Disclaimer:** Security controls reflect engineering implementation and internal automated negative tests; no third-party compliance certification or external penetration audit is claimed.

---

## 13. Testing and Quality

Verify code quality across frontend and backend directly from the repository root (`Praxia/`) or `apps/backend/`:

```bash
# Frontend checks
npm run typecheck:web        # tsc -p tsconfig.app.json --noEmit
npm run lint:web             # eslint .
npm run build:web            # tsc -b && vite build
npm run format:check         # prettier check across TS/TSX/JSON

# Backend checks (uses apps/backend/.venv)
npm run typecheck:api        # mypy app (strict mode)
npm run lint:api             # ruff check app tests
npm run test:api             # pytest -v (isolated per-test SQLite DB + storage dir)
```

### What Is Currently Tested & Observed Status
- **Backend Automated Test Suite (`apps/backend/tests/`):** Covers auth/RBAC & cross-tenant isolation (`test_auth_and_rbac.py`), Docs/Data/Research flows (`test_docs_data_research.py`), Agents/Workflows/Insights/Assistant (`test_agents_workflows_insights_assistant.py`), AI failure handling & Groq integration (`test_integration_and_groq.py`), and universal multi-format ingestion + 12,012-row retail CSV profiling/Q&A/reports + file-aware structured previews (`test_data_intelligence_e2e.py`). Recent runs executed `20 passed, 1 skipped` (`test_live_groq_end_to_end_generation_via_http_endpoints` in `test_integration_and_groq.py` skips unless `PRAXIA_RUN_LIVE_GROQ_TESTS=1` is set).
- **Static Checks:** Frontend `typecheck:web`, `eslint .`, `vite build`, and backend `mypy app` pass with `0` errors; `ruff check` passes all functional rules with `--ignore E501` while optional `E501` line-length style formatting (>100 chars) exists on some lines.
- **Incomplete Test Coverage:** Automated frontend component/E2E browser tests (Vitest / Playwright) are not yet added.

---

## 14. Deployment

Target container and cloud deployment guidance is tracked under [`infrastructure/docker/`](infrastructure/docker/) and [`infrastructure/deployment/README.md`](infrastructure/deployment/README.md):

- **Frontend (`apps/frontend`):** Static SPA build (`npm run build:web` -> `apps/frontend/dist/`) suitable for **Vercel** or containerized Nginx/static hosting (`infrastructure/docker/Dockerfile.web`) with `VITE_API_BASE_URL` pointing to your deployed API.
- **Backend (`apps/backend`):** Containerized FastAPI API (`infrastructure/docker/Dockerfile.api`) and optional Celery worker deployed to **Render**, **Railway**, or similar container platforms alongside managed **Redis**.
- **Database & Storage:** Managed **Supabase PostgreSQL** (run `alembic upgrade head` against production DB, set `ENABLE_RLS_CONTEXT=true`, `COOKIE_SECURE=true`, strong `SECRET_KEY`) and private **Supabase Storage** (`STORAGE_BACKEND=supabase`).

> **Note:** No live production URL is deployed yet; complete cloud secret management, Redis workers, and observability setup before production rollout.

---

## 15. Roadmap

Derived from [`docs/development/DEVELOPMENT_ROADMAP.md`](docs/development/DEVELOPMENT_ROADMAP.md) and [`PROJECT_STATUS.md`](PROJECT_STATUS.md):

- **Implemented:**
  - Monorepo workspace, PostgreSQL + `pgvector` schema & RLS migrations
  - Multi-tenant authentication, RBAC, projects, team invitations, notifications, and activity logs
  - Praxia Docs upload, extraction, Q&A, file-aware Document Preview (`SpreadsheetPreviewTable` + JSON/XML/PDF/DOCX viewers)
  - Praxia Data universal 15-format Data Intelligence engine, 21+ interactive charts, DuckDB/Pandas deterministic computation, and multi-turn AI Q&A
  - Praxia Research workspace, Praxia Agents (LangGraph + approvals), Praxia Flow (guided wizard + React Flow canvas), Praxia Insights (Dashboards & PDF/DOCX/XLSX/CSV/ZIP exporters), AI Assistant, and beginner-friendly Help Guide
- **In Progress:**
  - Closing remaining style formatting notices (`ruff` line length `E501`) and expanding end-to-end automated frontend/browser test suites
- **Planned:**
  - External web search provider adapter for Praxia Research (`ResearchSearchProvider`)
  - Automated embedding vector backfill & optional local/hosted embedding model configuration
  - Email / SMTP notification and password-reset delivery integration
  - Google OAuth sign-in, Celery/Redis production worker deployment, Sentry/OpenTelemetry activation, and live cloud hosting

---

## 16. Contributing

Contributions should follow the project engineering standards in [`docs/development/CONTRIBUTING.md`](docs/development/CONTRIBUTING.md):

1. Fork the repository and create a branch from `main` using `feat/<module>-<short-description>`, `fix/<module>-<short-description>`, or `docs/<topic>`.
2. Keep module boundaries clean (backend modules interact via service interfaces; frontend features call `apps/frontend/src/services/` adapters).
3. Run quality checks before opening a pull request:
   ```bash
   npm run typecheck:web && npm run lint:web && npm run build:web
   npm run typecheck:api && npm run lint:api && npm run test:api
   ```
4. Never commit real `.env` files, API keys, database URLs, or runtime files in `storage/`.
5. Submit a pull request summarizing what changed, why, and which checks ran.

---

## 17. License

No `LICENSE` file is currently present in the repository. Licensing terms are **not yet specified**.

---

## 18. Contact and Acknowledgements

- **Repository & Issue Tracker:** [github.com/Harsh-Shrivastava1/Praxia](https://github.com/Harsh-Shrivastava1/Praxia)
- **Additional Documentation:** Explore the full architecture, API catalog, data dictionary, and verification reports in [`docs/README.md`](docs/README.md).
- **Acknowledgements:** Built with open-source tooling across the React, FastAPI, SQLAlchemy, DuckDB, Pandas, LangGraph, Supabase, and Groq ecosystems.
