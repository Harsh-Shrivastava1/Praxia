# User Flows & Journeys

> **Status:** Phase 1 Specification — Illustrates planned end-to-end journeys across Praxia modules.

---

## 1. Registration, Login & Workspace Onboarding

```mermaid
flowchart LR
    A["Landing / Login"] --> B{"Auth Method"}
    B -->|Email + Password| C["POST /auth/register or /login (Argon2id verify)"]
    B -->|Google OAuth| D["Google OAuth Code Flow"]
    C --> E["Issue Access JWT + Rotating Refresh Token"]
    D --> E
    E --> F{"Has Organization?"}
    F -->|No| G["Create First Organization Workspace"]
    F -->|Yes| H["Select Active Workspace"]
    G --> I["Load Dashboard"]
    H --> I
```

1. User registers via email/password or Google OAuth.
2. Backend validates input, hashes password with Argon2id (or verifies Google OAuth token), creates `users` + `user_settings`, and issues short-lived access token + rotating refresh token.
3. If the user has no workspace yet (and no pending invitation), they create an Organization (`organizations`) where they are automatically assigned `Owner` (`organization_members`).
4. User lands on the Dashboard scoped to their active workspace.

---

## 2. Project Creation & Team Collaboration

1. **Create Project:** `Owner`, `Admin`, or authorized `Member` creates a project (`projects`) inside the active organization.
2. **Invite Team Members:** `Owner` or `Admin` enters invitee email and role (`Admin`, `Member`, or `Viewer`) -> system creates an `organization_invitations` token and sends an invitation notification/email.
3. **Accept Invitation:** Invitee clicks invitation link, authenticates, and accepts -> `organization_members` record is activated and logged to `activity_logs`.
4. **Assign Project Access:** Project creators/admins assign specific `project_members` roles where project-level restriction is needed.
5. **Manage Roles:** `Owner`/`Admin` updates or revokes member roles; backend verifies at least one `Owner` remains on the organization.

---

## 3. Document Upload, Processing & Cited Q&A (Praxia Docs)

```mermaid
sequenceDiagram
    actor User
    participant Web as React Web App
    participant API as FastAPI API
    participant Storage as Supabase Storage
    participant Worker as Celery Worker
    participant DB as PostgreSQL + pgvector

    User->>Web: Upload PDF/DOCX/Image to Project
    Web->>API: POST /api/v1/documents/upload (multipart)
    API->>API: Validate MIME, magic bytes, size & permissions
    API->>Storage: Stream file to private org/project path
    API->>DB: Insert documents (status=queued)
    API-->>Web: 202 Accepted (document_id)
    API->>Worker: Enqueue document_ingestion task
    Worker->>Storage: Download file bytes
    Worker->>Worker: Extract text/tables (PyMuPDF/OCR/Unstructured)
    Worker->>Worker: Chunk with page metadata + generate embeddings
    Worker->>DB: Persist document_chunks & embeddings + status=ready
    Worker-->>Web: WebSocket status event (ready)
    User->>Web: Ask question or compare documents
    Web->>API: POST /api/v1/documents/{id}/chat
    API->>DB: Hybrid pgvector + FTS query scoped by org/project
    API->>API: Construct grounded prompt + call AI Gateway
    API-->>Web: Structured answer with page citations
```

---

## 4. Dataset Upload & Natural Language Analytics (Praxia Data)

1. User uploads `.csv` or `.xlsx` file to a project -> backend validates file, stores raw dataset in Supabase Storage, creates `datasets` record (`status=profiling`), and dispatches background profiling.
2. Worker parses schema via Pandas/DuckDB/OpenPyXL, detects column types, missing counts, duplicate counts, and summary statistics, saving cached profile metadata.
3. User inspects preview table, clean-up options, or requests charts (bar, line, scatter, heatmap, etc.).
4. User asks a natural-language question (e.g., *"Compare monthly revenue variance by region and flag outliers"*):
   - AI Gateway translates question + dataset schema metadata into a **validated, safe analytical query/operation plan** (never executing raw arbitrary code on the host).
   - Backend runs deterministic Pandas/DuckDB/Scikit-learn calculations.
   - AI Gateway summarizes the exact calculated output and chart config for display.

---

## 5. Structured Research Investigation (Praxia Research)

1. User creates a research session within a project, specifying topic, objectives, and key questions.
2. Backend AI planner decomposes the topic into structured subtopics.
3. Background research worker queries approved search integrations, retrieves pages, extracts content, scores source metadata, and records retrieved sources with exact URLs.
4. AI synthesis compares sources, flags conflicting claims, separates verified evidence from uncertain points, and links every finding to saved source URLs.
5. User asks follow-up questions or exports the research synthesis as a formatted PDF or DOCX report.

---

## 6. Agent Configuration & Controlled Execution (Praxia Agents)

```mermaid
stateDiagram-v2
    [*] --> Draft: Configure Name, Instructions, Model, Tools
    Draft --> Published: Save Version (agent_versions)
    Published --> Queued: Trigger Agent Run (agent_runs)
    Queued --> Running: LangGraph Orchestrator Starts
    Running --> WaitingApproval: Sensitive Tool Requires Human Gate
    WaitingApproval --> Running: User Approves Step
    WaitingApproval --> Cancelled: User Rejects Step
    Running --> Completed: Output Validated & Usage Logged
    Running --> Failed: Guardrail/Timeout/Error Recorded
```

1. Authorized user creates an agent, chooses category/template, sets system instructions, selects logical model profile, attaches project documents/datasets, and checks allowed tools.
2. Saving creates an immutable `agent_versions` snapshot.
3. User runs the agent with an input task -> LangGraph executes bounded steps inside a tenant-scoped `ToolExecutionContext`.
4. Tool invocations, intermediate state, latency, token counts, and final outputs are stored in `agent_runs` and streamed to the UI.
5. User reviews outputs and submits evaluation ratings/feedback.

---

## 7. Automated Workflow Creation & Execution (Praxia Flow)

1. User opens the visual workflow editor inside a project and selects a trigger (Manual, Cron Schedule, Webhook, or Document Upload event).
2. User adds connected nodes (e.g., `Process Document` → `Condition: Invoice > $10k` → `Run Analysis Agent` → `Approval Step` → `Generate Report` → `Send Notification/Email`).
3. Saving persists `workflows` and `workflow_nodes` (and edges) with validation against cycles/invalid mappings.
4. When triggered, backend creates a `workflow_runs` record and dispatches topological step execution to Celery workers.
5. Each node writes `workflow_execution_logs` (inputs, outputs, duration, errors, retries). If an approval node is reached, execution pauses in `waiting_approval` until an authorized user approves or rejects.

---

## 8. Cross-Module Report Generation (Praxia Insights)

1. User navigates to **Praxia Insights** to inspect workspace/project KPIs (documents processed, dataset insights, agent success rates, workflow runs, token usage).
2. To create a custom report, user selects or creates a template and attaches widgets/sections sourced from:
   - Praxia Docs summaries & citations
   - Praxia Data charts & statistical tables
   - Praxia Research findings & bibliography
   - Praxia Agents/Flow operational metrics
3. Backend assembles deterministic snapshots into `reports`, renders an interactive preview, and generates downloadable **PDF**, **Excel (.xlsx)**, or **CSV** exports via background workers.

---

## 9. UX Simplification & Guided Workflows (Phase 3B Redesign)

1. **First-Time Onboarding (`OnboardingDialog`):** Skippable 5-step walkthrough introducing Workspaces & Projects, Knowledge ingestion (`Docs`/`Data`/`Research`), Automation (`Agents`/`Flow`), Outputs (`Insights`), and persistent `Ask AI`. Re-openable anytime from the sidebar Help link.
2. **Project-Centric Creation & Context (`activeProjectId`):** Visiting a project (`/projects/:projectId`) sets the active project badge in `TopBar`. Using the TopBar `+ Create` menu or in-project tab buttons automatically pre-links new documents, datasets, research briefs, agents, workflows, and reports to the active project via `GlobalCreateHost`.
3. **My Work Triage (`/my-work`):** Central action queue surfacing pending agent/workflow approvals, failed runs needing attention, draft items, and recently viewed resources (`recentItems`).
4. **Guided Workflows A–F:**
   - **Flow A (Docs):** `DocumentUploadDialog` (file, folder, project link) → status tracking with plain-language `ProcessingNotice` → 5-tab `DocumentDetailPage` (`Summary`, `Preview`, `Ask Questions`, `Extracted Info`, `Activity`) → one-click next actions (`Summarize`, `Compare`, `Download`, `Generate report`).
   - **Flow B (Data):** `DatasetUploadDialog` → `DatasetDetailPage` clearly distinguishing deterministic server-side **Verified Calculations** from optional **AI Explanation & Next Questions** + interactive charting.
   - **Flow C (Research):** `CreateResearchDialog` → 5-stage `Stepper` (`1. Scope → 2. Questions → 3. Sources → 4. Findings → 5. Synthesis Report`) on `ResearchDetailPage`.
   - **Flow D (Agents):** 5-step `AgentWizardDialog` focusing on Role, Instructions, Knowledge Sources, and Guardrails first while tucking model/temperature controls under an **Advanced model settings** disclosure; test runs and approvals live on `AgentDetailPage`.
   - **Flow E (Flow):** Users start with `SimpleWorkflowWizard` (4-step Trigger → Action → Approval → Review) for common automations and switch cleanly to the React Flow **Visual Canvas** (`WorkflowBuilderPage`) for complex multi-node DAG editing.
   - **Flow F (Insights):** `GuidedReportDialog` lets users choose template, scope (`projectId`), and cross-module source sections before generating and exporting PDF/CSV/XLSX outputs.
5. **Persistent AI Assistant (`AssistantDrawer`):** Accessible from any screen via `TopBar` (`Ask AI`) or `AppSidebar` without losing current page scroll or project context.
