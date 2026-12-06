# Praxia — Security Guidelines

**Implementation Anchor:** `apps/backend/app/core/security/`, `apps/backend/app/core/middleware/`, `apps/backend/app/modules/workflows/validator.py`, and `apps/backend/alembic/versions/` (`8e4f9a2b1c3d_postgresql_rls_policies.py` & `9c2d4e6f8a1b_supabase_schema_alignment_and_rls.py`).

---

## 1. Authentication, Sessions & Access Control

- **Password & Token Security (`app/core/security/`):** `passwords.py` handles password hashing; `tokens.py` issues short-lived JWT access tokens and manages session-tracked refresh tokens (`user_sessions` with `refresh_token_hash`, `family_id`, `revoked_at`, `replaced_by_id`).
- **RBAC Enforcement (`dependencies.py`, `permissions.py`):** Every workspace/module route verifies authenticated user membership and organization/project permissions server-side.
- **Database Defense-in-Depth:** Alembic migrations `8e4f9a2b1c3d` and `9c2d4e6f8a1b` enable PostgreSQL Row-Level Security across all 46 `public` tables (45 Praxia tables + `alembic_version`) scoped by `app.current_org_id` / `app.current_user_id` and revoke direct PostgREST access from Supabase `anon` and `authenticated` roles.

---

## 2. Transport, Input Validation & Execution Safety

- **Middleware (`app/core/middleware/`):** `csrf.py` (CSRF validation on cookie/session flows), `rate_limit.py` (throttling), and `request_context.py` (correlation IDs & structured audit context).
- **Workflow Graph Safety (`app/modules/workflows/validator.py`):** Validates DAG topology/cycles and node configurations before persistence or execution; never evaluates arbitrary dynamic expressions via `eval`/`exec`.
- **Upload & Export Protections:** File uploads track SHA-256 checksums, sizes, and allowed MIME/extensions inside isolated storage adapters (`local_storage.py` / `supabase_storage.py`). Tabular/report exports (`app/processing/reports/exporter.py`) protect against CSV formula injection.
- **UI Destructive Action Safety:** All destructive delete flows in `apps/frontend/` (projects, documents, agents, workflows, dashboards, conversations, team removals) require explicit confirmation via shared `ConfirmationDialog`.
- **Audit Trail:** Security-relevant events record into `audit_logs` (`event_type`, `resource_type`, `resource_id`, `outcome`, `ip_address`, `user_agent`).
