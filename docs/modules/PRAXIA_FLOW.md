# Module 5: Praxia Flow — Workflow Automation

> **Implementation Status:** Phase 1 Specification Only (Planned for **Phase 8**).

---

## 1. Module Purpose
Praxia Flow is a visual workflow automation engine enabling teams to connect triggers, conditional logic, approval gates, external APIs, and operations across Docs, Data, Research, Agents, and Insights into repeatable, observable automated pipelines.

## 2. Target Users
- Operations and business process leads automating document intake, analysis, and reporting pipelines.
- Analysts and team admins scheduling recurring data profiling and executive digest generation.

## 3. Main Features
- **Workflow Management:** Create, edit, duplicate, enable/disable, soft-delete, and organize workflows by project.
- **Visual Workflow Builder:** Drag-and-drop node-and-edge canvas, step configuration panels, conditional branching (`if/else`), and explicit input/output variable mapping between nodes.
- **Triggers:** Manual execution, scheduled cron execution (`APScheduler`), inbound signed webhooks, document upload events, and internal application events.
- **Actions:** Process a document (`Praxia Docs`), analyze a dataset (`Praxia Data`), execute an AI agent (`Praxia Agents`), generate a report (`Praxia Insights`), send an email, call an external HTTP API, or trigger a sub-workflow.
- **Execution Management:** Full execution history (`workflow_runs`), step-by-step inspection (`workflow_execution_logs`), error tracking, bounded automatic retry policies, failure handling paths, human approval steps, and live WebSocket execution monitoring.

## 4. Functional Requirements
1. Validate workflow graphs before enabling/saving (single valid trigger, acyclic execution paths or bounded loop guards, valid node parameter schemas).
2. Support deterministic expression evaluation for conditional branches (`condition` nodes) without using `eval()` on raw Python expressions.
3. Persist step-by-step inputs, outputs, attempts, duration, and errors in `workflow_execution_logs`.
4. Pause execution cleanly in `waiting_approval` when an approval gate node is reached, notifying designated reviewers and resuming asynchronously upon approval.
5. Support manual retry of failed workflow runs and prevent infinite sub-workflow recursion (enforce max recursion depth).

## 5. User Workflows
1. **Design Pipeline:** User opens Praxia Flow canvas → chooses `Document Uploaded` trigger → adds `Process Document` → adds `Condition` (e.g., `document_type == 'invoice'`) → adds `Run Document Analysis Agent` → adds `Approval Gate` → adds `Generate Report` & `Send Email` → enables workflow.
2. **Automated Execution:** Uploading a matching PDF triggers an event → FastAPI/Celery creates a `workflow_runs` record → worker walks DAG nodes sequentially/in parallel branches, updating `workflow_execution_logs` and pushing live progress to the UI.
3. **Approval & Recovery:** Approver receives notification, inspects prior step outputs, clicks Approve → run resumes to final email/report step. If a transient HTTP action fails, configured exponential backoff retries execute automatically.

## 6. Required Database Entities
- **Primary:** `workflows`, `workflow_nodes`, `workflow_edges`, `workflow_runs`, `workflow_execution_logs`
- **Shared:** `organizations`, `projects`, `agent_runs`, `activity_logs`, `notifications`, `usage_records`

## 7. Backend Responsibilities (`apps/backend/app/modules/workflows/` & `workers/`)
- Workflow DAG validation, versioning, and CRUD service.
- Trigger dispatchers: webhook signature verification (`HMAC-SHA256`), internal domain event dispatcher, and APScheduler cron job registration.
- Resilient DAG execution engine running inside Celery workers, managing shared `context_state_json`, variable template resolution, conditional routing, retries, and approval pause/resume.
- Sub-workflow depth guard and outbound HTTP SSRF/timeout protection.

## 8. Frontend Responsibilities (`apps/frontend/src/features/flow/`)
- Workflow directory per project with enabled toggle, last run status badge, and failure count.
- Visual drag-and-drop workflow graph editor with node palette, edge connectors, and side drawer for node configuration and `{{prev_node.output}}` mapping.
- Run History & Live Execution Trace view highlighting node status colors (`running`, `waiting_approval`, `succeeded`, `failed`), step payload inspection, approve/reject controls, and retry actions.

## 9. AI Integrations
- Indirect integration via `run_agent` action nodes (delegating cleanly to `Praxia Agents`) and `process_document` / `analyze_dataset` actions—keeping the workflow engine itself deterministic rather than LLM-controlled.

## 10. External Dependencies
- **Celery + Redis** (distributed step execution, retry backoff, WebSocket Pub/Sub)
- **APScheduler** (scheduled cron workflow execution)
- **Email / SMTP or transactional provider adapter** (`app/integrations/` — **Open Decision #4** in `PROJECT_STATUS.md`)
- **`httpx`** (outbound webhook/API action node with SSRF guards)

## 11. Security Requirements
- **Webhook Security:** Verify incoming webhook signatures/bearer secrets hashed in `trigger_config_json` and validate payload schemas.
- **Outbound HTTP SSRF Defense:** Block private/internal IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, etc.) on user-configured `http_request` nodes.
- **Permission Inheritance & Limits:** Workflows execute under validated project/organization RBAC scopes; prevent Viewer accounts from creating, enabling, or executing workflows; enforce max step & recursion limits.
- **Safe Expression Evaluator:** Evaluate condition branches using a strict AST-whitelisted comparison parser—never `eval()` or `exec()`.

## 12. Dependencies on Other Modules
- **Praxia Workspace:** Auth, RBAC, projects, notifications, activity logs.
- **Orchestrates:** Praxia Docs, Praxia Data, Praxia Agents, and Praxia Insights via their public module service interfaces.

## 13. Future Enhancements
- Loop / map-over-items batch node with bounded concurrency.
- Workspace secret vault for encrypted third-party API credentials used inside `http_request` nodes.
- Workflow marketplace templates for common enterprise processes.

---

## 14. Current Implementation & UX Redesign Status (Phase 3 + 3B)
- **Backend (`apps/backend/app/modules/workflows/`):** Persists `workflows`, `workflow_nodes`, `workflow_edges`, `workflow_runs`, and `workflow_execution_logs` with topology validation (`validator.py`) and approval-paused runs.
- **Frontend Guided UX (`apps/frontend/src/features/flow/`):** Offers two complementary entry points — `SimpleWorkflowWizard` (4-step Trigger → Action → Approval → Review builder) for rapid setup and `WorkflowBuilderPage` (React Flow visual canvas) for multi-branch DAG editing; pending workflow approvals and failed runs surface in `MyWorkPage` alongside `ConfirmationDialog` delete guards.
