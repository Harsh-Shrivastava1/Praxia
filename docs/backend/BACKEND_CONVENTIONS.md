# Backend Coding Conventions

> **Status:** Phase 1 Engineering Standards — Enforced in `apps/backend/pyproject.toml` starting Phase 2.

---

## 1. Python & Tooling Standards

- **Runtime:** Python `>=3.13`
- **Formatter & Linter:** `ruff` (`line-length = 100`, strict lint rule categories `E, W, F, I, B, UP, N, ASYNC, S`)
- **Static Type Checking:** `mypy --strict` across `app/` with `pydantic.mypy` plugin enabled. Every function signature (arguments + return type) must be explicitly typed.
- **Testing:** `pytest` + `pytest-asyncio` (`asyncio_mode = "auto"`).

---

## 2. Naming & Module Conventions

| Artifact | Convention | Example |
|---|---|---|
| Packages & modules | `snake_case` | `document_service.py`, `auth_dependencies.py` |
| Classes & Pydantic schemas | `PascalCase` | `DocumentCreateRequest`, `AgentRunService` |
| Functions & variables | `snake_case` | `get_workspace_context`, `organization_id` |
| Constants & Enums | `UPPER_SNAKE_CASE` | `MAX_UPLOAD_BYTES`, `WorkspaceRole.ADMIN` |
| DB tables & columns | `snake_case` plural tables | `organization_members`, `created_at` |

---

## 3. Async & Concurrency Rules

- API handlers and SQLAlchemy repository calls MUST be `async def` using non-blocking `psycopg` async connections and `httpx.AsyncClient`.
- NEVER run blocking CPU-heavy or blocking I/O libraries (`PyMuPDF`, `Tesseract`, `Pandas`, `Scikit-learn`, `WeasyPrint/ReportLab`, synchronous `requests`) directly on the FastAPI event loop. Offload heavy operations to Celery workers; if a tiny synchronous operation is unavoidable in a request path, explicitly run it via `anyio.to_thread.run_sync`.

---

## 4. Validation & Schema Boundaries

- Validate all inbound HTTP payloads, query params, and AI structured outputs with **Pydantic v2** (`BaseModel` with `ConfigDict(extra="forbid")` on strict input bodies where appropriate).
- Separate **input schemas** (`*Create`, `*Update`), **output schemas** (`*Response`), and **SQLAlchemy ORM models**—never expose raw ORM instances directly from routers.

---

## 5. Database Session & Transaction Management

- One `AsyncSession` per HTTP request or Celery task unit of work via dependency injection.
- Services own transaction boundaries (`commit` / `rollback`), never repositories; repositories use `flush()` when generated IDs are needed inside a larger multi-step transaction.
- Always enforce `organization_id` in repository queries AND rely on session-scoped `SET LOCAL` RLS as defense in depth.
- Use `select(...).where(Model.deleted_at.is_(None))` by default for soft-deletable entities.

---

## 6. Error Handling & Logging

- Raise domain exceptions from `app/core/exceptions/` inside services—never raise `HTTPException` inside `service.py` or `repository.py` (keeping domain layers transport-agnostic).
- Global FastAPI exception handlers convert domain exceptions into standardized JSON error responses with `request_id`.
- Log structured key-value events (`logger.info("document.ingestion_completed", extra={...})`). Never log passwords, JWTs, refresh tokens, API keys, or raw sensitive document bodies.
