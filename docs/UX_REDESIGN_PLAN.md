# Praxia UI/UX Simplification & Product Experience Redesign Plan

**Date:** 2026-12-03  
**Companion Document:** [UX_AUDIT.md](./UX_AUDIT.md)

---

## 1. Strategic Direction

Transform Praxia from seven module silos into one **project-centric, task-oriented workspace**:
1. **Calm, clear Information Architecture** organized around *Home* (`Overview`, `My Work`, `Projects`), *Workspace* (`Documents`, `Data`, `Research`), *Automation* (`AI Agents`, `Workflows`), *Outputs* (`Reports & Dashboards`), and *Management* (`Activity`, `Team`, `Notifications`), plus a **persistent, context-aware AI Assistant** and a **Global `+ Create` menu**.
2. **Projects as the organizing spine**: Opening a project provides unified Overview, Documents, Data, Research, Agents, Workflows, Reports, and Activity views; any resource created inside a project automatically inherits that project's context without asking twice.
3. **Guided Workflows (A–F)** linking uploads -> understanding/analysis -> outputs without dead ends or manual coordination across unrelated pages.
4. **Progressive Disclosure**: Essential fields and plain language first; technical controls (OCR flags, LLM hyperparameters, node graph wiring, JSON mappings, raw metadata) neatly organized under *Advanced Settings* / *Details* / *Visual Canvas*.
5. **100% Backend Compatibility**: Preserve every existing route, form capability, RBAC check (`canWrite`, `canAdmin`), and `praxiaService` endpoint while elevating usability and truthfulness.

---

## 2. Planned Changes by Area & Affected Files

### Area A — Information Architecture, Shell & Global Navigation
| What Changes | Why It Changes | Affected Files |
|---|---|---|
| Restructure `NAV_GROUPS` to **HOME** (`Overview`, `My Work`, `Projects`), **WORKSPACE** (`Documents`, `Data`, `Research`), **AUTOMATION** (`AI Agents`, `Workflows`), **OUTPUTS** (`Reports & Dashboards`), **MANAGEMENT** (`Activity`, `Team`, `Notifications`) | Removes `"Praxia <Module>"` repetition, surfaces personal task queue (`My Work`), reduces top-level clutter | `apps/frontend/src/components/navigation/navConfig.ts`, `apps/frontend/src/app/router/AppRouter.tsx` |
| Persistent **Ask AI** button in `AppSidebar` & `TopBar` opening a context-aware slide-over `AssistantDrawer` (plus route link to full `/assistant`) | Turns AI Assistant into the connecting layer accessible from any page with current project/resource pre-selected | `apps/frontend/src/components/navigation/AppSidebar.tsx`, `apps/frontend/src/components/navigation/TopBar.tsx`, `apps/frontend/src/features/assistant/AssistantDrawer.tsx` *(new)* |
| Context-prioritized **Global `+ Create`** dropdown in `TopBar` + global dialog host in `AppLayout` | Users can create projects, upload files, start research, build agents/workflows, or generate reports from anywhere without losing page context | `apps/frontend/src/components/navigation/GlobalCreateMenu.tsx` *(new)*, `apps/frontend/src/app/layouts/AppLayout.tsx`, `apps/frontend/src/stores/useAppStore.ts` |
| Readable **Breadcrumbs** + **Active Project Pill** in `TopBar` + `Menu`/`Escape` mobile sheet drawer | Replaces raw entity IDs in breadcrumbs with resolved names and clarifies active workspace/project context | `apps/frontend/src/components/navigation/TopBar.tsx`, `apps/frontend/src/components/shared/Breadcrumbs.tsx` *(new)* |
| Upgrade `CommandPalette.tsx` (`Ctrl+K`) and `GlobalSearchDialog.tsx` with recent items, contextual actions, keyboard arrow navigation, and grouped results | Makes global navigation and search genuinely productive across projects and modules | `apps/frontend/src/components/navigation/CommandPalette.tsx`, `apps/frontend/src/components/navigation/GlobalSearchDialog.tsx` |

### Area B — Store, Context & Onboarding State
| What Changes | Why It Changes | Affected Files |
|---|---|---|
| Add `activeProjectId`, `recentItems`, `globalCreateAction`, `assistantDrawerOpen`, `onboardingState`, and `guidedFlowState` to Zustand store | Persists active project context across modules, powers "Continue your work" and Global Create dialogs cleanly | `apps/frontend/src/stores/useAppStore.ts`, `apps/frontend/src/hooks/useActiveProjectContext.ts` *(new)* |
| Add skippable **5-step First-Time Onboarding (`OnboardingDialog.tsx`)** | Guides new users through Welcome -> Workspace -> First Project -> Choose Goal -> Guided Launch without fake operational data | `apps/frontend/src/features/onboarding/OnboardingDialog.tsx` *(new)*, `apps/frontend/src/features/dashboard/DashboardPage.tsx` |

### Area C — Standardized Shared Component Library
| What Changes | Why It Changes | Affected Files |
|---|---|---|
| Standardize `PageHeader.tsx` (with integrated breadcrumbs & active-project chip) and `StateBlocks.tsx` (`EmptyState` with primary CTA, clear `LoadingState`, actionable `ErrorState`) | Uniform top-of-page hierarchy and helpful empty/error states across all routes | `apps/frontend/src/components/shared/PageHeader.tsx`, `apps/frontend/src/components/shared/StateBlocks.tsx` |
| Add shared UI primitives: `Breadcrumbs`, `FilterToolbar`, `DataTable`, `ResourceCard`, `ConfirmationDialog`, `ResourceDetailsPanel`, `ActivityTimeline`, `Stepper`, `ContextSelector` | Eliminates ad-hoc toolbars/dialogs across pages and enforces consistent confirmation for destructive actions | `apps/frontend/src/components/shared/Breadcrumbs.tsx`, `FilterToolbar.tsx`, `DataTable.tsx`, `ResourceCard.tsx`, `ConfirmationDialog.tsx`, `ResourceDetailsPanel.tsx`, `ActivityTimeline.tsx`, `Stepper.tsx`, `ContextSelector.tsx` *(new)* |

### Area D — Action-Oriented Dashboard, `My Work`, & Project Hub
| What Changes | Why It Changes | Affected Files |
|---|---|---|
| Redesign `DashboardPage.tsx` into 6 clear sections: Welcome, **Continue Your Work**, Quick Actions (Guided Goals), Compact Workspace Overview, Clickable Recent Activity, **Contextual Recommendations** | Eliminates excessive metric cards and 7-module directory clutter; prioritizes real next actions; clearly separates Demo vs Live data | `apps/frontend/src/features/dashboard/DashboardPage.tsx` |
| Create **`MyWorkPage.tsx`** (`/my-work`) aggregating pending agent approvals, failed runs, in-progress research, recent drafts, and user projects | Gives individuals one dedicated place to review attention-needed and in-progress items | `apps/frontend/src/features/workspace/MyWorkPage.tsx` *(new)* |
| Redesign **`ProjectDetailPage.tsx`** & project dialogs (`CreateProjectDialog.tsx`, `ProjectsPage.tsx`) | Establishes Projects as the unified workspace with contextual "+ Add to project" creation, overview next-steps, pending tasks, recent reports, workflow status, inline activity timeline, and streamlined 8 workspace tabs (`Overview`, `Documents`, `Data`, `Research`, `Agents`, `Workflows`, `Reports`, `Activity` + settings trigger) | `apps/frontend/src/features/projects/ProjectDetailPage.tsx`, `apps/frontend/src/features/projects/ProjectsPage.tsx`, `apps/frontend/src/features/projects/CreateProjectDialog.tsx`, `apps/frontend/src/features/projects/ProjectCard.tsx` |

### Area E — Module Simplification & Guided Workflows (A–F)
| Module / Flow | What & Why It Changes | Affected Files |
|---|---|---|
| **Documents (Workflow A)** | Plain-language processing status (`Uploading`, `Processing`, `Ready`, `Failed` with recovery help), project-aware `DocumentUploadDialog` (OCR/advanced tucked under collapsible), and tabbed **`DocumentDetailPage.tsx`** (`Summary`, `Preview`, `Ask Questions`, `Extracted Info`, `Activity`) with `Details` accordion + contextual buttons (`Summarize`, `Compare`, `Project selector`, `Generate Report`) | `apps/frontend/src/features/docs/DocsPage.tsx`, `DocumentDetailPage.tsx`, `DocumentUploadDialog.tsx`, `DocumentComparisonView.tsx` |
| **Data (Workflow B)** | Project-filtered Data Library, simplified upload dialog with immediate "Open Studio" next step, clear **Calculated Results vs AI Narrative Explanation** cards in `DatasetDetailPage.tsx`, contextual `"Generate Report"` flow, and progressive disclosure of chart/binning controls | `apps/frontend/src/features/data/DataPage.tsx`, `DatasetDetailPage.tsx`, `DatasetUploadDialog.tsx` |
| **Research (Workflow C)** | Minimal `CreateResearchDialog.tsx` (Topic + Research Question up front; Objective/Scope in collapsible), **5-Stage Progress Stepper** (`Planning -> Gathering Evidence -> Reviewing Sources -> Organizing Findings -> Report Ready`) in `ResearchDetailPage.tsx`, clear Verified vs Unverified/Conflicting source indicators, 1-click Save Report to Outputs | `apps/frontend/src/features/research/CreateResearchDialog.tsx`, `ResearchPage.tsx`, `ResearchDetailPage.tsx` |
| **AI Agents (Workflow D)** | Basic vs Advanced split in `AgentWizardDialog.tsx` & `AgentDetailPage.tsx`: Basics (Name, Purpose, Instructions, Knowledge, Tools) first; Provider/Model/Temperature/Tokens tucked inside *Advanced Settings*; default view focuses on **Run & Test Agent** + recent executions | `apps/frontend/src/features/agents/AgentsPage.tsx`, `AgentWizardDialog.tsx`, `AgentDetailPage.tsx` |
| **Workflows (Workflow E)** | Introduce **Guided Simple Workflow Builder (`SimpleWorkflowWizard.tsx`)** as default (*When Trigger -> Do Actions -> Output & Project*), generating valid DAG `nodes`/`edges`; preserve templates and keep **Advanced Visual Builder (`WorkflowBuilderPage.tsx`)** accessible with validation & error clarity | `apps/frontend/src/features/flow/FlowPage.tsx`, `SimpleWorkflowWizard.tsx` *(new)*, `WorkflowBuilderPage.tsx` |
| **Reports & Dashboards (Workflow F)** | Extract reusable **`GuidedReportDialog.tsx`** callable from Overview, Projects, Docs, Data, Research, and Insights; simplify dashboard widget management; remove fake metric labels; label unavailable metrics honestly | `apps/frontend/src/features/insights/InsightsPage.tsx`, `GuidedReportDialog.tsx` *(new)* |
| **Contextual AI Assistant** | Enhance `AssistantPage.tsx` & add slide-over `AssistantDrawer.tsx` with auto-bound organization/project/document/dataset/research context and deep-link workflow suggestions, while keeping real `/api/v1` conversation calls & honest missing-Groq notice | `apps/frontend/src/features/assistant/AssistantPage.tsx`, `AssistantDrawer.tsx` *(new)* |
| **Workspace / Settings / Global Infra** | Keep clean confirmation dialogs on destructive actions (`TeamPage`, etc.), keep `SettingsPage` crisp, update `docker-compose.yml` (`local-db` pgvector profile) and module docs | `TeamPage.tsx`, `ActivityPage.tsx`, `NotificationsPage.tsx`, `SettingsPage.tsx`, `docker-compose.yml`, `docs/*` |

---

## 3. Execution Order

1. `docker-compose.yml` + Store & Project-Context Hooks (`useAppStore.ts`, `useActiveProjectContext.ts`).
2. Standardized Shared Component Suite (`Breadcrumbs`, `FilterToolbar`, `DataTable`, `ResourceCard`, `ConfirmationDialog`, `ResourceDetailsPanel`, `ActivityTimeline`, `Stepper`, `ContextSelector`, updated `PageHeader` & `StateBlocks`).
3. Navigation, Shell, Global Create, Command Palette, Global Search & Contextual AI Drawer (`navConfig.ts`, `AppSidebar.tsx`, `TopBar.tsx`, `GlobalCreateMenu.tsx`, `AssistantDrawer.tsx`, `AppLayout.tsx`, `AppRouter.tsx`).
4. Dashboard (`DashboardPage.tsx`), `MyWorkPage.tsx`, Onboarding (`OnboardingDialog.tsx`), and Project-Centric Hub (`ProjectsPage.tsx`, `ProjectDetailPage.tsx`, `CreateProjectDialog.tsx`).
5. Modules & Guided Workflows A–F (`docs`, `data`, `research`, `agents`, `flow`, `insights`, `assistant`).
6. Responsive & Accessibility QA, Typecheck/Lint/Build & Backend Sanity Verification, and full Documentation Synchronization (`docs/*`, `README.md`, `PROJECT_STATUS.md`).
