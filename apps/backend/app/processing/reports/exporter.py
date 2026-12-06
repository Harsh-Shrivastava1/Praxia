"""Enterprise PDF, DOCX, multi-sheet Excel, CSV, and ZIP report exporters."""

from __future__ import annotations

import csv
import io
import re
import textwrap
import zipfile
from typing import Any

import openpyxl
import pymupdf as fitz
from docx import Document as DocxDocument
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.core.exceptions.errors import ValidationFailedError
from app.processing.datasets.engine import render_chart_png


def _clean_plain_text(value: object) -> str:
    """Remove stray Markdown markers so reports always read like polished executive prose."""
    text = str(value or "")
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    text = re.sub(r"(?<!\S)\*(.+?)\*(?!\S)", r"\1", text)
    text = re.sub(r"__(.+?)__", r"\1", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"^#{1,6}\s+", "", text, flags=re.MULTILINE)
    return text.strip()


def _safe_spreadsheet_cell(value: object) -> Any:
    """Preserve real numeric/bool values cleanly while neutralizing string formula injection."""
    if value is None:
        return ""
    if isinstance(value, (int, float, bool)):
        return value
    text = str(value)
    if text and text[0] in {"=", "+", "-", "@", "\t", "\r"}:
        return f"'{text}"
    return text


def _extract_bundle_metadata(sections: list[dict[str, Any]]) -> dict[str, Any]:
    bundle: dict[str, Any] = {
        "kpis": [],
        "charts": [],
        "tables": [],
        "stat_rows": [],
        "category_rows": [],
        "trend_rows": [],
        "quality_rows": [],
        "raw_columns": [],
        "raw_rows": [],
    }
    for sec in sections:
        meta = sec.get("metadata") or sec.get("metadata_json") or {}
        if not isinstance(meta, dict):
            continue
        for key in (
            "kpis",
            "charts",
            "tables",
            "stat_rows",
            "category_rows",
            "trend_rows",
            "quality_rows",
        ):
            val = meta.get(key)
            if isinstance(val, list) and val and not bundle[key]:
                bundle[key] = val
        if isinstance(meta.get("raw_columns"), list) and meta["raw_columns"]:
            bundle["raw_columns"] = meta["raw_columns"]
        if isinstance(meta.get("raw_rows"), list) and meta["raw_rows"]:
            bundle["raw_rows"] = meta["raw_rows"]
    return bundle


def _render_pdf(
    *,
    title: str,
    report_type: str,
    owner_name: str,
    created_label: str,
    sections: list[dict[str, Any]],
    references: list[str],
    bundle: dict[str, Any],
) -> bytes:
    doc = fitz.open()
    page_w, page_h = 595.0, 842.0  # A4 portrait points
    margin_x = 46.0
    content_w = page_w - 2 * margin_x

    # 1. Cover Page
    cover = doc.new_page(width=page_w, height=page_h)
    cover.draw_rect(fitz.Rect(0, 0, page_w, 110), color=None, fill=(0.114, 0.306, 0.847))  # #1d4ed8
    cover.insert_text(
        (margin_x, 48),
        "PRAXIA ENTERPRISE INTELLIGENCE",
        fontsize=11,
        fontname="helv",
        color=(0.86, 0.92, 1.0),
    )
    cover.insert_text(
        (margin_x, 78),
        f"{report_type.upper()} REPORT",
        fontsize=18,
        fontname="hebo",
        color=(1, 1, 1),
    )

    y_cov = 170.0
    for wrapped_title in textwrap.wrap(_clean_plain_text(title), width=36) or [title]:
        cover.insert_text(
            (margin_x, y_cov), wrapped_title, fontsize=22, fontname="hebo", color=(0.04, 0.04, 0.06)
        )
        y_cov += 28

    cover.draw_line(
        (margin_x, y_cov + 8), (page_w - margin_x, y_cov + 8), color=(0.88, 0.89, 0.91), width=1.2
    )
    y_cov += 34
    cover.insert_text(
        (margin_x, y_cov),
        f"Prepared by: {owner_name}",
        fontsize=11,
        fontname="helv",
        color=(0.35, 0.37, 0.42),
    )
    cover.insert_text(
        (margin_x, y_cov + 18),
        f"Generated: {created_label}",
        fontsize=11,
        fontname="helv",
        color=(0.35, 0.37, 0.42),
    )
    y_cov += 54

    kpis = list(bundle.get("kpis") or [])[:6]
    if kpis:
        cover.insert_text(
            (margin_x, y_cov),
            "KEY METRICS SNAPSHOT",
            fontsize=10,
            fontname="hebo",
            color=(0.114, 0.306, 0.847),
        )
        y_cov += 14
        card_w = (content_w - 20) / 3.0
        for idx, kpi in enumerate(kpis):
            col_idx = idx % 3
            row_idx = idx // 3
            cx = margin_x + col_idx * (card_w + 10)
            cy = y_cov + row_idx * 68
            rect = fitz.Rect(cx, cy, cx + card_w, cy + 58)
            cover.draw_rect(rect, color=(0.88, 0.89, 0.91), fill=(0.98, 0.985, 0.995), width=0.8)
            cover.insert_text(
                (cx + 10, cy + 18),
                str(kpi.get("label", ""))[:24],
                fontsize=8.5,
                fontname="helv",
                color=(0.42, 0.44, 0.49),
            )
            cover.insert_text(
                (cx + 10, cy + 40),
                str(kpi.get("value", ""))[:18],
                fontsize=13.5,
                fontname="hebo",
                color=(0.04, 0.04, 0.06),
            )
        y_cov += ((len(kpis) + 2) // 3) * 68 + 18

    # Table of Contents box on Cover
    cover.insert_text(
        (margin_x, y_cov), "CONTENTS", fontsize=10, fontname="hebo", color=(0.114, 0.306, 0.847)
    )
    y_cov += 18
    for idx, sec in enumerate(sections, start=1):
        sec_title = _clean_plain_text(sec.get("title", f"Section {idx}"))
        cover.insert_text(
            (margin_x + 6, y_cov),
            f"{idx}.  {sec_title}",
            fontsize=10.5,
            fontname="helv",
            color=(0.15, 0.16, 0.2),
        )
        y_cov += 18

    # 2. Content Pages
    page = doc.new_page(width=page_w, height=page_h)
    y = 64.0

    def ensure_space(needed: float) -> None:
        nonlocal page, y
        if y + needed > page_h - 56:
            page = doc.new_page(width=page_w, height=page_h)
            y = 64.0

    def draw_table_pdf(tbl_title: str, cols: list[str], rows: list[list[Any]]) -> None:
        nonlocal y
        if not cols or not rows:
            return
        max_cols = min(len(cols), 6)
        cols = cols[:max_cols]
        col_w = content_w / max_cols
        ensure_space(68)
        page.insert_text(
            (margin_x, y), tbl_title[:75], fontsize=11, fontname="hebo", color=(0.09, 0.1, 0.14)
        )
        y += 12
        # Header row
        page.draw_rect(
            fitz.Rect(margin_x, y, margin_x + content_w, y + 20),
            color=None,
            fill=(0.94, 0.96, 0.99),
        )
        for ci, c_name in enumerate(cols):
            page.insert_text(
                (margin_x + ci * col_w + 5, y + 13),
                str(c_name)[:18],
                fontsize=8.5,
                fontname="hebo",
                color=(0.1, 0.14, 0.22),
            )
        y += 20
        for ri, r in enumerate(rows[:18]):
            ensure_space(20)
            if ri % 2 == 1:
                page.draw_rect(
                    fitz.Rect(margin_x, y, margin_x + content_w, y + 18),
                    color=None,
                    fill=(0.98, 0.985, 0.99),
                )
            for ci in range(max_cols):
                val = r[ci] if ci < len(r) else ""
                page.insert_text(
                    (margin_x + ci * col_w + 5, y + 12),
                    str(val)[:20],
                    fontsize=8.5,
                    fontname="helv",
                    color=(0.18, 0.19, 0.23),
                )
            y += 18
        page.draw_line(
            (margin_x, y + 2), (margin_x + content_w, y + 2), color=(0.88, 0.89, 0.91), width=0.6
        )
        y += 16

    for idx, sec in enumerate(sections, start=1):
        sec_title = _clean_plain_text(sec.get("title", f"Section {idx}"))
        sec_text = _clean_plain_text(sec.get("content", ""))
        ensure_space(46)
        page.insert_text(
            (margin_x, y),
            f"{idx}. {sec_title}",
            fontsize=13.5,
            fontname="hebo",
            color=(0.114, 0.306, 0.847),
        )
        y += 6
        page.draw_line(
            (margin_x, y + 2), (margin_x + content_w, y + 2), color=(0.85, 0.89, 0.96), width=0.9
        )
        y += 16

        for raw_para in sec_text.splitlines():
            line = raw_para.strip()
            if not line:
                y += 6
                continue
            wrapped_lines = textwrap.wrap(line, width=90) or [""]
            for wl in wrapped_lines:
                ensure_space(16)
                page.insert_text(
                    (margin_x, y), wl, fontsize=9.8, fontname="helv", color=(0.12, 0.13, 0.16)
                )
                y += 14
        y += 10

    # Embedded High-Res Charts
    charts = list(bundle.get("charts") or [])[:4]
    for ch in charts:
        if not ch.get("series"):
            continue
        png_bytes = render_chart_png(ch, width=880, height=400)
        ensure_space(255)
        img_rect = fitz.Rect(margin_x, y, margin_x + content_w, y + 228)
        page.insert_image(img_rect, stream=png_bytes)
        y += 242

    # Structured Data Tables
    for tbl in list(bundle.get("tables") or [])[:5]:
        draw_table_pdf(
            str(tbl.get("title") or "Analytical Table"),
            list(tbl.get("columns") or []),
            list(tbl.get("rows") or []),
        )

    # References Section
    if references:
        ensure_space(40)
        page.insert_text(
            (margin_x, y),
            "Source References & Provenance",
            fontsize=12.5,
            fontname="hebo",
            color=(0.114, 0.306, 0.847),
        )
        y += 18
        for ref in references[:25]:
            for wl in textwrap.wrap(f"• {_clean_plain_text(ref)}", width=88):
                ensure_space(14)
                page.insert_text(
                    (margin_x + 4, y), wl, fontsize=9, fontname="helv", color=(0.3, 0.32, 0.37)
                )
                y += 13

    # Headers & Page Numbers across all pages
    total_pages = len(doc)
    for p_idx in range(total_pages):
        p = doc.load_page(p_idx)
        if p_idx > 0:
            p.insert_text(
                (margin_x, 30),
                _clean_plain_text(title)[:60],
                fontsize=8.5,
                fontname="helv",
                color=(0.45, 0.47, 0.52),
            )
            p.draw_line((margin_x, 36), (page_w - margin_x, 36), color=(0.9, 0.91, 0.93), width=0.6)
        p.draw_line(
            (margin_x, page_h - 36),
            (page_w - margin_x, page_h - 36),
            color=(0.9, 0.91, 0.93),
            width=0.6,
        )
        p.insert_text(
            (margin_x, page_h - 22),
            "Praxia Enterprise Data Intelligence",
            fontsize=8,
            fontname="helv",
            color=(0.5, 0.52, 0.57),
        )
        p.insert_text(
            (page_w - margin_x - 56, page_h - 22),
            f"Page {p_idx + 1} of {total_pages}",
            fontsize=8,
            fontname="helv",
            color=(0.5, 0.52, 0.57),
        )

    pdf_bytes = bytes(doc.tobytes())
    doc.close()
    return pdf_bytes


def _shade_docx_cell(cell: Any, hex_fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), hex_fill)
    tc_pr.append(shd)


def _render_docx(
    *,
    title: str,
    report_type: str,
    owner_name: str,
    created_label: str,
    sections: list[dict[str, Any]],
    references: list[str],
    bundle: dict[str, Any],
) -> bytes:
    docx = DocxDocument()

    # Running Header & Footer
    sec0 = docx.sections[0]
    header_p = sec0.header.paragraphs[0]
    header_p.text = f"Praxia Enterprise Report  |  {_clean_plain_text(title)}"
    footer_p = sec0.footer.paragraphs[0]
    footer_p.text = f"Prepared by {owner_name}  |  Generated {created_label}"

    h1 = docx.add_heading(_clean_plain_text(title), level=0)
    if h1.runs:
        h1.runs[0].font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)

    meta_p = docx.add_paragraph(
        f"Report Type: {report_type.title()}   |   Author: {owner_name}   |   Date: {created_label}"
    )
    meta_p.paragraph_format.space_after = Pt(12)

    # KPI Scorecard Table
    kpis = list(bundle.get("kpis") or [])[:6]
    if kpis:
        docx.add_heading("Key Performance Indicators", level=2)
        ktbl = docx.add_table(rows=1, cols=2)
        ktbl.style = "Table Grid"
        hdr = ktbl.rows[0].cells
        hdr[0].text = "Metric"
        hdr[1].text = "Value"
        _shade_docx_cell(hdr[0], "EFF6FF")
        _shade_docx_cell(hdr[1], "EFF6FF")
        for kpi in kpis:
            row_cells = ktbl.add_row().cells
            row_cells[0].text = str(kpi.get("label", ""))
            row_cells[1].text = str(kpi.get("value", ""))
        docx.add_paragraph("")

    # Narrative Sections
    for idx, sec in enumerate(sections, start=1):
        docx.add_heading(f"{idx}. {_clean_plain_text(sec.get('title', 'Section'))}", level=1)
        content = _clean_plain_text(sec.get("content", ""))
        for line in content.splitlines():
            if line.strip():
                p = docx.add_paragraph(line.strip())
                p.paragraph_format.space_after = Pt(6)

    # Charts
    charts = list(bundle.get("charts") or [])[:4]
    if charts:
        docx.add_heading("Visualizations", level=1)
        for ch in charts:
            if not ch.get("series"):
                continue
            png_bytes = render_chart_png(ch, width=880, height=400)
            docx.add_picture(io.BytesIO(png_bytes), width=Inches(6.2))
            cap = docx.add_paragraph(str(ch.get("title", "Chart")))
            if cap.runs:
                cap.runs[0].italic = True

    # Data Tables
    for tbl_data in list(bundle.get("tables") or [])[:5]:
        cols = list(tbl_data.get("columns") or [])[:7]
        rows = list(tbl_data.get("rows") or [])[:25]
        if not cols or not rows:
            continue
        docx.add_heading(str(tbl_data.get("title") or "Supporting Data"), level=2)
        wtbl = docx.add_table(rows=1, cols=len(cols))
        wtbl.style = "Table Grid"
        for ci, c_name in enumerate(cols):
            wtbl.rows[0].cells[ci].text = str(c_name)
            _shade_docx_cell(wtbl.rows[0].cells[ci], "F1F5F9")
        for r in rows:
            cells = wtbl.add_row().cells
            for ci in range(len(cols)):
                cells[ci].text = str(r[ci] if ci < len(r) else "")
        docx.add_paragraph("")

    if references:
        docx.add_heading("Source References", level=1)
        for ref in references:
            docx.add_paragraph(_clean_plain_text(ref), style="List Bullet")

    buf = io.BytesIO()
    docx.save(buf)
    return buf.getvalue()


def _style_excel_sheet(ws: Any, headers: list[str], *, freeze_row: int = 2) -> None:
    hdr_fill = PatternFill(start_color="1D4ED8", end_color="1D4ED8", fill_type="solid")
    hdr_font = Font(bold=True, color="FFFFFF", size=10)
    thin = Side(border_style="thin", color="E4E4E7")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    for ci in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=ci)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.alignment = Alignment(horizontal="left", vertical="center")
        cell.border = border
    if freeze_row > 1:
        ws.freeze_panes = f"A{freeze_row}"
    if ws.max_row >= 1 and len(headers) >= 1:
        ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{ws.max_row}"

    for ci in range(1, len(headers) + 1):
        max_len = len(str(headers[ci - 1]))
        for ri in range(2, min(ws.max_row + 1, 80)):
            val = ws.cell(row=ri, column=ci).value
            if val is not None:
                max_len = max(max_len, min(48, len(str(val))))
        ws.column_dimensions[get_column_letter(ci)].width = max(12, max_len + 4)


def _render_xlsx(
    *,
    title: str,
    report_type: str,
    owner_name: str,
    created_label: str,
    sections: list[dict[str, Any]],
    references: list[str],
    bundle: dict[str, Any],
) -> bytes:
    wb = openpyxl.Workbook()

    # 1. Dashboard Sheet with Real KPIs & Embedded Excel Charts
    ws_dash = wb.active
    assert ws_dash is not None
    ws_dash.title = "Dashboard"
    ws_dash.append(["Metric", "Value", "Context"])
    ws_dash.append(["Report Title", _safe_spreadsheet_cell(_clean_plain_text(title)), report_type])
    ws_dash.append(["Prepared By", _safe_spreadsheet_cell(owner_name), created_label])
    for kpi in list(bundle.get("kpis") or []):
        ws_dash.append(
            [
                _safe_spreadsheet_cell(kpi.get("label", "")),
                _safe_spreadsheet_cell(kpi.get("value", "")),
                _safe_spreadsheet_cell(kpi.get("sublabel", "")),
            ]
        )
    _style_excel_sheet(ws_dash, ["Metric", "Value", "Context"])

    # 2. Executive Summary & Sections
    ws_exec = wb.create_sheet("Executive_Summary")
    ws_exec.append(["Section Kind", "Title", "Content"])
    for sec in sections:
        ws_exec.append(
            [
                _safe_spreadsheet_cell(sec.get("kind", "")),
                _safe_spreadsheet_cell(_clean_plain_text(sec.get("title", ""))),
                _safe_spreadsheet_cell(_clean_plain_text(sec.get("content", ""))),
            ]
        )
    _style_excel_sheet(ws_exec, ["Section Kind", "Title", "Content"])

    # 3. Statistical Analysis Sheet (with real Excel AVERAGE/SUM summary formula)
    stat_rows = list(bundle.get("stat_rows") or [])
    if stat_rows:
        ws_stats = wb.create_sheet("Statistical_Analysis")
        headers = [
            "Column",
            "Type",
            "Semantic_Role",
            "Count",
            "Sum",
            "Mean",
            "Median",
            "Min",
            "Max",
            "Std_Dev",
            "Missing",
        ]
        ws_stats.append(headers)
        for r in stat_rows:
            ws_stats.append(
                [
                    _safe_spreadsheet_cell(r.get("name")),
                    _safe_spreadsheet_cell(r.get("inferred_type")),
                    _safe_spreadsheet_cell(r.get("semantic_type")),
                    _safe_spreadsheet_cell(r.get("count")),
                    _safe_spreadsheet_cell(r.get("sum")),
                    _safe_spreadsheet_cell(r.get("mean")),
                    _safe_spreadsheet_cell(r.get("median")),
                    _safe_spreadsheet_cell(r.get("min")),
                    _safe_spreadsheet_cell(r.get("max")),
                    _safe_spreadsheet_cell(r.get("std_dev")),
                    _safe_spreadsheet_cell(r.get("missing_count")),
                ]
            )
        end_row = ws_stats.max_row
        if end_row >= 2:
            ws_stats.append(
                [
                    "TOTAL / AVG SUMMARY",
                    "",
                    "",
                    f"=AVERAGE(D2:D{end_row})",
                    f"=SUM(E2:E{end_row})",
                    "",
                    "",
                    "",
                    "",
                    "",
                    f"=SUM(K2:K{end_row})",
                ]
            )
        _style_excel_sheet(ws_stats, headers)

    # 4. Category Analysis Sheet (with real Excel =SUM & % Share formula!)
    cat_rows = list(bundle.get("category_rows") or [])
    if cat_rows:
        ws_cat = wb.create_sheet("Category_Analysis")
        c_headers = ["Category", "Metric_Value", "Records", "Share_Formula_Pct"]
        ws_cat.append(c_headers)
        data_end = 1 + len(cat_rows)
        total_row = data_end + 1
        for idx, r in enumerate(cat_rows, start=2):
            ws_cat.append(
                [
                    _safe_spreadsheet_cell(r.get("label")),
                    _safe_spreadsheet_cell(r.get("value")),
                    _safe_spreadsheet_cell(r.get("records", "")),
                    f"=B{idx}/$B${total_row}",
                ]
            )
            ws_cat.cell(row=idx, column=4).number_format = "0.0%"
        ws_cat.append(
            ["TOTAL", f"=SUM(B2:B{data_end})", f"=SUM(C2:C{data_end})", f"=SUM(D2:D{data_end})"]
        )
        _style_excel_sheet(ws_cat, c_headers)

    # 5. Time Trends Sheet
    trend_rows = list(bundle.get("trend_rows") or [])
    if trend_rows:
        ws_tr = wb.create_sheet("Time_Trends")
        t_headers = ["Period", "Value", "Moving_Avg_3", "Period_Change_Pct"]
        ws_tr.append(t_headers)
        for r in trend_rows:
            ws_tr.append(
                [
                    _safe_spreadsheet_cell(r.get("period")),
                    _safe_spreadsheet_cell(r.get("value")),
                    _safe_spreadsheet_cell(r.get("moving_avg_3")),
                    _safe_spreadsheet_cell(r.get("period_change_pct")),
                ]
            )
        _style_excel_sheet(ws_tr, t_headers)

    # 6. Data Quality Sheet
    quality_rows = list(bundle.get("quality_rows") or [])
    if quality_rows:
        ws_q = wb.create_sheet("Data_Quality")
        q_headers = [
            "Severity",
            "Category",
            "Column",
            "Affected_Records",
            "Issue",
            "Recommendation",
        ]
        ws_q.append(q_headers)
        for r in quality_rows:
            ws_q.append(
                [
                    _safe_spreadsheet_cell(r.get("severity")),
                    _safe_spreadsheet_cell(r.get("category")),
                    _safe_spreadsheet_cell(r.get("column") or "Dataset"),
                    _safe_spreadsheet_cell(r.get("affected_records")),
                    _safe_spreadsheet_cell(r.get("message")),
                    _safe_spreadsheet_cell(r.get("recommended_action")),
                ]
            )
        _style_excel_sheet(ws_q, q_headers)

    # 7. Chart Data + Live Embedded Excel Charts on Dashboard
    charts = list(bundle.get("charts") or [])[:3]
    if charts:
        ws_cd = wb.create_sheet("Chart_Data")
        ws_cd.append(["Chart_Title", "Label", "Value"])
        dash_anchor_row = 12
        for ch_idx, ch in enumerate(charts):
            series = list(ch.get("series") or [])[:20]
            if not series:
                continue
            xk = str(ch.get("x_key") or "name")
            yk = str(ch.get("y_key") or "value")
            if yk not in series[0]:
                yk = next((k for k in series[0] if k != xk), yk)
            start_r = ws_cd.max_row + 1
            for r in series:
                ws_cd.append(
                    [
                        _safe_spreadsheet_cell(ch.get("title", f"Chart {ch_idx + 1}")),
                        _safe_spreadsheet_cell(r.get(xk, "")),
                        _safe_spreadsheet_cell(r.get(yk, 0)),
                    ]
                )
            end_r = ws_cd.max_row
            excel_chart: BarChart | LineChart = (
                LineChart()
                if str(ch.get("chart_type", "")).lower() in {"line", "area", "multi_line"}
                else BarChart()
            )
            excel_chart.title = str(ch.get("title") or "Chart")
            data_ref = Reference(ws_cd, min_col=3, min_row=start_r, max_row=end_r)
            cats_ref = Reference(ws_cd, min_col=2, min_row=start_r, max_row=end_r)
            excel_chart.add_data(data_ref, titles_from_data=False)
            excel_chart.set_categories(cats_ref)
            excel_chart.legend = None
            excel_chart.width = 16
            excel_chart.height = 8
            ws_dash.add_chart(excel_chart, f"E{dash_anchor_row}")
            dash_anchor_row += 17
        _style_excel_sheet(ws_cd, ["Chart_Title", "Label", "Value"])

    # 8. Raw Data Sheet (capped safely at 10,000 rows per export)
    raw_cols = list(bundle.get("raw_columns") or [])
    raw_rows = list(bundle.get("raw_rows") or [])[:10000]
    if raw_cols and raw_rows:
        ws_raw = wb.create_sheet("Raw_Data")
        ws_raw.append([_safe_spreadsheet_cell(c) for c in raw_cols])
        for row_dict in raw_rows:
            ws_raw.append([_safe_spreadsheet_cell(row_dict.get(c)) for c in raw_cols])
        _style_excel_sheet(ws_raw, [str(c) for c in raw_cols])

    if references:
        ws_ref = wb.create_sheet("References")
        ws_ref.append(["Reference"])
        for ref in references:
            ws_ref.append([_safe_spreadsheet_cell(_clean_plain_text(ref))])
        _style_excel_sheet(ws_ref, ["Reference"])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _render_zip_csv_bundle(
    *,
    title: str,
    sections: list[dict[str, Any]],
    references: list[str],
    bundle: dict[str, Any],
) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        s_buf = io.StringIO()
        w = csv.writer(s_buf)
        w.writerow(["Report Title", "Section Kind", "Section Title", "Content"])
        for s in sections:
            w.writerow(
                [
                    _safe_spreadsheet_cell(_clean_plain_text(title)),
                    _safe_spreadsheet_cell(s.get("kind", "")),
                    _safe_spreadsheet_cell(_clean_plain_text(s.get("title", ""))),
                    _safe_spreadsheet_cell(_clean_plain_text(s.get("content", ""))),
                ]
            )
        for ref in references:
            w.writerow(
                [
                    _safe_spreadsheet_cell(title),
                    "reference",
                    "Citation",
                    _safe_spreadsheet_cell(ref),
                ]
            )
        zf.writestr("executive_summary.csv", s_buf.getvalue().encode("utf-8"))

        if bundle.get("category_rows"):
            cb = io.StringIO()
            cw = csv.writer(cb)
            cw.writerow(["Category", "Value", "Records"])
            for r in bundle["category_rows"]:
                cw.writerow(
                    [
                        _safe_spreadsheet_cell(r.get("label")),
                        _safe_spreadsheet_cell(r.get("value")),
                        _safe_spreadsheet_cell(r.get("records", "")),
                    ]
                )
            zf.writestr("category_analysis.csv", cb.getvalue().encode("utf-8"))

        if bundle.get("trend_rows"):
            tb = io.StringIO()
            tw = csv.writer(tb)
            tw.writerow(["Period", "Value", "Moving_Avg_3", "Period_Change_Pct"])
            for r in bundle["trend_rows"]:
                tw.writerow(
                    [
                        _safe_spreadsheet_cell(r.get("period")),
                        _safe_spreadsheet_cell(r.get("value")),
                        _safe_spreadsheet_cell(r.get("moving_avg_3")),
                        _safe_spreadsheet_cell(r.get("period_change_pct")),
                    ]
                )
            zf.writestr("time_trends.csv", tb.getvalue().encode("utf-8"))

        if bundle.get("raw_columns") and bundle.get("raw_rows"):
            rb = io.StringIO()
            rw = csv.writer(rb)
            cols = list(bundle["raw_columns"])
            rw.writerow([_safe_spreadsheet_cell(c) for c in cols])
            for row_dict in list(bundle["raw_rows"])[:10000]:
                rw.writerow([_safe_spreadsheet_cell(row_dict.get(c)) for c in cols])
            zf.writestr("raw_data.csv", rb.getvalue().encode("utf-8"))

    return buf.getvalue()


def render_report_export(
    *,
    title: str,
    report_type: str,
    sections: list[dict[str, Any]],
    references: list[str],
    export_format: str,
    owner_name: str = "Workspace Member",
    created_label: str = "",
    raw_dataset_bundle: dict[str, Any] | None = None,
) -> tuple[bytes, str, str]:
    """Render report into enterprise PDF, DOCX, Excel, CSV, or ZIP CSV archive."""
    fmt = export_format.lower().strip()
    bundle = _extract_bundle_metadata(sections)
    if raw_dataset_bundle:
        for k, v in raw_dataset_bundle.items():
            if v:
                bundle[k] = v

    if fmt == "pdf":
        return (
            _render_pdf(
                title=title,
                report_type=report_type,
                owner_name=owner_name,
                created_label=created_label,
                sections=sections,
                references=references,
                bundle=bundle,
            ),
            "application/pdf",
            "pdf",
        )

    if fmt == "docx":
        return (
            _render_docx(
                title=title,
                report_type=report_type,
                owner_name=owner_name,
                created_label=created_label,
                sections=sections,
                references=references,
                bundle=bundle,
            ),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "docx",
        )

    if fmt == "xlsx":
        return (
            _render_xlsx(
                title=title,
                report_type=report_type,
                owner_name=owner_name,
                created_label=created_label,
                sections=sections,
                references=references,
                bundle=bundle,
            ),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "xlsx",
        )

    if fmt == "zip":
        return (
            _render_zip_csv_bundle(
                title=title, sections=sections, references=references, bundle=bundle
            ),
            "application/zip",
            "zip",
        )

    if fmt == "csv":
        buf_str = io.StringIO()
        writer = csv.writer(buf_str)
        writer.writerow(["Section Kind", "Title", "Content"])
        for s in sections:
            writer.writerow(
                [
                    _safe_spreadsheet_cell(s.get("kind", "")),
                    _safe_spreadsheet_cell(_clean_plain_text(s.get("title", ""))),
                    _safe_spreadsheet_cell(_clean_plain_text(s.get("content", ""))),
                ]
            )
        if bundle.get("category_rows"):
            writer.writerow([])
            writer.writerow(["Category Analysis", "Metric Value", "Records"])
            for cr in bundle["category_rows"]:
                writer.writerow(
                    [
                        _safe_spreadsheet_cell(cr.get("label")),
                        _safe_spreadsheet_cell(cr.get("value")),
                        _safe_spreadsheet_cell(cr.get("records", "")),
                    ]
                )
        if bundle.get("trend_rows"):
            writer.writerow([])
            writer.writerow(["Period", "Value", "Moving Avg 3"])
            for tr in bundle["trend_rows"]:
                writer.writerow(
                    [
                        _safe_spreadsheet_cell(tr.get("period")),
                        _safe_spreadsheet_cell(tr.get("value")),
                        _safe_spreadsheet_cell(tr.get("moving_avg_3")),
                    ]
                )
        for ref in references:
            writer.writerow(["reference", "Citation", _safe_spreadsheet_cell(ref)])
        return buf_str.getvalue().encode("utf-8"), "text/csv", "csv"

    raise ValidationFailedError(
        f"Unsupported export format '{export_format}'. Supported: pdf, docx, csv, xlsx, zip"
    )
