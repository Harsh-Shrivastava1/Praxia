# Praxia — Master Project Blueprint

> **Document Purpose:** Canonical reference defining what Praxia is, why it exists, who it serves, how its seven core modules interlock on shared SaaS infrastructure, and where product boundaries are drawn.
> **Implementation Status:** Phase 1 — Architectural & Product Blueprint Only (no runtime features implemented).

---

## 1. What Praxia Is

Praxia is an **Enterprise Information Intelligence, Analytics & Workflow Automation SaaS Platform**. It provides a unified workspace where individuals and teams ingest unstructured documents, analyze structured datasets, conduct grounded research, configure permissioned AI agents, automate multi-step workflows, and publish executive insights—all inside one multi-tenant system.

Praxia is explicitly **not** a thin wrapper over an LLM chat window. Instead, language models act as an orchestration and synthesis layer integrated with deterministic data engines, verifiable document citations, relational persistence, strict Role-Based Access Control (RBAC), and reliable background job execution.

---

## 2. Why Praxia Exists & Problems Solved

Knowledge workers, analysts, researchers, and operations teams typically suffer from tool fragmentation:

| Fragmented Reality | Praxia Unified Solution |
|---|---|
| Documents sit in static cloud folders with poor search and no cross-document reasoning. | **Praxia Docs** ingests PDFs, Office files, and scans with OCR, semantic `pgvector` search, comparison, and page-level citations. |
| Spreadsheets require manual pivot tables or disconnected scripts, while generic chatbots hallucinate math. | **Praxia Data** executes reproducible numerical computations in Python/DuckDB/Scikit-learn while using LLMs only for intent planning and explanation. |
| Online research produces unverified claims with lost or fabricated references. | **Praxia Research** structures multi-source investigations, tracks credibility and conflicts, and enforces strict source-grounded citations. |
| Ad-hoc prompts cannot enforce permissions, repeatable tools, or auditability. | **Praxia Agents** orchestrates bounded LangGraph agents with versioned instructions, explicit tool scopes, human approvals, and token telemetry. |
| Insights remain manual one-offs instead of repeatable pipelines. | **Praxia Flow** chains document processing, dataset analysis, agent runs, approvals, and notifications into observable automated workflows. |
| Teams lack unified visibility across projects, outputs, and KPIs. | **Praxia Insights** compiles cross-module metrics, dashboards, and exportable PDF/XLSX/CSV reports. |
| Collaboration tools lack tenant isolation and clear permissions. | **Praxia Workspace** unifies authentication, organizations, projects, RBAC, notifications, and audit logs. |

---

## 3. Target Users

- **Individual Professionals & Consultants:** Analyzing client contracts, financial exports, and market research in dedicated project workspaces.
- **Students & Academic Researchers:** Synthesizing papers, comparing source claims, organizing structured bibliographies, and exploring empirical datasets.
- **Data & Operations Analysts:** Running reproducible statistical profiling, anomaly detection, and scheduled automated reporting without engineering overhead.
- **Enterprise & Business Teams:** Collaborating across shared projects with strict organization isolation, role permissions, agent governance, and usage auditing.

---

## 4. Core Capabilities & Seven Modules

```mermaid
flowchart TD
    PW["Praxia Workspace (Identity, Orgs, RBAC, Projects, Audit)"]
    AI["Unified AI Gateway (LiteLLM + LangGraph + pgvector)"]
    BG["Async Execution Engine (Celery + Redis + APScheduler)"]

    M1["1. Praxia Docs (Ingestion, OCR, RAG, Citations)"]
    M2["2. Praxia Data (Cleaning, Stats, ML, Charts, NL Analytics)"]
    M3["3. Praxia Research (Planning, Web Search, Source Synthesis)"]
    M4["4. Praxia Agents (LangGraph Agents, Tools, Evals)"]
    M5["5. Praxia Flow (Visual DAGs, Triggers, Retries, Approvals)"]
    M6["6. Praxia Insights (Dashboards, KPIs, Cross-Module Reports)"]

    PW --> M1
    PW --> M2
    PW --> M3
    PW --> M4
    PW --> M5
    PW --> M6

    AI --> M1
    AI --> M2
    AI --> M3
    AI --> M4
    BG --> M1
    BG --> M2
    BG --> M3
    BG --> M4
    BG --> M5
    BG --> M6

    M1 --> M4
    M2 --> M4
    M3 --> M4
    M1 --> M5
    M2 --> M5
    M4 --> M5
    M1 --> M6
    M2 --> M6
    M3 --> M6
    M4 --> M6
    M5 --> M6
```

### Module Summary
1. **Praxia Docs (`documents`):** Multi-format ingestion (PDF, DOCX, TXT, CSV, XLSX, images), folders/tags, OCR, page-referenced chunking, hybrid semantic retrieval, multi-doc chat, and document comparison.
2. **Praxia Data (`analytics`):** CSV/XLSX ingestion, automated schema/quality profiling, descriptive statistics, correlation/outlier analysis, forecasting/regression/clustering, interactive charts, and NL-to-deterministic-analytics.
3. **Praxia Research (`research`):** Structured research planning, subtopic breakdown, live web source retrieval, conflict detection, claim verification status, citation preservation, and DOCX/PDF report export.
4. **Praxia Agents (`agents`):** Configurable, versioned LangGraph agents with category templates, attached knowledge sources, scoped tools, human-in-the-loop checkpoints, token/latency tracking, and response evaluation.
5. **Praxia Flow (`workflows`):** Visual node-and-edge workflow builder with manual/cron/webhook/event triggers, branching conditions, cross-module actions, approval gates, retry policies, and step-by-step execution logs.
6. **Praxia Insights (`reports`):** Executive KPI dashboards, cross-module report builder (combining documents, datasets, research, agents, and workflow stats), reusable templates, and PDF/XLSX/CSV export.
7. **Praxia Workspace (`authentication`, `users`, `organizations`, `projects`, `notifications`, `activity`):** Auth, Google OAuth, multi-workspace switching, invitations, 4-tier RBAC, project scoping, notifications, activity audit logs, and usage metering.

---

## 5. Common Platform Services

All seven modules rely on shared architectural infrastructure rather than reimplementing cross-cutting concerns:

1. **Identity & Access Layer:** FastAPI authentication dependencies, JWT access + rotating refresh tokens, Argon2 password hashing, RBAC evaluator, and PostgreSQL Row Level Security (RLS) session context.
2. **Modular Monolith Service Layer:** Clean Python domain packages under `apps/backend/app/modules/` communicating through explicit service boundaries.
3. **Unified Persistence & Blob Storage:** Supabase-hosted PostgreSQL (relational + `pgvector`) managed via SQLAlchemy 2.0 + Alembic, paired with private tenant-prefixed Supabase Storage buckets.
4. **Provider-Independent AI Gateway:** Model capability routing across Groq, OpenAI, Gemini, Anthropic, Hugging Face, and Sentence Transformers via LiteLLM and unified adapters, with central token/cost metering into `usage_records`.
5. **Asynchronous Worker Plane:** Redis-backed Celery workers and APScheduler triggers decoupling heavy parsing, OCR, embeddings, analytics, agent runs, workflows, and report rendering from HTTP request latency.
6. **Observability & Auditability:** Structured logs, OpenTelemetry traces, Sentry exception capture, and immutable `activity_logs`.

---

## 6. Product Boundaries (What Praxia Will NOT Be)

- **Not a Microservices Mesh in Early Phases:** Avoids premature operational complexity (no Kubernetes, Kafka, or distributed service sprawl in initial phases).
- **Not Unchecked Autonomous Execution:** Agents cannot execute arbitrary un-sandboxed code on the backend host or access resources outside the invoking user's organization and RBAC permissions.
- **Not LLM-Computed Math:** All numeric aggregations, regressions, and forecasts must run in deterministic Python/DuckDB libraries—never invented by token prediction.
- **Not Unverified Citation Generation:** Research and document Q&A must tie claims to retrieved source IDs, URLs, or page numbers and explicitly surface uncertainty when evidence is absent.

---

## 7. Long-Term Direction

As Praxia matures past Phase 10:
- **Worker Specialization:** High-throughput processing queues (OCR, embedding generation, isolated sandboxed code execution) can scale horizontally on dedicated worker pools without rewriting the core FastAPI modular monolith.
- **Enterprise Governance:** Organization-level quotas, usage-based billing, SSO/SAML extensions, scheduled report distribution, and shareable read-only report links.
- **Extensibility:** Custom webhook connectors and workspace-scoped API tokens built on top of the documented v1 REST and contract architecture.
