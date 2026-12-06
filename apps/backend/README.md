# Praxia Backend API (`apps/backend`)

FastAPI modular monolith backend built on Python 3.13+, Pydantic v2, SQLAlchemy 2.0, Alembic, Psycopg 3, pgvector, Celery/Redis, and a provider-independent AI gateway.

> **Current Phase:** Phase 1 — Directory Foundation, Configuration Templates & Placeholders Only.
> No API routes, database models, migrations, auth handlers, or AI integrations are implemented yet.

## Architectural Layers

- `app/main.py`: Planned FastAPI application factory, lifespan hooks, middleware, and error handlers.
- `app/core/`: Shared technical infrastructure (`config/`, `security/`, `database/`, `logging/`, `exceptions/`).
- `app/api/v1/`: Versioned REST & WebSocket routers delegating strictly to domain services.
- `app/modules/`: Thirteen bounded domain modules implementing Praxia's core capabilities.
- `app/ai/`: Provider-independent AI abstraction (`providers/`, `models/`, `prompts/`, `embeddings/`, `retrieval/`, `orchestration/`).
- `app/processing/`: Specialized non-LLM and ingestion pipelines (`documents/`, `datasets/`, `research/`, `reports/`).
- `app/workers/`: Celery task definitions and APScheduler schedules.
- `app/integrations/`: External service adapters (Supabase Storage, OAuth providers, web search, email).
- `app/shared/` & `app/utils/`: Cross-module DTOs/contracts and stateless helpers.

See [Backend Architecture](../../docs/backend/BACKEND_ARCHITECTURE.md) and [Backend Conventions](../../docs/backend/BACKEND_CONVENTIONS.md) for detailed standards.
