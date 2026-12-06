# Module 1: Praxia Docs — Document Intelligence

> **Implementation Status:** Phase 1 Specification Only (Planned for **Phase 4**).

---

## 1. Module Purpose
Praxia Docs is a comprehensive document management and intelligence system enabling users to upload, organize, process, search, compare, and interrogate unstructured files with verifiable source and page-level citations.

## 2. Target Users
- Consultants, legal/compliance reviewers, and analysts reviewing contracts, policies, and reports.
- Academic researchers and students studying dense papers, textbooks, and reading packets.
- Operations teams archiving and extracting structured fields from invoices, forms, and scanned PDFs.

## 3. Main Features
- **Document Management:** Multi-format uploads (PDF, DOCX, TXT, CSV, XLSX, images), nested folders, tags, categories, rename/move/archive/soft-delete, upload history, and multi-document project organization.
- **Document Processing:** Text extraction, table extraction, OCR for scanned PDFs/images, page-reference preservation, document type detection, and auto-summarization.
- **Document Intelligence:** Single-document chat, multi-document Q&A, key-point extraction, multi-document comparison (differences & similarities), structured entity/date/value extraction, and page-referenced answers.
- **Knowledge Retrieval:** Hybrid semantic (`pgvector`) + lexical (`tsvector`) RAG with context-aware responses and verified inline citations.

## 4. Functional Requirements
1. Accept validated uploads up to configured size limits and persist metadata (`queued` -> `processing` -> `ready` / `failed`).
2. Maintain folder hierarchy (`document_folders`) and tag/category filters per project.
3. Automatically invoke OCR when digital PDF text density is insufficient or when image files are uploaded.
4. Preserve exact `page_number` and section metadata across chunks so every RAG answer links back to exact source pages.
5. Support comparing 2+ documents side by side with structured difference tables.
6. Provide short-lived signed downloads and in-app document previews.

## 5. User Workflows
1. **Upload & Ingest:** User drops PDF/DOCX/images into a project folder → backend validates & stores file → Celery extracts text/tables/OCR, chunks, embeds into `pgvector`, generates summary, and emits WebSocket `ready` alert.
2. **Document Q&A:** User opens document or selects multiple documents → asks question → hybrid retrieval pulls top chunks → AI generates cited answer referencing exact document titles and page numbers.
3. **Compare Documents:** User selects 2+ contracts/reports → clicks Compare → backend summarizes & aligns key sections → returns structured comparison table.

## 6. Required Database Entities
- **Primary:** `documents`, `document_chunks`, `embeddings`, `document_folders`
- **Shared:** `organizations`, `projects`, `conversations`, `messages`, `activity_logs`, `notifications`, `usage_records`

## 7. Backend Responsibilities (`apps/backend/app/modules/documents/` & `processing/documents/`)
- Multipart upload validation (MIME magic bytes, extension allowlist, size limit, SHA-256).
- Supabase Storage streaming upload and short-lived signed download URL issuance.
- Celery ingestion orchestration (`PyMuPDF`, `python-docx`, `OpenPyXL`, `Tesseract OCR`, `Unstructured`).
- Chunk persistence, embedding batch generation, hybrid retrieval, and RAG citation verification.
- Exposing read-only document search/summary interfaces to `Praxia Agents`, `Praxia Flow`, and `Praxia Insights`.

## 8. Frontend Responsibilities (`apps/frontend/src/features/docs/`)
- Project document explorer with folder tree, tag filters, status badges, and search bar.
- Drag-and-drop upload queue with live WebSocket ingestion progress.
- Split-pane document inspector + citation-linked Q&A chat panel (clicking a citation highlights/jumps to the referenced page).
- Multi-document comparison view and structured metadata/entity drawer.

## 9. AI Integrations
- **Embeddings:** Vector generation via `app/ai/embeddings/` (`text-embedding-3-small` or Sentence Transformers profile).
- **Extraction & Summarization:** Structured entity extraction and auto-summary via `structured_extraction` model profile.
- **RAG & Comparison:** Grounded synthesis with strict prompt-injection delimiters and citation verification.

## 10. External Dependencies
- **Supabase Storage** (private file persistence)
- **PostgreSQL + pgvector** (chunks & HNSW embeddings)
- **PyMuPDF, python-docx, OpenPyXL, Tesseract OCR, Unstructured**
- **Celery + Redis** (async ingestion pipeline)

## 11. Security Requirements
- Strict organization & project isolation (`organization_id`, `project_members` checks, RLS).
- Zero public storage buckets; signed URLs valid briefly after RBAC check.
- Treat all extracted document text as untrusted input against prompt injection.
- Decompression bomb / malformed file protections and upload rate limiting.

## 12. Dependencies on Other Modules
- **Praxia Workspace:** Auth, RBAC, projects, activity logs, notifications.
- **Consumed by:** Praxia Agents (RAG knowledge tools), Praxia Flow (`process_document` action & `document_uploaded` trigger), Praxia Insights (document counts & report section sources).

## 13. Future Enhancements
- Visual bounding-box PDF highlight overlays synced with citations.
- Bulk ZIP ingestion and cloud drive connectors (Google Drive / SharePoint).
- Custom workspace extraction schemas (e.g., automated invoice/contract field templates).

---

## 14. Current Implementation & UX Redesign Status (Phase 3 + 3B)
- **Backend (`apps/backend/app/modules/documents/`, `processing/documents/extractor.py`):** Persists `document_folders`, `documents`, `document_versions`, `document_chunks`, and `document_embeddings`; extracts text/chunks with SHA-256 checksums and local/Supabase storage; AI summaries fail cleanly with `503` if `GROQ_API_KEY` is unconfigured.
- **Frontend Guided UX (`apps/frontend/src/features/docs/`):** `DocsPage` uses standardized `FilterToolbar`, `DataTable`/`ResourceCard`, and `StatusBadge`; `DocumentUploadDialog` pre-links `activeProjectId`; `DocumentDetailPage` presents a 5-tab document workspace (`Summary`, `Preview`, `Ask Questions`, `Extracted Info`, `Activity`), plain-language `ProcessingNotice`, next-step actions (`Summarize`, `Compare`, `Download`, `Generate report`, and Ask Questions), and `ConfirmationDialog` deletion guards.
