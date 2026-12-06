# Module 6: Praxia Insights — Reporting & Business Intelligence

> **Implementation Status:** Phase 1 Specification Only (Planned for **Phase 9**).

---

## 1. Module Purpose
Praxia Insights is the unified reporting and business intelligence layer that aggregates operational metrics across all Praxia modules and lets users compose, preview, save, and export multi-source professional reports and KPI dashboards.

## 2. Target Users
- Executives, project managers, and team leads tracking project progress, workspace operations, and AI usage.
- Analysts and researchers combining dataset charts, document summaries, and research findings into polished PDF, Excel, or CSV deliverables.

## 3. Main Features
- **Unified Dashboards:** Workspace and project KPI cards, activity summaries, document counts/status, dataset metrics, agent execution metrics (success rate, latency, tokens), and workflow execution metrics.
- **Cross-Module Reporting:** Build reports drawing sections from `Praxia Data` (charts & stat tables), `Praxia Research` (findings & citations), `Praxia Docs` (summaries & extracted values), and custom narrative blocks.
- **Templates:** Save and reuse report layouts (`report_templates`).
- **Interactive Visualizations:** Charts, summary tables, trend comparisons, and KPI blocks rendered cleanly on web views.
- **Exports:** Generate downloadable **PDF**, **Excel (`.xlsx`)**, and **CSV** files stored safely in Supabase Storage.

## 4. Functional Requirements
1. Compute workspace/project dashboard aggregations accurately from SQL queries over tenant-scoped module tables and `usage_records`.
2. Allow composing reports referencing multiple source modules while preserving **immutable point-in-time snapshots** in `reports.content_json` so exported files remain reproducible.
3. Render clean formatted PDFs (including embedded chart tables/metrics and citations), multi-sheet Excel workbooks (`OpenPyXL`), and sanitized CSV exports asynchronously via Celery.
4. Enforce strict tenant and project RBAC on every aggregated metric and exported download.

## 5. User Workflows
1. **Monitor Dashboard:** User opens Dashboard / Praxia Insights → views project KPIs, recent document/dataset/agent/workflow activity, and AI token consumption trends filtered by date range or project.
2. **Compose Custom Report:** User clicks *New Report* → picks a template or blank canvas → attaches a Praxia Data chart, a Praxia Research summary, and key Praxia Docs takeaways → adds executive commentary → saves report.
3. **Export Deliverable:** User selects `Export PDF` or `Export Excel` → Celery renders export artifact to private Supabase Storage → WebSocket alerts user when download is ready via signed URL.

## 6. Required Database Entities
- **Primary:** `reports`, `report_templates`
- **Read-Only Aggregations From:** `projects`, `documents`, `datasets`, `research_sessions`, `agents`, `agent_runs`, `workflows`, `workflow_runs`, `activity_logs`, `usage_records`

## 7. Backend Responsibilities (`apps/backend/app/modules/reports/` & `processing/reports/`)
- Dashboard KPI aggregation service querying module read interfaces cleanly (no duplicate metric logic).
- Cross-module report assembly engine validating source permissions at snapshot creation time.
- Asynchronous export renderers (`app/processing/reports/`) producing PDF, `.xlsx` (`OpenPyXL`), and `.csv` outputs.
- Storage lifecycle management and signed download URL generation.

## 8. Frontend Responsibilities (`apps/frontend/src/features/dashboard/` & `features/insights/`)
- Executive Dashboard view (`General -> Dashboard`) and deep Insights Analytics workspace (`Praxia Insights`).
- Interactive KPI cards, Recharts trend charts, and sortable summary tables.
- Structured Report Builder allowing reordering/configuring cross-module sections, live previewing, saving templates, and triggering PDF/XLSX/CSV exports.

## 9. AI Integrations
- Optional AI executive-summary drafting helper (`reasoning` profile) that summarizes **only the assembled deterministic report data**—never inventing metrics or overriding numerical tables.

## 10. External Dependencies
- **Recharts** (frontend interactive charts)
- **OpenPyXL & Pandas** (multi-sheet `.xlsx` & `.csv` export generation)
- **PDF Generation Library** (e.g., WeasyPrint or ReportLab in `app/processing/reports/` — selected cleanly in Phase 6/9)
- **Supabase Storage + Celery + Redis**

## 11. Security Requirements
- Users composing or viewing a report can only embed or read source artifacts from projects they have permission to access.
- Escape spreadsheet formula prefixes (`=`, `+`, `-`, `@`) in CSV/XLSX exports to prevent CSV formula injection.
- Serve exported PDF/XLSX files exclusively via short-lived signed URLs after RBAC checks.

## 12. Dependencies on Other Modules
- **Praxia Workspace:** Auth, RBAC, projects, activity logs, usage records.
- **Consumes Read Interfaces From:** Praxia Docs, Praxia Data, Praxia Research, Praxia Agents, and Praxia Flow.
- **Triggered By:** Praxia Flow (`generate_report` action node).

## 13. Future Enhancements
- Scheduled automated report generation & email delivery (integrating APScheduler / Praxia Flow).
- Time-limited password/token-protected shareable external report links.
- Organization-level cross-project executive benchmarking and budget alert thresholds.

---

## 14. Current Implementation & UX Redesign Status (Phase 3 + 3B)
- **Backend (`apps/backend/app/modules/reports/`, `processing/reports/exporter.py`):** Persists `dashboards`, `dashboard_widgets`, `reports`, and `report_sections`; generates deterministic PDF, CSV, and XLSX exports with CSV formula-injection neutralization.
- **Frontend Guided UX (`apps/frontend/src/features/insights/`):** Unified under **Outputs → Reports & Dashboards** in navigation; introduces `GuidedReportDialog` for template + project + cross-module source selection alongside dashboard widget management and `ConfirmationDialog` protection on destructive actions.
