# Praxia — API Endpoint Catalog

The Praxia backend exposes **107 OpenAPI paths** under `/api/v1` from `apps/backend/app/api/v1/router.py` and `apps/backend/app/main.py`.

For the exhaustive, OpenAPI-derived table of every HTTP method, path, auth dependency, and schema, see **[API_REFERENCE.md](../backend/API_REFERENCE.md)**.

---

## Module Router Inventory

| Domain / Router | Implementation Source | Capabilities Exposed |
|---|---|---|
| **Health & Search** | `app/api/v1/endpoints/{health,search}.py` | Liveness/readiness probes and unified cross-module workspace search (`GET /api/v1/search`) |
| **Authentication & Users** | `app/modules/{authentication,users}/router.py` | Registration, sign-in, session refresh/logout, password reset, current user profile & preferences |
| **Organizations, Team & Usage** | `app/modules/{organizations,usage}/router.py` | Workspace creation/switching, member roles, invitations, AI/workspace usage metering |
| **Projects, Activity & Notifications** | `app/modules/{projects,activity,notifications}/router.py` | Project CRUD & memberships, workspace/project activity timeline, notifications read state |
| **Praxia Docs** | `app/modules/documents/router.py` | Folder CRUD, document upload/versioning, extraction metadata, chunking & summarization |
| **Praxia Data** | `app/modules/analytics/router.py` | Dataset upload/profiling, column schema, deterministic `pandas`/`scipy` analyses & optional AI explanations |
| **Praxia Research** | `app/modules/research/router.py` | 5-stage research projects, questions, sources, findings, notes & synthesis reports |
| **Praxia Agents** | `app/modules/agents/router.py` | Agents, versioned instructions/tools, runs, step logs, approvals & evaluations |
| **Praxia Flow** | `app/modules/workflows/router.py` | DAG workflow definitions (nodes/edges), validation, manual/webhook/schedule triggers, run logs & approval gates |
| **Praxia Insights** | `app/modules/reports/router.py` | Dashboards, widgets, cross-module reports & PDF/CSV/XLSX export downloads |
| **AI Providers & Assistant** | `app/ai/router.py`, `app/modules/conversations/router.py` | AI provider configuration/health/test endpoints (`/ai/status`, `/ai/provider-status`, `/ai/test`) & chat conversations/messages with workspace attachments |
