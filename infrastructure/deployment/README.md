# Deployment Configuration (`infrastructure/deployment/`)

Target deployment targets and environment configuration notes (implemented in Phase 2 / Phase 10):

- **Frontend (`apps/frontend`)**: Vercel static/SPA deployment with automated preview builds and `VITE_*` public build-time environment variables.
- **Backend API & Workers (`apps/backend`)**: Render or Railway container deployments running separate `web` (FastAPI/Uvicorn) and `worker` (Celery + APScheduler) services sharing the managed Redis instance and Supabase PostgreSQL.
- **Database & Storage**: Supabase managed PostgreSQL (with `pgvector` and RLS) and private Supabase Storage buckets.
