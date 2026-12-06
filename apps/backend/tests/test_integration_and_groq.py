"""End-to-end integration tests for AI endpoints, Groq integration, and security fixes."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from app.ai.providers.base import AIRequest, AIResponse, AIUsage, BaseLLMProvider
from app.ai.providers.registry import provider_registry
from app.core.config.settings import get_settings
from app.core.database.session import get_session_factory
from app.core.exceptions.errors import AIProviderError
from app.modules.activity.models import AuditLog
from httpx import AsyncClient
from sqlalchemy import select
from tests.conftest import register_and_login


class RecordingGroqProvider(BaseLLMProvider):
    """Test double that records prompts passed through AIService without leaking credentials."""

    provider_id = "groq"

    def __init__(self, *, fail_generate: bool = False) -> None:
        self.fail_generate = fail_generate
        self.recorded_requests: list[AIRequest] = []

    def is_configured(self, *, model: str | None = None) -> tuple[bool, str | None]:
        return True, None

    async def generate(self, request: AIRequest) -> AIResponse:
        self.recorded_requests.append(request)
        if self.fail_generate:
            raise AIProviderError(
                "Simulated upstream failure", code="AI_UPSTREAM_FAILED", status_code=502
            )
        joined = " | ".join(m.content[:120] for m in request.messages)
        return AIResponse(
            content=f"Synthesized response ({len(request.messages)} msgs): {joined[:160]}",
            provider="groq",
            model=request.model or "openai/gpt-oss-120b",
            usage=AIUsage(input_tokens=88, output_tokens=34, total_tokens=122),
            duration_ms=25,
            finish_reason="stop",
        )

    async def stream(self, request: AIRequest) -> AsyncIterator[str]:
        self.recorded_requests.append(request)
        yield "Stream chunk A "
        yield "Stream chunk B"

    async def health_check(self) -> dict[str, object]:
        return {
            "provider": "groq",
            "configured": True,
            "model_configured": True,
            "default_model": "openai/gpt-oss-120b",
            "connectivity_status": "ready",
            "last_successful_check": "2026-12-06T00:00:00Z",
            "last_error_category": None,
            "ready": True,
            "reason": None,
        }


@pytest.mark.asyncio
async def test_ai_provider_status_and_test_endpoint_with_mock_provider(
    client: AsyncClient,
) -> None:
    user = await register_and_login(
        client,
        full_name="QA Owner",
        email="qa-ai@example.com",
        workspace_name="QA Workspace",
    )
    headers = {"Authorization": f"Bearer {user['access_token']}"}

    # Unauthenticated POST /ai/test must be denied
    unauth = await client.post("/api/v1/ai/test", json={"prompt": "ping"})
    assert unauth.status_code == 401

    # Without GROQ_API_KEY configured, provider-status reports unconfigured clearly
    status_unconfigured = await client.get("/api/v1/ai/provider-status?probe=false")
    assert status_unconfigured.status_code == 200
    status_data = status_unconfigured.json()["data"]
    assert status_data["ready"] is False
    assert status_data["api_key_configured"] is False

    test_unconfigured = await client.post(
        "/api/v1/ai/test", headers=headers, json={"prompt": "ping"}
    )
    assert test_unconfigured.status_code == 503
    assert test_unconfigured.json()["error"]["code"] == "AI_PROVIDER_NOT_CONFIGURED"

    # Register recording provider and verify /ai/provider-status and /ai/test succeed cleanly
    mock = RecordingGroqProvider()
    provider_registry.register("groq", mock)

    status_ready = await client.get("/api/v1/ai/provider-status?probe=true")
    assert status_ready.status_code == 200
    assert status_ready.json()["data"]["ready"] is True
    assert status_ready.json()["data"]["connectivity_status"] == "ready"

    test_res = await client.post(
        "/api/v1/ai/test",
        headers=headers,
        json={"prompt": "Reply with exactly: Praxia Groq integration verified."},
    )
    assert test_res.status_code == 200, test_res.text
    test_payload = test_res.json()["data"]
    assert test_payload["provider"] == "groq"
    assert test_payload["usage"]["total_tokens"] == 122
    assert "Synthesized response" in test_payload["content"]


@pytest.mark.asyncio
async def test_failed_login_and_failed_ai_persistence(
    client: AsyncClient,
) -> None:
    user = await register_and_login(
        client,
        full_name="Audit Owner",
        email="audit-owner@example.com",
        workspace_name="Audit Workspace",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }

    # Wrong password returns 401 and persists auth.login_failed AuditLog in isolated session
    bad_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "audit-owner@example.com", "password": "WrongPassword999"},
    )
    assert bad_login.status_code == 401

    factory = get_session_factory()
    assert factory is not None
    async with factory() as audit_session:
        audits = (
            await audit_session.execute(
                select(AuditLog).where(AuditLog.event_type == "auth.login_failed")
            )
        ).scalars().all()
        assert len(audits) >= 1

    # Failing AI provider persists AIUsageLog with status="failed" despite 502 error response
    failing_mock = RecordingGroqProvider(fail_generate=True)
    provider_registry.register("groq", failing_mock)

    conv_res = await client.post(
        "/api/v1/conversations",
        headers=headers,
        json={"title": "Failure Logging Check", "context_modules": ["docs"]},
    )
    assert conv_res.status_code == 201
    conv_id = conv_res.json()["data"]["id"]

    fail_msg = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Summarize all documents", "context_modules": ["docs"]},
    )
    assert fail_msg.status_code == 502

    usage_res = await client.get("/api/v1/usage/ai", headers=headers)
    assert usage_res.status_code == 200
    assert any(
        entry.get("status") == "failed" and entry.get("module") == "assistant"
        for entry in usage_res.json()["data"]
    )


@pytest.mark.asyncio
async def test_agent_approval_resumes_existing_run_in_place_and_workflow_ai_nodes(
    client: AsyncClient,
) -> None:
    user = await register_and_login(
        client,
        full_name="Automation Lead",
        email="auto-lead@example.com",
        workspace_name="Automation Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }
    mock = RecordingGroqProvider()
    provider_registry.register("groq", mock)

    proj_res = await client.post(
        "/api/v1/projects",
        headers=headers,
        json={
            "name": "Contract Ops",
            "description": "Automation checks",
            "visibility": "workspace",
        },
    )
    assert proj_res.status_code == 201
    project_id = proj_res.json()["data"]["id"]

    doc_res = await client.post(
        "/api/v1/documents/upload",
        headers=headers,
        data={"project_id": project_id},
        files={
            "file": (
                "msa_terms.txt",
                b"Master Services Agreement valid through 2027-12-31. Payment Net 30.",
                "text/plain",
            )
        },
    )
    assert doc_res.status_code == 201
    doc_id = doc_res.json()["data"]["id"]

    # Create agent requiring human approval
    agent_res = await client.post(
        "/api/v1/agents",
        headers=headers,
        json={
            "project_id": project_id,
            "name": "Reviewer Bot",
            "description": "Checks agreement obligations",
            "category": "documents",
            "model": "openai/gpt-oss-120b",
            "attached_document_ids": [doc_id],
            "allowed_tools": ["document_search"],
            "requires_approval": True,
            "status": "active",
        },
    )
    assert agent_res.status_code == 201
    agent_id = agent_res.json()["data"]["id"]

    # Execute unapproved -> paused run
    exec_res = await client.post(
        f"/api/v1/agents/{agent_id}/execute",
        headers=headers,
        json={"task": "Review termination terms", "approved": False},
    )
    assert exec_res.status_code == 200
    paused_run = exec_res.json()["data"]
    assert paused_run["status"] == "waiting_approval"

    # Approve via /runs/{run_id}/approve -> completes SAME run_id in place
    approve_res = await client.post(
        f"/api/v1/agents/runs/{paused_run['id']}/approve",
        headers=headers,
    )
    assert approve_res.status_code == 200, approve_res.text
    resumed = approve_res.json()["data"]
    assert resumed["id"] == paused_run["id"]
    assert resumed["status"] == "completed"
    assert "Synthesized response" in resumed["output"]

    all_runs = await client.get("/api/v1/agents/runs", headers=headers)
    assert len(all_runs.json()["data"]) == 1

    # Workflow with AI nodes (summarize_document + generate_text + generate_report)
    wf_res = await client.post(
        "/api/v1/workflows",
        headers=headers,
        json={
            "project_id": project_id,
            "name": "AI Contract Summarizer",
            "description": "Uses AI nodes",
            "trigger_type": "manual",
            "nodes": [
                {
                    "id": "n1",
                    "category": "trigger",
                    "kind": "manual_trigger",
                    "label": "Start",
                    "config": {},
                },
                {
                    "id": "n2",
                    "category": "action",
                    "kind": "summarize_document",
                    "label": "AI Summarize Doc",
                    "config": {"document_id": doc_id, "instructions": "Focus on dates"},
                },
                {
                    "id": "n3",
                    "category": "action",
                    "kind": "generate_text",
                    "label": "Draft Slack Summary",
                    "config": {"prompt": "Write a 1-sentence executive alert."},
                },
                {
                    "id": "n4",
                    "category": "action",
                    "kind": "generate_report",
                    "label": "Save Briefing",
                    "config": {"title": "Contract AI Briefing"},
                },
            ],
            "edges": [
                {"id": "e1", "source": "n1", "target": "n2"},
                {"id": "e2", "source": "n2", "target": "n3"},
                {"id": "e3", "source": "n3", "target": "n4"},
            ],
        },
    )
    assert wf_res.status_code == 201, wf_res.text
    wf_id = wf_res.json()["data"]["id"]

    val_res = await client.post(f"/api/v1/workflows/{wf_id}/validate", headers=headers)
    assert val_res.status_code == 200
    assert val_res.json()["data"]["is_valid"] is True

    wf_exec = await client.post(
        f"/api/v1/workflows/{wf_id}/execute",
        headers=headers,
        json={"trigger_payload": {}},
    )
    assert wf_exec.status_code == 200, wf_exec.text
    wf_run = wf_exec.json()["data"]
    assert wf_run["status"] == "succeeded"
    assert len(wf_run["logs"]) == 4


@pytest.mark.asyncio
async def test_data_to_assistant_python_calculation_and_restricted_isolation(
    client: AsyncClient,
) -> None:
    owner = await register_and_login(
        client,
        full_name="Org Owner",
        email="org-owner-sec@example.com",
        workspace_name="Security Org",
    )
    owner_headers = {
        "Authorization": f"Bearer {owner['access_token']}",
        "X-Organization-Id": owner["organization_id"],
    }

    # Add a second org member not invited to the restricted project
    outsider = await register_and_login(
        client,
        full_name="Non Project Member",
        email="outsider-sec@example.com",
    )
    inv_res = await client.post(
        f"/api/v1/organizations/{owner['organization_id']}/invitations",
        headers=owner_headers,
        json={"email": "outsider-sec@example.com", "role": "member"},
    )
    assert inv_res.status_code == 201
    token = inv_res.json()["data"]["development_preview_token"]
    accept_res = await client.post(
        f"/api/v1/invitations/{token}/accept",
        headers={"Authorization": f"Bearer {outsider['access_token']}"},
    )
    assert accept_res.status_code == 200
    outsider_headers = {
        "Authorization": f"Bearer {outsider['access_token']}",
        "X-Organization-Id": owner["organization_id"],
    }

    mock = RecordingGroqProvider()
    provider_registry.register("groq", mock)

    # Restricted project owned exclusively by owner
    proj_res = await client.post(
        "/api/v1/projects",
        headers=owner_headers,
        json={
            "name": "Board Confidential",
            "description": "Formula =SUM(1,2) & sensitive M&A numbers",
            "visibility": "restricted",
        },
    )
    assert proj_res.status_code == 201
    restricted_proj_id = proj_res.json()["data"]["id"]

    csv_bytes = b"region,revenue\nNorth,4500\nSouth,5500\n"
    ds_res = await client.post(
        "/api/v1/analytics/datasets/upload",
        headers=owner_headers,
        data={"project_id": restricted_proj_id, "name": "Secret Revenue"},
        files={"file": ("secret_revenue.csv", csv_bytes, "text/csv")},
    )
    assert ds_res.status_code == 201
    ds_id = ds_res.json()["data"]["id"]

    # Create Assistant thread scoped to restricted project + dataset resource
    conv_res = await client.post(
        "/api/v1/conversations",
        headers=owner_headers,
        json={
            "project_id": restricted_proj_id,
            "title": "Revenue Context Check",
            "context_modules": ["data"],
            "context_resource_ids": [ds_id],
        },
    )
    assert conv_res.status_code == 201
    conv_id = conv_res.json()["data"]["id"]

    msg_res = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=owner_headers,
        json={"content": "What is the total revenue by region?", "context_modules": ["data"]},
    )
    assert msg_res.status_code == 200
    all_prompt_text = "\n".join(m.content for req in mock.recorded_requests for m in req.messages)
    assert "4500" in all_prompt_text and "5500" in all_prompt_text

    # Create dashboard, agent run, and report inside restricted project
    dash_res = await client.post(
        "/api/v1/dashboards",
        headers=owner_headers,
        json={"project_id": restricted_proj_id, "name": "Secret Board KPI", "widgets": []},
    )
    assert dash_res.status_code == 201
    dash_id = dash_res.json()["data"]["id"]

    rep_res = await client.post(
        "/api/v1/reports",
        headers=owner_headers,
        json={
            "project_id": restricted_proj_id,
            "title": "=CMD|'/C calc'!A0 Confidential Report",
            "report_type": "executive",
            "source_module": "data",
            "selected_sections": ["executive_summary", "charts", "appendix"],
            "source_references": [{"module": "data", "resource_id": ds_id}],
            "generate_immediately": True,
            "use_ai_narrative": True,
        },
    )
    assert rep_res.status_code == 201
    rep_id = rep_res.json()["data"]["id"]
    kinds = [s["kind"] for s in rep_res.json()["data"]["sections"]]
    assert kinds == ["executive_summary", "charts", "appendix"]

    # CSV export neutralizes formula-injection prefixes ('-', '=', '+', '@')
    export_res = await client.get(
        f"/api/v1/reports/{rep_id}/export?format=csv",
        headers=owner_headers,
    )
    assert export_res.status_code == 200
    assert "'- " in export_res.text
    assert "revenue by region" in export_res.text

    formula_rep = await client.post(
        "/api/v1/reports",
        headers=owner_headers,
        json={
            "project_id": restricted_proj_id,
            "title": "Formula Export Check",
            "report_type": "executive",
            "source_module": "data",
            "sections": [
                {"kind": "appendix", "title": "=CMDTitle", "content": "=CMD|'/C calc'!A0"}
            ],
            "generate_immediately": False,
        },
    )
    assert formula_rep.status_code == 201
    f_exp = await client.get(
        f"/api/v1/reports/{formula_rep.json()['data']['id']}/export?format=csv",
        headers=owner_headers,
    )
    assert f_exp.status_code == 200
    assert "'=CMDTitle" in f_exp.text
    assert "'=CMD|" in f_exp.text

    # Outsider (not in restricted project) must not see restricted dashboard or search hits
    outsider_dash = await client.get(f"/api/v1/dashboards/{dash_id}", headers=outsider_headers)
    assert outsider_dash.status_code == 403

    outsider_search = await client.get(
        "/api/v1/search?q=Secret",
        headers=outsider_headers,
    )
    assert outsider_search.status_code == 200
    assert outsider_search.json()["data"] == []


def _load_live_groq_values() -> dict[str, str] | None:
    backend_env = Path(__file__).resolve().parents[1] / ".env"
    if not backend_env.exists():
        return None
    from dotenv import dotenv_values

    raw = dotenv_values(backend_env)
    api_key = str(raw.get("GROQ_API_KEY") or "").strip()
    if not api_key:
        return None
    return {
        "GROQ_API_KEY": api_key,
        "GROQ_DEFAULT_MODEL": str(raw.get("GROQ_DEFAULT_MODEL") or "openai/gpt-oss-120b").strip(),
        "GROQ_BASE_URL": str(
            raw.get("GROQ_BASE_URL") or "https://api.groq.com/openai/v1"
        ).strip(),
    }


@pytest.mark.asyncio
@pytest.mark.skipif(
    os.environ.get("PRAXIA_LIVE_GROQ_TEST") != "1",
    reason="Set PRAXIA_LIVE_GROQ_TEST=1 to run live Groq verification.",
)
async def test_live_groq_end_to_end_generation_via_http_endpoints(
    client: AsyncClient,
) -> None:
    """Verify real Groq API calls through FastAPI /ai/test and /conversations when opted in."""
    live_vals = _load_live_groq_values()
    if live_vals is None:
        pytest.skip("apps/backend/.env or GROQ_API_KEY not present")

    os.environ["GROQ_API_KEY"] = live_vals["GROQ_API_KEY"]
    os.environ["GROQ_DEFAULT_MODEL"] = live_vals["GROQ_DEFAULT_MODEL"]
    os.environ["GROQ_BASE_URL"] = live_vals["GROQ_BASE_URL"]
    get_settings.cache_clear()

    try:
        from app.ai.providers.groq_provider import GroqProvider

        provider_registry.register("groq", GroqProvider())

        user = await register_and_login(
            client,
            full_name="Live Groq Tester",
            email="live-groq@example.com",
            workspace_name="Live Groq Workspace",
        )
        headers = {
            "Authorization": f"Bearer {user['access_token']}",
            "X-Organization-Id": user["organization_id"],
        }

        status_res = await client.get("/api/v1/ai/provider-status?probe=true")
        assert status_res.status_code == 200
        assert status_res.json()["data"]["ready"] is True

        test_res = await client.post(
            "/api/v1/ai/test",
            headers=headers,
            json={"prompt": "Reply with exactly: Praxia Groq integration verified."},
        )
        assert test_res.status_code == 200, test_res.text
        test_data = test_res.json()["data"]
        assert "Praxia" in test_data["content"]
        assert (test_data["usage"]["total_tokens"] or 0) > 0
    finally:
        os.environ["GROQ_API_KEY"] = ""
        os.environ["GROQ_DEFAULT_MODEL"] = ""
        get_settings.cache_clear()
