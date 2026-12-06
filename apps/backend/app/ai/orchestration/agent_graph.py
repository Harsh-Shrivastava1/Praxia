"""Bounded LangGraph StateGraph orchestration for Praxia Agents."""

from __future__ import annotations

import operator
import uuid
from typing import Annotated, Any, TypedDict, cast

from langgraph.graph import END, START, StateGraph
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.guardrails import SYSTEM_INJECTION_GUARD, wrap_untrusted_text
from app.ai.orchestration.tool_registry import AgentToolRegistry
from app.ai.providers.base import AIChatMessage
from app.ai.service import AIService
from app.core.security.dependencies import WorkspaceContext


class AgentGraphState(TypedDict):
    task: str
    selected_tools: list[str]
    steps_log: Annotated[list[dict[str, Any]], operator.add]
    tool_outputs: Annotated[list[dict[str, Any]], operator.add]
    waiting_approval: bool
    final_output: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    provider: str
    model: str


async def execute_langgraph_agent(
    *,
    db: AsyncSession,
    ctx: WorkspaceContext,
    agent_name: str,
    system_instructions: str,
    objectives: str,
    response_behavior: str,
    provider: str | None,
    model: str | None,
    temperature: float,
    max_tokens: int,
    max_steps: int,
    allowed_tools: list[str],
    attached_doc_ids: list[uuid.UUID],
    attached_dataset_ids: list[uuid.UUID],
    project_id: uuid.UUID | None,
    task: str,
    requires_approval: bool,
    approved: bool,
    run_id: uuid.UUID,
) -> AgentGraphState:
    """Compile and execute a bounded LangGraph StateGraph with tool & approval guardrails."""
    registry = AgentToolRegistry(
        db=db,
        ctx=ctx,
        allowed_tools=set(allowed_tools),
        attached_doc_ids=attached_doc_ids,
        attached_dataset_ids=attached_dataset_ids,
        project_id=project_id,
    )
    ai = AIService(db)
    bounded_tools = [t for t in allowed_tools if t][: max(1, min(max_steps, 5))]

    async def plan_node(state: AgentGraphState) -> dict[str, Any]:
        return {
            "selected_tools": bounded_tools,
            "steps_log": [
                {
                    "step_type": "reasoning",
                    "tool_name": "planner",
                    "input_summary": state["task"][:200],
                    "output_summary": f"Planned {len(bounded_tools)} bounded tool step(s).",
                    "status": "succeeded",
                    "duration_ms": 1,
                }
            ],
        }

    async def tool_node(state: AgentGraphState) -> dict[str, Any]:
        if requires_approval and not approved and state["selected_tools"]:
            return {
                "waiting_approval": True,
                "steps_log": [
                    {
                        "step_type": "approval",
                        "tool_name": state["selected_tools"][0],
                        "input_summary": state["task"][:200],
                        "output_summary": "Paused awaiting human approval before executing tools.",
                        "status": "waiting_approval",
                        "duration_ms": 0,
                    }
                ],
                "final_output": "Execution paused: waiting for user approval.",
            }

        step_entries: list[dict[str, Any]] = []
        outputs: list[dict[str, Any]] = []
        for tool_name in state["selected_tools"]:
            res = await registry.execute(tool_name, state["task"])
            step_entries.append(
                {
                    "step_type": "tool_call",
                    "tool_name": res.tool_name,
                    "input_summary": res.input_summary,
                    "output_summary": res.output_summary,
                    "status": res.status,
                    "duration_ms": res.duration_ms,
                }
            )
            outputs.append({"tool": res.tool_name, "summary": res.output_summary, "data": res.data})

        return {
            "waiting_approval": False,
            "steps_log": step_entries,
            "tool_outputs": outputs,
        }

    def route_after_tools(state: AgentGraphState) -> str:
        return END if state.get("waiting_approval") else "synthesize"

    async def synthesize_node(state: AgentGraphState) -> dict[str, Any]:
        context_text = "\n\n".join(
            f"[{o['tool']}] {o['summary']}\n"
            + wrap_untrusted_text(str(o["tool"]), str(o["data"]), max_chars=4000)
            for o in state.get("tool_outputs", [])
        )
        messages = [
            AIChatMessage(
                role="system",
                content=(
                    f"{SYSTEM_INJECTION_GUARD}\n"
                    f"Agent: {agent_name}\n"
                    f"Objectives: {objectives}\n"
                    f"Instructions: {system_instructions}\n"
                    f"Response Behavior: {response_behavior}"
                ),
            ),
            AIChatMessage(
                role="user",
                content=(
                    f"Task: {state['task']}\n\n"
                    "Controlled Tool Observations:\n"
                    f"{context_text or 'No external tools executed.'}"
                ),
            ),
        ]
        ai_resp = await ai.complete(
            messages=messages,
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            project_id=project_id,
            module="agents",
            request_type="agent_execution",
            provider=provider,
            model=model or None,
            temperature=temperature,
            max_tokens=max_tokens,
            reference_id=run_id,
        )
        return {
            "final_output": ai_resp.content,
            "input_tokens": ai_resp.usage.input_tokens or 0,
            "output_tokens": ai_resp.usage.output_tokens or 0,
            "total_tokens": ai_resp.usage.total_tokens or 0,
            "provider": ai_resp.provider,
            "model": ai_resp.model,
            "steps_log": [
                {
                    "step_type": "final",
                    "tool_name": f"llm:{ai_resp.provider}",
                    "input_summary": state["task"][:200],
                    "output_summary": ai_resp.content[:240],
                    "status": "succeeded",
                    "duration_ms": ai_resp.duration_ms,
                }
            ],
        }

    graph_builder = StateGraph(cast("Any", AgentGraphState))
    graph_builder.add_node("plan", plan_node)
    graph_builder.add_node("tools", tool_node)
    graph_builder.add_node("synthesize", synthesize_node)

    graph_builder.add_edge(START, "plan")
    graph_builder.add_edge("plan", "tools")
    graph_builder.add_conditional_edges(
        "tools", route_after_tools, {"synthesize": "synthesize", END: END}
    )
    graph_builder.add_edge("synthesize", END)

    compiled = graph_builder.compile()
    initial_state: AgentGraphState = {
        "task": task,
        "selected_tools": [],
        "steps_log": [],
        "tool_outputs": [],
        "waiting_approval": False,
        "final_output": "",
        "input_tokens": 0,
        "output_tokens": 0,
        "total_tokens": 0,
        "provider": provider or "groq",
        "model": model or "",
    }
    final_state = await compiled.ainvoke(initial_state)
    return dict(final_state)  # type: ignore[return-value]
