# `@praxia/api-contracts`

Cross-stack API contract artifacts connecting the FastAPI backend (`apps/backend`) and the React frontend (`apps/frontend`).

## Planned Contents (Phase 2+)

- Versioned OpenAPI schema snapshots exported from FastAPI (`/api/v1/openapi.json`).
- Generated TypeScript request/response DTO contracts and WebSocket event schemas.
- Contract validation checks executed in CI to prevent frontend/backend drift.
