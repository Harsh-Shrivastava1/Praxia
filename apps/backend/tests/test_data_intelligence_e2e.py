"""End-to-end verification tests for Praxia Universal Data Intelligence & Reporting Engine."""

from __future__ import annotations

import io
import json
import os
import sqlite3
import tempfile
import zipfile
from pathlib import Path

import duckdb
import fitz
import openpyxl
import pandas as pd
import pytest
from docx import Document as DocxDocument
from httpx import AsyncClient
from tests.conftest import register_and_login

STORAGE_ROOT = Path(__file__).resolve().parents[1] / "storage"


def _read_real_retail_csv() -> bytes | None:
    matches = sorted(STORAGE_ROOT.rglob("*praxia_retail_sales_test_dataset.csv"))
    if not matches:
        return None
    return matches[0].read_bytes()


def _load_backend_env_file() -> dict[str, str]:
    env_path = Path(__file__).resolve().parents[1] / ".env"
    env_vals: dict[str, str] = {}
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                env_vals[k.strip()] = v.strip().strip('"').strip("'")
    return env_vals


def _auth(token: str, org_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}", "X-Organization-Id": org_id}


async def _bootstrap_project(client: AsyncClient, email: str) -> tuple[dict[str, str], str]:
    auth = await register_and_login(
        client,
        full_name="Analyst User",
        email=email,
        workspace_name="Data Intelligence Org",
    )
    headers = _auth(auth["access_token"], auth["organization_id"])
    proj_res = await client.post(
        "/api/v1/projects",
        json={"name": "Retail Testing", "description": "Universal Data Verification"},
        headers=headers,
    )
    assert proj_res.status_code == 201, proj_res.text
    return headers, proj_res.json()["data"]["id"]


def _make_multi_sheet_xlsx_bytes() -> bytes:
    wb = openpyxl.Workbook()
    ws1 = wb.active
    assert ws1 is not None
    ws1.title = "Orders"
    ws1.append(["order_id", "region", "revenue", "profit"])
    ws1.append(["O-1", "North", 1200.5, 220.0])
    ws1.append(["O-2", "South", 840.0, -45.0])
    ws1.append(["O-3", "East", 2100.0, 510.0])

    ws2 = wb.create_sheet("Customers")
    ws2.append(["customer_id", "segment", "ltv"])
    ws2.append(["C-1", "Enterprise", 15000])
    ws2.append(["C-2", "SMB", 3200])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _make_xlsm_bytes_with_dummy_vba() -> bytes:
    base_xlsx = _make_multi_sheet_xlsx_bytes()
    out = io.BytesIO()
    with (
        zipfile.ZipFile(io.BytesIO(base_xlsx), "r") as zin,
        zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout,
    ):
        for item in zin.infolist():
            zout.writestr(item, zin.read(item.filename))
        # Inert binary blob pretending to be a macro stream; must never be executed
        zout.writestr("xl/vbaProject.bin", b"DUMMY_MACRO_BINARY_NEVER_EXECUTE")
    return out.getvalue()


def _make_parquet_bytes() -> bytes:
    df = pd.DataFrame(
        {
            "sku": ["SKU-1", "SKU-2", "SKU-3"],
            "category": ["Hardware", "Software", "Hardware"],
            "revenue": [500.0, 1200.0, 750.0],
        }
    )
    with tempfile.NamedTemporaryFile(suffix=".parquet", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        con = duckdb.connect()
        try:
            con.register("df_in", df)
            con.execute(f"COPY df_in TO '{tmp_path.as_posix()}' (FORMAT PARQUET)")
        finally:
            con.close()
        return tmp_path.read_bytes()
    finally:
        tmp_path.unlink(missing_ok=True)


def _make_sqlite_bytes() -> bytes:
    with tempfile.NamedTemporaryFile(suffix=".sqlite", delete=False) as tmp:
        db_path = Path(tmp.name)
    try:
        conn = sqlite3.connect(str(db_path))
        try:
            conn.execute(
                "CREATE TABLE sales (id INTEGER PRIMARY KEY, channel TEXT, amount REAL)"
            )
            conn.executemany(
                "INSERT INTO sales (id, channel, amount) VALUES (?, ?, ?)",
                [(1, "Online", 450.25), (2, "Store", 890.0), (3, "Online", 310.75)],
            )
            conn.commit()
        finally:
            conn.close()
        return db_path.read_bytes()
    finally:
        db_path.unlink(missing_ok=True)


def _make_pdf_table_bytes() -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 40), "Quarterly Regional Revenue Summary", fontsize=14)
    # Draw crisp bordered table grid so PyMuPDF find_tables detects rows cleanly
    headers = ["Region", "Units", "Revenue"]
    rows = [["North", "120", "48000"], ["South", "95", "39500"], ["West", "140", "56000"]]
    all_rows = [headers, *rows]
    col_widths = [120, 90, 110]
    row_h = 26
    x0, y0 = 50, 70
    for r_idx, row in enumerate(all_rows):
        cx = x0
        cy = y0 + r_idx * row_h
        for c_idx, cell in enumerate(row):
            rect = fitz.Rect(cx, cy, cx + col_widths[c_idx], cy + row_h)
            page.draw_rect(rect, color=(0.2, 0.2, 0.2), width=1.0)
            page.insert_text((cx + 8, cy + 17), cell, fontsize=11)
            cx += col_widths[c_idx]
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def _make_docx_table_bytes() -> bytes:
    doc = DocxDocument()
    doc.add_heading("Product Performance Table", level=1)
    tbl = doc.add_table(rows=4, cols=3)
    data = [
        ["Product", "Quarter", "Revenue"],
        ["Alpha", "Q1", "12500"],
        ["Beta", "Q1", "9800"],
        ["Gamma", "Q2", "14200"],
    ]
    for r_idx, row in enumerate(data):
        for c_idx, val in enumerate(row):
            tbl.cell(r_idx, c_idx).text = val
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


@pytest.mark.asyncio
async def test_universal_formats_and_security_controls(client: AsyncClient) -> None:
    """Verify ingestion across all 13+ structured formats, sheet switching, XXE/SQL safety, and RBAC."""
    headers, project_id = await _bootstrap_project(client, "formats@praxia.dev")

    sql_dump = (
        b"DROP TABLE IF EXISTS sensitive_users;\n"
        b"CREATE TABLE regional_kpis (region TEXT, orders INT, revenue DECIMAL);\n"
        b"INSERT INTO regional_kpis VALUES ('North', 12, 5400.5), ('South', 8, 3100.0);\n"
    )

    xxe_xml = (
        b'<?xml version="1.0" encoding="UTF-8"?>\n'
        b'<!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>\n'
        b"<records>\n"
        b'  <record id="1"><region>East</region><revenue>900</revenue><note>&xxe;</note></record>\n'
        b'  <record id="2"><region>West</region><revenue>1400</revenue><note>ok</note></record>\n'
        b"</records>\n"
    )

    txt_table = (
        b"| Region | Category | Sales |\n"
        b"| --- | --- | --- |\n"
        b"| North | Retail | 1200 |\n"
        b"| South | Wholesale | 2400 |\n"
    )

    samples: list[tuple[str, bytes, int, int]] = [
        ("sample.tsv", b"city\torders\trevenue\nAustin\t10\t2500.5\nBoston\t14\t4100.0\n", 2, 3),
        ("multi.xlsx", _make_multi_sheet_xlsx_bytes(), 3, 4),
        ("macro.xlsm", _make_xlsm_bytes_with_dummy_vba(), 3, 4),
        (
            "records.json",
            json.dumps(
                [
                    {"account": "A1", "spend": 120.5},
                    {"account": "A2", "spend": 340.0},
                ]
            ).encode("utf-8"),
            2,
            2,
        ),
        (
            "events.jsonl",
            b'{"event":"click","value":1}\n{"event":"checkout","value":99.5}\n',
            2,
            2,
        ),
        ("warehouse.parquet", _make_parquet_bytes(), 3, 3),
        ("inventory.sqlite", _make_sqlite_bytes(), 3, 3),
        ("extract.sql", sql_dump, 2, 3),
        ("report_tables.pdf", _make_pdf_table_bytes(), 3, 3),
        ("financial_tables.docx", _make_docx_table_bytes(), 3, 3),
        ("pipe_table.txt", txt_table, 2, 3),
    ]

    uploaded_ids: dict[str, str] = {}
    for fname, blob, exp_rows, exp_cols in samples:
        res = await client.post(
            "/api/v1/analytics/datasets/upload",
            data={"project_id": project_id, "name": fname},
            files={"file": (fname, blob, "application/octet-stream")},
            headers=headers,
        )
        assert res.status_code == 201, f"{fname} failed: {res.text}"
        ds = res.json()["data"]
        assert ds["status"] == "ready"
        assert ds["row_count"] == exp_rows, f"{fname} expected {exp_rows}, got {ds['row_count']}"
        assert ds["column_count"] == exp_cols
        uploaded_ids[fname] = ds["id"]

    # Switch active worksheet on multi.xlsx -> Customers (2 rows, 3 cols)
    xlsx_id = uploaded_ids["multi.xlsx"]
    switch_res = await client.post(
        f"/api/v1/analytics/datasets/{xlsx_id}/select-sheet",
        json={"sheet_name": "Customers"},
        headers=headers,
    )
    assert switch_res.status_code == 200, switch_res.text
    switched = switch_res.json()["data"]
    assert switched["selected_sheet"] == "Customers"
    assert switched["row_count"] == 2
    assert switched["column_count"] == 3

    # Verify XXE XML either safely rejects DOCTYPE entities or strips entity expansion
    xml_res = await client.post(
        "/api/v1/analytics/datasets/upload",
        data={"project_id": project_id, "name": "xml_xxe_test"},
        files={"file": ("xxe.xml", xxe_xml, "application/xml")},
        headers=headers,
    )
    assert xml_res.status_code in (201, 400, 422), xml_res.text
    if xml_res.status_code == 201:
        serialized = json.dumps(xml_res.json()["data"])
        assert "root:" not in serialized

    # Safe plain XML ingestion
    clean_xml = (
        b"<records><record><region>East</region><rev>900</rev></record>"
        b"<record><region>West</region><rev>1400</rev></record></records>"
    )
    ok_xml = await client.post(
        "/api/v1/analytics/datasets/upload",
        data={"project_id": project_id},
        files={"file": ("clean.xml", clean_xml, "application/xml")},
        headers=headers,
    )
    assert ok_xml.status_code == 201, ok_xml.text
    assert ok_xml.json()["data"]["row_count"] == 2

    # Negative cases: empty file, corrupted/spoofed xlsx, unsupported extension
    empty_res = await client.post(
        "/api/v1/analytics/datasets/upload",
        data={"project_id": project_id},
        files={"file": ("empty.csv", b"", "text/csv")},
        headers=headers,
    )
    assert empty_res.status_code in (400, 422)

    bad_xlsx = await client.post(
        "/api/v1/analytics/datasets/upload",
        data={"project_id": project_id},
        files={"file": ("fake.xlsx", b"MZ\x90\x00NOT_AN_EXCEL_ARCHIVE", "application/octet-stream")},
        headers=headers,
    )
    assert bad_xlsx.status_code in (400, 422)

    bad_ext = await client.post(
        "/api/v1/analytics/datasets/upload",
        data={"project_id": project_id},
        files={"file": ("malware.exe", b"binary-bytes", "application/octet-stream")},
        headers=headers,
    )
    assert bad_ext.status_code == 422

    # Cross-workspace isolation (403)
    other_auth = await register_and_login(
        client,
        full_name="Outsider User",
        email="outsider-analytics@praxia.dev",
        workspace_name="Other Org",
    )
    other_headers = _auth(other_auth["access_token"], other_auth["organization_id"])
    unauth_get = await client.get(
        f"/api/v1/analytics/datasets/{xlsx_id}",
        headers=other_headers,
    )
    assert unauth_get.status_code in (403, 404)


@pytest.mark.asyncio
async def test_real_retail_dataset_full_workflow_and_reports(client: AsyncClient) -> None:
    """Test 12,012-row retail CSV profiling, cleaning, deterministic Q&A, charts, merge & reports."""
    raw_csv = _read_real_retail_csv()
    if raw_csv is None:
        pytest.skip("Real retail CSV fixture not found under backend storage/")

    headers, project_id = await _bootstrap_project(client, "retail-e2e@praxia.dev")

    # 1. Also simulate user uploading CSV to Documents first ("Testing CSV" scenario)
    doc_res = await client.post(
        "/api/v1/documents/upload",
        data={"project_id": project_id},
        files={"file": ("praxia_retail_sales_test_dataset.csv", raw_csv, "text/csv")},
        headers=headers,
    )
    assert doc_res.status_code == 201, doc_res.text
    doc_id = doc_res.json()["data"]["id"]

    # 2. Generate a Project report when ONLY a CSV Document is in the project -> must show real metrics
    doc_report_res = await client.post(
        "/api/v1/reports",
        json={
            "title": "Testing CSV Auto-Analyzed Report",
            "report_type": "executive",
            "source_module": "projects",
            "project_id": project_id,
            "selected_sections": [
                "executive_summary",
                "metrics",
                "charts",
                "findings",
                "recommendations",
            ],
            "source_references": [{"module": "projects", "resource_id": project_id}],
            "use_ai_narrative": True,
        },
        headers=headers,
    )
    assert doc_report_res.status_code == 201, doc_report_res.text
    doc_report = doc_report_res.json()["data"]
    doc_report_text = " ".join(s["content"] for s in doc_report["sections"])
    assert "**Executive Summary**" not in doc_report_text
    assert "<report_inputs>" not in doc_report_text
    assert "without any accompanying input data" not in doc_report_text
    assert "12,012" in doc_report_text or "12012" in doc_report_text

    # 3. Promote Document -> Data Intelligence Dataset via /from-document/{id}
    promo_res = await client.post(
        f"/api/v1/analytics/datasets/from-document/{doc_id}",
        headers=headers,
    )
    assert promo_res.status_code == 201, promo_res.text
    ds = promo_res.json()["data"]
    ds_id = ds["id"]
    assert ds["row_count"] == 12012
    assert ds["column_count"] == 24
    assert ds["duplicate_count"] == 12
    assert ds["status"] == "ready"
    q_report = ds["quality_report"]
    assert 0 <= q_report["quality_score"] < 100
    col_map = {c["name"]: c for c in ds["columns"]}
    assert col_map["customer_segment"]["missing_count"] == 60
    assert col_map["shipping_days"]["missing_count"] == 35
    assert col_map["customer_satisfaction_1_to_5"]["missing_count"] == 90
    assert col_map["sales_rep"]["missing_count"] == 45

    # Override column semantic role
    patch_col = await client.patch(
        f"/api/v1/analytics/datasets/{ds_id}/columns/sales_rep",
        json={"semantic_override": "representative", "is_sensitive": True},
        headers=headers,
    )
    assert patch_col.status_code == 200, patch_col.text
    updated_col = next(
        c for c in patch_col.json()["data"]["columns"] if c["name"] == "sales_rep"
    )
    assert updated_col["semantic_override"] == "representative"
    assert updated_col["is_sensitive"] is True

    # 4. Create Cleaned Copy (must preserve original 12,012 rows & produce 12,000 deduplicated rows)
    clean_res = await client.post(
        f"/api/v1/analytics/datasets/{ds_id}/clean",
        json={
            "name": "Retail Cleaned v2",
            "drop_duplicates": True,
            "trim_strings": True,
            "fill_numeric_median": True,
            "fill_categorical_unknown": True,
        },
        headers=headers,
    )
    assert clean_res.status_code == 201, clean_res.text
    cleaned = clean_res.json()["data"]
    assert cleaned["row_count"] == 12000
    assert cleaned["duplicate_count"] == 0
    assert cleaned["version_number"] == 2
    assert cleaned["parent_dataset_id"] == ds_id
    orig_recheck = await client.get(f"/api/v1/analytics/datasets/{ds_id}", headers=headers)
    assert orig_recheck.json()["data"]["row_count"] == 12012

    # 5. Multi-turn Conversational AI Q&A (offline deterministic fallback check + thread persistence)
    q1_res = await client.post(
        f"/api/v1/analytics/datasets/{ds_id}/query",
        json={"question": "What is total revenue by category?", "include_ai_explanation": True},
        headers=headers,
    )
    assert q1_res.status_code == 200, q1_res.text
    q1 = q1_res.json()["data"]
    thread_id = q1["thread_id"]
    assert thread_id is not None
    assert q1["status"] == "completed"
    assert q1["chart_spec"] is not None
    assert q1["structured_answer"] is not None
    assert "**" not in (q1["ai_explanation"] or "")

    # Follow-up reusing thread_id
    q2_res = await client.post(
        f"/api/v1/analytics/datasets/{ds_id}/query",
        json={
            "question": "Now compare total net_sales_inr by region",
            "thread_id": thread_id,
            "filters": [{"column": "order_status", "op": "eq", "value": "Delivered"}],
        },
        headers=headers,
    )
    assert q2_res.status_code == 200, q2_res.text
    q2 = q2_res.json()["data"]
    assert q2["thread_id"] == thread_id
    assert len(q2["filters"]) == 1

    # Save & rename analysis
    patch_ana = await client.patch(
        f"/api/v1/analytics/analyses/{q2['id']}",
        json={"name": "Completed Orders by Region", "is_saved": True},
        headers=headers,
    )
    assert patch_ana.status_code == 200
    assert patch_ana.json()["data"]["is_saved"] is True

    # Verify thread messages persisted (2 user + 2 assistant = 4)
    threads_res = await client.get(
        f"/api/v1/analytics/datasets/{ds_id}/threads",
        headers=headers,
    )
    assert threads_res.status_code == 200
    assert len(threads_res.json()["data"][0]["messages"]) == 4

    # 6. Deterministic operations + Multi-Chart + PNG/SVG/CSV exports
    for op, payload in [
        ("describe", {}),
        ("correlations", {}),
        ("outliers", {"metric": "net_sales_inr"}),
        ("time_series", {"date_column": "order_date", "metric": "net_sales_inr", "granularity": "month"}),
        ("cross_tab", {"group_by": "region", "secondary_group": "category", "metric": "net_sales_inr"}),
        ("waterfall_breakdown", {"group_by": "category", "metric": "profit_inr"}),
    ]:
        ana_res = await client.post(
            f"/api/v1/analytics/datasets/{ds_id}/analyses",
            json={"operation": op, **payload},
            headers=headers,
        )
        assert ana_res.status_code == 201, f"{op} failed: {ana_res.text}"
        assert ana_res.json()["data"]["status"] == "completed"

    for ctype, xcol, ycol, grp in [
        ("bar", "category", "net_sales_inr", None),
        ("line", "order_date", "net_sales_inr", None),
        ("heatmap", "region", "net_sales_inr", "category"),
        ("pareto", "category", "net_sales_inr", None),
        ("radar", "region", "net_sales_inr", None),
        ("boxplot", "category", "profit_inr", None),
    ]:
        ch_res = await client.get(
            f"/api/v1/analytics/datasets/{ds_id}/charts",
            params={"chart_type": ctype, "x_column": xcol, "y_column": ycol, "group_column": grp},
            headers=headers,
        )
        assert ch_res.status_code == 200, f"Chart {ctype} failed: {ch_res.text}"
        assert len(ch_res.json()["data"]["series"]) > 0

    for fmt, prefix in [("png", b"\x89PNG"), ("svg", b"<svg"), ("csv", b"")]:
        exp_ch = await client.get(
            f"/api/v1/analytics/datasets/{ds_id}/charts/export",
            params={"chart_type": "bar", "x_column": "region", "y_column": "net_sales_inr", "format": fmt},
            headers=headers,
        )
        assert exp_ch.status_code == 200
        assert len(exp_ch.content) > 50
        if prefix:
            assert exp_ch.content.startswith(prefix)

    # 7. Compare original vs cleaned dataset schemas
    cmp_res = await client.post(
        "/api/v1/analytics/datasets/compare-or-merge",
        json={
            "left_dataset_id": ds_id,
            "right_dataset_id": cleaned["id"],
            "mode": "compare",
        },
        headers=headers,
    )
    assert cmp_res.status_code == 200, cmp_res.text
    assert len(cmp_res.json()["data"]["compatibility"]["shared_columns"]) == 24

    # 8. Generate Dataset Intelligence Report & validate PDF, DOCX, Excel formulas, CSV & ZIP
    rep_res = await client.post(
        "/api/v1/reports",
        json={
            "title": "Retail Revenue & Profitability Intelligence Report",
            "report_type": "analytical",
            "source_module": "data",
            "project_id": project_id,
            "selected_sections": [
                "executive_summary",
                "metrics",
                "charts",
                "findings",
                "recommendations",
                "appendix",
            ],
            "source_references": [{"module": "data", "resource_id": ds_id}],
            "use_ai_narrative": True,
        },
        headers=headers,
    )
    assert rep_res.status_code == 201, rep_res.text
    report = rep_res.json()["data"]
    assert len(report["sections"]) == 6
    exec_sec = next(s for s in report["sections"] if s["kind"] == "executive_summary")
    charts_sec = next(s for s in report["sections"] if s["kind"] == "charts")
    assert len(exec_sec["metadata"].get("kpis", [])) >= 3
    assert len(charts_sec["metadata"].get("charts", [])) >= 1

    # Validate PDF binary (multi-page + embedded raster chart images)
    pdf_exp = await client.get(
        f"/api/v1/reports/{report['id']}/export", params={"format": "pdf"}, headers=headers
    )
    assert pdf_exp.status_code == 200
    pdf_doc = fitz.open(stream=pdf_exp.content, filetype="pdf")
    assert pdf_doc.page_count >= 2
    full_pdf_text = "\n".join(page.get_text() for page in pdf_doc)
    assert "**Executive Summary**" not in full_pdf_text
    assert "Retail Revenue & Profitability Intelligence Report" in full_pdf_text
    total_images = sum(len(page.get_images()) for page in pdf_doc)
    assert total_images >= 1
    pdf_doc.close()

    # Validate DOCX binary
    docx_exp = await client.get(
        f"/api/v1/reports/{report['id']}/export", params={"format": "docx"}, headers=headers
    )
    assert docx_exp.status_code == 200
    parsed_docx = DocxDocument(io.BytesIO(docx_exp.content))
    assert len(parsed_docx.paragraphs) >= 5
    assert len(parsed_docx.tables) >= 1

    # Validate multi-sheet Excel binary + real Excel formulas (`=SUM(`) + native chart
    xlsx_exp = await client.get(
        f"/api/v1/reports/{report['id']}/export", params={"format": "xlsx"}, headers=headers
    )
    assert xlsx_exp.status_code == 200
    wb = openpyxl.load_workbook(io.BytesIO(xlsx_exp.content), data_only=False)
    assert "Dashboard" in wb.sheetnames
    assert "Executive_Summary" in wb.sheetnames
    assert "Statistical_Analysis" in wb.sheetnames
    assert "Category_Analysis" in wb.sheetnames
    assert "Data_Quality" in wb.sheetnames
    assert "Raw_Data" in wb.sheetnames
    cat_ws = wb["Category_Analysis"]
    formula_cells = [
        str(cell.value)
        for row in cat_ws.iter_rows(values_only=False)
        for cell in row
        if isinstance(cell.value, str) and cell.value.startswith("=")
    ]
    assert any("=SUM(" in f for f in formula_cells)

    # Validate CSV & ZIP bundle + persisted export history
    csv_exp = await client.get(
        f"/api/v1/reports/{report['id']}/export", params={"format": "csv"}, headers=headers
    )
    assert csv_exp.status_code == 200
    assert len(csv_exp.content) > 100

    zip_exp = await client.get(
        f"/api/v1/reports/{report['id']}/export", params={"format": "zip"}, headers=headers
    )
    assert zip_exp.status_code == 200
    with zipfile.ZipFile(io.BytesIO(zip_exp.content), "r") as zf:
        names = zf.namelist()
        assert "executive_summary.csv" in names
        assert "category_analysis.csv" in names

    hist_res = await client.get(f"/api/v1/reports/{report['id']}/exports", headers=headers)
    assert hist_res.status_code == 200
    assert len(hist_res.json()["data"]) == 5


@pytest.mark.asyncio
async def test_data_intelligence_groq_live(client: AsyncClient) -> None:
    """Opt-in live Groq test validating real LLM query planner + answer synthesizer on dataset Q&A."""
    env_vals = _load_backend_env_file()

    groq_key = os.environ.get("GROQ_API_KEY") or env_vals.get("GROQ_API_KEY", "")
    groq_model = os.environ.get("GROQ_DEFAULT_MODEL") or env_vals.get(
        "GROQ_DEFAULT_MODEL", "openai/gpt-oss-120b"
    )
    if not groq_key:
        pytest.skip("GROQ_API_KEY not configured for live integration verification")

    from app.ai.providers.groq_provider import GroqProvider
    from app.ai.providers.registry import provider_registry
    from app.core.config.settings import get_settings

    os.environ["GROQ_API_KEY"] = groq_key
    os.environ["GROQ_DEFAULT_MODEL"] = groq_model
    get_settings.cache_clear()
    provider_registry.register("groq", GroqProvider())

    try:
        headers, project_id = await _bootstrap_project(client, "groq-retail@praxia.dev")
        csv_blob = (
            b"order_date,region,category,net_revenue,net_profit\n"
            b"2026-01-05,North,Electronics,5200,980\n"
            b"2026-01-12,South,Furniture,2400,-180\n"
            b"2026-02-18,West,Electronics,7800,1920\n"
            b"2026-02-22,East,Clothing,3100,450\n"
        )
        up = await client.post(
            "/api/v1/analytics/datasets/upload",
            data={"project_id": project_id, "name": "Live Groq Test Sales"},
            files={"file": ("live_groq.csv", csv_blob, "text/csv")},
            headers=headers,
        )
        assert up.status_code == 201, up.text
        ds_id = up.json()["data"]["id"]

        res = await client.post(
            f"/api/v1/analytics/datasets/{ds_id}/query",
            json={"question": "Which category has the highest total net_revenue?"},
            headers=headers,
        )
        assert res.status_code == 200, res.text
        payload = res.json()["data"]
        assert payload["status"] == "completed"
        assert payload["explanation_status"] == "ai_generated"
        assert "Electronics" in (payload["ai_explanation"] or "")

        neg_res = await client.post(
            f"/api/v1/analytics/datasets/{ds_id}/query",
            json={"question": "Which category has negative net_profit?"},
            headers=headers,
        )
        assert neg_res.status_code == 200, neg_res.text
        neg_payload = neg_res.json()["data"]
        assert neg_payload["status"] == "completed"
        assert "Furniture" in (neg_payload["ai_explanation"] or "")

        # Also verify Document Ask Questions tab runs full-dataset calculations on CSV Documents
        doc_csv = await client.post(
            "/api/v1/documents/upload",
            data={"project_id": project_id},
            files={"file": ("doc_sales.csv", csv_blob, "text/csv")},
            headers=headers,
        )
        assert doc_csv.status_code == 201, doc_csv.text
        doc_id = doc_csv.json()["data"]["id"]
        doc_qa = await client.post(
            f"/api/v1/documents/{doc_id}/chat",
            json={"question": "How many rows are in this dataset and which category has the highest total net_revenue?"},
            headers=headers,
        )
        assert doc_qa.status_code == 200, doc_qa.text
        assert "Electronics" in doc_qa.json()["data"]["answer"]
    finally:
        os.environ["GROQ_API_KEY"] = ""
        os.environ["GROQ_DEFAULT_MODEL"] = ""
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_document_structured_previews_and_real_csv(client: AsyncClient) -> None:
    """Verify file-aware structured previews in Documents across CSV (12,012 rows), XLSX (empty/multi-sheet), JSON, XML, DOCX, PDF, and TXT."""
    raw_csv = _read_real_retail_csv()
    if raw_csv is None:
        pytest.skip("Real retail CSV fixture not found under backend storage/")

    headers, project_id = await _bootstrap_project(client, "doc-preview@praxia.dev")

    # 1. Real 12,012-row x 24-col retail CSV in Documents
    csv_doc = await client.post(
        "/api/v1/documents/upload",
        data={"project_id": project_id},
        files={"file": ("praxia_retail_sales_test_dataset.csv", raw_csv, "text/csv")},
        headers=headers,
    )
    assert csv_doc.status_code == 201, csv_doc.text
    csv_doc_id = csv_doc.json()["data"]["id"]

    # Verify page sizes 25, 50, 100, 250 + exact column count & summary stats
    for ps in (25, 50, 100, 250):
        res = await client.get(
            f"/api/v1/documents/{csv_doc_id}/structured-preview",
            params={"page": 1, "page_size": ps},
            headers=headers,
        )
        assert res.status_code == 200, f"page_size={ps} failed: {res.text}"
        body = res.json()["data"]
        assert body["viewer_type"] == "spreadsheet"
        assert body["summary"]["row_count"] == 12012
        assert body["summary"]["column_count"] == 24
        assert body["summary"]["missing_count"] == 230
        assert body["summary"]["duplicate_count"] == 12
        assert len(body["columns"]) == 24
        assert len(body["rows"]) == ps
        assert body["pagination"]["total"] == 12012

    # Page 2 at page_size=50 starts at 51st record
    p2_res = await client.get(
        f"/api/v1/documents/{csv_doc_id}/structured-preview",
        params={"page": 2, "page_size": 50},
        headers=headers,
    )
    assert p2_res.status_code == 200
    assert p2_res.json()["data"]["rows"][0]["order_id"] == "ORD-100050"

    # Server-side filter + search + descending sort across full 12,012 rows
    filtered_res = await client.get(
        f"/api/v1/documents/{csv_doc_id}/structured-preview",
        params={
            "page": 1,
            "page_size": 25,
            "search": "Bhubaneswar",
            "filter_col": "region",
            "filter_val": "East",
            "sort_by": "net_sales_inr",
            "sort_dir": "desc",
        },
        headers=headers,
    )
    assert filtered_res.status_code == 200
    filt = filtered_res.json()["data"]
    assert 0 < filt["pagination"]["total"] < 12012
    assert all(r["region"] == "East" and r["city"] == "Bhubaneswar" for r in filt["rows"])
    sales_vals = [float(r["net_sales_inr"]) for r in filt["rows"]]
    assert sales_vals == sorted(sales_vals, reverse=True)

    # 2. Multi-sheet XLSX including an empty worksheet
    wb = openpyxl.load_workbook(io.BytesIO(_make_multi_sheet_xlsx_bytes()))
    wb.create_sheet("EmptyNotes")
    xlsx_buf = io.BytesIO()
    wb.save(xlsx_buf)
    xlsx_doc = await client.post(
        "/api/v1/documents/upload",
        data={"project_id": project_id},
        files={
            "file": (
                "workbook.xlsx",
                xlsx_buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        headers=headers,
    )
    assert xlsx_doc.status_code == 201, xlsx_doc.text
    xlsx_id = xlsx_doc.json()["data"]["id"]

    cust_res = await client.get(
        f"/api/v1/documents/{xlsx_id}/structured-preview",
        params={"sheet_name": "Customers"},
        headers=headers,
    )
    assert cust_res.status_code == 200
    assert cust_res.json()["data"]["selected_sheet"] == "Customers"
    assert cust_res.json()["data"]["summary"]["row_count"] == 2
    assert len(cust_res.json()["data"]["available_sheets"]) == 3

    empty_sheet_res = await client.get(
        f"/api/v1/documents/{xlsx_id}/structured-preview",
        params={"sheet_name": "EmptyNotes"},
        headers=headers,
    )
    assert empty_sheet_res.status_code == 200
    assert empty_sheet_res.json()["data"]["rows"] == []

    # 3. JSON, XML, DOCX, PDF (+ /raw binary), TXT structured previews
    other_samples = [
        ("config.json", b'[{"env":"prod","count":12},{"env":"dev","count":3}]', "json"),
        ("catalog.xml", b"<items><item id='1'><name>Sensor</name></item></items>", "xml"),
        ("brief.docx", _make_docx_table_bytes(), "docx"),
        ("tables.pdf", _make_pdf_table_bytes(), "pdf"),
        ("notes.txt", b"Plain readable line one\nLine two", "text"),
    ]
    for fname, blob, exp_viewer in other_samples:
        up = await client.post(
            "/api/v1/documents/upload",
            data={"project_id": project_id},
            files={"file": (fname, blob, "application/octet-stream")},
            headers=headers,
        )
        assert up.status_code == 201, f"{fname} failed: {up.text}"
        did = up.json()["data"]["id"]
        prev = await client.get(f"/api/v1/documents/{did}/structured-preview", headers=headers)
        assert prev.status_code == 200, prev.text
        pdata = prev.json()["data"]
        assert pdata["viewer_type"] == exp_viewer
        if exp_viewer == "docx":
            assert len(pdata.get("docx_blocks", [])) >= 2
        if exp_viewer == "pdf":
            raw_pdf = await client.get(f"/api/v1/documents/{did}/raw", headers=headers)
            assert raw_pdf.status_code == 200
            assert raw_pdf.content.startswith(b"%PDF-")
