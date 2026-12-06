# Praxia — Agent Architecture

**Implementation:** `apps/backend/app/modules/agents/` + `apps/backend/app/ai/orchestration/` (`agent_graph.py`, `tool_registry.py`)  
**UX Redesign Entry Point:** `apps/frontend/src/features/agents/{AgentsPage.tsx, AgentDetailPage.tsx, AgentWizardDialog.tsx}`

---

## 1. Versioned Agent Data Model (6 Tables)

- `agents`: Workspace and optional `project_id` association, category, role title, lifecycle status, active version pointer (`active_version_id`), and execution/success counters.
- `agent_versions`: Immutable configuration snapshots storing `objectives`, `system_instructions`, `response_behavior`, `provider`, `model_identifier`, `temperature`, `max_tokens`, `max_steps`, `knowledge_sources_json`, `workspace_access`, and `requires_approval`.
- `agent_tools`: Per-version tool bindings (`tool_name`, `is_enabled`, `requires_approval`, `permissions_json`).
- `agent_runs`, `agent_run_steps`, `agent_evaluations`: Execution ledger capturing token usage, latency (`duration_ms`), step-by-step tool trace (`step_index`, `step_type`, `tool_name`, `input_summary`, `output_summary`), approval gating, and human evaluation scores.

---

## 2. Two-Level UX Simplicity + Governance

- **Guided Creation (`AgentWizardDialog`):** Users configure identity, purpose, instructions, scoped workspace knowledge/tools, and human approval preferences in plain language before accessing model parameters (`provider`, `model_identifier`, `temperature`, `max_tokens`, `max_steps`) inside a collapsible **Advanced model settings** section.
- **Scoped Tool Execution & Approval Gates:** `tool_registry.py` and `agent_tools` enforce workspace/project boundaries and pause/gate actions flagged with `requires_approval`, surfacing pending approvals directly inside `MyWorkPage` (`/my-work`) and `AgentDetailPage`.
