# AI Infrastructure Abstraction (`app/ai/`)

Provider-independent AI gateway used by all Praxia modules:

- `providers/`: LiteLLM gateway and vendor-specific adapters (Groq, OpenAI, Gemini, Anthropic, Hugging Face).
- `models/`: Model capability registry, routing profiles, fallback chains, and cost tables.
- `prompts/`: Versioned system/task prompt templates and rendering utilities.
- `embeddings/`: Embedding generation abstraction (API models + Sentence Transformers).
- `retrieval/`: Hybrid pgvector + full-text search, tenant filtering, and reranking.
- `orchestration/`: LangGraph execution engine, state schemas, tool permission wrappers, and approval checkpoints.

> **Phase 1 Status:** Empty subdirectories prepared for Phase 4–7 implementation. See `docs/ai/` for specifications.
