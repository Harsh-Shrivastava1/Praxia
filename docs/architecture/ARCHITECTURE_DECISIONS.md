# Architecture Decision Records (ADRs)

> **Status:** Phase 1 Architectural Baseline — Records foundational decisions and open decisions requiring future confirmation.

---

## ADR-001: Modular Monolith Over Microservices

- **Status:** Accepted
- **Context:** Praxia spans seven tightly interconnected modules (Docs, Data, Research, Agents, Flow, Insights, Workspace) sharing identity, tenancy, projects, AI metering, and reporting.
- **Decision:** Build `apps/backend` as a **FastAPI Modular Monolith** with strict internal package boundaries (`app/modules/<domain>/`) and background worker separation via Celery queues.
- **Alternatives Considered:** Independent microservices per module (Docs Service, Data Service, Agent Service) with Kafka/gRPC.
- **Reason for Selection:** Eliminates distributed network latency, dual-write consistency bugs, cross-service auth duplication, and DevOps overhead (Kubernetes/service meshes) while preserving clean code modularity.
- **Advantages:** Fast local iteration, single ACID database transactions across modules (e.g., logging activity + updating resource state), straightforward refactoring, lower hosting cost.
- **Trade-offs:** Requires disciplined team enforcement of module boundaries (no cross-module repository imports) and shared Python runtime dependencies across worker images unless split by container entrypoint.
- **Reconsideration Criteria:** Revisit extracting a specific component (e.g., OCR worker or isolated Python execution sandbox) into an independent service only when CPU/memory isolation, independent release cadence, or security sandboxing demands it.

---

## ADR-002: PostgreSQL (with pgvector) as Primary Database Over MongoDB

- **Status:** Accepted
- **Context:** Praxia stores highly relational multi-tenant entities (users, orgs, members, roles, projects, workflow DAGs, execution logs) alongside unstructured JSON configurations and vector embeddings.
- **Decision:** Use **PostgreSQL** as the single primary database with `JSONB` for flexible schemas (chart configs, node parameters, metadata) and `pgvector` for semantic embeddings.
- **Alternatives Considered:** MongoDB for document/workflow storage + separate Pinecone/Qdrant vector database.
- **Reason for Selection:** Multi-tenant SaaS RBAC, foreign-key integrity, transactional outbox/audit guarantees, Row Level Security (RLS), and SQL aggregations are strongest in PostgreSQL, while `pgvector` eliminates cross-database sync drift for embeddings.
- **Advantages:** Single transactional backup/restore boundary, zero vector-metadata synchronization lag, native RLS, rich `JSONB` + `GIN` + `tsvector` hybrid search.
- **Trade-offs:** Very large vector scale (>10–50M embeddings) requires careful HNSW index memory sizing or partitioning.
- **Reconsideration Criteria:** Evaluate dedicated vector storage or table partitioning if tenant vector counts exceed single-instance pgvector RAM budgets.

---

## ADR-003: Supabase as Hosted PostgreSQL & Object Storage Infrastructure

- **Status:** Accepted
- **Context:** Praxia needs reliable managed PostgreSQL with `pgvector`, backups, and private object storage without building raw cloud VPC/RDS/S3 infrastructure from scratch in early phases.
- **Decision:** Use **Supabase** exclusively as hosted PostgreSQL + `pgvector` + private **Supabase Storage**, while keeping ORM/migrations/business logic in **SQLAlchemy 2.0 + Alembic + FastAPI**.
- **Alternatives Considered:** Raw AWS RDS + S3, Neon + Cloudflare R2, or letting the frontend query Supabase PostgREST directly.
- **Reason for Selection:** Supabase provides managed PostgreSQL with `pgvector` and Storage in one platform while allowing FastAPI + SQLAlchemy to enforce all business rules, RBAC, and validation server-side.
- **Advantages:** Clean separation between infrastructure provider and application code; frontend never holds database secrets or bypasses backend validation.
- **Trade-offs:** Must carefully align Alembic schema management with Supabase internal schemas (`auth`, `storage`) so Alembic only manages `public` (or `praxia`) application schemas.
- **Reconsideration Criteria:** Migrating PostgreSQL to AWS RDS/Cloud SQL or storage to S3/R2 remains straightforward because application code relies on standard `DATABASE_URL` + storage adapter abstraction.

---

## ADR-004: FastAPI + Python 3.13+ for Backend API & AI/Data Runtime

- **Status:** Accepted
- **Context:** Praxia's core differentiators depend heavily on Python's ecosystem: Pandas, NumPy, DuckDB, Scikit-learn, PyMuPDF, Tesseract, LangGraph, and LiteLLM.
- **Decision:** Standardize the entire backend API and worker runtime on **Python 3.13+ with FastAPI and Pydantic v2**.
- **Alternatives Considered:** Node.js/NestJS API calling a separate Python AI/Analytics microservice.
- **Reason for Selection:** Eliminates a dual-language backend split, allows direct typing between Pydantic v2 schemas and AI structured outputs, and delivers high-throughput async I/O with automatic OpenAPI contract generation.
- **Advantages:** Single backend codebase, native ecosystem alignment for AI and data science, first-class OpenAPI documentation.
- **Trade-offs:** CPU-bound Python processing must be explicitly offloaded to Celery workers so FastAPI's async event loop never blocks.
- **Reconsideration Criteria:** Offload hot compute kernels to Rust/C-backed libraries (DuckDB/Polars) or dedicated worker pools before considering another API language.

---

## ADR-005: React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui for Frontend

- **Status:** Accepted
- **Context:** Praxia is a rich interactive SaaS workspace requiring dashboards, document viewers, data charts, and a visual workflow builder behind authentication.
- **Decision:** Build `apps/frontend` as a **React 19 + strict TypeScript SPA** using Vite, Tailwind CSS v4, shadcn/ui, TanStack Query, Zustand, React Router, Recharts, and Framer Motion.
- **Alternatives Considered:** Next.js App Router SSR or Vue/Nuxt.
- **Reason for Selection:** Praxia is an authenticated SaaS application rather than an SEO-heavy content site; Vite + React 19 + FastAPI cleanly decouples frontend rendering from backend business logic with fast HMR and zero SSR hydration complexity around client-heavy canvas/chart tools.
- **Advantages:** Strict API boundary via FastAPI, crisp TypeScript contracts, accessible customizable shadcn/ui components.
- **Trade-offs:** Public marketing/SEO landing pages (if added later) should live in a separate static/marketing site rather than bloating the authenticated SaaS bundle.
- **Reconsideration Criteria:** Re-evaluate only if server-rendered authenticated pages become an explicit requirement.

---

## ADR-006: Provider-Independent AI Gateway (LiteLLM + Capability Registry)

- **Status:** Accepted
- **Context:** Praxia supports Groq, OpenAI, Google Gemini, Anthropic, Hugging Face, and Sentence Transformers, and providers evolve rapidly in price, context window, and structured-output support.
- **Decision:** Centralize all LLM and embedding calls behind `apps/backend/app/ai/` using LiteLLM plus custom provider adapters and a declarative model capability registry.
- **Alternatives Considered:** Direct OpenAI or LangChain vendor SDK calls scattered inside domain modules.
- **Reason for Selection:** Prevents vendor lock-in, unifies token metering (`usage_records`), normalizes retries/timeouts, and enables per-task model routing and provider fallback.
- **Advantages:** Swap or upgrade models centrally without editing Docs, Data, Research, or Agents code.
- **Trade-offs:** Least-common-denominator features require explicit capability flags (e.g., structured JSON schema mode vs. prompt-based JSON validation fallback).
- **Reconsideration Criteria:** Add direct native SDK adapters inside `app/ai/providers/` whenever LiteLLM lags on a critical vendor feature (e.g., provider-specific prompt caching or multimodal inputs).

---

## ADR-007: LangGraph for Controlled Agent Orchestration

- **Status:** Accepted
- **Context:** Praxia Agents and Praxia Research require stateful multi-step tool execution, deterministic termination bounds, retry handling, and human-in-the-loop approval gates.
- **Decision:** Use **LangGraph** as the agent state-machine orchestrator inside `app/ai/orchestration/`.
- **Alternatives Considered:** Unstructured `while` loops over tool calls or opaque multi-agent frameworks with autonomous peer chatter.
- **Reason for Selection:** LangGraph models agent execution as an explicit graph of typed state transitions, supporting bounded step counts, checkpointing, inspectable tool calls, and human approval interrupts.
- **Advantages:** Predictable execution traces, auditability in `agent_runs`, safe pause/resume for sensitive actions.
- **Trade-offs:** Slightly higher initial graph definition boilerplate than single-prompt loops.
- **Reconsideration Criteria:** Keep custom deterministic DAGs in `Praxia Flow` separate from LangGraph reasoning agents so deterministic workflows never rely on LLM control flow.

---

## ADR-008: Celery + Redis + APScheduler for Background Execution

- **Status:** Accepted
- **Context:** OCR, embedding generation, ML analytics, multi-source web research, agent runs, workflow execution, and PDF exports exceed safe HTTP request timeouts.
- **Decision:** Use **Celery** backed by **Redis** for distributed async job queues and **APScheduler** for cron/scheduled triggers.
- **Alternatives Considered:** FastAPI `BackgroundTasks` only, or introducing Kafka/Temporal immediately.
- **Reason for Selection:** FastAPI `BackgroundTasks` loses jobs on process crash and blocks API container resources; Temporal/Kafka add operational complexity unnecessary in early phases. Celery + Redis provides retries, queue isolation, and mature monitoring.
- **Advantages:** Resilient execution, independent worker scaling, clean Redis Pub/Sub bridge for WebSocket live progress.
- **Trade-offs:** Requires running a Redis instance and at least one worker process alongside the API.
- **Reconsideration Criteria:** Evaluate Temporal or similar durable execution engines in later phases only if long-lived multi-week workflows outgrow Celery state tracking.

---

## ADR-009: FastAPI-Managed Auth & Token Lifecycle vs. Delegated Supabase Auth (Open Decision)

- **Status:** Proposed / Open Decision (Baseline: FastAPI-Owned Auth + RLS Session Context)
- **Context:** Supabase offers managed GoTrue (`auth.users`) authentication, while Praxia's security requirements specify Argon2 password hashing, refresh-token rotation, Google OAuth, and backend-controlled RBAC/PostgreSQL persistence via SQLAlchemy.
- **Baseline Decision:** Implement canonical authentication in FastAPI (`modules/authentication/`) backed by Praxia's `users` + `user_sessions` tables, Argon2id password hashing, Google OAuth2 server flow, JWT access tokens, and rotating refresh tokens—injecting `SET LOCAL` tenant/user context into PostgreSQL sessions for RLS.
- **Alternative (Deferred for Phase 2 Sign-off):** Delegate credential verification and Google OAuth to Supabase Auth (`auth.users`) and verify Supabase JWTs in FastAPI while synchronizing a `users` profile mirror.
- **Trade-offs:** FastAPI-owned auth gives full control over Argon2id, custom session revocation, and zero vendor lock-in for identity; Supabase Auth accelerates initial login UI/email flows at the cost of coupling `users` to Supabase's `auth` schema.
- **Next Action:** Confirm choice before Phase 2 implementation begins (`PROJECT_STATUS.md` Open Decision #1).

---

## ADR-010: Isolated Execution Boundary for Future Dynamic Data Analytics Code (Open Decision)

- **Status:** Accepted Principle / Implementation Deferred to Phase 5+
- **Context:** Praxia Data must never use LLMs for arithmetic and must never run untrusted LLM-generated Python code directly on the backend host.
- **Decision:** In Phase 5, natural-language analytics translates user questions into **structured, allowlisted JSON analytical plans** executed by deterministic Python/DuckDB functions (`app/processing/datasets/`). If arbitrary dynamic Python script generation is introduced later, it MUST run inside an isolated, network-disabled micro-sandbox (e.g., E2B, Firecracker, gVisor container).
- **Reconsideration Criteria:** Finalize sandbox provider selection only when Phase 5/post-MVP requirements demand free-form Python generation beyond structured query plans.
