# Monitoring & Observability (`infrastructure/monitoring/`)

Planned observability integrations (configured in Phase 2 baseline and hardened in Phase 10):

- **Sentry**: Frontend React error boundary reporting and backend FastAPI/Celery exception tracking.
- **OpenTelemetry**: Distributed trace propagation across HTTP requests, SQLAlchemy database queries, AI provider calls, and Celery worker tasks.
- **Structured Logging**: JSON log output with `request_id`, `organization_id`, `user_id`, and `module` fields.
