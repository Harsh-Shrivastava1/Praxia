# Praxia Backend Implementation Guide

**Phase:** Phase 3 — Modular Monolith Backend (`apps/backend/`)  
**Framework:** Python 3.13+ · FastAPI · SQLAlchemy 2.0 (Async) · Alembic · Pydantic v2 · LangGraph · Celery

---

## 1. Backend Architecture & Layers

`apps/backend/` is structured as a single FastAPI **Modular Monolith** with strict internal module boundaries and shared core infrastructure:

```text
apps/backend/
├── alembic/
│   ├── env.py
│   └── versions/
│       ├── 20261203_1336_74b637fa57b3_initial_praxia_schema.py
│       ├── 20261203_1338_8e4f9a2b1c3d_postgresql_rls_policies.py
│       └── 20261206_1335_9c2d4e6f8a1b_supabase_schema_alignment_and_rls.py
├── app/
│   ├── main.py                         # FastAPI app factory, CORS, middleware, lifespan
│   ├── ai/                             # Provider abstraction, GroqProvider, LangGraph orchestrator
│   │   ├── router.py                   # GET /api/v1/ai/{status,provider-status}, POST /api/v1/ai/test
│   │   ├── service.py                  # Unified AI completion gateway & usage metering
│   │   ├── orchestration/              # agent_graph.py, tool_registry.py
│   │   └── providers/                  # base.py, groq_provider.py, registry.py
│   ├── api/v1/
│   │   ├── router.py                   # Aggregates all 17 v1 sub-routers under /api/v1
│   │   └── endpoints/                  # health.py, search.py
│   ├── core/
│   │   ├── config/                     # settings.py, logging_config.py
│   │   ├── database/                   # base.py, session.py, transaction.py, dependencies.py, models_registry.py
│   │   ├── exceptions/                 # errors.py, handlers.py
│   │   ├── middleware/                 # request_context.py, csrf.py, rate_limit.py
│   │   ├── observability/              # telemetry.py
│   │   └── security/                   # tokens.py, passwords.py, dependencies.py, permissions.py
│   ├── integrations/                   # storage/ (LocalStorageProvider & SupabaseStorageProvider), email/, search/
│   ├── modules/                        # 14 bounded domain modules (models, schemas, repository, service, router)
│   │   ├── activity/
│   │   ├── agents/
│   │   ├── analytics/
│   │   ├── authentication/
│   │   ├── conversations/
│   │   ├── documents/
│   │   ├── notifications/
│   │   ├── organizations/
│   │   ├── projects/
│   │   ├── reports/
│   │   ├── research/
│   │   ├── usage/
│   │   ├── users/
│   │   └── workflows/
│   ├── processing/                     # documents/extractor.py, datasets/profiler.py, reports/exporter.py
│   ├── shared/                         # enums, pagination, response envelopes, utilities
│   └── workers/                        # celery_app.py + tasks/{document,report,workflow}_tasks.py
└── tests/
    ├── conftest.py
    ├── test_auth_and_rbac.py
    ├── test_docs_data_research.py
    └── test_agents_workflows_insights_assistant.py
```

---

## 2. Database Access & Schema (45 Tables)

- **Async SQLAlchemy 2.0:** Configured via `core/database/session.py` and `core/database/transaction.py`. Portable type decorators (`GUID`, `JSONBType`, `VectorType`) in `core/database/base.py` target PostgreSQL (`pgvector`) in production while supporting isolated `sqlite+aiosqlite` execution in automated tests.
- **Migrations:**
  - `74b637fa57b3_initial_praxia_schema.py`: Creates all 45 relational + vector tables, indexes, and foreign keys.
  - `8e4f9a2b1c3d_postgresql_rls_policies.py`: Enables PostgreSQL Row-Level Security (RLS) policies scoped by `app.current_org_id` across 37 tenant module tables.
  - `9c2d4e6f8a1b_supabase_schema_alignment_and_rls.py`: Materializes deferred foreign keys, adds pgvector HNSW index, revokes direct PostgREST `anon`/`authenticated` privileges, and completes RLS across all remaining tables (46 `public` tables total).
- **Multi-Tenant Defense in Depth:** API dependency checks verify organization membership -> repository queries filter by `organization_id` -> PostgreSQL transactions set tenant context (`SET LOCAL`).

---

## 3. Authentication & Authorization

- **Passwords:** Argon2id hashing (`core/security/passwords.py`).
- **Tokens:** Short-lived JWT Bearer access tokens (`Authorization: Bearer ...`) returned in JSON responses; rotating refresh tokens issued as HttpOnly cookies with hashed token-family persistence in `user_sessions`. Reuse triggers family revocation.
- **RBAC (`core/security/permissions.py`):** Four organization roles (`owner`, `admin`, `member`, `viewer`) plus project-level visibility (`workspace` vs `restricted` using `project_members`).
- **CSRF & Rate Limiting:** Origin/CSRF header validation middleware (`CSRFProtectionMiddleware`) and request throttling (`rate_limit.py`).

---

## 4. Storage, Processing & Background Workers

- **Storage Abstraction (`app/integrations/storage/`):**
  - `SupabaseStorageProvider` (private buckets + signed URLs) when `STORAGE_BACKEND=supabase` and Supabase credentials are provided.
  - `LocalStorageProvider` (`local_storage/`) with signed download verification for local development and isolated testing.
- **Document & Data Processing:**
  - `processing/documents/extractor.py`: Extracts text, page previews, outlines, and entities using `PyMuPDF` (`import pymupdf as fitz`), `python-docx`, `OpenPyXL`, CSV parsing, and optional Tesseract OCR fallback (reports cleanly if `tesseract` binary is not installed).
  - `processing/datasets/profiler.py`: Computes row/column schemas, missing counts, duplicate counts, mean/median/min/max/stddev, histograms, and deterministic NL query metrics via Pandas/NumPy/DuckDB without host code `exec`.
  - `processing/reports/exporter.py`: Exports compiled reports to PDF (`PyMuPDF`), DOCX (`python-docx`), XLSX (`OpenPyXL`), and CSV.
- **Celery Workers (`app/workers/`):** Offloads background ingestion, workflow execution, and report jobs when `REDIS_URL` / broker is running; endpoints fail explicitly (`503 BACKGROUND_WORKER_UNAVAILABLE`) or fall back only for explicit synchronous actions rather than returning fake queued successes.

---

## 5. AI Provider Abstraction & Groq Integration

- **Zero Startup Crash Without API Key:** FastAPI boots cleanly without `GROQ_API_KEY` (`GROQ_API_KEY=""`).
- **Runtime Status:** `GET /api/v1/ai/status` reports `groq.ready`, configured provider/model, and reason when unconfigured.
- **Groq Provider (`app/ai/providers/groq_provider.py`):** Calls Groq's OpenAI-compatible HTTP endpoint when `GROQ_API_KEY` is configured. When absent during AI-dependent endpoints (`document chat`, `summarize`, `agent execute`, `conversation message`), API returns `503 AI_PROVIDER_NOT_CONFIGURED` honestly without fabricating AI text.

---

## 6. Environment & Running Locally

1. Copy `apps/backend/.env.example` to `apps/backend/.env` and configure:
   - `DATABASE_URL` (Supabase PostgreSQL `postgresql+psycopg://...` or local Docker `--profile local-db`)
   - `SECRET_KEY` (32+ char secret for production/staging)
   - `GROQ_API_KEY` (optional at startup; required for live LLM inference)
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` (when using Supabase Storage)
   - `REDIS_URL` (optional; enables Celery background worker & Pub/Sub)
2. Activate `apps/backend/.venv` and run migrations:
   ```bash
   cd apps/backend
   alembic upgrade head
   uvicorn app.main:app --loop app.core.runtime:selector_loop_factory --reload --port 8000
   ```
3. Run quality & test suite:
   ```bash
   ruff check app tests
   mypy app
   python -m pytest -v
   ```
