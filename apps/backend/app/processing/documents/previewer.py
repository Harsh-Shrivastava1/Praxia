"""Structured file-aware preview generator for Praxia Documents."""

from __future__ import annotations

import io
import json
import math
from collections import OrderedDict
from contextlib import suppress
from pathlib import Path
from typing import Any

import openpyxl
import pandas as pd
import pymupdf as fitz
from docx import Document as DocxDocument
from lxml import etree  # type: ignore[import-untyped]
from PIL import Image

from app.processing.datasets.ingestion import LoadedDatasetPayload, load_universal_dataset
from app.processing.datasets.profiler import ProfiledDataset, profile_dataframe
from app.shared.pagination import build_paginated_data

SPREADSHEET_FORMATS = {"csv", "tsv", "xls", "xlsx", "xlsm", "parquet", "sqlite", "db", "sql"}
DATASET_CAPABLE_FORMATS = SPREADSHEET_FORMATS | {"json", "jsonl", "xml"}

# Bounded in-memory cache so server-side pagination/sorting over large CSV/XLSX stays fast
_MAX_CACHE_ENTRIES = 12
_PREVIEW_CACHE: OrderedDict[tuple[str, str, str], tuple[LoadedDatasetPayload, ProfiledDataset]] = (
    OrderedDict()
)


def _json_safe_cell(val: Any) -> Any:
    if val is None:
        return None
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, str)):
        return val
    if isinstance(val, float):
        return None if (math.isnan(val) or math.isinf(val)) else round(val, 4)
    with suppress(Exception):
        if pd.isna(val):
            return None
    return str(val)


def _load_cached_table(
    *,
    cache_key: tuple[str, str, str],
    raw_bytes: bytes,
    file_format: str,
    selected_sheet: str | None,
) -> tuple[LoadedDatasetPayload, ProfiledDataset]:
    if cache_key in _PREVIEW_CACHE:
        _PREVIEW_CACHE.move_to_end(cache_key)
        return _PREVIEW_CACHE[cache_key]

    loaded = load_universal_dataset(raw_bytes, file_format, selected_sheet=selected_sheet)
    profile = profile_dataframe(loaded.dataframe, preview_limit=0)
    _PREVIEW_CACHE[cache_key] = (loaded, profile)
    while len(_PREVIEW_CACHE) > _MAX_CACHE_ENTRIES:
        _PREVIEW_CACHE.popitem(last=False)
    return loaded, profile


def _slice_dataframe_page(
    loaded: LoadedDatasetPayload,
    profile: ProfiledDataset,
    *,
    page: int,
    page_size: int,
    search: str | None,
    sort_by: str | None,
    sort_dir: str,
    filter_col: str | None,
    filter_val: str | None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    df = loaded.dataframe
    if filter_col and filter_col in df.columns and filter_val is not None and filter_val.strip():
        needle = filter_val.strip().lower()
        df = df[
            df[filter_col].astype(str).str.lower().str.contains(needle, regex=False, na=False)
        ]
    if search and search.strip():
        needle = search.strip().lower()
        str_df = df.astype(str)
        mask = str_df.apply(
            lambda col: col.str.lower().str.contains(needle, regex=False, na=False)
        ).any(axis=1)
        df = df[mask]
    if sort_by and sort_by in df.columns:
        df = df.sort_values(by=sort_by, ascending=(sort_dir != "desc"), na_position="last")

    total = int(len(df))
    start = (page - 1) * page_size
    slice_df = df.iloc[start : start + page_size]
    rows = [
        {str(k): _json_safe_cell(v) for k, v in rec.items()}
        for rec in slice_df.to_dict(orient="records")
    ]
    paginated = build_paginated_data(rows, page=page, page_size=page_size, total=total)

    cols = [
        {
            "name": c.get("name"),
            "inferred_type": c.get("inferred_type", "string"),
            "semantic_type": c.get("semantic_type"),
            "is_identifier": bool(c.get("is_identifier", False)),
            "is_sensitive": bool(c.get("is_sensitive", False)),
            "missing_count": int(c.get("missing_count", 0) or 0),
            "null_pct": float(c.get("null_pct", 0.0) or 0.0),
            "unique_count": int(c.get("unique_count", 0) or 0),
            "duplicate_count": int(c.get("duplicate_count", 0) or 0),
            "mean": (c.get("stats") or {}).get("mean"),
            "min": (c.get("stats") or {}).get("min"),
            "max": (c.get("stats") or {}).get("max"),
        }
        for c in profile.columns
    ]
    return cols, {
        "rows": paginated["items"],
        "pagination": {
            "page": paginated["page"],
            "page_size": paginated["page_size"],
            "total": paginated["total"],
            "total_pages": paginated["total_pages"],
        },
    }


def _clip_json_structure(obj: Any, *, depth: int = 0, max_items: int = 120) -> Any:
    if depth > 6:
        return "..."
    if isinstance(obj, list):
        clipped = [_clip_json_structure(x, depth=depth + 1, max_items=40) for x in obj[:max_items]]
        if len(obj) > max_items:
            clipped.append({"_notice": f"... {len(obj) - max_items} additional items omitted"})
        return clipped
    if isinstance(obj, dict):
        items = list(obj.items())[:80]
        return {str(k): _clip_json_structure(v, depth=depth + 1, max_items=40) for k, v in items}
    return obj


def _xml_element_to_dict(elem: Any, *, depth: int = 0, max_children: int = 60) -> dict[str, Any]:
    tag_name = str(elem.tag).split("}")[-1] if hasattr(elem, "tag") else "node"
    children_list = [ch for ch in elem if isinstance(getattr(ch, "tag", None), str)]
    children_dicts = (
        [_xml_element_to_dict(ch, depth=depth + 1) for ch in children_list[:max_children]]
        if depth < 5
        else []
    )
    node: dict[str, Any] = {
        "tag": tag_name,
        "attributes": {str(k): str(v) for k, v in (elem.attrib or {}).items()},
        "text": (elem.text or "").strip(),
        "children": children_dicts,
        "truncated_children": max(0, len(children_list) - max_children),
    }
    return node


def _extract_docx_blocks(raw_bytes: bytes) -> list[dict[str, Any]]:
    doc = DocxDocument(io.BytesIO(raw_bytes))
    blocks: list[dict[str, Any]] = []
    # Preserve order across paragraphs and tables via underlying XML body iteration
    tbl_map = {tbl._tbl: tbl for tbl in doc.tables}
    para_map = {p._p: p for p in doc.paragraphs}

    for child in doc.element.body:
        if child in para_map:
            para = para_map[child]
            txt = para.text.strip()
            if not txt:
                continue
            style = (para.style.name or "") if para.style else ""
            if style.startswith("Heading"):
                level_digit = "".join(c for c in style if c.isdigit())
                level = int(level_digit) if level_digit else 2
                blocks.append({"type": "heading", "level": min(4, max(1, level)), "text": txt})
            elif "List" in style:
                blocks.append({"type": "list_item", "text": txt})
            else:
                blocks.append({"type": "paragraph", "text": txt})
        elif child in tbl_map:
            tbl = tbl_map[child]
            rows_data: list[list[str]] = []
            for row in tbl.rows[:100]:
                rows_data.append([cell.text.strip() for cell in row.cells])
            if rows_data:
                blocks.append({"type": "table", "rows": rows_data})
    return blocks


def build_structured_document_preview(
    *,
    document_id: str,
    updated_at_iso: str,
    filename: str,
    mime_type: str,
    size_bytes: int,
    processing_status: str,
    summary_text: str,
    raw_bytes: bytes,
    outline: list[dict[str, Any]],
    preview_pages: list[dict[str, Any]],
    linked_dataset_id: str | None = None,
    page: int = 1,
    page_size: int = 50,
    search: str | None = None,
    sort_by: str | None = None,
    sort_dir: str = "asc",
    filter_col: str | None = None,
    filter_val: str | None = None,
    sheet_name: str | None = None,
) -> dict[str, Any]:
    """Produce a file-aware preview payload with server pagination for tabular documents."""
    ext = Path(filename).suffix.lower().lstrip(".")
    base_summary: dict[str, Any] = {
        "row_count": None,
        "column_count": None,
        "missing_count": None,
        "duplicate_count": None,
        "completeness_pct": None,
        "quality_score": None,
        "processing_status": processing_status,
        "file_format": ext or "bin",
        "size_bytes": size_bytes,
        "description": summary_text or "",
    }

    if ext in SPREADSHEET_FORMATS:
        from app.core.exceptions.errors import BadRequestError

        cache_key = (document_id, updated_at_iso, sheet_name or "__default__")
        try:
            loaded, profile = _load_cached_table(
                cache_key=cache_key,
                raw_bytes=raw_bytes,
                file_format=ext,
                selected_sheet=sheet_name,
            )
        except BadRequestError:
            # Handle empty Excel worksheets gracefully while preserving worksheet tabs
            if ext in {"xlsx", "xlsm"}:
                sheets_meta: list[dict[str, Any]] = []
                with suppress(Exception):
                    wb = openpyxl.load_workbook(
                        io.BytesIO(raw_bytes), read_only=True, data_only=True
                    )
                    try:
                        for sname in wb.sheetnames:
                            ws = wb[sname]
                            row_cnt = ws.max_row or 0
                            col_cnt = ws.max_column or 0
                            sheets_meta.append(
                                {
                                    "name": sname,
                                    "has_data": row_cnt > 0 and col_cnt > 0,
                                    "rows": max(0, row_cnt - 1) if row_cnt > 0 else 0,
                                    "sample_cols": col_cnt,
                                }
                            )
                    finally:
                        wb.close()
                base_summary.update(
                    {
                        "row_count": 0,
                        "column_count": 0,
                        "missing_count": 0,
                        "duplicate_count": 0,
                        "completeness_pct": 100.0,
                        "quality_score": None,
                    }
                )
                return {
                    "viewer_type": "spreadsheet",
                    "file_format": ext,
                    "filename": filename,
                    "mime_type": mime_type,
                    "linked_dataset_id": linked_dataset_id,
                    "selected_sheet": sheet_name or (sheets_meta[0]["name"] if sheets_meta else None),
                    "available_sheets": sheets_meta,
                    "summary": base_summary,
                    "columns": [],
                    "rows": [],
                    "pagination": {
                        "page": 1,
                        "page_size": page_size,
                        "total": 0,
                        "total_pages": 1,
                    },
                }
            raise
        total_missing = int(sum(int(c.get("missing_count", 0) or 0) for c in profile.columns))
        q_score = float(profile.quality_report.get("quality_score", profile.completeness_pct))
        base_summary.update(
            {
                "row_count": profile.row_count,
                "column_count": profile.column_count,
                "missing_count": total_missing,
                "duplicate_count": profile.duplicate_count,
                "completeness_pct": profile.completeness_pct,
                "quality_score": round(q_score, 1),
            }
        )
        cols, table_slice = _slice_dataframe_page(
            loaded,
            profile,
            page=page,
            page_size=page_size,
            search=search,
            sort_by=sort_by,
            sort_dir=sort_dir,
            filter_col=filter_col,
            filter_val=filter_val,
        )
        return {
            "viewer_type": "spreadsheet",
            "file_format": ext,
            "filename": filename,
            "mime_type": mime_type,
            "linked_dataset_id": linked_dataset_id,
            "selected_sheet": loaded.selected_sheet,
            "available_sheets": loaded.available_sheets,
            "summary": base_summary,
            "columns": cols,
            **table_slice,
        }

    if ext in {"json", "jsonl"}:
        text = raw_bytes.decode("utf-8", errors="replace").strip()
        if ext == "jsonl":
            parsed_obj: Any = [json.loads(line) for line in text.splitlines() if line.strip()]
        else:
            parsed_obj = json.loads(text or "null")
        total_items = len(parsed_obj) if isinstance(parsed_obj, (list, dict)) else 1
        table_payload: dict[str, Any] = {}
        with suppress(Exception):
            loaded, profile = _load_cached_table(
                cache_key=(document_id, updated_at_iso, "__json__"),
                raw_bytes=raw_bytes,
                file_format=ext,
                selected_sheet=None,
            )
            if profile.row_count > 0 and profile.column_count > 0:
                total_missing = int(sum(int(c.get("missing_count", 0) or 0) for c in profile.columns))
                base_summary.update(
                    {
                        "row_count": profile.row_count,
                        "column_count": profile.column_count,
                        "missing_count": total_missing,
                        "duplicate_count": profile.duplicate_count,
                        "completeness_pct": profile.completeness_pct,
                    }
                )
                cols, table_slice = _slice_dataframe_page(
                    loaded,
                    profile,
                    page=page,
                    page_size=page_size,
                    search=search,
                    sort_by=sort_by,
                    sort_dir=sort_dir,
                    filter_col=filter_col,
                    filter_val=filter_val,
                )
                table_payload = {"columns": cols, **table_slice}
        return {
            "viewer_type": "json",
            "file_format": ext,
            "filename": filename,
            "mime_type": mime_type,
            "linked_dataset_id": linked_dataset_id,
            "summary": base_summary,
            "json_data": _clip_json_structure(parsed_obj),
            "total_items": total_items,
            **table_payload,
        }

    if ext == "xml":
        parser = etree.XMLParser(resolve_entities=False, no_network=True, dtd_validation=False)
        root = etree.fromstring(raw_bytes, parser=parser)
        xml_tree = _xml_element_to_dict(root)
        table_payload = {}
        with suppress(Exception):
            loaded, profile = _load_cached_table(
                cache_key=(document_id, updated_at_iso, "__xml__"),
                raw_bytes=raw_bytes,
                file_format="xml",
                selected_sheet=None,
            )
            if profile.row_count > 0 and profile.column_count > 0:
                cols, table_slice = _slice_dataframe_page(
                    loaded,
                    profile,
                    page=page,
                    page_size=page_size,
                    search=search,
                    sort_by=sort_by,
                    sort_dir=sort_dir,
                    filter_col=filter_col,
                    filter_val=filter_val,
                )
                base_summary.update(
                    {"row_count": profile.row_count, "column_count": profile.column_count}
                )
                table_payload = {"columns": cols, **table_slice}
        return {
            "viewer_type": "xml",
            "file_format": "xml",
            "filename": filename,
            "mime_type": mime_type,
            "linked_dataset_id": linked_dataset_id,
            "summary": base_summary,
            "xml_tree": xml_tree,
            **table_payload,
        }

    if ext == "docx":
        blocks = _extract_docx_blocks(raw_bytes)
        return {
            "viewer_type": "docx",
            "file_format": "docx",
            "filename": filename,
            "mime_type": mime_type,
            "linked_dataset_id": linked_dataset_id,
            "summary": base_summary,
            "docx_blocks": blocks,
            "pages": preview_pages,
            "outline": outline,
        }

    if ext == "pdf":
        table_payload = {}
        with suppress(Exception):
            loaded, profile = _load_cached_table(
                cache_key=(document_id, updated_at_iso, sheet_name or "__pdf__"),
                raw_bytes=raw_bytes,
                file_format="pdf",
                selected_sheet=sheet_name,
            )
            if profile.row_count > 0 and profile.column_count > 0:
                cols, table_slice = _slice_dataframe_page(
                    loaded,
                    profile,
                    page=page,
                    page_size=page_size,
                    search=search,
                    sort_by=sort_by,
                    sort_dir=sort_dir,
                    filter_col=filter_col,
                    filter_val=filter_val,
                )
                base_summary.update(
                    {"row_count": profile.row_count, "column_count": profile.column_count}
                )
                table_payload = {
                    "selected_sheet": loaded.selected_sheet,
                    "available_sheets": loaded.available_sheets,
                    "columns": cols,
                    **table_slice,
                }
        pdf_pages = len(preview_pages)
        with suppress(Exception):
            pdf_doc = fitz.open(stream=raw_bytes, filetype="pdf")
            pdf_pages = len(pdf_doc)
            pdf_doc.close()
        return {
            "viewer_type": "pdf",
            "file_format": "pdf",
            "filename": filename,
            "mime_type": mime_type,
            "linked_dataset_id": linked_dataset_id,
            "summary": base_summary,
            "page_count": pdf_pages,
            "pages": preview_pages,
            "outline": outline,
            **table_payload,
        }

    if ext in {"png", "jpg", "jpeg", "webp"}:
        dims: dict[str, int] = {}
        with suppress(Exception):
            img = Image.open(io.BytesIO(raw_bytes))
            dims = {"width": img.width, "height": img.height}
        return {
            "viewer_type": "image",
            "file_format": ext,
            "filename": filename,
            "mime_type": mime_type,
            "linked_dataset_id": linked_dataset_id,
            "summary": base_summary,
            "image_meta": dims,
            "pages": preview_pages,
        }

    # TXT or other plain text document (with optional table detection if delimited/Markdown)
    text_body = raw_bytes.decode("utf-8", errors="replace")
    table_payload = {}
    with suppress(Exception):
        loaded, profile = _load_cached_table(
            cache_key=(document_id, updated_at_iso, "__txt__"),
            raw_bytes=raw_bytes,
            file_format="txt",
            selected_sheet=None,
        )
        if profile.row_count >= 2 and profile.column_count >= 2:
            cols, table_slice = _slice_dataframe_page(
                loaded,
                profile,
                page=page,
                page_size=page_size,
                search=search,
                sort_by=sort_by,
                sort_dir=sort_dir,
                filter_col=filter_col,
                filter_val=filter_val,
            )
            base_summary.update(
                {"row_count": profile.row_count, "column_count": profile.column_count}
            )
            table_payload = {"columns": cols, **table_slice}
    return {
        "viewer_type": "text",
        "file_format": ext or "txt",
        "filename": filename,
        "mime_type": mime_type,
        "linked_dataset_id": linked_dataset_id,
        "summary": base_summary,
        "text_content": text_body[:200_000],
        "text_truncated": len(text_body) > 200_000,
        "pages": preview_pages,
        **table_payload,
    }
