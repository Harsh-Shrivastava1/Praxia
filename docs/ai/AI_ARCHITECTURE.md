# Praxia — AI Architecture

**Current Implementation:** Unified provider & orchestration layer inside `apps/backend/app/ai/` supporting Groq without fabricating responses when credentials are absent.

---

## 1. AI Layer Structure (`apps/backend/app/ai/`)

- **Providers (`app/ai/providers/`):**
  - `base.py` — provider contract interface separating model transport from business logic
  - `groq_provider.py` — Groq adapter reading `GROQ_API_KEY` from backend settings
  - `registry.py` — provider registration and runtime configuration status lookup
- **Service & API (`app/ai/service.py`, `app/ai/router.py`):** Central AI status and inference entry points consumed by AI Assistant, Docs summarization, Data explanation, Research synthesis, and Agents.
- **Orchestration (`app/ai/orchestration/`):** `agent_graph.py` and `tool_registry.py` coordinate multi-step tool invocations and workspace resource scoping.
- **Supporting Packages:** `embeddings/`, `guardrails/`, `models/`, `prompts/`, `retrieval/`, `usage/`.

---

## 2. Honest Unconfigured-Provider Behavior

- Praxia **never substitutes fake AI responses or simulated completions** when `GROQ_API_KEY` (or a configured provider) is missing.
- The backend returns explicit `503` provider-unavailable errors and exposes provider configuration state via `app/ai/router.py`, which the frontend (`AssistantPage`, `AssistantDrawer`, `DatasetDetailPage`, `DocumentDetailPage`, `ResearchDetailPage`, `AgentDetailPage`) displays transparently to users.

---

## 3. Metering & Deterministic Boundaries

- AI calls and token counts are tracked in `usage_records` and `agent_runs` / `messages` (`input_tokens`, `output_tokens`, `total_tokens`, `token_count`, `estimated_cost_usd`).
- **Deterministic Data Integrity:** In **Praxia Data**, numerical aggregations and chart statistics are computed server-side by `app/processing/datasets/profiler.py` and stored separately (`metrics_json`, `chart_spec_json`, `calculated_summary`) from optional LLM explanations (`ai_explanation`).
