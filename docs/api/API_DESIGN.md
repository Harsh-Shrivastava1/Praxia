# Praxia — API Design

**Base Prefix:** `/api/v1`  
**Status:** **Implemented — 105 OpenAPI routes** active in `apps/backend/app/main.py` via `apps/backend/app/api/v1/router.py`  
**Full Generated Reference:** See [API_REFERENCE.md](../backend/API_REFERENCE.md) for the exact path-by-path breakdown.

---

## 1. Architectural Conventions

- **Modular Routers:** Each domain exposes its own FastAPI `router.py` (`authentication`, `users`, `organizations`, `projects`, `documents`, `analytics`, `research`, `agents`, `workflows`, `reports`, `conversations`, `activity`, `notifications`, `usage`, plus `ai` and API-level `health` and `search`).
- **Transport & Validation:** Strict Pydantic v2 `schemas.py` models per module; shared pagination and response utilities in `apps/backend/app/shared/pagination/` and `apps/backend/app/shared/responses/`.
- **Error Handling:** Standardized exception hierarchy and FastAPI exception handlers implemented in `apps/backend/app/core/exceptions/` (`errors.py`, `handlers.py`), returning explicit HTTP error codes (including `503` when external AI providers such as Groq are unconfigured).
- **Middleware Stack (`apps/backend/app/core/middleware/`):**
  - `request_context.py` — per-request correlation context and structured logging (`core/config/logging_config.py`)
  - `csrf.py` — CSRF protections for cookie/session operations
  - `rate_limit.py` — API request throttling

---

## 2. Authentication, Tenancies & Project Scoping

- **Bearer & Refresh Flow:** JWT access tokens plus session-tracked refresh tokens (`user_sessions`) managed by `core/security/` (`tokens.py`, `passwords.py`, `dependencies.py`, `permissions.py`).
- **Organization Context:** Workspace endpoints enforce organization membership and RBAC role checks server-side.
- **Project Association:** Resource creation routes in Docs, Data, Research, Agents, Workflows, Reports/Dashboards, and Conversations accept optional `project_id`, enabling automatic project linking from the frontend `activeProjectId` workspace context.

---

## 3. Frontend Integration Contract

- Frontend calls live `/api/v1` routes through `praxiaService` with `VITE_USE_MOCK_DATA=false` as the default setting (see [FRONTEND_BACKEND_INTEGRATION.md](../backend/FRONTEND_BACKEND_INTEGRATION.md)).
- Unconfigured AI providers or unprovisioned external integrations never return simulated data in default mode; endpoints return explicit status errors surfaced cleanly in the UI.
