# Praxia UX Audit

**Date:** 2026-12-03  
**Scope:** Full frontend audit across routes (`apps/frontend/src/app/router/AppRouter.tsx`), layout & navigation (`AppLayout.tsx`, `AppSidebar.tsx`, `TopBar.tsx`, `navConfig.ts`, `CommandPalette.tsx`, `GlobalSearchDialog.tsx`), state stores (`useAppStore.ts`), service layer (`praxiaService.ts`), shared components (`src/components/shared/*`), all feature modules (`dashboard`, `projects`, `docs`, `data`, `research`, `agents`, `flow`, `insights`, `assistant`, `workspace`, `settings`), and captured UI screenshots.

---

## Executive Summary

Praxia has a clean light-theme shadcn/ui visual foundation, complete backend integration for seven enterprise modules, and clear functional breadth. However, the product currently behaves as a directory of **seven parallel, module-first silos** rather than a single task-oriented workspace centered around **projects** and **user goals**. First-time and everyday users must understand Praxia's internal module taxonomy before completing multi-step work such as summarizing a contract, analyzing a spreadsheet, and exporting a report.

---

## Detailed Findings Across the 12 UX Audit Dimensions

### 1. Navigation Complexity
- **Observed state:** `apps/frontend/src/components/navigation/navConfig.ts` organizes 13 equal-weight links across 3 groups (`General`: Overview, Projects, AI Assistant; `Modules`: Praxia Docs, Praxia Data, Praxia Research, Praxia Agents, Praxia Flow, Praxia Insights; `Management`: Activity, Team, Notifications, Settings).
- **Impact:** Six `"Praxia <Module>"` entries appear side-by-side at the same visual tier. There is no personal task inbox (`My Work`), Settings occupies primary sidebar space instead of user/account chrome, and `AI Assistant` appears as a static destination rather than a persistent, context-carrying assistant across views.

### 2. Too Many Visible Actions
- **Observed state:** As visible in the captured `/flow` screenshot and confirmed in `FlowPage.tsx`, `DashboardPage.tsx`, `AgentsPage.tsx`, and `InsightsPage.tsx`:
  - Pages stack 4–6 KPI cards (`KPIWidget`) above the main content—on `FlowPage.tsx`, 5 KPI cards each display a `"Sample"` pill in demo mode, competing directly with the workflow library below.
  - `DashboardPage.tsx` simultaneously shows 6 KPI cards, a 6-button Quick Actions strip, Recent Projects, Recent Activity, a 7-card `Praxia Platform Modules` launcher grid, and a Usage card (over 20 competing action targets on first load).
  - `ProjectDetailPage.tsx` renders 10 horizontal tabs simultaneously (`Overview`, `Activity`, `Members`, `Documents`, `Datasets`, `Research`, `Agents`, `Workflows`, `Reports`, `Settings`).
  - `SettingsPage.tsx` renders 8 top-level tabs (`Profile`, `Account`, `Workspace`, `Members & Permissions`, `Appearance`, `Notifications`, `AI Preferences`, `Usage`), two of which merely link out to `/workspace` and `/team`.

### 3. Confusing Terminology
- **Observed state:** Navigation and page headers lean heavily on internal product branding and engineering terms:
  - Sidebar labels (`Praxia Docs`, `Praxia Data`, `Praxia Research`, `Praxia Agents`, `Praxia Flow`, `Praxia Insights`) repeat `"Praxia"` six times instead of plain task concepts (`Documents`, `Data`, `Research`, `AI Agents`, `Workflows`, `Reports & Dashboards`).
  - Subtitle pills and technical badges appear in headers (`Visual Workflow Studio (Demo)`, `LangGraph Agent Control Center`, `Deterministic Stats on Sample Datasets`, `Groq Grounded RAG`), requiring users to decode internal runtime concepts (`LangGraph`, `OCR`, `nodes`, `edges`, `subquestions`).

### 4. Disconnected Module Workflows
- **Observed state:** Creating or inspecting a resource does not guide the user to the next natural outcome:
  - Uploading a document in `DocumentUploadDialog.tsx` updates the list and closes the modal without opening the document or suggesting summarization/report creation.
  - Viewing a document in `DocumentDetailPage.tsx` offers Q&A (`Summarize`, `Extract entities`) in a right panel, but provides **no action to save into a Research finding, add to a Project if unassigned, compare directly, or generate a Report**.
  - Viewing a dataset in `DatasetDetailPage.tsx` computes statistics and charts, yet has **no contextual "Generate Report" flow** to package findings into Praxia Insights.
  - `AssistantPage.tsx` has suggested prompts (`Summarize a document`, `Analyze a dataset`, `Generate a report`), yet sends plain text messages rather than helping launch or deep-link structured Praxia workflows with preselected context.

### 5. Repeated Interactions
- **Observed state:**
  - Opening `DocumentUploadDialog.tsx`, `DatasetUploadDialog.tsx`, `CreateResearchDialog.tsx`, `AgentWizardDialog.tsx`, or creating a workflow from `FlowPage.tsx` forces the user to select a project again (often defaulting silently to `projects[0]?.id` or `"none"`) even if they arrived from a specific project in `ProjectDetailPage.tsx`.
  - When `projects` finishes fetching after initial mount, dialog `useState(projects[0]?.id ?? "")` values can initialize empty until interacted with.

### 6. Unnecessary Navigation
- **Observed state:**
  - From `ProjectDetailPage.tsx`, empty states and overview cards link away to `/docs`, `/data`, `/research`, `/agents`, `/flow`, and `/insights` instead of letting users create documents, datasets, research, agents, workflows, or reports directly inside the active project context.
  - Creating any resource from elsewhere requires navigating into the target module first or using the `Ctrl+K` palette—there is **no visible Global Create button** in the top chrome (`TopBar.tsx`).
  - Checking project context or asking AI a quick question about the current page requires leaving the current page for `/assistant`.

### 7. Missing Contextual Actions
- **Observed state:**
  - **No Global `+ Create` action** prioritized by current location (`TopBar.tsx`).
  - **Document detail (`DocumentDetailPage.tsx`):** Missing `Compare`, `Add to project`, `Generate report`, and `Activity` view.
  - **Dataset studio (`DatasetDetailPage.tsx`):** Missing `Generate report` and clear `"Save analysis"` guidance.
  - **Projects (`ProjectDetailPage.tsx`):** Overview displays count cards and metadata, but lacks pending tasks/approvals, failed runs needing review, recent reports preview, and direct per-tab creation controls.
  - **AI Assistant:** Cannot be summoned as a lightweight contextual overlay from inside a document, dataset, or project without losing screen position.

### 8. Inconsistent Page Layouts
- **Observed state:**
  - `DocumentDetailPage.tsx` uses a custom three-pane layout without `PageHeader` or tabs, whereas `DatasetDetailPage.tsx`, `ResearchDetailPage.tsx`, `AgentDetailPage.tsx`, and `ProjectDetailPage.tsx` use `PageHeader` + `TabsList`.
  - Toolbar and filter controls (`ProjectsPage.tsx`, `DocsPage.tsx`, `ResearchPage.tsx`, `ActivityPage.tsx`) each hand-roll different search + select wrappers instead of sharing a single `FilterToolbar` pattern.
  - Destructive confirmations use `AlertDialog` in `ProjectsPage.tsx`, while `DocsPage.tsx`, `AgentsPage.tsx`, `FlowPage.tsx`, `TeamPage.tsx`, and `InsightsPage.tsx` execute immediate deletes on menu click without a standardized `ConfirmationDialog`.
  - Breadcrumbs exist only in `TopBar.tsx` as raw URL segments (`/projects/proj_123` renders raw UUID/ID slugs instead of readable project or resource names).

### 9. Poor Onboarding
- **Observed state:**
  - For empty accounts (no workspaces), `DashboardPage.tsx` renders only a standalone `Create Your First Workspace` form card without explaining what Praxia does, how projects organize work, or what to do after creating a workspace.
  - For demo or newly created workspaces, there is no skippable **goal-based onboarding guide** introducing projects and common tasks (*Understand documents*, *Analyze data*, *Conduct research*, *Automate tasks*, *Create reports*).
  - Empty states (`EmptyState` in `DataPage.tsx`, `AgentsPage.tsx`, `FlowPage.tsx`, `InsightsPage.tsx`) frequently lack a direct primary action button to resolve the empty state in-place.

### 10. Missing Next-Step Guidance
- **Observed state:**
  - No `"Continue your work"` resume strip or data-driven `"Recommendations"` panel exists on `DashboardPage.tsx`.
  - After uploading a document (`DocumentUploadDialog.tsx`) or dataset (`DatasetUploadDialog.tsx`), users receive a toast and remain on the list table instead of being guided to inspect, summarize, or generate outputs.
  - `ResearchDetailPage.tsx` displays `Planning` / `Active` / `Completed` as a dropdown without a visual multi-stage investigation stepper (`Planning -> Gathering Evidence -> Reviewing Sources -> Organizing Findings -> Report Ready`).
  - Failed runs or pending `waiting_approval` runs surface inside module sub-tabs rather than bubbling up to `DashboardPage`, `My Work`, or `Project Overview`.

### 11. Unclear Loading and Processing States
- **Observed state:**
  - Processing statuses across documents (`queued`, `processing`, `ready`, `failed`) and datasets (`queued`, `profiling`, `ready`, `failed`) render compact uppercase/underscore tokens without plain-language explanation of what Praxia is doing or how to recover if a step failed.
  - `DocumentDetailPage.tsx` header omits contextual status explanations and recovery guidance when processing fails or when Groq AI is not yet configured.
  - Long operations across pages occasionally lack inline step indicators and progress clarity.

### 12. Unnecessary Technical Concepts Up Front
- **Observed state:**
  - **`CreateResearchDialog.tsx`** forces 5 mandatory fields (`title`, `question`, `description`, `objective`, `scope`) before letting a user start investigating a topic.
  - **`AgentWizardDialog.tsx`** exposes a **7-step wizard** (`Identity`, `Instructions`, `Model`, `Knowledge`, `Tools`, `Permissions`, `Review`) that forces every user through `Provider` (`groq/openai/gemini/anthropic`), `Model Identifier`, `Temperature` slider, and `Max Output Tokens` even when they want sensible defaults.
  - **`FlowPage.tsx` & `WorkflowBuilderPage.tsx`** make the node-and-edge graph canvas (`Edit canvas`, `inputMapping`, `outputMapping`, `{{prev.output}}`, `nodes/edges`) the **primary and only workflow builder**, with no simple form-based *"When X happens -> Do Y -> Output Z"* guided builder.
  - **`DocumentDetailPage.tsx`** places `OCR Applied`, `Extracted Entities`, and `Outline` prominently in a left column ahead of plain summary and Q&A.
  - **`InsightsPage.tsx`** requires configuring widget span columns (`1/2/3`), widget types, and manual report section IDs up front rather than offering a guided report/dashboard creation flow.

---

## Backend & Real-Data Constraints Confirmed During Audit

1. **Real backend integration (`USE_MOCK_DATA === false` by default):** All changes MUST preserve `praxiaService` contracts, TanStack Query invalidation keys, Cookie + JWT refresh rotation, `X-Organization-Id` multi-tenancy headers, and explicit server errors (`503 AI_PROVIDER_NOT_CONFIGURED` when `GROQ_API_KEY` is missing, `503 BACKGROUND_WORKER_UNAVAILABLE` when Celery/Redis is offline).
2. **Truthful outputs:** Deterministic dataset calculations (`python` / `utils/analytics.ts`) must remain visually distinct from AI narrative explanations; unverified research evidence must never be presented as verified; sample/demo badges must appear strictly in demo mode (`VITE_USE_MOCK_DATA=true`) rather than cluttering real workspaces.
