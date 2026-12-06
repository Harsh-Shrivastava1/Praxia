# Praxia Web Frontend (`@praxia/web`)

Enterprise SaaS frontend workspace built on React 19, TypeScript (strict), Vite, Tailwind CSS v4, shadcn/ui, TanStack Query, Zustand, React Router, Recharts, and Framer Motion.

> **Current Phase:** Phase 2A — Complete Frontend Demonstration Application (`apps/backend/` integration planned for Phase 2B+).
> All modules, application shell, routing, validation, and mock data services are implemented in demonstration mode. See [Frontend Implementation](../../docs/frontend/FRONTEND_IMPLEMENTATION.md) for full details.

## Directory Responsibilities

- `public/`: Static public assets served verbatim.
- `src/app/`: Application shell, `router/`, `providers/`, and `layouts/`.
- `src/assets/`: Bundled fonts, vector marks, and media assets.
- `src/components/`: Reusable presentation primitives (`ui/` for shadcn/ui, `shared/`, `layout/`).
- `src/features/`: Feature-sliced modules matching Praxia's navigation and seven core modules.
- `src/hooks/`: Shared custom React hooks.
- `src/lib/`: Centralized HTTP/WebSocket client, query client, and third-party configuration wrappers.
- `src/services/`: Typed API endpoint service functions (never embedded in UI components).
- `src/stores/`: Client-side Zustand stores (UI state, active workspace selection).
- `src/types/`: Frontend-specific TypeScript types extending `@praxia/shared-types`.
- `src/utils/`: Pure formatting and helper utilities.
- `src/styles/`: Global CSS, Tailwind v4 `@theme` design tokens, and typography rules.

See [Frontend Architecture](../../docs/frontend/FRONTEND_ARCHITECTURE.md) and [Design System](../../docs/frontend/DESIGN_SYSTEM.md) for detailed design specifications.
