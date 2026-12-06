# Praxia — RAG Architecture

**Implementation:** `apps/backend/app/processing/documents/extractor.py`, `apps/backend/app/modules/documents/`, `apps/backend/app/ai/{embeddings,retrieval}/`, and PostgreSQL `pgvector` schema (`document_chunks`, `document_embeddings`).

---

## 1. Ingestion & Chunking Pipeline

1. Uploaded documents are stored with SHA-256 checksums (`documents`, `document_versions`) via `app/integrations/storage/` (`local_storage.py` locally or `supabase_storage.py`).
2. `extractor.py` extracts document structure, page counts (`page_count`, `ocr_applied`), and ordered text chunks persisted to `document_chunks` (`chunk_index`, `page_number`, `section_heading`, `content`, `token_count`, `metadata_json`).
3. Vector embeddings map chunk IDs to project-scoped rows in `document_embeddings` (`organization_id`, `project_id`, `document_id`, `chunk_id`, `embedding_model`, `dimensions`, `embedding`).

---

## 2. Tenant Isolation & Retrieval Boundaries

- Every chunk and embedding row carries `organization_id` (and `project_id` on `document_embeddings`) so workspace and project scoping applies before generation or citation formatting.
- Full `pgvector` HNSW similarity queries activate when connected to PostgreSQL 16 + `pgvector` (`docker-compose --profile local-db` or managed Supabase).
- Grounded citations are attached cleanly to `messages` (`citations_json`) and surfaced in Praxia Docs (`DocumentDetailPage`) and the persistent `Ask AI` drawer (`AssistantDrawer`).
