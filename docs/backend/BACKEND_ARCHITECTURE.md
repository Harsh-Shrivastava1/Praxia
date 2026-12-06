# Praxia — Backend Architecture

**Framework:** Python + FastAPI (Modular Monolith) inside `apps/backend/app/`  
**Documentation Companion:** See [BACKEND_IMPLEMENTATION.md](BACKEND_IMPLEMENTATION.md) for endpoint/service runtime behavior and test counts.

---

## 1. Directory & Layer Structure (`apps/backend/app/`)

```text
app/
├── main.py                      # FastAPI app factory, CORS, exception & middleware registration
├── api/v1/
│   ├── router.py                # Central API v1 router aggregator (107 OpenAPI paths)
│   └── endpoints/               # health.py, search.py
├── core/
│   ├── config/                  # settings.py, logging_config.py
│   ├── database/                # base.py, dependencies.py, models_registry.py, session.py, transaction.py
│   ├── exceptions/              # errors.py, handlers.py
│   ├── middleware/              # csrf.py, rate_limit.py, request_context.py
│   ├── observability/           # telemetry.py
│   └── security/                # dependencies.py, passwords.py, permissions.py, tokens.py
├── ai/
│   ├── router.py, service.py    # AI provider status & unified inference service
│   ├── providers/               # base.py, groq_provider.py, registry.py
│   ├── orchestration/           # agent_graph.py, tool_registry.py
│   ├── embeddings/, guardrails/, models/, prompts/, retrieval/, usage/
├── modules/                     # Strictly encapsulated domain modules (models, schemas, repository, service, router)
│   ├── activity/
│   ├── agents/                  # (+ interfaces.py)
│   ├── analytics/               # (+ interfaces.py)
│   ├── authentication/
│   ├── conversations/
│   ├── documents/               # (+ interfaces.py)
│   ├── notifications/
│   ├── organizations/
│   ├── projects/
│   ├── reports/
│   ├── research/                # (+ interfaces.py)
│   ├── usage/
│   ├── users/
│   └── workflows/               # (+ validator.py)
├── processing/                  # File & analytics engines: datasets/profiler.py, documents/extractor.py, reports/exporter.py
├── integrations/                # storage/{base,local_storage,supabase_storage}.py, email/, search/, supabase/
├── shared/                      # enums/, pagination/, responses/, utilities/
└── workers/                     # celery_app.py + tasks/{document_tasks,report_tasks,workflow_tasks}.py
```

---

## 2. Domain Layering Pattern

Each business module follows a clear four-layer separation:
1. `router.py` — HTTP request parsing, RBAC/auth dependency injection, response schemas
2. `service.py` — business orchestration, cross-module calls via `interfaces.py`, activity logging, error semantics
3. `repository.py` — scoped SQLAlchemy async persistence queries
4. `models.py` + `schemas.py` — database tables and Pydantic contracts

---

## 3. Background Processing & Storage Adapters

- **Storage (`app/integrations/storage/`):** Abstracted behind `base.py` with `local_storage.py` (default local/test) and `supabase_storage.py`.
- **Processing (`app/processing/`):**
  - `documents/extractor.py` — text extraction and chunk preparation
  - `datasets/profiler.py` — schema profiling, data completeness checks, and deterministic summary statistics
  - `reports/exporter.py` — PDF/CSV/XLSX export rendering with CSV formula neutralization
- **Workers (`app/workers/`):** `celery_app.py` with tasks for documents, workflows, and report exports (runs asynchronously when Redis/Celery broker is active).
