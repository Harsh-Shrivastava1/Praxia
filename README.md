# Praxia

**Enterprise Information Intelligence, Analytics, Research & Workflow Automation SaaS Platform**

> **Current Phase:** **Supabase PostgreSQL Integration & Mock-Free Full-Stack Verified** — Unified React workspace (`apps/frontend/`) connected directly to FastAPI `/api/v1` (`apps/backend/`), backed by Supabase PostgreSQL + `pgvector` and Groq AI (`openai/gpt-oss-120b`). Legacy frontend mock data and `VITE_USE_MOCK_DATA` toggles have been removed.

---

## Product Vision

Praxia transforms raw organizational information into structured knowledge and automated action inside one connected workspace:

- **Unified Project Workspace** — Organize documents, datasets, research briefs, AI agents, workflows, and reports inside shared projects (`activeProjectId` workspace context).
- **Praxia Docs** — Upload documents, extract text/chunks/citations cleanly, view source excerpts, and trigger summaries or report exports.
- **Praxia Data** — Ingest tabular datasets, inspect schema profiles, run deterministic server-side statistics (`pandas`/`scipy`) separated from AI explanations, and generate charts.
- **Praxia Research** — Conduct 5-stage structured investigations with source tracking, findings extraction, confidence scoring, and markdown brief synthesis.
- **Praxia Agents** — Build and run domain AI assistants via a 2-level wizard (guided core setup + collapsible advanced model settings) with approval controls and run diagnostics.
- **Praxia Flow** — Create multi-step automations either through a guided 4-step **Simple Workflow Wizard** or the **Visual Canvas** (React Flow) with manual/cron/webhook triggers and approval gates.
- **Praxia Insights** — Compose cross-module executive reports via a guided wizard, review dashboards, and export deterministic PDF, CSV, or XLSX deliverables.
- **Persistent AI Assistant & My Work** — Always-available slide-over **Ask AI** drawer (`TopBar` + `AppSidebar`), centralized **My Work** inbox for approvals/failures/drafts, and a 5-step skippable **Onboarding Guide**.

---

## Repository Structure

```text
praxia/
├── apps/
│   ├── frontend/          # React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui
│   └── backend/           # FastAPI, SQLAlchemy 2 (async), Alembic, Celery, Python 3.12+
├── packages/              # Shared monorepo packages
├── infrastructure/        # Infrastructure configuration
├── docs/                  # Architecture, UX audit/plan, module, DB, AI, API & security docs
├── docker-compose.yml     # API, Worker, Web, Redis, and optional Postgres (--profile local-db)
├── PROJECT_STATUS.md      # Current phase status & module readiness matrix
└── README.md
```

---

## Local Development

### 1. Frontend (`apps/frontend/`)

From the repository root:

```bash
npm run dev:web
npm run typecheck:web
npm run lint:web
npm run build:web
```

`apps/frontend/.env` sets `VITE_API_BASE_URL=http://localhost:8000/api/v1` and Vite serves on `http://localhost:5173`.

### 2. Backend (`apps/backend/`)

From the repository root (uses `apps/backend/.venv`):

```bash
npm run dev:api
npm run lint:api
npm run typecheck:api
npm run test:api
```

Note: On Windows, `dev:api` passes `--loop app.core.runtime:selector_loop_factory` so async `psycopg` (`postgresql+psycopg://...`) runs cleanly against Supabase PostgreSQL.

### 3. Docker Compose (Optional Local Stack)

`docker-compose.yml` defines services for Redis, API, Celery worker, Frontend Web, and an optional local pgvector PostgreSQL container (`--profile local-db`, `pgvector/pgvector:pg16`).

---

## Documentation Index

Start at [docs/README.md](docs/README.md) for the complete index, including:

- **UX Audit & Redesign:** [UX_AUDIT.md](docs/UX_AUDIT.md) · [UX_REDESIGN_PLAN.md](docs/UX_REDESIGN_PLAN.md)
- **Product & Flows:** [PRODUCT_REQUIREMENTS.md](docs/product/PRODUCT_REQUIREMENTS.md) · [USER_FLOWS.md](docs/product/USER_FLOWS.md)
- **Frontend:** [FRONTEND_IMPLEMENTATION.md](docs/frontend/FRONTEND_IMPLEMENTATION.md) · [FRONTEND_ARCHITECTURE.md](docs/frontend/FRONTEND_ARCHITECTURE.md) · [DESIGN_SYSTEM.md](docs/frontend/DESIGN_SYSTEM.md)
- **Backend & Integration:** [BACKEND_IMPLEMENTATION.md](docs/backend/BACKEND_IMPLEMENTATION.md) · [FRONTEND_BACKEND_INTEGRATION.md](docs/backend/FRONTEND_BACKEND_INTEGRATION.md) · [API_REFERENCE.md](docs/backend/API_REFERENCE.md)
- **Database, API & Security:** [DATABASE_DESIGN.md](docs/database/DATABASE_DESIGN.md) · [DATA_DICTIONARY.md](docs/database/DATA_DICTIONARY.md) · [API_DESIGN.md](docs/api/API_DESIGN.md) · [SECURITY_GUIDELINES.md](docs/security/SECURITY_GUIDELINES.md)
- **Development Tracking:** [PROJECT_STATUS.md](PROJECT_STATUS.md) · [DEVELOPMENT_ROADMAP.md](docs/development/DEVELOPMENT_ROADMAP.md) · [DEVELOPMENT_LOG.md](docs/development/DEVELOPMENT_LOG.md)
