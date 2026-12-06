# Frontend Architecture

> **Status:** Connected to FastAPI `/api/v1` backend by default (Phase 3) with redesigned project-centric Information Architecture and guided workflows. See [Frontend Implementation](./FRONTEND_IMPLEMENTATION.md), [UX Audit](../UX_AUDIT.md), and [UX Redesign Plan](../UX_REDESIGN_PLAN.md).

---

## 1. Core Stack

- **Framework:** React 19 with strict TypeScript (`"strict": true`, `"noUncheckedIndexedAccess": true`)
- **Build Tool:** Vite (`apps/frontend/vite.config.ts`)
- **Styling & UI:** Tailwind CSS v4 + shadcn/ui (37 primitives including `Alert`) + Lucide React icons
- **Routing:** React Router v7
- **Server State:** TanStack Query v5
- **Client UI & Context State:** Zustand v5 (`useAppStore`)
- **Data Visualization & Flows:** Recharts + `@xyflow/react` + React Hook Form + Zod + Sonner

---

## 2. Directory Organization & Boundaries (`apps/frontend/src/`)

| Path | Responsibility | Dependency Rule |
|---|---|---|
| `app/router/` | Route definitions, lazy route loading, `AuthSessionGuard` (refresh bootstrap) | Imports from `features/*` and `app/layouts/` |
| `app/providers/` | Root React Query and Toast providers | Wraps application root |
| `app/layouts/` | Authenticated shell (`AppLayout`), `GlobalCreateHost`, `AssistantDrawer`, `CommandPalette` | Uses `components/navigation/` & `features/` hosts |
| `components/ui/` | 37 shadcn/ui primitives | Zero business logic or API calls |
| `components/shared/` | Product-wide UI (`PageHeader`, `Breadcrumbs`, `FilterToolbar`, `DataTable`, `ResourceCard`, `ConfirmationDialog`, `ResourceDetailsPanel`, `ActivityTimeline`, `Stepper`, `ContextSelector`, `StateBlocks`, `StatusBadge`, `KPIWidget`) | Depends only on `components/ui` & `types/` |
| `components/navigation/` | `AppSidebar`, `TopBar`, `GlobalCreateMenu`, `WorkspaceSwitcher`, `CommandPalette`, `GlobalSearchDialog` | Reads store & workspace/project hooks |
| `features/*/` | Domain views, guided wizards, and modals across all 7 modules + `onboarding/` + `guided/` + `my-work` | Consumes `praxiaService` via TanStack Query |
| `hooks/` | `useWorkspaceContext`, `useActiveProjectContext`, `useResolvedBreadcrumbs` | Shared context hooks |
| `lib/` | `apiClient` (in-memory token + single-flight refresh + `X-Organization-Id`), `queryKeys`, `utils` | Core client utilities |
| `services/` | `adapters/praxiaService.ts`, `api/*` typed REST clients | Consumed by React Query |
| `stores/` | `useAppStore` (active workspace/project, recent items, onboarding/drawer triggers) | Client UI state only; zero secrets |

---

## 3. Navigation & Routing Map

| Section | Route Paths | Feature Component(s) |
|---|---|---|
| **Auth (Public)** | `/login`, `/register`, `/forgot-password` | `features/workspace/auth/*` |
| **Home** | `/dashboard` (`/` redirects here), `/my-work`, `/projects`, `/projects/:projectId` | `DashboardPage`, `MyWorkPage`, `ProjectsPage`, `ProjectDetailPage` |
| **Workspace** | `/docs`, `/docs/:documentId`, `/data`, `/data/:datasetId`, `/research`, `/research/:researchId` | `DocsPage`, `DocumentDetailPage`, `DataPage`, `DatasetDetailPage`, `ResearchPage`, `ResearchDetailPage` |
| **Automation** | `/agents`, `/agents/:agentId`, `/flow`, `/flow/:workflowId/builder` | `AgentsPage`, `AgentDetailPage`, `FlowPage`, `WorkflowBuilderPage` |
| **Outputs** | `/insights` | `InsightsPage` (+ `GuidedReportDialog`) |
| **Assistant** | `/assistant` (+ persistent `AssistantDrawer` overlay) | `AssistantPage`, `AssistantDrawer` |
| **Management & Account** | `/activity`, `/team`, `/workspace`, `/notifications`, `/settings` | `ActivityPage`, `TeamPage`, `WorkspacePage`, `NotificationsPage`, `SettingsPage` |

---

## 4. State Separation & Security Boundaries

1. **Server State (TanStack Query):** Owns all API reads/writes scoped by `activeOrganizationId` via `queryKeys.ts`. Never cached permanently across organization switches (`queryClient.clear()` on auth boundary changes).
2. **Client UI State (Zustand):** Tracks active organization/project context, recent non-sensitive links, onboarding dismissal, and modal/drawer state.
3. **Frontend Security:**
   - Access tokens reside strictly in memory (`apiClient.ts`); refresh tokens use HttpOnly cookies managed by FastAPI.
   - Zero backend secrets (`GROQ_API_KEY`, `SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) exist in client bundles or `.env` variables.
   - RBAC gating in the UI improves clarity; FastAPI enforces all permissions server-side.
