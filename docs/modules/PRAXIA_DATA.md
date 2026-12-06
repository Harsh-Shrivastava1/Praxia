# Module 2: Praxia Data — Data Analytics & Intelligence

> **Implementation Status:** Phase 1 Specification Only (Planned for **Phase 5**).

---

## 1. Module Purpose
Praxia Data is a reproducible data analytics environment enabling users to upload tabular datasets, clean and profile data, run statistical and machine-learning computations, build interactive visualizations, and ask natural-language analytical questions backed by deterministic computation.

## 2. Target Users
- Business, financial, and operations analysts exploring CSV and Excel exports.
- Researchers and students conducting statistical profiling, correlation testing, and modeling.
- Managers seeking plain-English explanations of dataset trends and anomalies without writing code.

## 3. Main Features
- **Dataset Management:** Upload CSV and Excel (`.xlsx`) workbooks, manage multiple datasets per project, maintain schema metadata, and preview paginated data.
- **Data Processing:** Column type inference, missing value and duplicate detection, deterministic data cleaning, descriptive statistics (mean, median, totals, quartiles, distributions), outlier detection, correlation matrices, and validation checks.
- **Data Visualization:** Bar, line, pie, scatter, histogram, area, correlation heatmaps, and custom chart configurations.
- **Natural Language Analytics:** Plain-English questions converted into reproducible analytical plans, trend explanations, column comparisons, and anomaly narratives.
- **Advanced Analytics:** Trend analysis, basic forecasting, linear/logistic regression, classification, clustering, and predictive summaries.

## 4. Functional Requirements
1. **Strict Deterministic Rule:** **Never use an LLM to compute numbers.** Every aggregation, percentage, correlation, regression, or forecast MUST be executed by Python analytical libraries (`Pandas`, `NumPy`, `DuckDB`, `Scikit-learn`).
2. Persist dataset schema (`schema_json`) and summary profiles (`summary_stats_json`) upon upload.
3. Produce reproducible analytical traces (exact parameters/SQL/operations executed) alongside every chart or insight.
4. Support exporting cleaned datasets and chart datasets safely.

## 5. User Workflows
1. **Upload & Profile:** User uploads CSV/XLSX → backend stores file in private Supabase Storage → Celery worker profiles columns, nulls, duplicates, and descriptive stats via Pandas/DuckDB → dataset becomes `ready`.
2. **Explore & Clean:** User previews table, inspects null/outlier alerts, and applies deterministic cleaning rules (saved cleanly as derived version or transform spec).
3. **Natural Language Question:** User asks *"Which product category showed the steepest margin drop in Q3?"* → AI Gateway receives *schema metadata only* (or small safe sample) and generates a structured JSON query plan → backend validates plan against allowlisted operations and runs DuckDB/Pandas → AI Gateway formats narrative summary + chart spec from exact computed results.

## 6. Required Database Entities
- **Primary:** `datasets`
- **Shared:** `organizations`, `projects`, `conversations`, `messages`, `activity_logs`, `notifications`, `usage_records`

## 7. Backend Responsibilities (`apps/backend/app/modules/analytics/` & `processing/datasets/`)
- Safe CSV/XLSX validation and multi-sheet selection handling (`OpenPyXL`, `Pandas`).
- Asynchronous profiling and summary statistics generation.
- Deterministic analytical engine (`DuckDB` SQL over bounded dataset views + `Pandas`/`NumPy`/`Scikit-learn` routines).
- Chart configuration builder (`Recharts`-compatible series payloads + `Plotly` specs where needed).
- NL-to-Structured-Plan translator and result narrator via `app/ai/`.

## 8. Frontend Responsibilities (`apps/frontend/src/features/data/`)
- Dataset library and paginated spreadsheet preview grid.
- Data quality & profiling panel (column distributions, missingness bars, duplicate badges).
- Interactive Recharts chart builder and correlation heatmap viewer.
- Conversational NL analytics pane showing both the insight narrative AND the reproducible query/calculation parameters behind every number.

## 9. AI Integrations
- **Intent & Query Planning:** `structured_extraction` model profile translates user questions + column schemas into strict Pydantic-validated analytical operation schemas.
- **Result Interpretation:** `reasoning`/`fast_chat` profile explains computed numerical tables, p-values, clusters, or outlier counts without altering figures.

## 10. External Dependencies
- **Pandas, NumPy, DuckDB, Scikit-learn, Plotly, OpenPyXL**
- **Supabase Storage** (raw & cleaned dataset files)
- **Celery + Redis** (heavy profiling, ML clustering/regression/forecasting)

## 11. Security Requirements
- **Zero Host Code Execution:** Never pass LLM-generated Python code to `exec()`/`eval()`. Execute only validated, parameterized DuckDB/Pandas operations (or use an isolated micro-sandbox if dynamic scripts are added post-MVP).
- Prevent formula injection (`=`, `+`, `-`, `@` escaping) on CSV/XLSX exports.
- Enforce org/project RBAC and file size/row limits to protect worker memory.

## 12. Dependencies on Other Modules
- **Praxia Workspace:** Auth, RBAC, projects, activity logs, usage metering.
- **Consumed by:** Praxia Agents (scoped dataset analysis tools), Praxia Flow (`analyze_dataset` action), Praxia Insights (embedding charts and dataset KPIs into reports).

## 13. Future Enhancements
- Isolated sandboxed Python notebook/script runner (Firecracker/gVisor/E2B).
- Multi-dataset joins and scheduled warehouse/CSV refresh connectors.
- Automated anomaly alerting workflows connected directly to Praxia Flow.

---

## 14. Current Implementation & UX Redesign Status (Phase 3 + 3B)
- **Backend (`apps/backend/app/modules/analytics/`, `processing/datasets/profiler.py`):** Persists `datasets`, `dataset_columns`, `dataset_analyses`, and `dataset_analysis_results`; computes schema profiles, missing/invalid/unique counts, completeness percentages, and deterministic statistics (`metrics_json`, `chart_spec_json`, `calculated_summary`) separately from optional LLM `ai_explanation`.
- **Frontend Guided UX (`apps/frontend/src/features/data/`):** `DatasetUploadDialog` automatically attaches the active project; `DatasetDetailPage` clearly separates server-verified **Verified Calculations** from optional **AI Explanation & Next Questions**, supports interactive charting, and uses `ConfirmationDialog` before deleting datasets.
