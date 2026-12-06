"""Integration tests for Praxia Docs, Praxia Data, and Praxia Research."""

from __future__ import annotations

import pymupdf as fitz
import pytest
from httpx import AsyncClient
from tests.conftest import register_and_login


def _make_sample_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 50), text)
    raw = doc.tobytes()
    doc.close()
    return raw


@pytest.mark.asyncio
async def test_praxia_docs_validation_extraction_and_signed_download(client: AsyncClient) -> None:
    user = await register_and_login(
        client,
        full_name="Docs Tester",
        email="docs@example.com",
        workspace_name="Docs Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }
    proj = await client.post("/api/v1/projects", headers=headers, json={"name": "Legal Review"})
    project_id = proj.json()["data"]["id"]

    # Create folder
    folder = await client.post(
        "/api/v1/documents/folders",
        headers=headers,
        json={"project_id": project_id, "name": "Contracts"},
    )
    assert folder.status_code == 201
    folder_id = folder.json()["data"]["id"]

    # Reject disallowed extension (.exe)
    bad_ext = await client.post(
        "/api/v1/documents/upload",
        headers=headers,
        data={"project_id": project_id},
        files={"file": ("malware.exe", b"MZ\x90\x00test", "application/octet-stream")},
    )
    assert bad_ext.status_code == 422
    assert bad_ext.json()["error"]["code"] == "UNSUPPORTED_FILE_EXTENSION"

    # Reject spoofed PDF magic bytes
    bad_sig = await client.post(
        "/api/v1/documents/upload",
        headers=headers,
        data={"project_id": project_id},
        files={"file": ("fake.pdf", b"NOT_A_REAL_PDF_FILE", "application/pdf")},
    )
    assert bad_sig.status_code == 422
    assert bad_sig.json()["error"]["code"] == "INVALID_FILE_SIGNATURE"

    # Valid PDF upload succeeds, extracts chunks, and sets embedding_status honestly
    pdf_bytes = _make_sample_pdf_bytes("Master Services Agreement renewal notice is 60 days.")
    upload = await client.post(
        "/api/v1/documents/upload",
        headers=headers,
        data={"project_id": project_id, "folder_id": folder_id, "category": "contract"},
        files={"file": ("msa.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201
    doc_data = upload.json()["data"]
    doc_id = doc_data["id"]
    assert doc_data["status"] == "ready"
    assert doc_data["embedding_status"] == "unavailable"
    assert doc_data["page_count"] == 1

    # Chunks searchable via knowledge search
    search = await client.get("/api/v1/documents/search?q=renewal", headers=headers)
    assert search.status_code == 200
    assert len(search.json()["data"]) >= 1

    # Signed download URL works
    dl_meta = await client.get(f"/api/v1/documents/{doc_id}/download", headers=headers)
    assert dl_meta.status_code == 200
    signed_url = dl_meta.json()["data"]["download_url"]
    downloaded = await client.get(signed_url)
    assert downloaded.status_code == 200
    assert downloaded.content.startswith(b"%PDF-")

    # AI summary without Groq key returns 503 AI_PROVIDER_NOT_CONFIGURED (never fake summary!)
    ai_sum = await client.post(f"/api/v1/documents/{doc_id}/summarize", headers=headers)
    assert ai_sum.status_code == 503
    assert ai_sum.json()["error"]["code"] == "AI_PROVIDER_NOT_CONFIGURED"

    # Tampered signed download blocked
    tampered = await client.get(signed_url + "bad")
    assert tampered.status_code == 401


@pytest.mark.asyncio
async def test_praxia_data_deterministic_stats_charts_and_nl_query(client: AsyncClient) -> None:
    user = await register_and_login(
        client,
        full_name="Data Analyst",
        email="data@example.com",
        workspace_name="Data Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }
    proj = await client.post("/api/v1/projects", headers=headers, json={"name": "Q4 Finance"})
    project_id = proj.json()["data"]["id"]

    csv_content = (
        b"region,revenue,cost\n"
        b"North,100,40\n"
        b"North,200,80\n"
        b"South,300,90\n"
        b"South,300,90\n"
        b"West,1000,120\n"
    )

    upload = await client.post(
        "/api/v1/analytics/datasets/upload",
        headers=headers,
        data={"project_id": project_id, "name": "Regional Sales"},
        files={"file": ("sales.csv", csv_content, "text/csv")},
    )
    assert upload.status_code == 201
    ds = upload.json()["data"]
    dataset_id = ds["id"]
    assert ds["row_count"] == 5
    assert ds["duplicate_count"] == 1
    assert ds["completeness_pct"] == 100.0

    # Deterministic statistics & quality endpoints
    stats = await client.get(f"/api/v1/analytics/datasets/{dataset_id}/statistics", headers=headers)
    assert stats.status_code == 200
    rev_col = next(c for c in stats.json()["data"]["columns"] if c["name"] == "revenue")
    assert rev_col["stats"]["mean"] == 380.0
    assert rev_col["stats"]["median"] == 300.0

    # Recharts series
    chart = await client.get(
        f"/api/v1/analytics/datasets/{dataset_id}/charts?chart_type=bar&x_column=region&y_column=revenue",
        headers=headers,
    )
    assert chart.status_code == 200
    assert len(chart.json()["data"]["series"]) == 3

    # Controlled NL query calculates real Python output even without Groq key
    nl_q = await client.post(
        f"/api/v1/analytics/datasets/{dataset_id}/query",
        headers=headers,
        json={"question": "Show revenue sum by region", "include_ai_explanation": True},
    )
    assert nl_q.status_code == 200
    res_data = nl_q.json()["data"]
    assert res_data["operation"] == "group_sum"
    assert res_data["ai_explanation"] is None
    assert "ai_unavailable" in res_data["explanation_status"]
    assert res_data["metrics"]["groups"]


@pytest.mark.asyncio
async def test_praxia_research_cross_module_document_source_and_report(
    client: AsyncClient,
) -> None:
    user = await register_and_login(
        client,
        full_name="Research Lead",
        email="research@example.com",
        workspace_name="Research Org",
    )
    headers = {
        "Authorization": f"Bearer {user['access_token']}",
        "X-Organization-Id": user["organization_id"],
    }
    proj = await client.post("/api/v1/projects", headers=headers, json={"name": "Cloud Strategy"})
    project_id = proj.json()["data"]["id"]

    # Upload source document in Praxia Docs
    doc_up = await client.post(
        "/api/v1/documents/upload",
        headers=headers,
        data={"project_id": project_id},
        files={
            "file": ("notes.txt", b"Enterprise SOC2 controls require annual audit.", "text/plain")
        },
    )
    doc_id = doc_up.json()["data"]["id"]

    # Create Research Project
    rp_res = await client.post(
        "/api/v1/research",
        headers=headers,
        json={
            "project_id": project_id,
            "title": "Vendor Compliance Benchmark",
            "main_question": "What audit controls are required?",
            "scope": "SOC2 & ISO27001",
        },
    )
    assert rp_res.status_code == 201
    research_id = rp_res.json()["data"]["id"]

    # AI plan without Groq returns 503 explicitly
    ai_plan = await client.post(
        f"/api/v1/research/{research_id}/plan",
        headers=headers,
        json={"use_ai": True},
    )
    assert ai_plan.status_code == 503
    assert ai_plan.json()["error"]["code"] == "AI_PROVIDER_NOT_CONFIGURED"

    # Cross-module attachment: attach Praxia Docs file as Research source
    src_res = await client.post(
        f"/api/v1/research/{research_id}/sources",
        headers=headers,
        json={"title": "SOC2 Policy Doc", "document_id": doc_id, "verification_status": "verified"},
    )
    assert src_res.status_code == 201
    assert src_res.json()["data"]["source_type"] == "document"
    assert "SOC2 controls" in src_res.json()["data"]["notes"]

    # Record verified and conflicting finding
    find_res = await client.post(
        f"/api/v1/research/{research_id}/findings",
        headers=headers,
        json={
            "title": "Annual audit requirement",
            "evidence": "Verified in attached Praxia Docs policy.",
            "source_ids": [src_res.json()["data"]["id"]],
            "verification_status": "verified",
        },
    )
    assert find_res.status_code == 201

    # Compile deterministic research report
    rep = await client.post(
        f"/api/v1/research/{research_id}/reports",
        headers=headers,
        json={"use_ai_summary": False},
    )
    assert rep.status_code == 201
    assert "1 verified" in rep.json()["data"]["executive_summary"]
    assert len(rep.json()["data"]["references"]) == 1
