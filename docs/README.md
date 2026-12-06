# Praxia Documentation Index

Welcome to the Praxia documentation hub. All specifications, UX audits, frontend/backend implementation guides, database schemas, and roadmap logs live under `docs/`.

## 1. Executive & Status
- [Root README](../README.md) — Monorepo overview, local setup, and verified tooling commands
- [Project Status](../PROJECT_STATUS.md) — Current implementation phase, module matrix, and external dependency boundaries
- [Development Roadmap](development/DEVELOPMENT_ROADMAP.md) — Phased delivery milestones from foundation to production readiness
- [Development Log](development/DEVELOPMENT_LOG.md) — Chronological record of architecture, implementation, and verification work

## 2. UX Research, Product & User Flows
- [UX Audit](UX_AUDIT.md) — 12-dimension usability critique of the Phase 2A interface and navigation friction
- [UX Redesign Plan](UX_REDESIGN_PLAN.md) — Target information architecture, project-centric model, and guided workflows
- [Product Requirements](product/PRODUCT_REQUIREMENTS.md) — Personas, functional requirements, and non-functional constraints
- [User Flows](product/USER_FLOWS.md) — End-to-end platform workflows including Guided Flows A–F and persistent AI Assistant journeys

## 3. System, Backend & API
- [System Architecture](architecture/SYSTEM_ARCHITECTURE.md) — Modular monolith topology, multi-tenant isolation, and async workers
- [Backend Architecture](backend/BACKEND_ARCHITECTURE.md) — FastAPI modular layering and service boundaries
- [Backend Conventions](backend/BACKEND_CONVENTIONS.md) — Python style, error handling, typing, and testing conventions
- [Backend Implementation](backend/BACKEND_IMPLEMENTATION.md) — Concrete implemented routers, services, Alembic migrations, and verification results
- [Frontend-Backend Integration](backend/FRONTEND_BACKEND_INTEGRATION.md) — Auth lifecycle, live `/api/v1` wiring, error handling, and unconfigured AI behavior
- [API Reference](backend/API_REFERENCE.md) — Complete OpenAPI-verified `/api/v1` endpoint reference (105 paths)
- [API Design](api/API_DESIGN.md) · [API Endpoint Catalog](api/API_ENDPOINT_CATALOG.md) — REST conventions, pagination/envelope contracts, and catalog

## 4. Frontend & Design System
- [Frontend Architecture](frontend/FRONTEND_ARCHITECTURE.md) — Feature-based structure, state boundaries (`useAppStore`, React Query), and routing
- [Frontend Implementation](frontend/FRONTEND_IMPLEMENTATION.md) — Implemented routes, shared UX components, guided wizards, and build results
- [Design System](frontend/DESIGN_SYSTEM.md) — Light-mode tokens, typography, status badges, drawers, tables, and responsive rules

## 5. Data, AI & Security
- [Database Design](database/DATABASE_DESIGN.md) — Multi-tenant schema principles, Mermaid ERD (45 tables), pgvector, and PostgreSQL RLS
- [Data Dictionary](database/DATA_DICTIONARY.md) — Exact table reference for all 45 implemented SQLAlchemy tables
- [AI Architecture](ai/AI_ARCHITECTURE.md) · [RAG Architecture](ai/RAG_ARCHITECTURE.md) · [Agent Architecture](ai/AGENT_ARCHITECTURE.md) — Provider abstraction (`Groq`), citation grounding, and tool governance
- [Security Guidelines](security/SECURITY_GUIDELINES.md) — JWT/session handling, RBAC, RLS, file validation, SSRF guards, and formula-injection prevention

## 6. Module Specifications
- [Praxia Workspace](modules/PRAXIA_WORKSPACE.md)
- [Praxia Docs](modules/PRAXIA_DOCS.md)
- [Praxia Data](modules/PRAXIA_DATA.md)
- [Praxia Research](modules/PRAXIA_RESEARCH.md)
- [Praxia Agents](modules/PRAXIA_AGENTS.md)
- [Praxia Flow](modules/PRAXIA_FLOW.md)
- [Praxia Insights](modules/PRAXIA_INSIGHTS.md)
