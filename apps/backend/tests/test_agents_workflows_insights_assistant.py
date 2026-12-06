"""Tests for AI providers (missing/mock/failures), Agents, Workflows, Insights, and Assistant."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest
from app.ai.providers.base import AIRequest, AIResponse, AIUsage, BaseLLMProvider
from app.ai.providers.registry import provider_registry
from app.core.exceptions.errors import AIProviderError, RateLimitExceededError
from httpx import AsyncClient
from tests.conftest import register_and_login


class MockGroqProvider(BaseLLMProvider):
    provider_id = "groq"

    def __init__(self, *, mode: str = "ok") -> None:
        self.mode = mode

    def is_configured(self, *, model: str | None = None) -> tuple[bool, str | None]:
        return True, None

    async def generate(self, request: AIRequest) -> AIResponse:
        if self.mode == "rate_limit":
            raise RateLimitExceededError("Groq rate limit hit", code="AI_RATE_LIMITED")
        if self.mode == "timeout":
            raise AIProviderError("Groq request timed out", code="AI_TIMEOUT", status_code=504)
        return AIResponse(
            content=f"Mocked Groq synthesized response ({len(request.messages)} msgs).",
            provider="groq",
            model=request.model or "mock-groq-model",
            usage=AIUsage(input_tokens=120, output_tokens=45, total_tokens=165),
            duration_ms=42,
        )

    async def stream(self, request: AIRequest) -> AsyncIterator[str]:
        yield "Stream chunk 1 "
        yield "Stream chunk 2"

    async def health_check(self) -> dict[str, object]:
        return {"provider": "groq", "ready": True}


@pytest.mark.asyncio
async def test_ai_missing_key_errors_mock_execution_and_usage_tracking(
    client: AsyncClient,
) -> None:
    user = await register_and_login(
        client,
        full_name="AI Engineer",
        email="ai@example.com",
        workspace_name="AI Lab",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }

    # Create conversation succeeds even without Groq key
    conv_res = await client.post(
        "/api/v1/conversations",
        headers=headers,
        json={"title": "Quarterly Analysis", "context_modules": ["docs", "data"]},
    )
    assert conv_res.status_code == 201
    conv_id = conv_res.json()["data"]["id"]

    # Sending message WITHOUT Groq key returns 503 AI_PROVIDER_NOT_CONFIGURED
    no_key_msg = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Summarize our docs"},
    )
    assert no_key_msg.status_code == 503
    assert no_key_msg.json()["error"]["code"] == "AI_PROVIDER_NOT_CONFIGURED"

    # Register mock provider simulating RateLimit and Timeout
    provider_registry.register("groq", MockGroqProvider(mode="rate_limit"))
    rl_res = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Retry message"},
    )
    assert rl_res.status_code == 429

    provider_registry.register("groq", MockGroqProvider(mode="timeout"))
    to_res = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Retry message"},
    )
    assert to_res.status_code == 504

    # Mock provider succeeds and logs real token usage
    provider_registry.register("groq", MockGroqProvider(mode="ok"))
    ok_msg = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Synthesize status"},
    )
    assert ok_msg.status_code == 200
    assert (
        "Mocked Groq synthesized response" in ok_msg.json()["data"]["assistant_message"]["content"]
    )

    usage = await client.get("/api/v1/usage/overview", headers=headers)
    assert usage.status_code == 200
    assert usage.json()["data"]["ai_tokens_used"] == 165


@pytest.mark.asyncio
async def test_praxia_agents_langgraph_approval_and_evaluation(client: AsyncClient) -> None:
    provider_registry.register("groq", MockGroqProvider(mode="ok"))
    user = await register_and_login(
        client,
        full_name="Agent Owner",
        email="agent@example.com",
        workspace_name="Agents Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }
    proj = await client.post("/api/v1/projects", headers=headers, json={"name": "Ops Project"})
    project_id = proj.json()["data"]["id"]

    agent_res = await client.post(
        "/api/v1/agents",
        headers=headers,
        json={
            "project_id": project_id,
            "name": "Compliance Reviewer",
            "category": "documents",
            "allowed_tools": ["project_info"],
            "requires_approval": True,
            "status": "active",
        },
    )
    assert agent_res.status_code == 201
    agent_id = agent_res.json()["data"]["id"]

    # Executing approval-gated agent without approved=True pauses at waiting_approval
    run_paused = await client.post(
        f"/api/v1/agents/{agent_id}/execute",
        headers=headers,
        json={"task": "Inspect project compliance state", "approved": False},
    )
    assert run_paused.status_code == 200
    run_id = run_paused.json()["data"]["id"]
    assert run_paused.json()["data"]["status"] == "waiting_approval"

    # Approving resumes LangGraph execution -> completes with tool steps + evaluation
    run_approved = await client.post(
        f"/api/v1/agents/runs/{run_id}/approve",
        headers=headers,
    )
    assert run_approved.status_code == 200
    completed_run_id = run_approved.json()["data"]["id"]
    assert run_approved.json()["data"]["status"] == "completed"
    assert len(run_approved.json()["data"]["tool_calls"]) >= 2

    feedback = await client.post(
        f"/api/v1/agents/runs/{completed_run_id}/feedback",
        headers=headers,
        json={"score": 5, "feedback": "Accurate project summary", "outcome": "accepted"},
    )
    assert feedback.status_code == 200
    assert feedback.json()["data"]["evaluation_score"] == 5


@pytest.mark.asyncio
async def test_praxia_flow_validation_cycles_failures_idempotency_retry(
    client: AsyncClient,
) -> None:
    user = await register_and_login(
        client,
        full_name="Flow Builder",
        email="flow@example.com",
        workspace_name="Flow Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }

    # Invalid cyclic workflow flagged by validator and rejected by execute
    cyclic = await client.post(
        "/api/v1/workflows",
        headers=headers,
        json={
            "name": "Bad Cyclic Flow",
            "trigger_type": "manual",
            "nodes": [
                {"id": "n1", "category": "trigger", "kind": "manual_trigger", "label": "Start"},
                {"id": "n2", "category": "logic", "kind": "delay", "label": "Wait"},
            ],
            "edges": [
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n1"},
            ],
        },
    )
    assert cyclic.status_code == 201
    cyclic_id = cyclic.json()["data"]["id"]
    val_res = await client.post(f"/api/v1/workflows/{cyclic_id}/validate", headers=headers)
    assert val_res.status_code == 200
    assert val_res.json()["data"]["is_valid"] is False
    exec_bad = await client.post(f"/api/v1/workflows/{cyclic_id}/execute", headers=headers)
    assert exec_bad.status_code == 422

    # Unsupported node kind and broken edge rejected by validation
    broken_wf = await client.post(
        "/api/v1/workflows",
        headers=headers,
        json={
            "name": "Broken Node Edge Flow",
            "trigger_type": "manual",
            "nodes": [
                {"id": "n1", "category": "action", "kind": "shell_exec", "label": "Unsafe"},
            ],
            "edges": [{"id": "e1", "source": "n1", "target": "nonexistent_node"}],
        },
    )
    assert broken_wf.status_code == 201
    broken_val = await client.post(
        f"/api/v1/workflows/{broken_wf.json()['data']['id']}/validate", headers=headers
    )
    assert broken_val.json()["data"]["is_valid"] is False
    issue_codes = {i["code"] for i in broken_val.json()["data"]["issues"]}
    assert "UNSUPPORTED_NODE_KIND" in issue_codes
    assert "INVALID_EDGE_REFERENCE" in issue_codes

    # Valid workflow with simulated node failure -> logs failed -> retry succeeds
    wf_res = await client.post(
        "/api/v1/workflows",
        headers=headers,
        json={
            "name": "Reliable Digest Pipeline",
            "trigger_type": "manual",
            "status": "active",
            "nodes": [
                {"id": "n1", "category": "trigger", "kind": "manual_trigger", "label": "Start"},
                {
                    "id": "n2",
                    "category": "logic",
                    "kind": "delay",
                    "label": "Flaky Step",
                    "config": {"simulate_failure": True, "seconds": 0.01},
                },
            ],
            "edges": [{"id": "e1", "source": "n1", "target": "n2"}],
        },
    )
    assert wf_res.status_code == 201
    wf_id = wf_res.json()["data"]["id"]

    first_run = await client.post(
        f"/api/v1/workflows/{wf_id}/execute",
        headers={**headers, "Idempotency-Key": "run-key-001"},
        json={"trigger_payload": {"source": "test"}},
    )
    assert first_run.status_code == 200, first_run.text
    run_id = first_run.json()["data"]["id"]
    assert first_run.json()["data"]["status"] == "failed"

    # Idempotency check returns exact same run without creating duplicate
    dup_run = await client.post(
        f"/api/v1/workflows/{wf_id}/execute",
        headers={**headers, "Idempotency-Key": "run-key-001"},
        json={"trigger_payload": {"source": "test"}},
    )
    assert dup_run.json()["data"]["id"] == run_id

    # Failure created notification cleanly
    notifs = await client.get("/api/v1/notifications", headers=headers)
    assert any("Workflow failed" in n["title"] for n in notifs.json()["data"]["items"])

    # Retry succeeds
    retried = await client.post(f"/api/v1/workflows/runs/{run_id}/retry", headers=headers)
    assert retried.status_code == 200
    assert retried.json()["data"]["status"] == "succeeded"

    # Explicit async worker dispatch without Redis accurately reports 503
    no_redis = await client.post(
        f"/api/v1/workflows/{wf_id}/execute",
        headers=headers,
        json={"async_mode": True},
    )
    assert no_redis.status_code == 503
    assert no_redis.json()["error"]["code"] == "BACKGROUND_WORKER_UNAVAILABLE"


@pytest.mark.asyncio
async def test_praxia_insights_dashboards_reports_and_exports(client: AsyncClient) -> None:
    user = await register_and_login(
        client,
        full_name="BI Lead",
        email="bi@example.com",
        workspace_name="Insights Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }

    dash = await client.post(
        "/api/v1/dashboards",
        headers=headers,
        json={
            "name": "Executive KPI Board",
            "date_range": "30d",
            "widgets": [
                {"title": "Active Projects", "type": "kpi", "span": 1, "metric_value": "4"}
            ],
        },
    )
    assert dash.status_code == 201
    assert len(dash.json()["data"]["widgets"]) == 1

    rep = await client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "title": "Quarterly Executive Readout",
            "report_type": "executive",
            "source_module": "projects",
            "generate_immediately": True,
        },
    )
    assert rep.status_code == 201
    rep_id = rep.json()["data"]["id"]
    assert len(rep.json()["data"]["sections"]) >= 3

    for fmt, prefix in (
        ("pdf", b"%PDF-"),
        ("docx", b"PK"),
        ("csv", b"Section Kind"),
        ("xlsx", b"PK"),
    ):
        exp = await client.get(f"/api/v1/reports/{rep_id}/export?format={fmt}", headers=headers)
        assert exp.status_code == 200
        assert exp.content.startswith(prefix)


@pytest.mark.asyncio
async def test_cross_module_workflow_runs_agent_and_viewer_denied(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner = await register_and_login(
        client,
        full_name="Flow Admin",
        email="flowadmin@example.com",
        workspace_name="CrossModule Org",
    )
    headers = {
        "Authorization": f"Bearer {owner['access_token']}",
        "X-Organization-Id": owner["organization_id"],
    }

    monkeypatch.setattr(provider_registry, "get", lambda _name=None: MockGroqProvider(mode="ok"))

    ag = await client.post(
        "/api/v1/agents",
        headers=headers,
        json={
            "name": "Pipeline Reviewer Agent",
            "category": "workflow",
            "provider": "groq",
            "model": "llama-3.3-70b-versatile",
            "allowed_tools": [],
            "requires_approval": False,
        },
    )
    assert ag.status_code == 201
    agent_id = ag.json()["data"]["id"]

    wf = await client.post(
        "/api/v1/workflows",
        headers=headers,
        json={
            "name": "Agent + Report Pipeline",
            "trigger_type": "manual",
            "nodes": [
                {"id": "n1", "category": "trigger", "kind": "manual_trigger", "label": "Start"},
                {
                    "id": "n2",
                    "category": "action",
                    "kind": "execute_agent",
                    "label": "Run Reviewer Agent",
                    "config": {"agent_id": agent_id, "task": "Inspect status"},
                },
                {"id": "n3", "category": "action", "kind": "generate_report", "label": "Report"},
            ],
            "edges": [
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
            ],
        },
    )
    assert wf.status_code == 201
    wf_id = wf.json()["data"]["id"]

    executed = await client.post(
        f"/api/v1/workflows/{wf_id}/execute",
        headers=headers,
        json={"trigger_payload": {}},
    )
    assert executed.status_code == 200
    assert executed.json()["data"]["status"] == "succeeded"
    assert len(executed.json()["data"]["logs"]) == 3

    # Invite viewer and verify viewer is denied executing workflows (403)
    inv = await client.post(
        f"/api/v1/organizations/{owner['organization_id']}/invitations",
        headers=headers,
        json={"email": "viewerflow@example.com", "role": "viewer"},
    )
    assert inv.status_code == 201
    inv_token = inv.json()["data"]["development_preview_token"]
    viewer = await register_and_login(
        client,
        full_name="Flow Viewer",
        email="viewerflow@example.com",
    )
    viewer_headers = {
        "Authorization": f"Bearer {viewer['access_token']}",
        "X-Organization-Id": owner["organization_id"],
    }
    accepted = await client.post(
        f"/api/v1/invitations/{inv_token}/accept",
        headers={"Authorization": f"Bearer {viewer['access_token']}"},
    )
    assert accepted.status_code == 200

    denied = await client.post(
        f"/api/v1/workflows/{wf_id}/execute",
        headers=viewer_headers,
        json={"trigger_payload": {}},
    )
    assert denied.status_code == 403


@pytest.mark.asyncio
async def test_insights_cross_module_data_and_research_report(client: AsyncClient) -> None:
    user = await register_and_login(
        client,
        full_name="Cross Reporter",
        email="crossrep@example.com",
        workspace_name="CrossReport Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }

    proj = await client.post(
        "/api/v1/projects",
        headers=headers,
        json={"name": "Q4 Combined Brief"},
    )
    project_id = proj.json()["data"]["id"]

    ds_up = await client.post(
        "/api/v1/analytics/datasets/upload",
        headers=headers,
        data={"project_id": project_id},
        files={"file": ("sales.csv", b"region,revenue\nNA,120\nEMEA,80\n", "text/csv")},
    )
    assert ds_up.status_code == 201
    ds_id = ds_up.json()["data"]["id"]

    res = await client.post(
        "/api/v1/research",
        headers=headers,
        json={
            "project_id": project_id,
            "title": "Market Expansion Study",
            "main_question": "Where is Q4 demand strongest?",
        },
    )
    assert res.status_code == 201
    res_id = res.json()["data"]["id"]

    fnd = await client.post(
        f"/api/v1/research/{res_id}/findings",
        headers=headers,
        json={
            "title": "NA Leads Q4 Expansion",
            "evidence": "Enterprise renewals rose in NA.",
            "verification_status": "verified",
        },
    )
    assert fnd.status_code == 201

    rep = await client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "title": "Combined Data + Research Executive Report",
            "project_id": project_id,
            "report_type": "executive",
            "source_module": "insights",
            "source_references": [
                {"module": "data", "resource_id": ds_id},
                {"module": "research", "resource_id": res_id},
            ],
            "generate_immediately": True,
        },
    )
    assert rep.status_code == 201
    rep_data = rep.json()["data"]
    assert len(rep_data["references"]) == 2
    assert any("Market Expansion Study" in ref for ref in rep_data["references"])
    sections_blob = " ".join(s["content"] for s in rep_data["sections"])
    assert "sales.csv" in sections_blob
    assert "NA Leads Q4 Expansion" in sections_blob
