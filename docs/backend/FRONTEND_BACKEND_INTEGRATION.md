# Frontend & Backend Integration Guide

**Last Updated:** 2026-12-06  
**Frontend Target:** `apps/frontend` (`VITE_API_BASE_URL=http://localhost:8000/api/v1`)

---

## 1. Unified Service Adapter (`praxiaService.ts`)

All React Query hooks and UI pages consume `apps/frontend/src/services/adapters/praxiaService.ts`, routing every domain operation (`auth`, `ai`, `user`, `workspace`, `projects`, `docs`, `data`, `research`, `agents`, `flow`, `insights`, `activity`, `notifications`, `assistant`, `search`) directly to typed REST clients in `apps/frontend/src/services/api/` backed by FastAPI + Supabase PostgreSQL. Legacy frontend mock data and `VITE_USE_MOCK_DATA` toggles have been removed completely.

---

## 2. HTTP Client, Authentication & Token Refresh (`apiClient.ts`)

- **In-Memory Access Token:** `inMemoryAccessToken` is kept strictly in JS module memory (never `localStorage`).
- **HttpOnly Refresh Rotation:** Requests send `credentials: "include"`. On initial load (`AppRouter.tsx`), `refreshSessionToken()` calls `POST /api/v1/auth/refresh` before redirecting to `/login` cleanly if absent.
- **Single-Flight 401 Retry:** Concurrent `401` responses await one shared `refreshPromise`, then retry the original request once with the refreshed Bearer token.
- **Tenant Header:** Authenticated requests inside an organization attach `X-Organization-Id: <activeOrganizationId>`.

---

## 3. UI Context & State Management (`useAppStore.ts`, `useActiveProjectContext.ts`)

- **Zustand Client State (`useAppStore.ts`):**
  - `activeOrganizationId` persisted under `praxia_active_organization_id` (verified against `/auth/me` memberships).
  - `activeProjectId` persisted under `praxia_active_project_id`, auto-bound when entering `/projects/:projectId` and auto-cleared on workspace switch or logout.
  - `recentItems` (max 16 org-scoped recently visited resources), `globalCreate`, `assistantDrawerOpen`, and `onboardingOpen` / `onboardingCompleted`.
- **TanStack Query (`queryKeys.ts`):** Caches server entities keyed cleanly by `organizationId` so switching organizations invalidates/isolates cached views.

---

## 4. File Uploads, Downloads & Honest Error States

- **Multipart Uploads:** `DocumentUploadDialog.tsx` and `DatasetUploadDialog.tsx` post real `FormData` `File` objects to `/documents/upload` and `/analytics/datasets/upload`.
- **Signed Downloads & Report Exports:**
  - `documentService.downloadFile()` downloads original files via authenticated `/documents/{id}/download` or signed URLs.
  - `reportService.exportReport()` downloads streamed PDF/DOCX/XLSX/CSV files directly from `/reports/{id}/export?format=...`.
- **AI Unavailability Handling:** When `GROQ_API_KEY` is missing on the backend, `503 AI_PROVIDER_NOT_CONFIGURED` errors are normalized via `ApiClientError` into clear `<Alert>` notices in `DocumentDetailPage`, `AgentDetailPage`, `AssistantPage`, and `AssistantDrawer`. Deterministic statistics in `Praxia Data` continue displaying verified numerical outputs alongside a clear provider status note.
- **Secrets Isolation:** Frontend contains zero backend secrets, database URLs, Supabase service-role keys, or `GROQ_API_KEY`.
