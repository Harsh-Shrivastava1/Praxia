# Praxia REST API v1 Reference

**Base Prefix:** `/api/v1`  
**OpenAPI Spec:** `GET /api/v1/openapi.json` (107 implemented route paths)

## Conventions

- **Authentication:** `Authorization: Bearer <access_token>` (except public `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password`, and `/health*`).
- **Organization Isolation Header:** `X-Organization-Id: <organization_uuid>` on workspace-scoped endpoints.
- **Standard Envelope:**
  - Success: `{ "success": true, "data": ..., "message": "..." }`
  - Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`
- **Key Error Codes:** `AUTH_INVALID_CREDENTIALS`, `AUTH_UNAUTHORIZED`, `PERMISSION_DENIED`, `NOT_FOUND`, `VALIDATION_ERROR`, `AI_PROVIDER_NOT_CONFIGURED` (`503`), `BACKGROUND_WORKER_UNAVAILABLE` (`503`), `RATE_LIMIT_EXCEEDED` (`429`).

---

## Endpoints by Domain

### Health & AI Gateway
- `GET /api/v1/health` — Basic process health check
- `GET /api/v1/health/ready` — Database & readiness verification
- `GET /api/v1/health/services` — Storage, AI, Redis & database availability breakdown
- `GET /api/v1/ai/status` — Groq provider configuration & embedding availability status
- `GET /api/v1/ai/provider-status` — Live Groq connectivity status, active model & last check metadata
- `POST /api/v1/ai/test` — Authenticated real Groq completion verification endpoint

### Authentication & Users
- `POST /api/v1/auth/register` — Register user (+ optional initial workspace)
- `POST /api/v1/auth/login` — Authenticate with Argon2id verification & issue tokens
- `POST /api/v1/auth/refresh` — Rotate HttpOnly refresh token & issue new access token
- `POST /api/v1/auth/logout` — Revoke current refresh token family & clear cookie
- `GET /api/v1/auth/me` — Active user profile, settings, and workspace memberships
- `POST /api/v1/auth/forgot-password` — Request password reset token (honest email status)
- `POST /api/v1/auth/reset-password` — Complete password reset using verified token
- `GET, PATCH /api/v1/users/me` — Read or update personal user profile
- `GET, PATCH /api/v1/users/me/settings` — Read or update default org, timezone, appearance & AI prefs

### Organizations, Invitations & Projects
- `GET, POST /api/v1/organizations` — List user workspaces or create workspace
- `GET, PATCH, DELETE /api/v1/organizations/{organization_id}` — Read, update, or soft-delete workspace
- `GET /api/v1/organizations/{organization_id}/members` — List workspace members
- `PATCH, DELETE /api/v1/organizations/{organization_id}/members/{member_id}` — Update role or remove member
- `GET, POST /api/v1/organizations/{organization_id}/invitations` — List or create invitations
- `DELETE /api/v1/organizations/{organization_id}/invitations/{invitation_id}` — Revoke invitation
- `POST /api/v1/invitations/{token}/accept` — Accept workspace invitation
- `POST /api/v1/invitations/{token}/reject` — Decline workspace invitation
- `GET, POST /api/v1/projects` — List or create projects
- `GET, PATCH, DELETE /api/v1/projects/{project_id}` — Read, update, or soft-delete project
- `GET, POST /api/v1/projects/{project_id}/members` — List or assign restricted project members
- `DELETE /api/v1/projects/{project_id}/members/{member_id}` — Remove project member
- `GET /api/v1/projects/{project_id}/resources` — Aggregate all project-linked docs, data, research, agents, flows, reports

### Documents (`Praxia Docs`)
- `GET, POST /api/v1/documents/folders` — List or create document folders
- `PATCH, DELETE /api/v1/documents/folders/{folder_id}` — Rename or delete folder
- `GET /api/v1/documents` — List accessible workspace documents
- `POST /api/v1/documents/upload` — Multipart upload with validation, storage & text extraction
- `GET /api/v1/documents/search` — Cross-document full-text passage search (`?q=...`)
- `GET /api/v1/documents/signed-download` — Verify signed local download token
- `POST /api/v1/documents/compare` — Structural & textual comparison of two documents
- `GET, PATCH, DELETE /api/v1/documents/{document_id}` — Get details, update metadata, or soft-delete
- `GET /api/v1/documents/{document_id}/status` — Processing status (`queued`, `processing`, `ready`, `failed`)
- `GET /api/v1/documents/{document_id}/chunks` — Inspect paginated extracted chunks
- `POST /api/v1/documents/{document_id}/extract` — Trigger re-extraction
- `POST /api/v1/documents/{document_id}/summarize` — Generate summary via AI Gateway (requires `GROQ_API_KEY`)
- `POST /api/v1/documents/{document_id}/chat` — Grounded Q&A with page citations (requires `GROQ_API_KEY`)
- `POST /api/v1/documents/{document_id}/move` — Move document between folders
- `GET /api/v1/documents/{document_id}/download` — Download original stored file

### Datasets & Analytics (`Praxia Data`)
- `GET /api/v1/analytics/datasets` — List workspace datasets
- `POST /api/v1/analytics/datasets/upload` — Multipart CSV/XLSX upload & deterministic profiling
- `GET, DELETE /api/v1/analytics/datasets/{dataset_id}` — Dataset detail or delete
- `GET /api/v1/analytics/datasets/{dataset_id}/schema` — Column schema & inferred types
- `GET /api/v1/analytics/datasets/{dataset_id}/preview` — Paginated/sorted row preview
- `GET /api/v1/analytics/datasets/{dataset_id}/quality` — Completeness, missing, invalid & duplicates audit
- `GET /api/v1/analytics/datasets/{dataset_id}/statistics` — Deterministic descriptive stats & distributions
- `GET /api/v1/analytics/datasets/{dataset_id}/charts` — Calculated chart data series
- `POST /api/v1/analytics/datasets/{dataset_id}/query` — Structured deterministic analysis + optional Groq explanation
- `GET, POST /api/v1/analytics/datasets/{dataset_id}/analyses` — List or save analytical results
- `GET /api/v1/analytics/analyses` — Workspace-wide analysis history
- `GET /api/v1/analytics/analyses/{analysis_id}` — Single saved analysis record

### Research (`Praxia Research`)
- `GET, POST /api/v1/research` — List or create research investigations
- `GET, PATCH, DELETE /api/v1/research/{research_id}` — Get, update, or soft-delete research workspace
- `POST /api/v1/research/{research_id}/plan` — Add subquestion step to research plan
- `GET, POST /api/v1/research/{research_id}/sources` — List or attach source references
- `PATCH, DELETE /api/v1/research/{research_id}/sources/{source_id}` — Update verification status or remove source
- `GET, POST /api/v1/research/{research_id}/findings` — List or record evidence-linked findings
- `PATCH /api/v1/research/{research_id}/findings/{finding_id}` — Update verification state/notes
- `POST /api/v1/research/{research_id}/notes` — Append research note
- `POST /api/v1/research/{research_id}/reports` — Compile report sections from sources and findings

### AI Agents (`Praxia Agents`)
- `GET, POST /api/v1/agents` — List or create versioned agents
- `GET, PATCH, DELETE /api/v1/agents/{agent_id}` — Read, update (bumps version), or delete agent
- `GET, POST /api/v1/agents/{agent_id}/versions` — Inspect or create agent versions
- `POST /api/v1/agents/{agent_id}/execute` — Execute agent via LangGraph + tool policy (respects `requires_approval`)
- `GET /api/v1/agents/{agent_id}/runs` — Execution history for an agent
- `GET /api/v1/agents/runs` — Workspace-wide agent runs
- `GET /api/v1/agents/runs/{run_id}` — Detailed run trace & tool steps
- `POST /api/v1/agents/runs/{run_id}/approve` — Approve paused `waiting_approval` run
- `POST /api/v1/agents/runs/{run_id}/cancel` — Cancel paused or active run
- `POST /api/v1/agents/runs/{run_id}/feedback` — Record evaluation score (1–5) & qualitative note

### Workflows (`Praxia Flow`)
- `GET /api/v1/workflows/templates` — Built-in workflow templates
- `GET, POST /api/v1/workflows` — List or create workflow definitions
- `GET, PATCH, DELETE /api/v1/workflows/{workflow_id}` — Inspect, edit nodes/edges/status, or delete
- `POST /api/v1/workflows/{workflow_id}/duplicate` — Clone workflow definition
- `POST /api/v1/workflows/{workflow_id}/validate` — Run DAG structural & cycle checks
- `POST /api/v1/workflows/{workflow_id}/execute` — Execute DAG (supports `Idempotency-Key`)
- `GET /api/v1/workflows/{workflow_id}/runs` — Run history for a workflow
- `GET /api/v1/workflows/runs` — Workspace-wide workflow runs
- `GET /api/v1/workflows/runs/{run_id}` — Run details
- `GET /api/v1/workflows/runs/{run_id}/logs` — Step-by-step execution logs
- `POST /api/v1/workflows/runs/{run_id}/retry` — Retry failed workflow run
- `POST /api/v1/workflows/runs/{run_id}/cancel` — Cancel workflow run

### Dashboards & Reports (`Praxia Insights`)
- `GET /api/v1/dashboards/workspace-metrics` — Live cross-module counts and distributions
- `GET, POST /api/v1/dashboards` — List or create custom BI dashboards
- `GET, PATCH, DELETE /api/v1/dashboards/{dashboard_id}` — Inspect, update widgets, or delete dashboard
- `GET, POST /api/v1/reports` — List or compile cross-module reports
- `GET, PATCH, DELETE /api/v1/reports/{report_id}` — Read, update, or delete report
- `POST /api/v1/reports/{report_id}/generate` — Re-compile report sections from DB entities
- `GET /api/v1/reports/{report_id}/export` — Stream binary export (`?format=pdf|docx|xlsx|csv`)

### Assistant, Search, Activity, Notifications & Usage
- `GET, POST /api/v1/conversations` — List or create contextual AI Assistant threads
- `GET, PATCH, DELETE /api/v1/conversations/{conversation_id}` — Read, rename, or delete thread
- `GET, POST /api/v1/conversations/{conversation_id}/messages` — Read thread messages or send prompt to AI Gateway
- `PATCH /api/v1/conversations/{conversation_id}/messages/{message_id}/feedback` — Up/down message feedback
- `GET /api/v1/search` — Global multi-entity authorized search (`?q=...`)
- `GET /api/v1/activity` — Filterable chronological workspace audit log
- `GET /api/v1/notifications` — List operational alerts & approvals
- `PATCH /api/v1/notifications/{notification_id}/read` — Mark single notification read
- `POST /api/v1/notifications/read-all` — Mark all workspace notifications read
- `DELETE /api/v1/notifications/{notification_id}` — Delete notification
- `GET /api/v1/usage/overview` — Workspace storage, document, execution & AI token metering
- `GET /api/v1/usage/ai` — Detailed AI usage records
- `GET /api/v1/usage/storage` — Storage usage breakdown
- `GET /api/v1/usage/executions` — Agent & workflow execution counts
