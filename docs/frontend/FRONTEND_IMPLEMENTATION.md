# Praxia Frontend Implementation Guide

> **Status:** Connected Full-Stack Enterprise Workspace backed by FastAPI `/api/v1` + Supabase PostgreSQL (`VITE_API_BASE_URL=http://localhost:8000/api/v1`). Legacy frontend mock data has been removed completely.

---

## 1. Frontend Architecture & Key Modules (`apps/frontend/src/`)

```text
apps/frontend/src/
├── app/
│   ├── layouts/AppLayout.tsx          # AppSidebar + TopBar + AssistantDrawer + GlobalCreateHost + CommandPalette
│   ├── providers/AppProviders.tsx     # QueryClientProvider + TooltipProvider + light Sonner Toaster
│   └── router/AppRouter.tsx           # Refresh bootstrap, AuthSessionGuard, lazy routes
├── components/
│   ├── feedback/ErrorBoundary.tsx     # Route-region error recovery
│   ├── navigation/
│   │   ├── navConfig.ts               # HOME / WORKSPACE / AUTOMATION / OUTPUTS / MANAGEMENT
│   │   ├── AppSidebar.tsx             # Workspace switcher + prominent AI Assistant entry + collapsible groups
│   │   ├── TopBar.tsx                 # Readable breadcrumbs, active project chip, Global Create, Search, Ask AI, Alerts
│   │   ├── GlobalCreateMenu.tsx       # Route-prioritized Global "+ Create" action menu
│   │   ├── WorkspaceSwitcher.tsx      # Organization switcher + workspace creation dialog
│   │   ├── CommandPalette.tsx         # Ctrl+K / Cmd+K with Recent Work, Create actions, Navigation, Projects
│   │   └── GlobalSearchDialog.tsx     # Grouped multi-entity search with arrow-key navigation
│   ├── shared/                        # Standardized UX primitives
│   │   ├── ActivityTimeline.tsx       # Clickable activity feed linking to destination routes
│   │   ├── Breadcrumbs.tsx            # Dynamic clickable trail resolving resource titles
│   │   ├── Combobox.tsx / DatePicker.tsx
│   │   ├── ConfirmationDialog.tsx     # Consistent destructive action confirmation
│   │   ├── ContextSelector.tsx        # Unified project & knowledge scope selector
│   │   ├── DataTable.tsx              # Unified table with pagination wrapper
│   │   ├── FilterToolbar.tsx          # Search + project selector + filters + view toggle bar
│   │   ├── KPIWidget.tsx
│   │   ├── PageHeader.tsx             # Standardized breadcrumbs + title + project badge + primary/secondary actions
│   │   ├── ResourceCard.tsx           # Uniform library item card
│   │   ├── ResourceDetailsPanel.tsx   # Progressive-disclosure collapsible panel
│   │   ├── StateBlocks.tsx            # EmptyState, LoadingState, ErrorState, ProcessingNotice
│   │   └── StatusBadge.tsx            # Accessible status pills with color-independent dot indicator
│   ├── tables/DataPagination.tsx
│   └── ui/                            # 37 shadcn/ui primitives (alert + Radix primitives)
├── features/
│   ├── onboarding/OnboardingDialog.tsx    # Skippable 5-step goal-driven setup wizard
│   ├── guided/GlobalCreateHost.tsx        # Global modal coordinator pre-binding active project context
│   ├── dashboard/DashboardPage.tsx        # Welcome, Continue Your Work, Quick Goals, Overview, Activity, Next Steps
│   ├── workspace/
│   │   ├── MyWorkPage.tsx                 # /my-work inbox (pending approvals, failed runs, drafts, recents)
│   │   ├── WorkspacePage.tsx / TeamPage.tsx / ActivityPage.tsx / NotificationsPage.tsx
│   │   └── auth/{Login,Register,ForgotPassword,AuthLayout}.tsx
│   ├── projects/                          # Project Hub (8 contextual workspace tabs + auto-linked creation)
│   ├── docs/                              # Simplified Library + Tabbed Document Workspace (Summary/Preview/Ask/Info/Activity)
│   ├── data/                              # Dataset Library + Verified Stats vs AI Explanation Studio
│   ├── research/                          # Progressive Create + 5-Stage Progress Stepper + Evidence Verification
│   ├── agents/                            # 5-Step Guided Agent Wizard (Basic vs Advanced Settings) + Test-First Detail
│   ├── flow/                              # Guided SimpleWorkflowWizard (default) + Templates + React Flow Canvas
│   ├── insights/                          # GuidedReportDialog (reusable) + Reports Library & Exports + Dashboards
│   ├── assistant/                         # Slide-over AssistantDrawer + Full-screen AssistantPage
│   └── settings/SettingsPage.tsx
├── hooks/
│   ├── useWorkspaceContext.ts
│   ├── useActiveProjectContext.ts         # Auto-syncs activeProjectId from URL or filter selection
│   └── useResolvedBreadcrumbs.ts
├── lib/{apiClient.ts,queryKeys.ts,utils.ts}
├── services/
│   ├── adapters/praxiaService.ts          # Routes all UI operations directly to FastAPI /api/v1 services
│   └── api/*                              # Typed services matching /api/v1 FastAPI routers
├── stores/useAppStore.ts                  # Active org/project, recent items, global create, onboarding & drawer state
└── styles/globals.css
```

---

## 2. Information Architecture & Project-Centric Flow

- **Navigation Hierarchy (`navConfig.ts`):**
  - **HOME:** `Overview` (`/dashboard`), `My Work` (`/my-work`), `Projects` (`/projects`)
  - **WORKSPACE:** `Documents` (`/docs`), `Data` (`/data`), `Research` (`/research`)
  - **AUTOMATION:** `AI Agents` (`/agents`), `Workflows` (`/flow`)
  - **OUTPUTS:** `Reports & Dashboards` (`/insights`)
  - **MANAGEMENT:** `Activity` (`/activity`), `Team` (`/team`), `Notifications` (`/notifications`)
  - Persistent **AI Assistant** button in Sidebar header + **"Ask AI"** quick drawer trigger in `TopBar`.
- **Automatic Project Inheritance:** Opening a project binds `activeProjectId`; any resource created via project tabs, Global `+ Create`, or Dashboard quick actions automatically pre-selects that project.
- **Guided Workflows:** End-to-end journeys link document upload -> summary/Q&A -> report export (`GuidedReportDialog`), CSV/XLSX upload -> quality & stats -> report export, research question -> 5-stage progress -> report export, and guided trigger-action workflow creation (`SimpleWorkflowWizard`) with visual canvas option (`/flow/:id/builder`).

---

## 3. Commands

From repository root (`d:\Website\Praxia`):
```bash
npm install
npm run dev:web        # Start Vite dev server at http://localhost:5173
npm run typecheck:web  # TypeScript strict check
npm run lint:web       # ESLint check
npm run build:web      # tsc -b && vite production build
```
