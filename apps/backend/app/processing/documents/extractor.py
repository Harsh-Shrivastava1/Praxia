"""Server-side file signature validation, multi-format text extraction, OCR, and chunking."""

from __future__ import annotations

import io
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import openpyxl
import pandas as pd
import pymupdf as fitz
from docx import Document as DocxDocument
from PIL import Image

from app.core.exceptions.errors import BadRequestError, ValidationFailedError
from app.shared.utilities import sanitize_filename

ALLOWED_DOCUMENT_EXTENSIONS: dict[str, tuple[str, str]] = {
    "pdf": ("pdf", "application/pdf"),
    "docx": (
        "docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
    "txt": ("txt", "text/plain"),
    "csv": ("csv", "text/csv"),
    "tsv": ("tsv", "text/tab-separated-values"),
    "xls": ("xls", "application/vnd.ms-excel"),
    "xlsx": (
        "xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ),
    "xlsm": ("xlsm", "application/vnd.ms-excel.sheet.macroEnabled.12"),
    "json": ("json", "application/json"),
    "jsonl": ("jsonl", "application/x-ndjson"),
    "xml": ("xml", "application/xml"),
    "png": ("image", "image/png"),
    "jpg": ("image", "image/jpeg"),
    "jpeg": ("image", "image/jpeg"),
    "webp": ("image", "image/webp"),
}


@dataclass(frozen=True, slots=True)
class ValidatedUploadFile:
    safe_filename: str
    extension: str
    format_family: str
    detected_mime_type: str
    size_bytes: int


@dataclass(frozen=True, slots=True)
class ExtractedPage:
    page_number: int
    content: str
    heading: str | None = None
    ocr_used: bool = False


@dataclass(frozen=True, slots=True)
class ExtractedDocumentResult:
    pages: list[ExtractedPage]
    page_count: int
    ocr_applied: bool
    outline: list[dict[str, Any]]
    warnings: list[str]


def validate_upload_file(
    *,
    filename: str,
    raw_bytes: bytes,
    allowed_extensions: set[str] | None = None,
) -> ValidatedUploadFile:
    """Validate file extension and magic-byte header strictly (ignoring client Content-Type)."""
    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower().lstrip(".")
    allowed_set = allowed_extensions or set(ALLOWED_DOCUMENT_EXTENSIONS.keys())
    if ext not in allowed_set or ext not in ALLOWED_DOCUMENT_EXTENSIONS:
        raise ValidationFailedError(
            f"Unsupported file extension '.{ext or 'none'}'. "
            f"Allowed: {', '.join(sorted(allowed_set))}",
            code="UNSUPPORTED_FILE_EXTENSION",
        )

    if len(raw_bytes) == 0:
        raise BadRequestError("Uploaded file is empty", code="EMPTY_FILE")

    format_family, canonical_mime = ALLOWED_DOCUMENT_EXTENSIONS[ext]
    header = raw_bytes[:16]

    if ext == "pdf" and not raw_bytes.startswith(b"%PDF-"):
        raise ValidationFailedError(
            "File signature does not match a valid PDF document",
            code="INVALID_FILE_SIGNATURE",
        )
    if ext in {"docx", "xlsx", "xlsm"}:
        if not raw_bytes.startswith(b"PK\x03\x04"):
            raise ValidationFailedError(
                f"File signature does not match a valid OOXML .{ext} archive",
                code="INVALID_FILE_SIGNATURE",
            )
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                names = set(zf.namelist())
                if ext == "docx" and not any(n.startswith("word/") for n in names):
                    raise ValidationFailedError(
                        "Malformed DOCX archive", code="INVALID_FILE_SIGNATURE"
                    )
                if ext in {"xlsx", "xlsm"} and not any(n.startswith("xl/") for n in names):
                    raise ValidationFailedError(
                        f"Malformed .{ext.upper()} archive", code="INVALID_FILE_SIGNATURE"
                    )
        except zipfile.BadZipFile as exc:
            raise ValidationFailedError(
                f"Corrupted .{ext} file archive", code="INVALID_FILE_SIGNATURE"
            ) from exc
    elif ext == "png" and not header.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValidationFailedError("Invalid PNG file header", code="INVALID_FILE_SIGNATURE")
    elif ext in {"jpg", "jpeg"} and not header.startswith(b"\xff\xd8\xff"):
        raise ValidationFailedError("Invalid JPEG file header", code="INVALID_FILE_SIGNATURE")
    elif ext == "webp" and not (header.startswith(b"RIFF") and header[8:12] == b"WEBP"):
        raise ValidationFailedError("Invalid WEBP file header", code="INVALID_FILE_SIGNATURE")
    elif ext in {"txt", "csv", "tsv", "json", "jsonl", "xml"}:
        if b"\x00" in raw_bytes[:4096]:
            raise ValidationFailedError(
                f"Binary NUL bytes detected inside .{ext} text upload",
                code="INVALID_FILE_SIGNATURE",
            )
        try:
            raw_bytes[:65536].decode("utf-8")
        except UnicodeDecodeError:
            try:
                raw_bytes[:65536].decode("latin-1")
            except UnicodeDecodeError as exc:
                raise ValidationFailedError(
                    f"Unable to decode .{ext} file as text", code="INVALID_FILE_ENCODING"
                ) from exc

    return ValidatedUploadFile(
        safe_filename=safe_name,
        extension=ext,
        format_family=format_family,
        detected_mime_type=canonical_mime,
        size_bytes=len(raw_bytes),
    )


def _try_ocr_pil_image(img: Image.Image) -> tuple[str, bool, str | None]:
    """Run Tesseract OCR if tesseract binary is installed on host; otherwise report honestly."""
    try:
        import pytesseract

        text = str(pytesseract.image_to_string(img) or "")
        return text.strip(), True, None
    except Exception as exc:
        return "", False, f"Tesseract OCR unavailable on host: {type(exc).__name__}"


def extract_document_content(*, extension: str, raw_bytes: bytes) -> ExtractedDocumentResult:
    """Extract structured page-referenced text across PDF, DOCX, TXT, CSV, XLSX, and images."""
    ext = extension.lower().lstrip(".")
    pages: list[ExtractedPage] = []
    outline: list[dict[str, Any]] = []
    warnings: list[str] = []
    ocr_applied = False

    if ext == "pdf":
        doc = fitz.open(stream=raw_bytes, filetype="pdf")
        try:
            for item in doc.get_toc(simple=True):
                if len(item) >= 3:
                    outline.append({"title": str(item[1]), "page": int(item[2])})
            for idx in range(len(doc)):
                page_obj = doc.load_page(idx)
                text = str(page_obj.get_text("text") or "").strip()
                page_ocr = False
                if not text:
                    pix = page_obj.get_pixmap(dpi=150)
                    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                    ocr_text, ok_ocr, warn = _try_ocr_pil_image(img)
                    if ok_ocr and ocr_text:
                        text = ocr_text
                        page_ocr = True
                        ocr_applied = True
                    elif warn:
                        warnings.append(f"Page {idx + 1}: {warn}")
                pages.append(ExtractedPage(page_number=idx + 1, content=text, ocr_used=page_ocr))
        finally:
            doc.close()

    elif ext == "docx":
        docx = DocxDocument(io.BytesIO(raw_bytes))
        lines: list[str] = []
        current_heading: str | None = None
        for para in docx.paragraphs:
            txt = para.text.strip()
            if not txt:
                continue
            style_name = (para.style.name or "") if para.style else ""
            if style_name.startswith("Heading"):
                current_heading = txt
                outline.append({"title": txt, "page": 1})
            lines.append(txt)
        for tbl in docx.tables:
            for row in tbl.rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                if any(cells):
                    lines.append(" | ".join(cells))
        full_text = "\n".join(lines).strip()
        if full_text:
            # Group ~2400 chars per virtual page so page citations stay bounded
            step = 2400
            for idx, start in enumerate(range(0, len(full_text), step), start=1):
                pages.append(
                    ExtractedPage(
                        page_number=idx,
                        content=full_text[start : start + step],
                        heading=current_heading,
                    )
                )
        else:
            pages.append(ExtractedPage(page_number=1, content=""))

    elif ext == "xlsx":
        wb = openpyxl.load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=True)
        try:
            for page_idx, sheet_name in enumerate(wb.sheetnames, start=1):
                ws = wb[sheet_name]
                rows_text: list[str] = []
                for r_idx, row in enumerate(ws.iter_rows(values_only=True)):
                    if r_idx >= 500:
                        rows_text.append("... (truncated preview rows)")
                        break
                    cleaned = ["" if v is None else str(v) for v in row]
                    if any(cleaned):
                        rows_text.append(" | ".join(cleaned))
                outline.append({"title": f"Sheet: {sheet_name}", "page": page_idx})
                pages.append(
                    ExtractedPage(
                        page_number=page_idx,
                        heading=f"Sheet: {sheet_name}",
                        content="\n".join(rows_text),
                    )
                )
        finally:
            wb.close()

    elif ext == "csv":
        df = pd.read_csv(io.BytesIO(raw_bytes), nrows=500)
        header = " | ".join(str(c) for c in df.columns)
        rows = [header] + [
            " | ".join("" if pd.isna(v) else str(v) for v in row)
            for row in df.itertuples(index=False, name=None)
        ]
        outline.append({"title": "CSV Table", "page": 1})
        pages.append(ExtractedPage(page_number=1, heading="CSV Table", content="\n".join(rows)))

    elif ext in {"tsv", "xls", "xlsm", "json", "jsonl", "xml"}:
        from app.processing.datasets.ingestion import load_universal_dataset

        try:
            loaded = load_universal_dataset(raw_bytes, ext)
            df = loaded.dataframe.head(500)
            header = " | ".join(str(c) for c in df.columns)
            rows = [header] + [
                " | ".join("" if pd.isna(v) else str(v) for v in row)
                for row in df.itertuples(index=False, name=None)
            ]
            outline.append({"title": f"{ext.upper()} Data", "page": 1})
            pages.append(
                ExtractedPage(
                    page_number=1,
                    heading=f"{ext.upper()} Data",
                    content="\n".join(rows),
                )
            )
        except Exception:
            text = raw_bytes.decode("utf-8", errors="replace").strip()
            pages.append(ExtractedPage(page_number=1, content=text[:2400]))

    elif ext == "txt":
        text = raw_bytes.decode("utf-8", errors="replace").strip()
        step = 2400
        if not text:
            pages.append(ExtractedPage(page_number=1, content=""))
        else:
            for idx, start in enumerate(range(0, len(text), step), start=1):
                pages.append(ExtractedPage(page_number=idx, content=text[start : start + step]))

    elif ext in {"png", "jpg", "jpeg", "webp"}:
        img = Image.open(io.BytesIO(raw_bytes))
        ocr_text, ok_ocr, warn = _try_ocr_pil_image(img)
        ocr_applied = ok_ocr
        if warn:
            warnings.append(warn)
        pages.append(
            ExtractedPage(
                page_number=1,
                heading="Image OCR",
                content=ocr_text or "[No OCR text extracted]",
                ocr_used=ok_ocr,
            )
        )

    return ExtractedDocumentResult(
        pages=pages,
        page_count=max(1, len(pages)),
        ocr_applied=ocr_applied,
        outline=outline,
        warnings=list(dict.fromkeys(warnings)),
    )


def chunk_extracted_pages(
    pages: list[ExtractedPage],
    *,
    chunk_size: int = 900,
    chunk_overlap: int = 150,
    source_filename: str,
) -> list[dict[str, Any]]:
    """Split page-numbered text cleanly into overlapping retrieval chunks."""
    chunks: list[dict[str, Any]] = []
    idx = 0
    step = max(200, chunk_size - chunk_overlap)
    for page in pages:
        text = page.content.strip()
        if not text:
            continue
        for pos in range(0, len(text), step):
            segment = text[pos : pos + chunk_size].strip()
            if not segment:
                continue
            token_estimate = max(1, len(segment.split()))
            chunks.append(
                {
                    "chunk_index": idx,
                    "page_number": page.page_number,
                    "section_heading": page.heading,
                    "content": segment,
                    "token_count": token_estimate,
                    "metadata_json": {
                        "source_filename": source_filename,
                        "ocr_used": page.ocr_used,
                    },
                }
            )
            idx += 1
            if pos + chunk_size >= len(text):
                break
    return chunks
