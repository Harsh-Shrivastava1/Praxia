# Product Requirements Document (PRD)

> **Status:** Phase 2A Frontend Demo Implemented (Mock Services) — Backend APIs & database persistence remain planned for Phase 2B+.

---

## 1. Product Overview

Praxia is an enterprise-ready information intelligence, analytics, and workflow automation SaaS platform designed around one guiding principle: **turning knowledge into action**. It unifies document intelligence, dataset analytics, structured web research, controlled AI agents, visual workflow automation, business intelligence reporting, and multi-tenant collaboration into a single modular monolith application.

---

## 2. Target Audience & User Personas

| Persona | Profile | Primary Goals | Key Modules Used |
|---|---|---|---|
| **Alex — Research Analyst / Consultant** | Works across client engagements with dense PDFs, spreadsheets, and market research. | Extract verifiable contract/report insights, analyze client CSVs, compile cited briefings. | Docs, Data, Research, Insights |
| **Priya — Data & Operations Lead** | Manages recurring KPIs, operational data quality, and team reporting. | Automate CSV ingestion, detect anomalies, schedule weekly reports, standardize team workflows. | Data, Flow, Insights, Workspace |
| **Dr. Marcus — Academic / Policy Researcher** | Synthesizes peer-reviewed literature and cross-checks policy claims. | Organize multi-source research projects, compare conflicting findings, preserve exact citations. | Docs, Research, Insights |
| **Elena — Team Admin / Engineering Ops** | Administers team workspaces, AI usage, and agent guardrails. | Provision members/roles, govern tool-using agents, audit activity and token usage. | Agents, Workspace, Insights |
| **Sam — Graduate Student / Solo Knowledge Worker** | Studies complex readings and tabular lab/survey datasets. | Chat across study PDFs, run descriptive statistics without coding, draft structured study summaries. | Docs, Data, Research, Assistant |

---

## 3. Core User Problems Solved

1. **Context Switching Across Silos:** Users lose context copying outputs from PDF viewers into spreadsheets, research docs, and BI tools.
2. **Unverified AI Outputs:** Generic chatbots invent statistics and fabricate citations without source traceability.
3. **Uncontrolled Agent Risk:** Ad-hoc AI scripts lack role permissions, audit trails, cost visibility, or human approval checkpoints.
4. **Repetitive Manual Pipelines:** Multi-step tasks (upload file → extract summary → analyze data → notify team) lack accessible automation.
5. **Multi-Tenant Collaboration Gaps:** Solo tools fail when teams need organization isolation, project scoping, and role enforcement.

---

## 4. Functional Requirements Summary

### 4.1 Cross-Platform Navigation & Shell
- **General:** `Overview`, `Projects`, `AI Assistant`
- **Modules:** `Praxia Docs`, `Praxia Data`, `Praxia Research`, `Praxia Agents`, `Praxia Flow`, `Praxia Insights`
- **Management:** `Activity`, `Team`, `Notifications`, `Settings`

### 4.2 Module-by-Module Functional Requirements

| Module | Core Functional Requirements |
|---|---|
| **Praxia Docs** | Multi-format upload (PDF, DOCX, TXT, CSV, XLSX, images); folders, tags, categories, rename/move/archive/delete; text, table & OCR extraction; page-reference preservation; document type detection; summarization; single-doc & multi-doc chat; cross-doc comparison; entity/value extraction; semantic vector search & citation-backed RAG. |
| **Praxia Data** | CSV/XLSX upload & preview; column type detection; missing/duplicate cleaning; descriptive stats (mean, median, totals, distributions); outlier & correlation detection; charts (bar, line, pie, scatter, histogram, area, heatmap, custom); natural-language analytics translated to deterministic Python/DuckDB execution; forecasting, trend analysis, regression, classification, clustering. |
| **Praxia Research** | Research workspace creation; objective & subtopic planning; web search & source collection; per-source summaries; multi-source comparison & conflict detection; credibility tracking; verified vs. uncertain claim separation; strict URL/citation preservation; PDF/DOCX export; persistent research history. |
| **Praxia Agents** | Agent builder (name, description, instructions, model, temperature/params, knowledge sources, tool allowlists, permissions); built-in categories (Research, Document Analysis, Data Analysis, Report Generation, Customer Support, Workflow, Custom); enable/disable, duplicate, delete, versioning; controlled LangGraph execution with live status, tool call logs, duration/token tracking, errors, and response evaluation. |
| **Praxia Flow** | Visual node-and-edge workflow builder; conditions & branching; input/output mapping; triggers (manual, scheduled, webhook, document upload, app events); actions (process doc, analyze dataset, run agent, generate report, send email, HTTP API call, sub-workflow); execution history, step logs, retries, failure handling, and human approval steps. |
| **Praxia Insights** | Executive KPI dashboards; project/doc/dataset/agent/workflow activity metrics; cross-module custom reports (pulling from datasets, research, and documents); reusable report templates; interactive charts & tables; PDF, Excel (`.xlsx`), and CSV export; future scheduled/shareable reports. |
| **Praxia Workspace** | Email/password & Google OAuth registration/login; user profiles & preferences; multi-workspace creation & switching; organization invitations & membership management; 4-tier RBAC (`Owner`, `Admin`, `Member`, `Viewer`); project lifecycle & member assignment; notifications & activity logs; future usage quotas & billing. |

---

## 5. Non-Functional Requirements

| Category | Target Requirement |
|---|---|
| **Security & Multi-Tenancy** | Strict organization-level isolation enforced at API dependencies, repository queries, and PostgreSQL RLS; Argon2 password hashing; rotating refresh tokens; private Storage with signed URLs; zero secrets in frontend code. |
| **Reliability & Async Execution** | Long-running tasks (OCR, embeddings, analytics, research, agents, workflows, exports) execute off the HTTP thread via Celery + Redis with bounded retries and idempotency. |
| **Accuracy & Traceability** | Zero LLM arithmetic for dataset calculations; deterministic Python analytics; citation-grounded document and research answers; immutable audit logs for sensitive mutations and runs. |
| **Performance & UX** | Responsive light-first enterprise UI (`<200ms` perceived navigation transitions, streamed/WebSocket status for async jobs, paginated list endpoints). |
| **Maintainability** | Modular monolith boundaries with strict TypeScript (`apps/frontend`), typed Python 3.13 (`apps/backend`), and provider-independent AI gateway (`app/ai/`). |
| **Observability** | Structured JSON logs with correlation IDs, Sentry error capture, OpenTelemetry tracing, and per-call AI token/latency logging. |

---

## 6. MVP Scope vs. Future Scope vs. Out of Scope

### MVP Scope (Phases 2–9 Core)
- Core platform auth, workspaces, RBAC, and projects (Phases 2–3).
- Praxia Docs upload, extraction/OCR, chunking/pgvector RAG, and cited doc chat (Phase 4).
- Praxia Data CSV/XLSX profiling, descriptive stats, core charts, and deterministic NL analytics (Phase 5).
- Praxia Research workspace, web search, source comparison, and cited report export (Phase 6).
- Praxia Agents config, versioning, LangGraph tool execution, and run logs (Phase 7).
- Praxia Flow visual builder, core triggers/actions, step logs, and retries (Phase 8).
- Praxia Insights dashboards, cross-module reports, and PDF/XLSX/CSV export (Phase 9).

### Future Scope (Phase 10 & Post-Launch)
- Automated scheduled reports and external shareable report links.
- Organization usage limits, subscription plans, and billing integration.
- Isolated sandbox runtime for custom dynamic Python scripts (gVisor/Firecracker/containerized sandbox).
- Enterprise SSO/SAML and advanced evaluation benchmarks.

### Out of Scope
- Arbitrary un-sandboxed LLM code execution on API or worker host machines.
- Microservices split, Kubernetes, or Kafka in initial releases.
- Public anonymous document buckets or client-side AI provider API calls.
