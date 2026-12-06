"""HTTP routes for Praxia Docs (folders, uploads, chunks, signed downloads, chat, compare)."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config.settings import get_settings
from app.core.database.dependencies import get_db_session
from app.core.middleware.rate_limit import enforce_ai_rate_limit
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.integrations.storage import get_storage_provider
from app.integrations.storage.local_storage import verify_local_storage_token
from app.modules.documents.schemas import (
    DocumentChatRequest,
    DocumentCompareRequest,
    DocumentExtractRequest,
    DocumentMoveRequest,
    DocumentUpdate,
    FolderCreate,
    FolderOut,
    FolderUpdate,
)
from app.modules.documents.service import DocumentService
from app.shared.pagination import MAX_PAGE_SIZE, build_paginated_data
from app.shared.responses import ok

router = APIRouter(prefix="/documents", tags=["Documents"])


@router.get("/folders")
async def list_folders(
    project_id: uuid.UUID | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    folders = await service.list_folders(ctx, project_id=project_id)
    return ok(
        [FolderOut.model_validate(f).model_dump(mode="json") for f in folders],
        message="Folders retrieved",
    )


@router.post("/folders", status_code=201)
async def create_folder(
    payload: FolderCreate,
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    folder = await service.create_folder(ctx, payload)
    return ok(FolderOut.model_validate(folder).model_dump(mode="json"), message="Folder created")


@router.patch("/folders/{folder_id}")
async def rename_folder(
    folder_id: uuid.UUID,
    payload: FolderUpdate,
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    folder = await service.rename_folder(ctx, folder_id, payload)
    return ok(FolderOut.model_validate(folder).model_dump(mode="json"), message="Folder renamed")


@router.delete("/folders/{folder_id}")
async def delete_folder(
    folder_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("documents:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    await service.delete_folder(ctx, folder_id)
    return ok({"deleted": True, "id": str(folder_id)}, message="Folder deleted")


@router.get("/signed-download")
async def local_signed_download(
    path: str = Query(...),
    exp: int = Query(...),
    sig: str = Query(...),
) -> Response:
    """Verify HMAC signature and serve private local storage object."""
    settings = get_settings()
    verify_local_storage_token(path=path, exp=exp, sig=sig, secret=settings.signing_secret)
    storage = get_storage_provider()
    content = await storage.download(path)
    filename = path.split("/")[-1]
    return Response(
        content=content,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/search")
async def search_document_knowledge(
    q: str = Query(min_length=1, max_length=500),
    limit: int = Query(default=10, ge=1, le=50),
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    hits = await service.search_knowledge(ctx, query=q, limit=limit)
    return ok(hits, message="Document knowledge search completed")


@router.post("/upload", status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    project_id: uuid.UUID = Form(...),
    folder_id: uuid.UUID | None = Form(default=None),
    category: str = Form(default="general"),
    tags: str = Form(default=""),
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    parsed_tags = [t.strip() for t in tags.split(",") if t.strip()]
    service = DocumentService(db)
    doc = await service.upload_document(
        ctx,
        project_id=project_id,
        filename=file.filename or "upload.bin",
        raw_bytes=raw_bytes,
        folder_id=folder_id,
        category=category,
        tags=parsed_tags,
    )
    return ok(doc.model_dump(mode="json"), message="Document uploaded and processed")


@router.get("")
async def list_documents(
    project_id: uuid.UUID | None = Query(default=None),
    folder_id: uuid.UUID | None = Query(default=None),
    status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=MAX_PAGE_SIZE),
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    items, total = await service.list_documents(
        ctx,
        project_id=project_id,
        folder_id=folder_id,
        status_filter=status,
        search=search,
        page=page,
        page_size=page_size,
    )
    serialized = [item.model_dump(mode="json") for item in items]
    return ok(
        build_paginated_data(serialized, page=page, page_size=page_size, total=total),
        message="Documents retrieved",
    )


@router.post("/compare", dependencies=[Depends(enforce_ai_rate_limit)])
async def compare_documents(
    payload: DocumentCompareRequest,
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    result = await service.compare_documents(ctx, payload)
    return ok(result, message="Document comparison completed")


@router.get("/{document_id}")
async def get_document(
    document_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    doc = await service.get_document(ctx, document_id)
    return ok(doc.model_dump(mode="json"), message="Document retrieved")


@router.patch("/{document_id}")
async def update_document(
    document_id: uuid.UUID,
    payload: DocumentUpdate,
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    doc = await service.update_document(ctx, document_id, payload)
    return ok(doc.model_dump(mode="json"), message="Document updated")


@router.post("/{document_id}/move")
async def move_document(
    document_id: uuid.UUID,
    payload: DocumentMoveRequest,
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    doc = await service.move_document(ctx, document_id, payload.folder_id)
    return ok(doc.model_dump(mode="json"), message="Document moved")


@router.delete("/{document_id}")
async def delete_document(
    document_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("documents:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    await service.delete_document(ctx, document_id)
    return ok({"deleted": True, "id": str(document_id)}, message="Document deleted")


@router.get("/{document_id}/status")
async def get_document_status(
    document_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    doc = await service.get_document(ctx, document_id)
    return ok(
        {
            "id": str(doc.id),
            "status": doc.status,
            "embedding_status": doc.embedding_status,
            "page_count": doc.page_count,
            "ocr_applied": doc.ocr_applied,
            "error_message": doc.error_message,
        },
        message="Document processing status retrieved",
    )


@router.get("/{document_id}/download")
async def download_document(
    document_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    info = await service.get_download_url(ctx, document_id)
    return ok(info, message="Signed download URL generated")


@router.get("/{document_id}/raw")
async def get_document_raw_content(
    document_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    service = DocumentService(db)
    raw_bytes, media_type, filename = await service.get_raw_content(ctx, document_id)
    return Response(
        content=raw_bytes,
        media_type=media_type,
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{document_id}/structured-preview")
async def get_document_structured_preview(
    document_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=250),
    search: str | None = Query(default=None),
    sort_by: str | None = Query(default=None),
    sort_dir: str = Query(default="asc", pattern="^(asc|desc)$"),
    filter_col: str | None = Query(default=None),
    filter_val: str | None = Query(default=None),
    sheet_name: str | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    preview = await service.get_structured_preview(
        ctx,
        document_id,
        page=page,
        page_size=page_size,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
        filter_col=filter_col,
        filter_val=filter_val,
        sheet_name=sheet_name,
    )
    return ok(preview, message="Structured document preview generated")


@router.get("/{document_id}/chunks")
async def get_document_chunks(
    document_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("documents:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    chunks = await service.get_chunks(ctx, document_id)
    return ok(
        [
            {
                "id": str(c.id),
                "chunk_index": c.chunk_index,
                "page_number": c.page_number,
                "section_heading": c.section_heading,
                "content": c.content,
                "token_count": c.token_count,
                "metadata_json": c.metadata_json,
            }
            for c in chunks
        ],
        message="Document chunks retrieved",
    )


@router.post("/{document_id}/summarize", dependencies=[Depends(enforce_ai_rate_limit)])
async def summarize_document(
    document_id: uuid.UUID,
    model: str | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    doc = await service.summarize_document(ctx, document_id, model=model)
    return ok(doc.model_dump(mode="json"), message="Document summarized")


@router.post("/{document_id}/extract", dependencies=[Depends(enforce_ai_rate_limit)])
async def extract_document_fields(
    document_id: uuid.UUID,
    payload: DocumentExtractRequest,
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    result = await service.extract_structured(ctx, document_id, payload)
    return ok(result, message="Document extraction completed")


@router.post("/{document_id}/chat", dependencies=[Depends(enforce_ai_rate_limit)])
async def chat_with_document(
    document_id: uuid.UUID,
    payload: DocumentChatRequest,
    ctx: WorkspaceContext = Depends(require_permission("documents:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = DocumentService(db)
    result = await service.chat_with_document(ctx, document_id, payload)
    return ok(result, message="Document question answered")
