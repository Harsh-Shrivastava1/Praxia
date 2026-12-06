# Praxia

**Praxia** is a modular web workspace for managing documents, analyzing structured data, conducting research, running AI agents, automating workflows, and generating exportable business reports in one place.

**Repository:** https://github.com/Harsh-Shrivastava1/Praxia

---

## Table of Contents

1. [About Praxia](#1-about-praxia)
2. [How Praxia Works](#2-how-praxia-works)
3. [Main Features](#3-main-features)
4. [Technology Stack](#4-technology-stack)
5. [Project Structure](#5-project-structure)
6. [Installation and Setup](#6-installation-and-setup)
7. [Environment Variables](#7-environment-variables)
8. [How to Use](#8-how-to-use)
9. [Important Information](#9-important-information)
10. [License and Usage Restrictions](#10-license-and-usage-restrictions)
11. [Repository Information](#11-repository-information)

---

## 1. About Praxia

Praxia brings document reading, spreadsheet analysis, research tracking, AI assistance, agent workflows, and reporting together inside project-centered workspaces.

Instead of switching between separate file viewers, spreadsheet tools, AI chat apps, and reporting utilities, teams keep all files and outputs organized under one project. Numeric calculations run deterministically in Python (`DuckDB`, `Pandas`, and `NumPy`), while AI models are used to plan queries, summarize content, and explain verified results.

**Who can use Praxia:**
- Analysts and business teams exploring spreadsheets, quality issues, and metrics
- Researchers and students organizing sources, notes, and documents
- Teams automating repetitive document and data tasks under role-based access control

---

## 2. How Praxia Works

1. A user creates an account, opens an organization workspace, and creates a **Project**.
2. The user uploads **Documents** (PDF, Word, text, images, spreadsheets, JSON, XML) or **Datasets** (CSV, Excel, TSV, JSON, Parquet, SQLite, SQL, PDF/DOCX/TXT tables).
3. Praxia validates signatures, extracts readable pages or profiles dataset columns, calculates quality metrics, and stores records in PostgreSQL.
4. Users ask questions via the **AI Assistant**, explore spreadsheet tables and charts, or break topics into research plans and findings.
5. Users optionally configure **AI Agents** (with optional approval checkpoints) and **Workflows** to run multi-step tasks.
6. Users compile project resources into **Dashboards** and exportable **Reports** (`PDF`, `DOCX`, `XLSX`, `CSV`, `ZIP`).

```mermaid
flowchart LR
    A[1. Create Project] --> B[2. Upload Documents or Datasets]
    B --> C[3. Extract Text & Profile Data]
    C --> D[4. Ask AI, Research & Analyze]
    D --> E[5. Run Agents & Workflows]
    E --> F[6. Export Dashboards & Reports]
```

---

## 3. Main Features

Implemented modules run end-to-end against the FastAPI backend and PostgreSQL database. Incomplete or optional integrations are noted below.

- **Praxia Docs** (`Implemented`): Folder organization, multi-format uploads, signature validation, text/page extraction, AI summaries, key-entity extraction, file comparison, full-text search, file-aware preview (spreadsheet tables, expandable JSON/XML trees, embedded PDF, formatted DOCX blocks, images), and full-dataset Q&A for CSV/Excel documents. Optional vector embeddings require configuring `EMBEDDING_PROVIDER` and `EMBEDDING_API_KEY`; OCR on scanned images requires Tesseract installed on the host.
- **Praxia Data** (`Implemented`): Universal ingestion across 15 structured formats, Excel worksheet switching, one-click import from **Documents**, semantic column profiling, `0–100` quality scoring, non-destructive cleaned copies, server-paginated preview (`25 / 50 / 100 / 250` rows), deterministic analytics via `DuckDB` and `Pandas`, 21+ Recharts chart types with `PNG`/`SVG`/`CSV` exports, multi-turn AI Q&A threads, and dataset compare/append/join tools.
- **Praxia Research** (`Implemented / Partial`): Create research investigations with subquestions, source records, verification status tracking, findings, notes, and report generation. External web search (`ResearchSearchProvider`) is not yet connected to a live third-party search API; internal workspace document search is active.
- **Praxia AI Assistant** (`Implemented`): Global **Ask AI** drawer and full-screen conversation view with saved threads, feedback controls, and clickable source badges powered by Groq. Returns an explicit service error when `GROQ_API_KEY` is not configured rather than generating fake responses.
- **Praxia Agents** (`Implemented`): Five-step agent setup wizard, versioning, attached document/dataset context, LangGraph stateful execution, permitted tool selection, run history, and human approval checkpoints.
- **Praxia Flow** (`Implemented / Optional Queue`): Guided workflow wizard and visual DAG canvas (`@xyflow/react`) supporting validation, triggers (`manual`, `document_uploaded`, `dataset_created`, `schedule`, `webhook`), actions (`process_document`, `run_analysis`, `execute_agent`, `generate_report`, `send_email`), execution logs, and retries. Background queue dispatch uses Celery and Redis when `REDIS_URL` is running.
- **Praxia Insights** (`Implemented`): Custom dashboards with workspace metric widgets plus a guided report builder exporting `PDF`, `DOCX`, multi-sheet formula-enabled `XLSX`, `CSV`, and `ZIP` archives with saved export history.
- **Praxia Workspace** (`Implemented`): Multi-tenant organizations, workspace switcher, team invitations, Role-Based Access Control (`Owner`, `Admin`, `Member`, `Viewer`), project visibility (`workspace` vs `restricted`), **My Work** inbox, **Activity** log, **Notifications**, global search (`Ctrl+K` / `Cmd+K`), user settings, and a beginner-friendly in-app **Help & quick guide**.

---

## 4. Technology Stack

| Category | Technologies Verified in Codebase |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.7, Vite 7, React Router 7, Tailwind CSS v4, Radix UI / shadcn/ui, TanStack Query, Zustand, React Hook Form, Zod, Recharts, `@xyflow/react`, Lucide React |
| **Backend** | Python 3.13+, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, HTTPX |
| **Database** | PostgreSQL (Supabase PostgreSQL target via `psycopg` async), SQLAlchemy 2.0 Async, Alembic, `pgvector`, Row-Level Security (RLS), `aiosqlite` (test runner) |
| **AI and LLM Integration** | Groq API (`groq` client / OpenAI-compatible HTTP endpoint), LangGraph, LangChain Core |
| **Data Processing** | DuckDB, Pandas, NumPy, SciPy, Scikit-learn, PyMuPDF (`pymupdf`), `python-docx`, OpenPyXL, `lxml`, Pillow, `pytesseract` (optional OCR) |
| **Storage** | Local filesystem adapter (`LocalStorageProvider` with HMAC-signed download URLs) and `SupabaseStorageProvider` (adapter ready for bucket deployment) |
| **Authentication** | Argon2id password hashing (`argon2-cffi`), HS256 JWT access tokens + HTTP-only refresh cookie rotation (`pyjwt[crypto]`), CSRF origin middleware, sliding-window rate limiting |
| **Development Tools** | npm workspaces, ESLint 9, TypeScript compiler (`tsc`), Prettier, Ruff, Mypy (`strict = true`), Pytest + pytest-asyncio, Celery + Redis (optional worker queue), Docker Compose |

---

## 5. Project Structure

```text
Praxia/
├── .github/workflows/           # CI workflow example configuration
├── apps/
│   ├── frontend/                # React 19 + TypeScript + Vite web application (@praxia/web)
│   │   ├── src/app/             # App layouts, providers, and router
│   │   ├── src/components/      # Shared UI components, charts, spreadsheet viewer, navigation
│   │   ├── src/features/        # Feature pages (auth, projects, docs, data, research, agents, flow, insights, assistant, workspace, settings)
│   │   ├── src/services/        # API service modules and adapter layer
│   │   ├── src/stores/          # Zustand stores
│   │   └── src/types/           # Shared frontend TypeScript interfaces
│   └── backend/                 # FastAPI modular monolith backend (praxia-api)
│       ├── alembic/             # Database migrations and Alembic configuration
│       ├── app/
│       │   ├── ai/              # Groq provider, LangGraph runtime, prompts, retrieval, guardrails
│       │   ├── api/v1/          # API v1 router, health checks, global search
│       │   ├── core/            # Settings, database sessions, auth/RBAC, middleware, logging
│       │   ├── integrations/    # Storage, Supabase, email, and search provider boundaries
│       │   ├── modules/         # Domain modules (router, service, repository, models, schemas)
│       │   ├── processing/      # Universal dataset ingestion/profiler/DuckDB engine, document extractor/previewer, report exporters
│       │   └── workers/         # Celery app and async task definitions
│       └── tests/               # Backend Pytest test suites (conftest.py + 5 test modules)
├── docs/                        # Architecture, API, database, security, module & quality docs
│   └── assets/screenshots/      # Directory reserved for application screenshots
├── infrastructure/              # Dockerfiles (Dockerfile.api, Dockerfile.web) and deployment notes
├── packages/                    # Shared workspace packages (api-contracts, shared-config, shared-types)
├── docker-compose.yml           # Local service definitions (api, worker, redis, web, optional postgres)
├── package.json                 # Monorepo workspace scripts
├── .env.example                 # Root environment template
└── .gitignore                   # Exclusions for dependencies, virtualenvs, caches, builds, storage, and .env files
```

---

## 6. Installation and Setup

### Prerequisites
- Node.js `>= 22.0.0` and npm `>= 10.0.0`
- Python `>= 3.13`
- PostgreSQL 16+ (Supabase PostgreSQL project or local PostgreSQL container)
- Optional: Groq API key (`GROQ_API_KEY`) for AI features

### 1. Clone and Install Frontend Dependencies

```bash
git clone https://github.com/Harsh-Shrivastava1/Praxia.git
cd Praxia
npm install
```

### 2. Set Up the Backend Environment

**Windows (PowerShell):**
```powershell
cd apps\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install pytest pytest-asyncio ruff mypy
copy .env.example .env
```

**macOS / Linux:**
```bash
cd apps/backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install pytest pytest-asyncio ruff mypy
cp .env.example .env
```

### 3. Configure Database, Supabase, and Groq

Edit `apps/backend/.env` with your local/private values:
1. Set `SECRET_KEY` to a random string of at least 32 characters (for example generated via `python -c "import secrets; print(secrets.token_urlsafe(64))"`).
2. Set `DATABASE_URL` to your Supabase PostgreSQL or local PostgreSQL connection string using async `psycopg`:
   `postgresql+psycopg://<user>:<password>@<host>:<port>/postgres?sslmode=require`
3. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (and `SUPABASE_SERVICE_ROLE_KEY` + `SUPABASE_STORAGE_BUCKET` if switching `STORAGE_BACKEND=supabase`; default `STORAGE_BACKEND=local` stores files in `./storage`).
4. Set `GROQ_API_KEY` and `GROQ_DEFAULT_MODEL` (for example `openai/gpt-oss-120b`) to enable AI features.

Run database migrations from `apps/backend/`:
```bash
alembic upgrade head
```

### 4. Configure Frontend Environment

**Windows (PowerShell):**
```powershell
copy apps\frontend\.env.example apps\frontend\.env
```

**macOS / Linux:**
```bash
cp apps/frontend/.env.example apps/frontend/.env
```

### 5. Start Frontend and Backend

Run these in two separate terminals from the repository root (`Praxia/`):

**Terminal 1 — Backend API (`http://127.0.0.1:8000`):**
```powershell
# Windows (runs Uvicorn with selector_loop_factory for async psycopg)
npm run dev:api
```
```bash
# macOS / Linux
cd apps/backend && .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend App (`http://localhost:5173`):**
```bash
npm run dev:web
```

Optional containerized stack:
```bash
docker compose --profile app --profile local-db up --build
```

---

## 7. Environment Variables

Backend secrets must stay in `apps/backend/.env` or server deployment secrets and must never be added to `apps/frontend/.env*` or committed to Git. Reference the `.env.example` templates when creating local files:

| File | Scope | Key Variables (Placeholders Only) |
| :--- | :--- | :--- |
| [`.env.example`](.env.example) | Root / Docker Compose | `COMPOSE_PROJECT_NAME`, `APP_ENV`, `WEB_PORT`, `API_PORT`, `VITE_API_BASE_URL`, `REDIS_URL` |
| [`apps/frontend/.env.example`](apps/frontend/.env.example) | Frontend (public only) | `VITE_API_BASE_URL`, `VITE_APP_NAME`, `VITE_APP_ENV` |
| [`apps/backend/.env.example`](apps/backend/.env.example) | Backend (private) | `APP_ENV`, `FRONTEND_ORIGIN`, `CORS_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `DATABASE_URL`, `ENABLE_RLS_CONTEXT`, `SECRET_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `STORAGE_BACKEND`, `LOCAL_STORAGE_DIR`, `GROQ_API_KEY`, `GROQ_DEFAULT_MODEL`, `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, `EMBEDDING_API_KEY`, `REDIS_URL`, `CELERY_BROKER_URL`, `CELERY_RESULT_BACKEND`, `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT` |
| [`apps/backend/.env.test.example`](apps/backend/.env.test.example) | Backend tests | Isolated SQLite test DB and `.test_storage` settings |
| [`apps/backend/.env.production.example`](apps/backend/.env.production.example) | Production template | Production defaults (`COOKIE_SECURE=true`, `STORAGE_BACKEND=supabase`, empty secret placeholders) |

---

## 8. How to Use

1. **Create an account:** Open `http://localhost:5173/register`, register a user and initial workspace, then sign in at `/login`.
2. **Create a project:** Select **Projects** from the left sidebar, click **New project**, enter a project name, and click **Create & open project**.
3. **Upload documents or datasets:**
   - Open **Documents** -> **Upload document** to upload files up to 25 MB and inspect them with the format-aware **Preview** tab.
   - Open **Data** -> **Add dataset** (or click **Analyze in Data Intelligence** for tabular files already in Documents) to view quality metrics, data preview pages, and deterministic analyses.
4. **Use AI assistance:** Click **Ask AI** in the top bar or **AI Assistant** in the sidebar to ask questions grounded in your workspace files, or use **Ask Questions** inside any open document or dataset.
5. **Conduct research and analyze information:** Open **Research** -> **Start research** to organize subquestions, sources, and findings, or use the **Analysis** and **Visualizations** tabs inside a dataset.
6. **Create agents and workflows:** Configure specialized helpers in **AI Agents** (testing and approving runs under **Test & Run**) and automate multi-step chains in **Workflows** via the guided builder or visual canvas.
7. **Generate and download reports:** Open **Reports & Dashboards** -> **Generate report**, pick a project or source resource, preview sections and charts, and export as `PDF`, `DOCX`, `XLSX`, `CSV`, or `ZIP`.

---

## 9. Important Information

- **Current Development Status:** All 8 core modules and full-stack integrations run locally against PostgreSQL/Supabase and FastAPI (`alembic upgrade head` applied through `data_intelligence_platform`). No live production deployment URL is published yet.
- **External API Dependencies:** AI summaries, document/dataset natural-language explanations, and agent runs depend on a valid server-side `GROQ_API_KEY`. The server starts and deterministic data profiling, previews, statistics, and report exports still run when AI keys are omitted.
- **Database Requirements:** PostgreSQL with `pgvector` support (Supabase PostgreSQL configured by default). Automated backend tests (`pytest`) run against an isolated per-test SQLite database (`conftest.py`) and temporary directory.
- **Known Limitations:**
  - External web search in **Praxia Research** uses an unconfigured stub provider (`UnconfiguredExternalSearchProvider`) until connected to a search API.
  - Automated email delivery (`EMAIL_PROVIDER`), Redis/Celery worker offloading (`REDIS_URL`), host OCR (`tesseract`), and external OAuth logins are optional/unconfigured in default local development.
  - Backend automated tests cover API/RBAC/ingestion/export workflows (`pytest`), while automated frontend component/browser test suites (e.g., Vitest/Playwright) have not yet been implemented.
  - A line-length lint pass (`ruff check`) reports non-blocking `E501` (>100 char) style notices on existing files while functional rules (`ruff check --ignore E501`) and `mypy app` pass cleanly.
- **Security Notes:** Keep `COOKIE_SECURE=true`, strong `SECRET_KEY`, strict `CORS_ORIGINS`/`CSRF_TRUSTED_ORIGINS`, and `ENABLE_RLS_CONTEXT=true` for production environments. Never place service-role keys, database URLs, or AI keys in frontend variables.

---

## 10. License and Usage Restrictions

No license has been specified yet. All rights are reserved by the project owner. You may view the source code, but copying, modifying, redistributing, or using it in other projects is not permitted without explicit permission.

---

## 11. Repository Information

- **Project Name:** Praxia
- **Repository URL:** https://github.com/Harsh-Shrivastava1/Praxia
- **Development Status:** Active local full-stack implementation; production cloud provisioning pending.
- **Verification & Contribution Commands:**
  ```bash
  npm run typecheck:web
  npm run lint:web
  npm run build:web
  npm run typecheck:api
  npm run test:api
  ```
  Contributors should review [`docs/development/CONTRIBUTING.md`](docs/development/CONTRIBUTING.md) and always verify that no real `.env` files or secrets are staged before opening a pull request.
