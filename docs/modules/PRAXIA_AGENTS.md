# Module 4: Praxia Agents — AI Agent Management

> **Implementation Status:** Phase 1 Specification Only (Planned for **Phase 7**).

---

## 1. Module Purpose
Praxia Agents is a centralized governance and execution environment where teams create, configure, version, run, monitor, and evaluate specialized AI agents built on controlled LangGraph orchestration—delivering deterministic boundaries, scoped tool access, and auditability beyond basic chatbots.

## 2. Target Users
- Team leads, ops specialists, and analysts building repeatable domain assistants (document reviewers, data explainers, report drafters, support triage agents).
- Workspace admins governing which AI models, tools, and knowledge sources teams may invoke.

## 3. Main Features
- **Agent Creation & Configuration:** Name, description, system instructions, model selection, temperature/parameter controls, attached knowledge sources (documents/projects/datasets), tool assignments, and permission boundaries.
- **Agent Categories:** `Research`, `Document Analysis`, `Data Analysis`, `Report Generation`, `Customer Support`, `Workflow`, and `Custom`.
- **Agent Management:** List/filter agents, edit configs, enable/disable toggle, duplicate, soft-delete, immutable version history (`agent_versions`), and activity views.
- **Agent Execution:** Run agents on tasks, live status streaming, full execution history, tool-call trace inspection, error tracking, persisted outputs, execution duration, and token consumption.
- **Agent Evaluation:** Response ratings/feedback, execution success rate tracking, reliability metrics, and version/configuration comparison.

## 4. Functional Requirements
1. Every configuration change affecting instructions, model, parameters, tools, or attached knowledge publishes a new immutable `agent_versions` snapshot.
2. Execute agents via **LangGraph** state graphs inside `app/ai/orchestration/` with bounded steps, token limits, and timeout guards.
3. Enforce human-in-the-loop approval checkpoints (`waiting_approval`) for sensitive mutating/external tools.
4. Persist complete execution trace (`tool_calls_json`, inputs, outputs, tokens, duration, status) in `agent_runs`.
5. Support user evaluation scores (`1–5`) and feedback notes per run, aggregated per agent version.

## 5. User Workflows
1. **Build & Version:** User selects category template → writes instructions → picks approved model profile → attaches specific project docs/datasets → selects allowed tools → saves `v1` (`agent_versions`).
2. **Execute & Observe:** User (or Praxia Flow) submits task payload → Celery/LangGraph runs bounded state machine → UI streams tool calls via WebSocket → if approval tool is reached, run pauses until user approves/rejects → completed output + citations + usage saved.
3. **Evaluate & Iterate:** User rates run quality, compares `v1` vs `v2` success rates/latency/token cost, and activates the best-performing version.

## 6. Required Database Entities
- **Primary:** `agents`, `agent_versions`, `agent_runs`
- **Shared:** `organizations`, `projects`, `documents`, `datasets`, `workflow_runs`, `activity_logs`, `notifications`, `usage_records`

## 7. Backend Responsibilities (`apps/backend/app/modules/agents/` & `ai/orchestration/`)
- Agent CRUD, duplication, enable/disable, and immutable version manager.
- LangGraph state-graph builder, checkpoint persistence, step/token budget enforcement, and interrupt/resume handler for approvals.
- Scoped `ToolExecutionContext` factory bridging authorized module tools (`documents` search, `analytics` deterministic stats, `research` search, `reports` draft).
- Evaluation aggregation service and metering integration into `usage_records`.

## 8. Frontend Responsibilities (`apps/frontend/src/features/agents/`)
- Agent catalog with category filters, status toggles, and version badges.
- Multi-tab Agent Studio / Configuration editor (Instructions, Model & Parameters, Knowledge Sources, Tools & Guardrails, Versions).
- Interactive Agent Runner & Live Run Inspector showing timeline of reasoning steps, tool inputs/outputs, approval action buttons, token usage, latency, and evaluation form.

## 9. AI Integrations
- **Orchestrator:** LangGraph (`app/ai/orchestration/`) managing stateful cycles and interrupts.
- **Model Gateway:** Runs via `app/ai/providers/` respecting each agent's configured `model_profile` and fallback policy.
- **Memory/Retrieval:** Scoped RAG lookup tool querying only the agent's attached knowledge IDs.

## 10. External Dependencies
- **LangGraph & LangChain Core**
- **LiteLLM & configured AI providers**
- **Celery + Redis** (async long-running execution and WebSocket Pub/Sub streaming)

## 11. Security Requirements
- **Least-Privilege Tool Access:** An agent can never access documents, datasets, or actions that the *invoking user* does not have RBAC permission to access.
- **No Uncontrolled Autonomy:** Hard upper limits on iterations, tokens, and external HTTP destinations.
- **Prompt Injection Mitigation:** Tool outputs from untrusted documents/web sources are wrapped cleanly so injected text cannot override system instructions or unlock unauthorized tools.

## 12. Dependencies on Other Modules
- **Praxia Workspace:** Auth, RBAC, projects, activity logs, notifications, usage metering.
- **Praxia Docs / Data / Research:** Consumed as scoped tools and attached knowledge sources.
- **Praxia Flow:** `run_agent` workflow node executes published `agents`.
- **Praxia Insights:** Displays agent execution counts, success rates, latency, and token metrics.

## 13. Future Enhancements
- Automated golden-set LLM-as-judge evaluation suites across agent versions.
- Multi-agent supervisor/handoff graphs inside strict workspace boundaries.
- Agent-to-endpoint API deployment keys (workspace-scoped).

---

## 14. Current Implementation & UX Redesign Status (Phase 3 + 3B)
- **Backend (`apps/backend/app/modules/agents/`, `app/ai/orchestration/`):** Persists `agents`, `agent_versions`, `agent_tools`, `agent_runs`, `agent_run_steps`, and `agent_evaluations`; enforces tool scoping and approval gates.
- **Frontend Guided UX (`apps/frontend/src/features/agents/`):** `AgentWizardDialog` simplifies creation into 5 plain-language steps (Identity, Instructions, Knowledge & Tools, Guardrails, Review) while grouping provider/model/temperature controls under a collapsible **Advanced model settings** section; `AgentDetailPage` provides test execution, step traces, approval actions (also surfaced in `MyWorkPage`), and `ConfirmationDialog` delete safety.
