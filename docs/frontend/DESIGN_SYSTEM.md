# Praxia Design System Specification

> **Status:** Active Production Light Theme (`apps/frontend/src/styles/globals.css`) + Standardized UX Component System (`src/components/shared/*`).

---

## 1. Visual Identity & Core Principles

Praxia uses a calm, high-contrast **light-first enterprise aesthetic** optimized for long-form document reading, spreadsheet exploration, workflow authoring, and executive reporting:
- Crisp neutral canvas (`#fafafa`) and white cards (`#ffffff`) with `1px` borders (`#e4e4e7`).
- Restrained slate-blue primary accent (`#1d4ed8`) reserved for primary CTAs, active indicators, and focus rings.
- Clean typography (`Aptos` / system sans + `JetBrains Mono` / tabular numerals `.tabular-nums` on numbers, row counts, and timestamps).
- Progressive disclosure (`ResourceDetailsPanel`) keeps complex controls out of default workflows without removing capabilities.

---

## 2. Layout & Navigation Hierarchy

- **Left Sidebar (`240px` expanded / `64px` collapsed / mobile `Sheet`):**
  - Header: Wordmark, Collapse toggle, `WorkspaceSwitcher`, and prominent **AI Assistant** shortcut.
  - 5 clean collapsible groups: **Home** (`Overview`, `My Work`, `Projects`), **Workspace** (`Documents`, `Data`, `Research`), **Automation** (`AI Agents`, `Workflows`), **Outputs** (`Reports & Dashboards`), **Management** (`Activity`, `Team`, `Notifications`).
  - Footer: `Settings`, `Help & Quick Guide`, and Account dropdown.
- **Sticky Top Bar (`52px`):**
  - Mobile menu button, resolved clickable `Breadcrumbs`, active `Project` context pill (when selected), context-prioritized **`+ Create`** menu (`GlobalCreateMenu`), **Search**, **`Ask AI`** slide-over drawer trigger, Notification popover, and User menu.
- **Main Content Canvas:** Max-width `1400px` centered container with generous spacing (full-bleed height for Visual Workflow Builder and AI Assistant view).

---

## 3. Standardized Page & Feedback Components (`src/components/shared/`)

| Primitive | Standard Role |
|---|---|
| `PageHeader` | Breadcrumbs, page title, restrained status/mode badge, clickable active project pill, primary & secondary actions |
| `FilterToolbar` | Search input + optional project scope filter + status/format selects + view switcher |
| `DataTable` | Horizontally responsive table with consistent header styling and `DataPagination` |
| `ResourceCard` | Uniform card with link title, status pill (`StatusBadge`), concise summary, and clear footer action |
| `Stepper` | Interactive multi-stage progress bar for Onboarding, Research Stages, Agent Creation, Workflow Builder, and Report Generation |
| `ResourceDetailsPanel` | Collapsible progressive-disclosure box for OCR options, LLM settings, node mappings, and metadata |
| `ActivityTimeline` | Clickable chronological updates connecting directly to workspace resources |
| `ConfirmationDialog` | Standardized confirmation dialog required for destructive delete/remove operations |
| `StateBlocks` | `EmptyState` (with clear primary CTA), `LoadingState` (skeleton rows + label), `ErrorState` (with Retry), `ProcessingNotice` (plain-language file/dataset state + recovery help) |
| `StatusBadge` | Color + dot indicator + friendly status label (`Ready`, `Processing`, `Analyzing`, `Needs approval`, `Failed`) so status never relies on color alone |
