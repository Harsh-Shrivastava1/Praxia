# Contributing & Engineering Standards

> **Status:** Phase 1 Repository Governance Standards.

---

## 1. Branching Strategy

- `main`: Protected production-ready branch. No direct commits.
- `develop`: Integration branch for completed phase features (optional if deploying directly from `main` via short-lived PRs).
- Feature / fix branches:
  - `feat/<module>-<short-description>` (e.g., `feat/docs-ocr-pipeline`)
  - `fix/<module>-<short-description>` (e.g., `fix/auth-refresh-race`)
  - `docs/<topic>` (e.g., `docs/update-api-catalog`)
  - `chore/<task>` (e.g., `chore/bump-ruff-config`)

---

## 2. Commit Conventions

Follow **Conventional Commits** (`<type>(<scope>): <imperative summary>`):

- `feat(docs): add page-aware PDF chunker`
- `fix(auth): revoke refresh token family on reuse`
- `docs(database): clarify embeddings HNSW index strategy`
- `refactor(ai): extract capability fallback adapter`
- `test(rbac): verify viewer cannot trigger workflow runs`
- `chore(ci): enable backend typecheck workflow`

---

## 3. Coding & Architectural Standards

1. **Respect Modular Monolith Boundaries:**
   - Backend modules under `apps/backend/app/modules/` communicate only via explicit service interfaces—never import another module's repositories or private ORM internals.
   - Frontend features under `apps/frontend/src/features/` stay isolated and interact with backend via `services/` + TanStack Query.
2. **Strict Typing & Linting:**
   - **Frontend:** TypeScript strict mode (`tsc --noEmit`), ESLint strict checks, Prettier formatting.
   - **Backend:** Python 3.13+ type annotations (`mypy --strict`), `ruff check` & `ruff format`.
3. **Never Bypass Security Baselines:**
   - Never place database URLs, AI provider API keys, or `SUPABASE_SERVICE_ROLE_KEY` in `apps/frontend`.
   - Every new backend endpoint must declare auth + RBAC permission dependencies and tenant scoping (`organization_id`).

---

## 4. Pull Request Expectations

Every PR starting in Phase 2+ must include:
- Concise summary of *what* changed and *why*, linking the relevant roadmap phase or issue.
- Passing CI checks (`eslint`, `tsc`, `ruff`, `mypy`, `pytest`).
- Database migration (`alembic revision`) checked cleanly for both `upgrade` and `downgrade` whenever ORM models change.
- Updated API/Database/Module documentation if contracts or schemas change.

---

## 5. Testing Requirements

- **Backend:** Unit tests for domain logic & edge cases, integration tests for new endpoints/repositories, and explicit negative authorization/cross-tenant tests for every protected route.
- **Frontend:** Component/hook tests for critical user flows (auth, uploads, form validation, permission states) once testing harness is introduced in Phase 2.

---

## 6. Documentation Hygiene

- Keep `docs/api/API_ENDPOINT_CATALOG.md`, `docs/database/DATA_DICTIONARY.md`, `PROJECT_STATUS.md`, and `docs/development/DEVELOPMENT_LOG.md` synchronized as features transition from *Planned* to *Implemented*.
- Record significant technical shifts as numbered ADRs in `docs/architecture/ARCHITECTURE_DECISIONS.md`.
