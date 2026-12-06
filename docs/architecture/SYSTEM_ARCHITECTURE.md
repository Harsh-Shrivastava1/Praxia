# System Architecture

> **Status:** Phase 1 Architectural Specification — Planned Design Only.

---

## 1. High-Level Architecture Overview

Praxia is architected as a **Modular Monolith SaaS platform** with clear internal domain boundaries, a unified relational + vector database, a provider-independent AI gateway, and a separate asynchronous background worker plane powered by the same backend codebase.

```mermaid
flowchart TB
    User["Web Browser / Enterprise User"]

    subgraph Frontend["Frontend (Vercel — apps/frontend)"]
        WebApp["React 19 + TypeScript + Vite SPA"]
    end

    subgraph Backend["Backend Modular Monolith (Render/Railway — apps/backend)"]
        APIGW["FastAPI REST & WebSocket Gateway (/api/v1)"]
        Core["Core Infrastructure (Config, Security/RBAC, DB, Logging)"]
        Modules["13 Bounded Domain Modules (Docs, Data, Research, Agents, Flow, Reports, Workspace)"]
        AIGW["Provider-Independent AI Gateway (LiteLLM + LangGraph + Retrieval)"]
        Proc["Processing Engines (PyMuPDF/OCR, Pandas/DuckDB/Sklearn, Exporters)"]
    end

    subgraph AsyncPlane["Background Plane"]
        Redis["Redis (Broker, Pub/Sub, Short-Lived Cache)"]
        Worker["Celery Workers + APScheduler"]
    end

    subgraph DataPlane["Supabase Infrastructure"]
        PG["PostgreSQL + pgvector + RLS Policies"]
        Storage["Supabase Storage (Private Tenant Buckets)"]
    end

    subgraph External["External Providers"]
        LLMs["AI Providers (Groq, OpenAI, Gemini, Anthropic, HF)"]
        OAuth["Google OAuth 2.0"]
        WebSearch["Web Search Integrations"]
        Obs["Sentry & OpenTelemetry"]
    end

    User -->|"HTTPS / WSS"| WebApp
    WebApp -->|"REST JSON / Multipart / WebSocket"| APIGW
    APIGW --> Core
    APIGW --> Modules
    Modules --> AIGW
    Modules --> Proc
    Modules -->|"Enqueue Tasks"| Redis
    Redis --> Worker
    Worker --> Modules
    Worker --> AIGW
    Worker --> Proc
    Modules -->|"SQLAlchemy 2.0 + Psycopg 3 (SET LOCAL RLS)"| PG
    Worker -->|"SQLAlchemy 2.0 + Psycopg 3"| PG
    Modules -->|"Signed URLs / Streamed Upload"| Storage
    Worker -->|"Fetch / Write Artifacts"| Storage
    AIGW -->|"Server-Side API Keys"| LLMs
    Core --> OAuth
    Proc --> WebSearch
    Backend --> Obs
    Worker --> Obs
```

---

## 2. Frontend Architecture Summary

- **Single Application (`apps/frontend`):** React 19 + TypeScript strict mode bundled with Vite.
- **Feature-Sliced Structure:** 11 feature domains (`dashboard`, `projects`, `assistant`, `docs`, `data`, `research`, `agents`, `flow`, `insights`, `workspace`, `settings`) isolate UI and feature hooks while sharing shadcn/ui primitives (`components/ui`) and layouts (`app/layouts`).
- **State Discipline:**
  - **TanStack Query** manages all server state, caching, optimistic updates, and invalidation.
  - **Zustand** manages ephemeral client UI state (sidebar collapse, active workspace ID, active filters).
- **Centralized API Client (`src/lib/` + `src/services/`):** Handles bearer access token injection, transparent refresh on `401`, normalized error mapping, and WebSocket subscriptions.
- **Zero Secrets:** Only public `VITE_*` variables exist in the frontend bundle.

See [Frontend Architecture](../frontend/FRONTEND_ARCHITECTURE.md) for full details.

---

## 3. Backend Modular Monolith Architecture

- **Framework:** FastAPI + Pydantic v2 + SQLAlchemy 2.0 (async) + Psycopg 3.
- **Strict Layering Within Each Module (`apps/backend/app/modules/<module>/`):**
  1. **API Routers (`app/api/v1/endpoints/`):** Parse HTTP input, invoke auth/RBAC dependencies, call module services, return typed responses. Zero business logic in routes.
  2. **Service Layer:** Enforces domain rules, orchestrates repository transactions, emits `activity_logs` / `notifications`, calls `app/ai/` or enqueues Celery jobs.
  3. **Repository Layer:** Encapsulates SQLAlchemy queries strictly scoped by `organization_id` (and `project_id` where applicable).
  4. **ORM Models & Schemas:** Module-owned SQLAlchemy models and Pydantic v2 contracts.
- **Module Communication Rule:** Cross-module interactions happen **only** through public module service interfaces or shared DTOs in `app/shared/`—never by importing another module's repository or directly joining internal tables outside explicit read services.

See [Backend Architecture](../backend/BACKEND_ARCHITECTURE.md) for full details.

---

## 4. Database & Storage Architecture

- **Primary Database:** PostgreSQL hosted on Supabase, accessed via SQLAlchemy 2.0 + Psycopg 3 and evolved via Alembic migrations.
- **Vector Search:** `pgvector` extension stores embeddings in the `embeddings` table with HNSW indexing and metadata pre-filtering.
- **Multi-Tenancy & RLS:** Every tenant entity contains `organization_id`. In addition to API/repository enforcement, SQLAlchemy sets transaction-local PostgreSQL session context (`SET LOCAL app.current_user_id`, `SET LOCAL app.current_org_id`) so PostgreSQL Row Level Security (RLS) acts as a second fail-closed barrier.
- **File Storage:** Binary files (documents, raw datasets, exported PDFs/XLSXs) reside in private Supabase Storage under `org/{organization_id}/projects/{project_id}/{module}/{resource_id}/...`. PostgreSQL holds metadata and checksums; access uses short-lived backend-signed URLs or backend streaming.

---

## 5. AI & Processing Architecture

- **Provider Independence (`app/ai/`):** Modules call `ModelRouter` / `AIClient` with logical capability profiles (`fast_chat`, `reasoning`, `structured_extraction`, `embedding`, `vision_ocr`) backed by LiteLLM and typed provider adapters (Groq, OpenAI, Gemini, Anthropic, Hugging Face, Sentence Transformers).
- **Deterministic Computation (`app/processing/datasets/`):** Numerical statistics, correlations, clustering, forecasting, and regression run exclusively in Pandas, NumPy, DuckDB, and Scikit-learn. LLMs plan operations and narrate outputs—never computing raw math.
- **Controlled Agents (`app/ai/orchestration/`):** LangGraph state graphs execute with explicit `ToolExecutionContext`, RBAC checks, resource allowlists, step limits, and optional human approval checkpoints.

---

## 6. Background Processing & Real-Time Communication

- **Celery + Redis:** Long-running tasks run asynchronously on dedicated logical queues (`ingestion`, `analytics`, `research`, `agents`, `workflows`, `reports`).
- **APScheduler:** Triggers scheduled workflows (`Praxia Flow`) and future recurring reports (`Praxia Insights`).
- **WebSockets + Redis Pub/Sub:** Workers publish run progress (`document.ready`, `agent.tool_call`, `workflow.node_completed`, `notification.created`) to Redis channels, which FastAPI WebSocket handlers forward to authenticated workspace subscribers.

---

## 7. Answers to Core Platform Architecture Questions

| # | Architectural Question | Praxia Design Decision |
|---|---|---|
| 1 | **How will all seven modules share authentication?** | FastAPI issues and verifies Praxia JWT access tokens and rotating refresh tokens (supporting Argon2id email/password + Google OAuth). Every module router mounts under `/api/v1` and consumes shared `get_current_user` / `get_workspace_context` dependencies from `app/core/security/`. |
| 2 | **How will organizations and projects isolate their data?** | Three-layer isolation: (a) API dependency verifies active `organization_members` (and `project_members` where project-restricted), (b) repository base queries enforce `organization_id` filtering, and (c) SQLAlchemy sets `SET LOCAL` session variables enforced by PostgreSQL RLS policies. Storage paths are prefixed by `org/{org_id}/projects/{project_id}/`. |
| 3 | **How will document storage and metadata be managed?** | Files are validated (size, MIME, magic bytes) and streamed to private Supabase Storage buckets; relational metadata, checksums, folder hierarchy, tags, and processing status reside in PostgreSQL `documents`. |
| 4 | **How will document embeddings be stored and retrieved?** | Page-aware chunks live in `document_chunks`; vectors live in `embeddings` (`pgvector` + HNSW index). Retrieval runs hybrid vector similarity + PostgreSQL full-text search pre-filtered by `organization_id` and permitted `project_id`/`document_id`, then returns exact page citations. |
| 5 | **How will AI providers be switched without changing every module?** | Modules consume logical model profiles via `app/ai/providers/` (LiteLLM + capability registry in `app/ai/models/`). Provider credentials, fallback routing, retry policies, and capability adaptations live strictly inside `app/ai/`. |
| 6 | **How will AI agents access documents and datasets securely?** | LangGraph tools receive a server-injected `ToolExecutionContext(user_id, organization_id, project_id, allowed_resource_ids)`. Document tools query the `documents` service under user RBAC; dataset tools run deterministic Pandas/DuckDB actions on authorized datasets—never arbitrary host code execution. |
| 7 | **How will long-running operations execute in the background?** | Endpoints return `202 Accepted` with a job/run ID and enqueue idempotent Celery tasks via Redis across specialized queues. APScheduler triggers scheduled jobs. |
| 8 | **How will workflow executions be monitored?** | `workflow_runs` tracks overall run state while `workflow_execution_logs` records each node's status, inputs, outputs, attempts, duration, and errors. Transitions stream to the UI over WebSockets via Redis Pub/Sub alongside OpenTelemetry traces. |
| 9 | **How will usage and AI token consumption be tracked?** | A centralized interceptor inside `app/ai/` records `prompt_tokens`, `completion_tokens`, `provider`, `model`, `latency_ms`, and estimated cost into `usage_records` tagged with `organization_id`, `project_id`, `user_id`, and `module`. |
| 10 | **How will permissions be enforced across modules?** | Central RBAC policy engine in `app/core/security/` maps roles (`owner`, `admin`, `member`, `viewer`) and project overrides to `resource:action` permissions enforced uniformly at API endpoints, internal services, agent tool calls, and workflow actions. |
| 11 | **How will reports combine information from different modules?** | `Praxia Insights` (`modules/reports/`) invokes read-only service contracts from `documents`, `analytics`, `research`, `agents`, and `workflows`, capturing deterministic widget/section snapshots inside `reports` for reproducible PDF/XLSX/CSV export. |
| 12 | **How will the application handle failures and retries?** | API returns standardized error envelopes without stack traces; AI calls use bounded retries with jitter and fallback providers; Celery tasks use idempotency keys, exponential backoff, and dead-letter DB error recording for manual retry. |
| 13 | **How will the system remain maintainable as functionality grows?** | Modular monolith package isolation (`modules/*`), feature-sliced frontend (`features/*`), shared OpenAPI-backed contracts (`packages/api-contracts`), strict typing/linting, and stateless workers that can scale horizontally by queue without microservices rewrites. |

---

## 8. Scalability Strategy

1. **Phase 2–9 (Initial Production):** Single FastAPI service + separate Celery worker service(s) + managed Redis + Supabase PostgreSQL.
2. **Horizontal Scaling:** Scale stateless FastAPI replicas behind Render/Railway load balancers and split Celery workers by queue (`ingestion` CPU/OCR-heavy vs. `agents`/`workflows` IO-heavy).
3. **Database Scaling:** Connection pooling via PgBouncer/Supabase pooler, partial & composite tenant indexes (`(organization_id, created_at)`), HNSW vector index tuning, and archiving cold `activity_logs` / `workflow_execution_logs`.
4. **Future Service Extraction (Only When Proven Necessary):** Because `app/processing/` and `app/ai/` already communicate asynchronously via Celery queues and clean interfaces, heavy OCR or isolated Python execution sandboxes can be deployed as independent worker containers without altering domain modules.
