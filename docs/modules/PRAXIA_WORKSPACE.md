# Module 7: Praxia Workspace — Organization & Collaboration

> **Implementation Status:** Phase 1 Specification Only (Planned for **Phases 2 & 3**).

---

## 1. Module Purpose
Praxia Workspace is the shared multi-tenant foundation of the entire platform—managing user identity, authentication, user settings, organizations (workspaces), invitations, Role-Based Access Control (RBAC), project containers, notifications, and immutable activity audit trails across all modules.

## 2. Target Users
- Every Praxia user (account creation, profile settings, workspace switching, notifications).
- Workspace Owners and Admins (team onboarding, role governance, project structure, activity auditing).

## 3. Main Features
- **User Management:** Registration, login/logout, Google OAuth, user profiles, timezone/theme settings, and active session security.
- **Workspace / Organization Management:** Create multiple organizations, switch active workspace cleanly, configure organization details, and manage workspace members.
- **Team Invitations:** Email invitations with role assignment, expiring token links, accept/revoke flows.
- **Role-Based Access Control (RBAC):** Four canonical roles (`Owner`, `Admin`, `Member`, `Viewer`) with clear permission matrices plus optional project-level member restrictions.
- **Project Management:** Create, edit, archive, soft-delete projects, assign project members, and scope all documents, datasets, research, agents, and workflows by project.
- **Activity & Notifications:** Chronological `activity_logs` audit trail, system/operational `notifications` inbox, and real-time WebSocket alert bell.

## 4. Functional Requirements

### Canonical RBAC Permission Matrix (Baseline)
| Capability | Owner | Admin | Member | Viewer |
|---|---|---|---|---|
| Manage organization settings & billing (future) | Yes | Limited (no org delete/transfer) | No | No |
| Invite, remove & change member roles | Yes | Yes (cannot demote/remove Owner) | No | No |
| Create / archive / delete projects | Yes | Yes | Create/Edit (own/assigned) | No |
| Upload/edit Docs, Datasets, Research | Yes | Yes | Yes | Read Only |
| Create / execute Agents & Workflows | Yes | Yes | Yes (execute/edit) | Read Only (cannot run/edit) |
| View Activity History & Usage Analytics | Yes | Yes | Project-scoped | No (or limited) |

*(Exact granular permission string table enforced in `app/core/security/permissions.py` starting Phase 3.)*

## 5. User Workflows
1. **Sign Up & First Workspace:** User registers → creates initial Organization (auto-assigned `Owner`) → creates first Project → ready to use all modules.
2. **Switch Workspace:** User belonging to 2+ organizations selects another workspace in the top-left Workspace Switcher → frontend updates `X-Organization-Id` context and resets/scopes TanStack Query caches cleanly.
3. **Invite & Onboard Teammate:** `Owner`/`Admin` invites teammate as `Member` → invitation link creates/links account on acceptance → activity logged → teammate immediately sees workspace projects.

## 6. Required Database Entities
- **Primary:** `users`, `user_sessions`, `user_settings`, `organizations`, `organization_members`, `organization_invitations`, `projects`, `project_members`, `activity_logs`, `notifications`, `usage_records`

## 7. Backend Responsibilities (`modules/authentication`, `users`, `organizations`, `projects`, `notifications`, `activity`)
- Argon2id password hashing, JWT access + rotating refresh tokens, Google OAuth2 callback handling, and WebSocket ticket issuance.
- Organization & invitation lifecycle with owner-preservation invariants (last `Owner` cannot leave or be demoted without transferring ownership).
- Project lifecycle & visibility checks (`workspace` vs `restricted`).
- Central `ActivityService.record(...)` and `NotificationService.notify(...)` interfaces consumed by every other module.

## 8. Frontend Responsibilities (`features/workspace`, `features/projects`, `features/settings`, `components/layout`)
- Login, Registration, OAuth callback, and Invitation acceptance pages.
- Persistent Workspace Switcher and Navigation Shell (`AppLayout`).
- Projects directory & project detail overview (`General -> Projects`).
- Team Management page (members table, role dropdowns, pending invitations tab).
- Activity History feed, Notification inbox/popover, and User/Workspace Settings pages.

## 9. AI Integrations
- None directly (provides authenticated tenant/user context and usage metering storage consumed by `app/ai/` and `Praxia Insights`).

## 10. External Dependencies
- **Google OAuth 2.0** (social sign-in)
- **Transactional Email Adapter** (`app/integrations/` for invitation emails — Phase 3)
- **Redis Pub/Sub** (real-time notification delivery over WebSockets)

## 11. Security Requirements
- Always enforce organization membership and RBAC server-side before every operation; backstop with PostgreSQL RLS (`SET LOCAL app.current_org_id`).
- Hash invitation tokens (`SHA-256`) and refresh tokens in DB; enforce token rotation reuse detection.
- Never allow privilege escalation (e.g., an `Admin` promoting themselves or others to `Owner`).
- Audit-log all authentication failures, role updates, removals, and destructive actions.

## 12. Dependencies on Other Modules
- **Zero upstream module dependencies** — Praxia Workspace is the foundational dependency upon which all six functional modules (`Docs`, `Data`, `Research`, `Agents`, `Flow`, `Insights`) depend.

## 13. Future Enhancements
- Organization-level usage quotas, subscription plans, and billing provider integration (Stripe).
- Enterprise SSO (SAML 2.0 / OIDC) and SCIM provisioning.
- Fine-grained custom roles beyond the 4 baseline tiers.

---

## 14. Current Implementation & UX Redesign Status (Phase 3 + 3B)
- **Backend (`apps/backend/app/modules/{authentication,users,organizations,projects,activity,notifications,usage}/`):** Implements full JWT + session refresh auth, RBAC enforcement, organization invitations, project CRUD/memberships, activity logging, notifications, and usage tracking (`105` total `/api/v1` paths with PostgreSQL RLS policies ready).
- **Frontend Guided UX (`apps/frontend/src/`):** Restructured navigation (`Home`, `Workspace`, `Automation`, `Outputs`, `Management`), elevated Projects as the central workspace hub (`activeProjectId`, `ProjectDetailPage` 8-tab hub with in-tab resource creation), introduced `MyWorkPage` (`/my-work`), persistent `AssistantDrawer` + `TopBar` `+ Create` menu, clickable recent activity & next-step cards on `DashboardPage`, and `OnboardingDialog` (5-step skippable walkthrough).
