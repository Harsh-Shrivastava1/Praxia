"""Universal multi-format dataset parser, validator, cleaner, and compatibility joiner."""

from __future__ import annotations

import csv
import io
import json
import re
import sqlite3
import tempfile
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import duckdb
import openpyxl
import pandas as pd
import pymupdf as fitz
from docx import Document as DocxDocument
from lxml import etree  # type: ignore[import-untyped]

from app.core.exceptions.errors import BadRequestError, ValidationFailedError
from app.shared.utilities import sanitize_filename

DATASET_EXTENSION_MIMES: dict[str, str] = {
    "csv": "text/csv",
    "tsv": "text/tab-separated-values",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
    "json": "application/json",
    "jsonl": "application/x-ndjson",
    "parquet": "application/vnd.apache.parquet",
    "xml": "application/xml",
    "sqlite": "application/vnd.sqlite3",
    "db": "application/vnd.sqlite3",
    "sql": "application/sql",
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain",
}

DATASET_ALLOWED_EXTENSIONS: frozenset[str] = frozenset(DATASET_EXTENSION_MIMES.keys())


@dataclass(frozen=True, slots=True)
class ValidatedDatasetUpload:
    safe_filename: str
    extension: str
    detected_mime_type: str
    size_bytes: int


@dataclass(slots=True)
class LoadedDatasetPayload:
    dataframe: pd.DataFrame
    selected_sheet: str | None = None
    available_sheets: list[dict[str, Any]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    source_notes: dict[str, Any] = field(default_factory=dict)


def validate_dataset_upload(*, filename: str, raw_bytes: bytes) -> ValidatedDatasetUpload:
    """Validate dataset extension, non-emptiness, and magic bytes without executing payloads."""
    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower().lstrip(".")
    if ext not in DATASET_ALLOWED_EXTENSIONS:
        raise ValidationFailedError(
            f"Unsupported dataset format '.{ext or 'none'}'. Supported formats: "
            f"{', '.join(sorted(DATASET_ALLOWED_EXTENSIONS))}.",
            code="UNSUPPORTED_FILE_EXTENSION",
        )

    if len(raw_bytes) == 0:
        raise BadRequestError("Uploaded dataset file is empty", code="EMPTY_FILE")

    header = raw_bytes[:32]

    if ext == "pdf" and not raw_bytes.startswith(b"%PDF-"):
        raise ValidationFailedError(
            "File signature does not match a valid PDF document.",
            code="INVALID_FILE_SIGNATURE",
        )
    elif ext in {"xlsx", "xlsm", "docx"}:
        if not raw_bytes.startswith(b"PK\x03\x04"):
            raise ValidationFailedError(
                f"File signature does not match a valid OOXML .{ext} archive.",
                code="INVALID_FILE_SIGNATURE",
            )
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                names = set(zf.namelist())
                if ext == "docx" and not any(n.startswith("word/") for n in names):
                    raise ValidationFailedError(
                        "Malformed DOCX archive.", code="INVALID_FILE_SIGNATURE"
                    )
                if ext in {"xlsx", "xlsm"} and not any(n.startswith("xl/") for n in names):
                    raise ValidationFailedError(
                        f"Malformed .{ext} workbook archive.", code="INVALID_FILE_SIGNATURE"
                    )
        except zipfile.BadZipFile as exc:
            raise ValidationFailedError(
                f"Corrupted .{ext} archive.", code="INVALID_FILE_SIGNATURE"
            ) from exc
    elif ext == "parquet":
        if not (raw_bytes.startswith(b"PAR1") and raw_bytes.endswith(b"PAR1")):
            raise ValidationFailedError(
                "Invalid Parquet file header/footer signature (expected PAR1).",
                code="INVALID_FILE_SIGNATURE",
            )
    elif ext in {"sqlite", "db"}:
        if not header.startswith(b"SQLite format 3\x00"):
            raise ValidationFailedError(
                "File signature does not match a valid SQLite 3 database.",
                code="INVALID_FILE_SIGNATURE",
            )
    elif ext in {"csv", "tsv", "json", "jsonl", "xml", "sql", "txt"}:
        # Allow UTF-16 BOM text files while rejecting raw NULs in non-UTF-16 files
        has_utf16_bom = header.startswith((b"\xff\xfe", b"\xfe\xff"))
        if not has_utf16_bom and b"\x00" in raw_bytes[:4096]:
            raise ValidationFailedError(
                f"Binary NUL bytes detected inside .{ext} text dataset.",
                code="INVALID_FILE_SIGNATURE",
            )

    return ValidatedDatasetUpload(
        safe_filename=safe_name,
        extension=ext,
        detected_mime_type=DATASET_EXTENSION_MIMES[ext],
        size_bytes=len(raw_bytes),
    )


def _decode_text_bytes(raw_bytes: bytes) -> tuple[str, str]:
    for enc in ("utf-8-sig", "utf-8", "utf-16", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(enc), enc
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="replace"), "utf-8-replace"


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    df = df.dropna(how="all").dropna(axis=1, how="all")
    if df.empty or len(df.columns) == 0:
        raise BadRequestError("Dataset contains no non-empty columns or rows.")
    seen: dict[str, int] = {}
    clean_cols: list[str] = []
    for idx, col in enumerate(df.columns):
        base = re.sub(r"\s+", "_", str(col).strip()) or f"column_{idx + 1}"
        base = base[:180]
        count = seen.get(base, 0)
        seen[base] = count + 1
        clean_cols.append(base if count == 0 else f"{base}_{count + 1}")
    df = df.copy()
    df.columns = clean_cols
    return df


def _sniff_delimiter(sample_text: str, default: str = ",") -> str:
    lines = [ln for ln in sample_text.splitlines() if ln.strip()][:25]
    sample = "\n".join(lines)
    if not sample:
        return default
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",\t;|")
        return dialect.delimiter
    except csv.Error:
        counts = {sep: sample.count(sep) for sep in (default, "\t", ",", ";", "|")}
        best = max(counts, key=lambda k: counts[k])
        return best if counts[best] > 0 else default


def _detect_header_index(rows: list[list[Any]]) -> int:
    """Find best header row in the first 15 rows based on string header density."""
    best_idx = 0
    best_score = -1.0
    for idx, row in enumerate(rows[:15]):
        non_empty = [c for c in row if c is not None and str(c).strip() != ""]
        if len(non_empty) < 2:
            continue
        str_count = sum(
            1
            for c in non_empty
            if isinstance(c, str) and not re.fullmatch(r"[-+]?\d+(?:\.\d+)?", c.strip())
        )
        next_non_empty = 0
        if idx + 1 < len(rows):
            next_non_empty = sum(1 for c in rows[idx + 1] if c is not None and str(c).strip() != "")
        score = len(non_empty) * 1.5 + str_count + (1.0 if next_non_empty >= 2 else 0.0)
        if score > best_score:
            best_score = score
            best_idx = idx
    return best_idx


def _rows_to_dataframe(rows: list[list[Any]]) -> pd.DataFrame:
    cleaned = [list(r) for r in rows if any(c is not None and str(c).strip() != "" for c in r)]
    if not cleaned:
        raise BadRequestError("Table contains no non-empty rows.")
    header_idx = _detect_header_index(cleaned)
    raw_headers = cleaned[header_idx]
    body = cleaned[header_idx + 1 :]
    max_cols = max([len(raw_headers)] + [len(r) for r in body])
    headers = [
        str(raw_headers[i]).strip() if i < len(raw_headers) and raw_headers[i] is not None else ""
        for i in range(max_cols)
    ]
    padded_body = [[(r[i] if i < len(r) else None) for i in range(max_cols)] for r in body]
    if not padded_body:
        raise BadRequestError("Table header found, but no data rows exist.")
    return _normalize_columns(pd.DataFrame(padded_body, columns=headers))


def _load_excel_xlsx(
    raw_bytes: bytes, *, selected_sheet: str | None = None, ext: str = "xlsx"
) -> LoadedDatasetPayload:
    wb = openpyxl.load_workbook(
        io.BytesIO(raw_bytes),
        read_only=True,
        data_only=True,
        keep_vba=False,
    )
    warnings: list[str] = []
    if ext == "xlsm":
        warnings.append("Macro-enabled workbook opened with macros disabled (read-only values).")
    try:
        sheets_info: list[dict[str, Any]] = []
        populated_sheets: list[str] = []
        for sname in wb.sheetnames:
            ws = wb[sname]
            approx_rows = 0
            approx_cols = 0
            for idx, r in enumerate(ws.iter_rows(values_only=True)):
                if any(v is not None and str(v).strip() != "" for v in r):
                    approx_rows += 1
                    approx_cols = max(approx_cols, len(r))
                if idx >= 50:
                    break
            sheets_info.append(
                {
                    "name": sname,
                    "has_data": approx_rows >= 2,
                    "sample_cols": approx_cols,
                }
            )
            if approx_rows >= 2:
                populated_sheets.append(sname)

        target_sheet = (
            selected_sheet
            if selected_sheet and selected_sheet in wb.sheetnames
            else (
                populated_sheets[0]
                if populated_sheets
                else (wb.sheetnames[0] if wb.sheetnames else None)
            )
        )
        if not target_sheet:
            raise BadRequestError("Excel workbook contains no worksheets.")

        ws = wb[target_sheet]
        raw_rows = [list(r) for r in ws.iter_rows(values_only=True)]
        df = _rows_to_dataframe(raw_rows)
        return LoadedDatasetPayload(
            dataframe=df,
            selected_sheet=target_sheet,
            available_sheets=sheets_info,
            warnings=warnings,
            source_notes={"worksheet_count": len(wb.sheetnames)},
        )
    finally:
        wb.close()


def _load_xls(raw_bytes: bytes, *, selected_sheet: str | None = None) -> LoadedDatasetPayload:
    # Many exports labeled .xls are HTML or SpreadsheetML XML tables; parse safely without xlrd
    head = raw_bytes[:512].lstrip().lower()
    if b"<html" in head or b"<table" in head or b"<?xml" in head:
        text, _ = _decode_text_bytes(raw_bytes)
        parser = etree.HTMLParser(recover=True)
        root = etree.fromstring(text.encode("utf-8"), parser=parser)
        tables = root.xpath("//table") if root is not None else []
        if tables:
            sheets_info = [{"name": f"Table_{i + 1}", "has_data": True} for i in range(len(tables))]
            idx = 0
            if selected_sheet and selected_sheet.startswith("Table_"):
                with_num = selected_sheet.replace("Table_", "")
                if with_num.isdigit():
                    idx = max(0, min(len(tables) - 1, int(with_num) - 1))
            tbl = tables[idx]
            rows: list[list[str]] = []
            for tr in tbl.xpath(".//tr"):
                cells = ["".join(td.itertext()).strip() for td in tr.xpath("./th|./td")]
                if any(cells):
                    rows.append(cells)
            return LoadedDatasetPayload(
                dataframe=_rows_to_dataframe(rows),
                selected_sheet=f"Table_{idx + 1}",
                available_sheets=sheets_info,
                warnings=["Parsed XML/HTML-formatted .xls export safely."],
            )
    if raw_bytes.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        raise ValidationFailedError(
            "Binary legacy Excel 97-2003 (.xls) parsing requires optional package 'xlrd' "
            "or re-saving the workbook as .xlsx or .csv in Excel/LibreOffice.",
            code="LEGACY_XLS_UNSUPPORTED",
        )
    raise BadRequestError("Unable to parse .xls file: invalid Excel signature.")


def _load_json(raw_bytes: bytes, *, jsonl: bool = False) -> LoadedDatasetPayload:
    text, enc = _decode_text_bytes(raw_bytes)
    warnings: list[str] = []
    if jsonl:
        records: list[Any] = []
        for ln_num, line in enumerate(text.splitlines(), start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                records.append(json.loads(stripped))
            except json.JSONDecodeError as exc:
                raise BadRequestError(f"Invalid JSONL at line {ln_num}: {exc}") from exc
        if not records:
            raise BadRequestError("JSONL file contains no records.")
        df = pd.json_normalize(records, max_level=3)
        return LoadedDatasetPayload(
            dataframe=_normalize_columns(df),
            warnings=warnings,
            source_notes={"encoding": enc, "record_format": "jsonl"},
        )

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise BadRequestError(f"Invalid JSON payload: {exc}") from exc

    selected_path: str | None = None
    available: list[dict[str, Any]] = []
    if isinstance(parsed, dict):
        list_keys = [k for k, v in parsed.items() if isinstance(v, list)]
        available = [{"name": k, "has_data": bool(parsed[k])} for k in list_keys]
        if list_keys:
            preferred = next(
                (k for k in ("data", "records", "rows", "items", "results") if k in list_keys),
                list_keys[0],
            )
            selected_path = preferred
            target = parsed[preferred]
            df = (
                pd.json_normalize(target, max_level=3)
                if target and isinstance(target[0], dict)
                else pd.DataFrame({preferred: target})
            )
        else:
            # Column-oriented dict or single record object
            values = list(parsed.values())
            if values and all(isinstance(v, list) for v in values):
                df = pd.DataFrame(parsed)
            else:
                df = pd.json_normalize([parsed], max_level=3)
                warnings.append("Single JSON object normalized into a 1-row table.")
    elif isinstance(parsed, list):
        if not parsed:
            raise BadRequestError("JSON array is empty.")
        df = (
            pd.json_normalize(parsed, max_level=3)
            if isinstance(parsed[0], dict)
            else pd.DataFrame({"value": parsed})
        )
    else:
        raise BadRequestError("JSON root must be an array of records or a structured object.")

    return LoadedDatasetPayload(
        dataframe=_normalize_columns(df),
        selected_sheet=selected_path,
        available_sheets=available,
        warnings=warnings,
        source_notes={"encoding": enc, "record_format": "json"},
    )


def _load_parquet(raw_bytes: bytes) -> LoadedDatasetPayload:
    with tempfile.NamedTemporaryFile(suffix=".parquet", delete=True) as tmp:
        tmp.write(raw_bytes)
        tmp.flush()
        con = duckdb.connect(":memory:")
        try:
            df = con.execute("SELECT * FROM read_parquet(?)", [tmp.name]).fetchdf()
        finally:
            con.close()
    return LoadedDatasetPayload(
        dataframe=_normalize_columns(df),
        source_notes={"engine": "duckdb-parquet"},
    )


def _load_xml(raw_bytes: bytes) -> LoadedDatasetPayload:
    parser = etree.XMLParser(resolve_entities=False, no_network=True, huge_tree=False)
    try:
        root = etree.fromstring(raw_bytes, parser=parser)
    except etree.XMLSyntaxError as exc:
        raise BadRequestError(f"Malformed XML dataset: {exc}") from exc

    children = [el for el in root if isinstance(el.tag, str)]
    if not children:
        raise BadRequestError("XML root contains no repeating record elements.")

    # Pick most frequent repeating child tag as record nodes
    tag_counts: dict[str, int] = {}
    for ch in children:
        tag_counts[ch.tag] = tag_counts.get(ch.tag, 0) + 1
    dominant_tag = max(tag_counts, key=lambda t: tag_counts[t])
    record_nodes = [ch for ch in children if ch.tag == dominant_tag]

    rows: list[dict[str, Any]] = []
    for node in record_nodes:
        rec: dict[str, Any] = {}
        for k, v in node.attrib.items():
            rec[f"@{k}"] = v
        sub_elems = [sub for sub in node if isinstance(sub.tag, str)]
        if sub_elems:
            for sub in sub_elems:
                key = etree.QName(sub.tag).localname
                rec[key] = (sub.text or "").strip() if sub.text else None
        else:
            rec[etree.QName(node.tag).localname] = (node.text or "").strip()
        rows.append(rec)

    df = pd.DataFrame(rows)
    return LoadedDatasetPayload(
        dataframe=_normalize_columns(df),
        selected_sheet=etree.QName(dominant_tag).localname,
        source_notes={"xml_record_tag": etree.QName(dominant_tag).localname},
    )


def _load_sqlite(raw_bytes: bytes, *, selected_sheet: str | None = None) -> LoadedDatasetPayload:
    with tempfile.NamedTemporaryFile(suffix=".sqlite", delete=False) as tmp:
        tmp.write(raw_bytes)
        tmp_path = Path(tmp.name)

    try:
        uri = f"file:{tmp_path.as_posix()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True)
        try:
            cur = conn.cursor()
            tables = [
                row[0]
                for row in cur.execute(
                    "SELECT name FROM sqlite_master "
                    "WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
                ).fetchall()
            ]
            if not tables:
                raise BadRequestError("SQLite database contains no user tables.")

            target_table = str(selected_sheet if selected_sheet in tables else tables[0])
            quoted = '"' + target_table.replace('"', '""') + '"'
            df = pd.read_sql_query(f"SELECT * FROM {quoted}", conn)  # noqa: S608
            sheets_info = [{"name": t, "has_data": True} for t in tables]
        finally:
            conn.close()
    finally:
        tmp_path.unlink(missing_ok=True)

    return LoadedDatasetPayload(
        dataframe=_normalize_columns(df),
        selected_sheet=target_table,
        available_sheets=sheets_info,
        source_notes={"table_count": len(tables)},
    )


def _split_sql_tuples(values_clause: str) -> list[list[Any]]:
    """Safely tokenize SQL VALUES (...), (...) without executing SQL."""
    rows: list[list[Any]] = []
    idx = 0
    n = len(values_clause)
    while idx < n:
        while idx < n and values_clause[idx] in " \t\r\n,;":
            idx += 1
        if idx >= n:
            break
        if values_clause[idx] != "(":
            idx += 1
            continue
        idx += 1
        row_vals: list[Any] = []
        while idx < n:
            while idx < n and values_clause[idx] in " \t\r\n":
                idx += 1
            if idx >= n:
                break
            ch = values_clause[idx]
            if ch == ")":
                idx += 1
                break
            if ch == "'":
                idx += 1
                chars: list[str] = []
                while idx < n:
                    if values_clause[idx] == "'" and idx + 1 < n and values_clause[idx + 1] == "'":
                        chars.append("'")
                        idx += 2
                    elif values_clause[idx] == "'":
                        idx += 1
                        break
                    else:
                        chars.append(values_clause[idx])
                        idx += 1
                row_vals.append("".join(chars))
            else:
                start = idx
                while idx < n and values_clause[idx] not in ",)":
                    idx += 1
                token = values_clause[start:idx].strip()
                upper = token.upper()
                if upper == "NULL" or token == "":
                    row_vals.append(None)
                elif upper == "TRUE":
                    row_vals.append(True)
                elif upper == "FALSE":
                    row_vals.append(False)
                elif re.fullmatch(r"[-+]?\d+", token):
                    row_vals.append(int(token))
                elif re.fullmatch(r"[-+]?\d*\.\d+", token):
                    row_vals.append(float(token))
                else:
                    row_vals.append(token)
            while idx < n and values_clause[idx] in " \t\r\n":
                idx += 1
            if idx < n and values_clause[idx] == ",":
                idx += 1
        if row_vals:
            rows.append(row_vals)
    return rows


def _load_sql_dump(raw_bytes: bytes, *, selected_sheet: str | None = None) -> LoadedDatasetPayload:
    """Static-parse CREATE TABLE & INSERT INTO statements cleanly with zero SQL execution."""
    text, enc = _decode_text_bytes(raw_bytes)
    table_columns: dict[str, list[str]] = {}
    table_rows: dict[str, list[list[Any]]] = {}

    create_re = re.compile(
        r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`\"\[]?(?P<tbl>[\w.]+)[`\"\]]?\s*\((?P<body>[^;]+?)\)\s*;",
        re.IGNORECASE | re.DOTALL,
    )
    for m in create_re.finditer(text):
        tbl = m.group("tbl").split(".")[-1]
        cols: list[str] = []
        for line in m.group("body").split(","):
            stripped = line.strip()
            if not stripped or re.match(
                r"^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT|KEY|INDEX)\b", stripped, re.IGNORECASE
            ):
                continue
            col_match = re.match(r"^[`\"\[]?([A-Za-z_][\w$]*)[`\"\]]?", stripped)
            if col_match:
                cols.append(col_match.group(1))
        if cols:
            table_columns[tbl] = cols

    insert_re = re.compile(
        r"INSERT\s+(?:IGNORE\s+)?INTO\s+[`\"\[]?(?P<tbl>[\w.]+)[`\"\]]?\s*(?:\((?P<cols>[^)]+)\))?\s+VALUES\s*(?P<vals>.+?);",
        re.IGNORECASE | re.DOTALL,
    )
    for m in insert_re.finditer(text):
        tbl = m.group("tbl").split(".")[-1]
        if m.group("cols") and tbl not in table_columns:
            table_columns[tbl] = [
                c.strip().strip('`"[] ') for c in m.group("cols").split(",") if c.strip()
            ]
        parsed_rows = _split_sql_tuples(m.group("vals"))
        table_rows.setdefault(tbl, []).extend(parsed_rows)

    populated = [t for t, r in table_rows.items() if r]
    if not populated:
        raise ValidationFailedError(
            "No extractable INSERT INTO ... VALUES data found in .sql dump. "
            "For safety, arbitrary SQL scripts are never executed automatically.",
            code="NO_SQL_TABULAR_DATA",
        )

    target_tbl = selected_sheet if selected_sheet in populated else populated[0]
    rows = table_rows[target_tbl]
    raw_cols = table_columns.get(target_tbl)
    max_width = max(len(r) for r in rows)
    cols = (
        raw_cols
        if raw_cols is not None and len(raw_cols) == max_width
        else [f"column_{i + 1}" for i in range(max_width)]
    )
    normalized_rows = [[(r[i] if i < len(r) else None) for i in range(max_width)] for r in rows]
    df = _normalize_columns(pd.DataFrame(normalized_rows, columns=cols))
    return LoadedDatasetPayload(
        dataframe=df,
        selected_sheet=target_tbl,
        available_sheets=[{"name": t, "has_data": True} for t in populated],
        warnings=["Extracted tabular INSERT data via static read-only parser (zero SQL executed)."],
        source_notes={"encoding": enc, "table_count": len(populated)},
    )


def _load_pdf_tables(
    raw_bytes: bytes, *, selected_sheet: str | None = None
) -> LoadedDatasetPayload:
    doc = fitz.open(stream=raw_bytes, filetype="pdf")
    extracted_tables: list[tuple[str, pd.DataFrame]] = []
    try:
        for page_idx in range(len(doc)):
            page = doc.load_page(page_idx)
            finder = page.find_tables()
            for tbl_idx, tbl in enumerate(getattr(finder, "tables", []) or []):
                raw_rows = tbl.extract()
                if not raw_rows or len(raw_rows) < 2:
                    continue
                try:
                    df = _rows_to_dataframe(raw_rows)
                    extracted_tables.append((f"Page_{page_idx + 1}_Table_{tbl_idx + 1}", df))
                except BadRequestError:
                    continue
    finally:
        doc.close()

    if not extracted_tables:
        raise ValidationFailedError(
            "No structured multi-row tables could be detected in this PDF. "
            "Upload it under Documents for full-text Q&A, or export the table to CSV/XLSX.",
            code="NO_PDF_TABLES_FOUND",
        )

    available = [{"name": name, "has_data": True, "rows": len(df)} for name, df in extracted_tables]
    chosen_name, chosen_df = extracted_tables[0]
    if selected_sheet:
        for name, df in extracted_tables:
            if name == selected_sheet:
                chosen_name, chosen_df = name, df
                break

    return LoadedDatasetPayload(
        dataframe=chosen_df,
        selected_sheet=chosen_name,
        available_sheets=available,
        warnings=(
            [f"Detected {len(extracted_tables)} tables across PDF; showing '{chosen_name}'."]
            if len(extracted_tables) > 1
            else []
        ),
        source_notes={"table_count": len(extracted_tables)},
    )


def _load_docx_tables(
    raw_bytes: bytes, *, selected_sheet: str | None = None
) -> LoadedDatasetPayload:
    docx = DocxDocument(io.BytesIO(raw_bytes))
    extracted_tables: list[tuple[str, pd.DataFrame]] = []
    for idx, tbl in enumerate(docx.tables, start=1):
        raw_rows = [
            [cell.text.strip().replace("\n", " ") for cell in row.cells] for row in tbl.rows
        ]
        if len(raw_rows) < 2:
            continue
        try:
            df = _rows_to_dataframe(raw_rows)
            extracted_tables.append((f"Table_{idx}", df))
        except BadRequestError:
            continue

    if not extracted_tables:
        raise ValidationFailedError(
            "No structured multi-row tables found inside DOCX document.",
            code="NO_DOCX_TABLES_FOUND",
        )

    available = [{"name": name, "has_data": True, "rows": len(df)} for name, df in extracted_tables]
    chosen_name, chosen_df = extracted_tables[0]
    if selected_sheet:
        for name, df in extracted_tables:
            if name == selected_sheet:
                chosen_name, chosen_df = name, df
                break

    return LoadedDatasetPayload(
        dataframe=chosen_df,
        selected_sheet=chosen_name,
        available_sheets=available,
        source_notes={"table_count": len(extracted_tables)},
    )


def _load_delimited_or_text_table(raw_bytes: bytes, ext: str) -> LoadedDatasetPayload:
    text, enc = _decode_text_bytes(raw_bytes)
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        raise BadRequestError("Text/CSV dataset contains no lines.")

    # Markdown pipe table support for .txt
    if ext == "txt" and lines[0].lstrip().startswith("|") and len(lines) >= 3:
        parsed_rows: list[list[str]] = []
        for ln in lines:
            stripped = ln.strip().strip("|")
            if re.fullmatch(r"[\s:\-|]+", stripped):
                continue
            parsed_rows.append([cell.strip() for cell in stripped.split("|")])
        if len(parsed_rows) >= 2:
            return LoadedDatasetPayload(
                dataframe=_rows_to_dataframe(parsed_rows),
                source_notes={"encoding": enc, "delimiter": "|", "mode": "markdown_table"},
            )

    delimiter = "\t" if ext == "tsv" else _sniff_delimiter(text, default=",")
    if ext == "txt" and delimiter == "," and "," not in lines[0] and re.search(r"\s{2,}", lines[0]):
        df = pd.read_csv(io.StringIO(text), sep=r"\s{2,}", engine="python")
        delimiter = "whitespace"
    else:
        df = pd.read_csv(io.StringIO(text), sep=delimiter, low_memory=False)

    return LoadedDatasetPayload(
        dataframe=_normalize_columns(df),
        source_notes={"encoding": enc, "delimiter": delimiter},
    )


def load_universal_dataset(
    raw_bytes: bytes,
    file_format: str,
    *,
    selected_sheet: str | None = None,
) -> LoadedDatasetPayload:
    """Parse any supported structured/semi-structured/document file into a normalized DataFrame."""
    fmt = file_format.lower().lstrip(".")
    try:
        if fmt in {"csv", "tsv", "txt"}:
            return _load_delimited_or_text_table(raw_bytes, fmt)
        if fmt in {"xlsx", "xlsm"}:
            return _load_excel_xlsx(raw_bytes, selected_sheet=selected_sheet, ext=fmt)
        if fmt == "xls":
            return _load_xls(raw_bytes, selected_sheet=selected_sheet)
        if fmt == "json":
            return _load_json(raw_bytes, jsonl=False)
        if fmt == "jsonl":
            return _load_json(raw_bytes, jsonl=True)
        if fmt == "parquet":
            return _load_parquet(raw_bytes)
        if fmt == "xml":
            return _load_xml(raw_bytes)
        if fmt in {"sqlite", "db"}:
            return _load_sqlite(raw_bytes, selected_sheet=selected_sheet)
        if fmt == "sql":
            return _load_sql_dump(raw_bytes, selected_sheet=selected_sheet)
        if fmt == "pdf":
            return _load_pdf_tables(raw_bytes, selected_sheet=selected_sheet)
        if fmt == "docx":
            return _load_docx_tables(raw_bytes, selected_sheet=selected_sheet)
        raise ValidationFailedError(f"Unsupported dataset format '{fmt}'")
    except (BadRequestError, ValidationFailedError):
        raise
    except Exception as exc:
        raise BadRequestError(f"Failed to parse {fmt.upper()} dataset: {exc}") from exc


def clean_dataframe_copy(
    df: pd.DataFrame,
    *,
    drop_duplicates: bool = True,
    trim_strings: bool = True,
    fill_numeric_median: bool = False,
    fill_categorical_unknown: bool = False,
    drop_rows_missing_required: list[str] | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Create a cleaned copy without mutating the source dataframe, logging exact actions."""
    work = df.copy()
    actions_log: list[str] = []
    before_rows = int(len(work))

    if trim_strings:
        trimmed_cols = 0
        for col in work.select_dtypes(include=["object", "string"]).columns:
            work[col] = work[col].map(lambda v: v.strip() if isinstance(v, str) else v)
            trimmed_cols += 1
        if trimmed_cols:
            actions_log.append(f"Trimmed whitespace across {trimmed_cols} text column(s).")

    if drop_rows_missing_required:
        valid_req = [c for c in drop_rows_missing_required if c in work.columns]
        if valid_req:
            pre = len(work)
            work = work.dropna(subset=valid_req)
            removed = pre - len(work)
            actions_log.append(
                f"Removed {removed} row(s) missing required column(s): {', '.join(valid_req)}."
            )

    if drop_duplicates:
        pre = len(work)
        work = work.drop_duplicates()
        dups_removed = pre - len(work)
        actions_log.append(f"Removed {dups_removed} exact duplicate record(s).")

    if fill_numeric_median:
        filled_cols = 0
        for col in work.select_dtypes(include="number").columns:
            if work[col].isna().any():
                med = work[col].median()
                if not pd.isna(med):
                    work[col] = work[col].fillna(med)
                    filled_cols += 1
        if filled_cols:
            actions_log.append(
                f"Imputed missing numeric cells with column median ({filled_cols} column(s))."
            )

    if fill_categorical_unknown:
        filled_cat = 0
        for col in work.select_dtypes(include=["object", "string", "category"]).columns:
            if work[col].isna().any():
                work[col] = work[col].fillna("Unknown")
                filled_cat += 1
        if filled_cat:
            actions_log.append(
                f"Filled missing text cells with 'Unknown' ({filled_cat} column(s))."
            )

    if work.empty:
        raise ValidationFailedError(
            "Cleaning actions removed all rows; original dataset preserved."
        )

    return work, {
        "rows_before": before_rows,
        "rows_after": int(len(work)),
        "actions": actions_log,
    }


def merge_or_compare_dataframes(
    left_df: pd.DataFrame,
    right_df: pd.DataFrame,
    *,
    left_name: str,
    right_name: str,
    mode: str,
    join_key: str | None = None,
    join_type: str = "inner",
) -> tuple[pd.DataFrame | None, dict[str, Any]]:
    """Compare or combine two datasets only after strict schema/key compatibility checks."""
    left_cols = set(left_df.columns)
    right_cols = set(right_df.columns)
    shared = sorted(left_cols & right_cols)
    only_left = sorted(left_cols - right_cols)
    only_right = sorted(right_cols - left_cols)

    compatibility = {
        "left_dataset": left_name,
        "right_dataset": right_name,
        "left_rows": int(len(left_df)),
        "right_rows": int(len(right_df)),
        "shared_columns": shared,
        "only_in_left": only_left,
        "only_in_right": only_right,
        "schema_exact_match": set(left_cols) == set(right_cols),
    }

    if mode == "compare":
        return None, compatibility

    if mode == "append":
        if not shared or len(shared) < max(1, min(len(left_cols), len(right_cols)) // 2):
            raise ValidationFailedError(
                f"Datasets '{left_name}' and '{right_name}' share too few columns "
                f"({len(shared)} shared) to combine safely.",
                code="INCOMPATIBLE_SCHEMAS",
            )
        combined = pd.concat([left_df, right_df], ignore_index=True, sort=False)
        compatibility["merge_mode"] = "append_rows"
        return combined, compatibility

    if mode == "join":
        if not join_key or join_key not in left_cols or join_key not in right_cols:
            raise ValidationFailedError(
                f"Join key '{join_key or ''}' must exist in both datasets. Shared columns: {shared}",
                code="INVALID_JOIN_KEY",
            )
        if join_type not in {"inner", "left", "outer"}:
            raise ValidationFailedError("Join type must be inner, left, or outer.")
        l_copy = left_df.copy()
        r_copy = right_df.copy()
        l_copy[join_key] = l_copy[join_key].astype(str)
        r_copy[join_key] = r_copy[join_key].astype(str)
        how_join: Any = join_type
        merged = pd.merge(
            l_copy, r_copy, on=join_key, how=how_join, suffixes=("_left", "_right")
        )
        if merged.empty:
            raise ValidationFailedError(
                f"No matching keys found on '{join_key}' between datasets.",
                code="EMPTY_JOIN_RESULT",
            )
        if len(merged) > 250_000:
            raise ValidationFailedError(
                "Joined row count exceeds 250,000 rows "
                "(likely non-unique join key explosion).",
                code="JOIN_CARDINALITY_TOO_LARGE",
            )
        compatibility["merge_mode"] = f"{join_type}_join_on_{join_key}"
        return merged, compatibility

    raise ValidationFailedError("Unsupported merge mode. Expected: compare, append, or join.")
