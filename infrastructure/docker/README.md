# Docker Templates (`infrastructure/docker/`)

Container build definitions for Praxia's modular monolith services:

- `Dockerfile.api`: Python 3.13+ image template serving FastAPI (API) and Celery (background worker).
- `Dockerfile.web`: Node 22+ image template for Vite development and static frontend build outputs.

> **Phase 1 Status:** Build templates only. Docker builds require Phase 2+ application source code.
