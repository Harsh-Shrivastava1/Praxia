# Module 3: Praxia Research — Research & Knowledge Discovery

> **Implementation Status:** Phase 1 Specification Only (Planned for **Phase 6**).

---

## 1. Module Purpose
Praxia Research is a structured investigation workspace designed to help users plan research topics, gather reliable external sources, extract and compare findings, surface conflicts and knowledge gaps, verify claims against sources, and compile exportable, citation-backed research reports.

## 2. Target Users
- Strategy analysts, market researchers, and policy teams conducting due diligence or landscape reviews.
- Academic researchers and students compiling structured literature overviews.
- Consultants creating cited client briefings.

## 3. Main Features
- **Research Creation:** Dedicated research workspace per project, topic & objective definition, AI-assisted research plan generation, and complex-topic decomposition into subtopics.
- **Research Engine:** Web search integration, source collection and scraping/extraction, individual source summarization, cross-source comparison, conflicting-information detection, and source credibility indicators.
- **Research Intelligence:** Follow-up Q&A grounded in retrieved sources, key-finding synthesis, multi-perspective comparisons, knowledge-gap detection, separation of verified claims vs. uncertain claims, and strict URL/citation preservation.
- **Research Reports:** Structured executive summaries, detailed subtopic findings, complete reference/bibliography lists, and export to PDF and DOCX.
- **Research History:** Persistent saved research sessions organized by project with full source provenance.

## 4. Functional Requirements
1. **Strict Grounding Rule:** Never fabricate citations, URLs, statistics, or source passages. Every cited claim must link to a persisted `research_sources` record retrieved during the session.
2. Distinguish clearly between *Verified / Multi-Source Supported*, *Single-Source Claim*, and *Conflicting / Unverified*.
3. Persist structured plans, subtopics, retrieved sources, and synthesized findings for resumable research sessions.
4. Export formatted research deliverables (PDF and DOCX) containing intact citation links and reference sections.

## 5. User Workflows
1. **Plan:** User enters research question and objectives → AI generates a structured multi-subtopic research plan for user review/editing.
2. **Investigate:** User triggers research run → Celery background worker executes search queries per subtopic, fetches clean page content, summarizes each source, evaluates domain/recency credibility cues, and persists `research_sources`.
3. **Synthesize & Verify:** Synthesis step aligns findings across sources, flags contradictions and unanswered gaps, and drafts structured sections with inline citations.
4. **Follow-up & Export:** User explores follow-up questions against saved sources or exports PDF/DOCX report.

## 6. Required Database Entities
- **Primary:** `research_sessions`, `research_sources`, `reports` (for saved/exported research outputs)
- **Shared:** `organizations`, `projects`, `conversations`, `messages`, `activity_logs`, `notifications`, `usage_records`

## 7. Backend Responsibilities (`apps/backend/app/modules/research/` & `processing/research/`)
- Research session CRUD, plan generation, and background execution orchestration.
- Web search adapter integration (`app/integrations/`) and safe HTTP content fetching/HTML-to-text normalization.
- Source deduplication, credibility metadata extraction, conflict analysis, and citation validation (verifying every output URL exists in `research_sources`).
- PDF and DOCX research report rendering (`python-docx`, PDF exporter).

## 8. Frontend Responsibilities (`apps/frontend/src/features/research/`)
- Research workspace list and creation wizard (topic, objectives, depth).
- Interactive subtopic research plan editor before execution.
- Multi-pane research workspace: Subtopic Outline, Source Library (with credibility badges & conflict flags), Synthesis Canvas (with clickable citations), and Follow-Up Q&A drawer.
- One-click PDF/DOCX export controls.

## 9. AI Integrations
- **Planning & Decomposition:** `reasoning` / `structured_extraction` model generates subtopic DAG/outline.
- **Source Summarization & Synthesis:** `reasoning` profile summarizes fetched sources and compares claims while flagging conflicts and gaps.
- **Citation Verification:** Deterministic + schema post-check confirming cited URLs match collected `research_sources`.

## 10. External Dependencies
- **Web Search Provider API** (e.g., Tavily / Brave / Serper / Bing — adapter abstracted under `app/integrations/` — **Open Decision #3** in `PROJECT_STATUS.md`)
- **Celery + Redis** (multi-step web search and synthesis runs)
- **python-docx** and PDF rendering library (`app/processing/reports/`)

## 11. Security Requirements
- **SSRF Protection on Web Fetching:** Validate outbound fetch URLs strictly against private/loopback/metadata IP ranges (`127.0.0.0/8`, `169.254.169.254`, `10.0.0.0/8`, etc.), allow HTTP/HTTPS only, enforce tight response size & timeout caps.
- **Prompt Injection Defense:** External scraped web pages are strictly untrusted; isolate fetched text in prompt delimiters so malicious web pages cannot hijack agent/research instructions.
- Tenant isolation for all saved research sessions and exported reports.

## 12. Dependencies on Other Modules
- **Praxia Workspace:** Auth, RBAC, projects, activity logs, usage metering.
- **Praxia Docs (Optional Synergy):** Combine internal project documents alongside external web sources in unified synthesis.
- **Praxia Insights:** Pull research findings and reference lists into cross-module executive reports.
- **Praxia Agents:** Agents with `Research` category invoke scoped research capabilities.

## 13. Future Enhancements
- Academic database connectors (arXiv, PubMed, CrossRef, OpenAlex) alongside general web search.
- Scheduled topic monitoring ("alert me when new sources contradict or update this research brief").
- Shared citation library across an organization workspace.

---

## 14. Current Implementation & UX Redesign Status (Phase 3 + 3B)
- **Backend (`apps/backend/app/modules/research/`):** Persists `research_projects`, `research_questions`, `research_sources`, `research_findings`, and `research_notes` with project linking and source verification metadata.
- **Frontend Guided UX (`apps/frontend/src/features/research/`):** `CreateResearchDialog` launches project-scoped research; `ResearchDetailPage` guides users step-by-step through a 5-stage `Stepper` (`1. Scope → 2. Questions → 3. Sources → 4. Findings → 5. Synthesis Report`) and honest configuration notices when AI synthesis is unconfigured.
