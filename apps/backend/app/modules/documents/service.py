"""Service layer for Praxia Docs: validation, storage, extraction, chunking, RAG, and compare."""

from __future__ import annotations

import json
import uuid
from contextlib import suppress
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.embeddings import get_embedding_provider
from app.ai.guardrails import SYSTEM_INJECTION_GUARD, extract_json_object, wrap_untrusted_text
from app.ai.prompts import (
    build_document_comparison_messages,
    build_document_qa_messages,
    build_document_summary_messages,
)
from app.ai.providers.base import AIChatMessage
from app.ai.retrieval import retrieve_document_chunks
from app.ai.service import AIService
from app.core.config.settings import get_settings
from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    BadRequestError,
    NotFoundError,
    PayloadTooLargeError,
    PermissionDeniedError,
)
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.integrations.storage import get_storage_provider
from app.modules.activity.service import ActivityService
from app.modules.analytics.models import Dataset
from app.modules.conversations.models import Conversation, Message
from app.modules.documents.models import (
    Document,
    DocumentChunk,
    DocumentFolder,
    DocumentVersion,
)
from app.modules.documents.repository import DocumentRepository
from app.modules.documents.schemas import (
    DocumentChatRequest,
    DocumentCompareRequest,
    DocumentExtractRequest,
    DocumentOut,
    DocumentUpdate,
    FolderCreate,
    FolderUpdate,
)
from app.modules.notifications.service import NotificationService
from app.modules.usage.service import UsageService
from app.modules.users.repository import UserRepository
from app.processing.datasets.engine import AnalysisOperationRegistry
from app.processing.datasets.ingestion import load_universal_dataset
from app.processing.documents.extractor import (
    ALLOWED_DOCUMENT_EXTENSIONS,
    chunk_extracted_pages,
    extract_document_content,
    validate_upload_file,
)
from app.processing.documents.previewer import (
    DATASET_CAPABLE_FORMATS,
    build_structured_document_preview,
)
from app.shared.utilities import compute_sha256_hex


def _format_from_extension(ext: str) -> str:
    return ALLOWED_DOCUMENT_EXTENSIONS.get(ext.lower(), ("txt", ""))[0]


class DocumentService:
    """Manages document folders, validated uploads, ingestion pipeline, and AI actions."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = DocumentRepository(db)
        self.users = UserRepository(db)
        self.activity = ActivityService(db)
        self.notifications = NotificationService(db)
        self.usage = UsageService(db)
        self.ai = AIService(db)

    async def _serialize_document(
        self, doc: Document, *, include_chunks: bool = True
    ) -> DocumentOut:
        owner = await self.users.get_by_id(doc.uploaded_by)
        preview_pages: list[dict[str, Any]] = []
        if include_chunks:
            chunks = await self.repo.get_chunks(
                organization_id=doc.organization_id, document_id=doc.id
            )
            page_map: dict[int, list[str]] = {}
            for ch in chunks:
                pno = ch.page_number or 1
                page_map.setdefault(pno, []).append(ch.content)
            for pno in sorted(page_map.keys()):
                preview_pages.append({"page": pno, "content": "\n\n".join(page_map[pno])})

        return DocumentOut(
            id=doc.id,
            organization_id=doc.organization_id,
            project_id=doc.project_id,
            folder_id=doc.folder_id,
            title=doc.title,
            filename=doc.original_filename,
            format=_format_from_extension(doc.file_extension),
            mime_type=doc.mime_type,
            size_bytes=doc.size_bytes,
            owner_name=owner.full_name if owner else "Workspace Member",
            category=doc.category,
            tags=list(doc.tags_json or []),
            status=doc.processing_status,
            embedding_status=doc.embedding_status,
            error_message=doc.error_message,
            page_count=doc.page_count,
            ocr_applied=doc.ocr_applied,
            summary=doc.summary or "",
            key_points=list(doc.key_points_json or []),
            entities=list(doc.entities_json or []),
            outline=list(doc.outline_json or []),
            preview_pages=preview_pages,
            uploaded_at=doc.created_at,
            updated_at=doc.updated_at,
        )

    async def list_folders(
        self, ctx: WorkspaceContext, *, project_id: uuid.UUID | None = None
    ) -> list[DocumentFolder]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        return await self.repo.list_folders(
            organization_id=ctx.organization_id, project_id=project_id
        )

    async def create_folder(self, ctx: WorkspaceContext, payload: FolderCreate) -> DocumentFolder:
        await verify_project_access(self.db, ctx, payload.project_id, require_write=True)
        if payload.parent_folder_id is not None:
            parent = await self.repo.get_folder(
                organization_id=ctx.organization_id, folder_id=payload.parent_folder_id
            )
            if parent is None:
                raise NotFoundError("Parent folder not found")
        folder = DocumentFolder(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            parent_folder_id=payload.parent_folder_id,
            name=payload.name.strip(),
            created_by=ctx.user_id,
        )
        self.db.add(folder)
        await self.db.flush()
        return folder

    async def rename_folder(
        self, ctx: WorkspaceContext, folder_id: uuid.UUID, payload: FolderUpdate
    ) -> DocumentFolder:
        folder = await self.repo.get_folder(
            organization_id=ctx.organization_id, folder_id=folder_id
        )
        if folder is None:
            raise NotFoundError("Folder not found")
        await verify_project_access(self.db, ctx, folder.project_id, require_write=True)
        folder.name = payload.name.strip()
        await self.db.flush()
        return folder

    async def delete_folder(self, ctx: WorkspaceContext, folder_id: uuid.UUID) -> None:
        folder = await self.repo.get_folder(
            organization_id=ctx.organization_id, folder_id=folder_id
        )
        if folder is None:
            raise NotFoundError("Folder not found")
        await verify_project_access(self.db, ctx, folder.project_id, require_write=True)
        folder.deleted_at = utc_now()
        await self.db.flush()

    async def upload_document(
        self,
        ctx: WorkspaceContext,
        *,
        project_id: uuid.UUID,
        filename: str,
        raw_bytes: bytes,
        folder_id: uuid.UUID | None = None,
        category: str = "general",
        tags: list[str] | None = None,
        process_immediately: bool = True,
    ) -> DocumentOut:
        await verify_project_access(self.db, ctx, project_id, require_write=True)
        settings = get_settings()
        if len(raw_bytes) > settings.max_upload_size_bytes:
            raise PayloadTooLargeError(
                f"Uploaded file exceeds max limit of {settings.max_upload_size_mb} MB."
            )

        if folder_id is not None:
            folder = await self.repo.get_folder(
                organization_id=ctx.organization_id, folder_id=folder_id
            )
            if folder is None or folder.project_id != project_id:
                raise NotFoundError("Target folder not found in project")

        validated = validate_upload_file(filename=filename, raw_bytes=raw_bytes)
        checksum = compute_sha256_hex(raw_bytes)
        doc_id = uuid.uuid4()
        storage_path = (
            f"orgs/{ctx.organization_id}/projects/{project_id}/documents/{doc_id}/"
            f"v1_{validated.safe_filename}"
        )

        storage = get_storage_provider()
        stored = await storage.upload(raw_bytes, storage_path, validated.detected_mime_type)

        doc = Document(
            id=doc_id,
            organization_id=ctx.organization_id,
            project_id=project_id,
            folder_id=folder_id,
            title=validated.safe_filename,
            original_filename=validated.safe_filename,
            mime_type=validated.detected_mime_type,
            file_extension=validated.extension,
            size_bytes=validated.size_bytes,
            checksum_sha256=checksum,
            storage_bucket=stored.bucket,
            storage_path=stored.path,
            category=category.strip() or "general",
            tags_json=tags or [],
            processing_status="queued",
            embedding_status="pending",
            uploaded_by=ctx.user_id,
        )
        self.db.add(doc)
        self.db.add(
            DocumentVersion(
                organization_id=ctx.organization_id,
                document_id=doc.id,
                version_number=1,
                storage_bucket=stored.bucket,
                storage_path=stored.path,
                size_bytes=validated.size_bytes,
                checksum_sha256=checksum,
                uploaded_by=ctx.user_id,
            )
        )
        await self.db.flush()

        await self.usage.record(
            organization_id=ctx.organization_id,
            project_id=project_id,
            user_id=ctx.user_id,
            module="docs",
            usage_type="storage_bytes",
            request_type="upload",
            total_units=validated.size_bytes,
            reference_id=doc.id,
        )

        if process_immediately:
            await self.run_ingestion_pipeline(
                document_id=doc.id,
                organization_id=ctx.organization_id,
                raw_bytes_override=raw_bytes,
            )

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="document.uploaded",
            resource=doc.title,
            resource_type="document",
            resource_id=doc.id,
            module="docs",
        )
        await self.notifications.notify(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            category="documents",
            title="Document processed" if doc.processing_status == "ready" else "Document uploaded",
            body=f"'{doc.title}' status: {doc.processing_status}.",
            action_route=f"/docs/{doc.id}",
        )
        return await self._serialize_document(doc)

    async def run_ingestion_pipeline(
        self,
        *,
        document_id: uuid.UUID,
        organization_id: uuid.UUID,
        raw_bytes_override: bytes | None = None,
    ) -> Document:
        """Extract text, chunk with page provenance, and check embedding provider."""
        doc = await self.repo.get_document(organization_id=organization_id, document_id=document_id)
        if doc is None:
            raise NotFoundError("Document not found")

        doc.processing_status = "processing"
        doc.error_message = None
        await self.db.flush()

        try:
            storage = get_storage_provider()
            raw_bytes = (
                raw_bytes_override
                if raw_bytes_override is not None
                else await storage.download(doc.storage_path)
            )
            extracted = extract_document_content(extension=doc.file_extension, raw_bytes=raw_bytes)
            chunk_dicts = chunk_extracted_pages(
                extracted.pages, source_filename=doc.original_filename
            )

            await self.db.execute(
                delete(DocumentChunk).where(
                    DocumentChunk.document_id == doc.id,
                    DocumentChunk.organization_id == doc.organization_id,
                )
            )
            for c in chunk_dicts:
                self.db.add(
                    DocumentChunk(
                        organization_id=doc.organization_id,
                        document_id=doc.id,
                        chunk_index=int(c["chunk_index"]),
                        page_number=c["page_number"],
                        section_heading=c["section_heading"],
                        content=str(c["content"]),
                        token_count=int(c["token_count"]),
                        metadata_json=dict(c["metadata_json"]),
                    )
                )

            doc.page_count = extracted.page_count
            doc.ocr_applied = extracted.ocr_applied
            doc.outline_json = extracted.outline
            doc.processing_status = "ready"

            emb_provider = get_embedding_provider()
            if not emb_provider.is_configured():
                doc.embedding_status = "unavailable"
            else:
                doc.embedding_status = "pending"

            if extracted.warnings:
                doc.error_message = "; ".join(extracted.warnings)

            await self.db.flush()
            return doc
        except Exception as exc:
            doc.processing_status = "failed"
            doc.error_message = str(exc)
            await self.db.flush()
            raise

    async def list_documents(
        self,
        ctx: WorkspaceContext,
        *,
        project_id: uuid.UUID | None = None,
        folder_id: uuid.UUID | None = None,
        status_filter: str | None = None,
        search: str | None = None,
        page: int = 1,
        page_size: int = 50,
    ) -> tuple[list[DocumentOut], int]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        docs, _raw_total = await self.repo.list_documents(
            organization_id=ctx.organization_id,
            project_id=project_id,
            folder_id=folder_id,
            status_filter=status_filter,
            search=search,
            offset=0,
            limit=max(page * page_size, 500),
        )
        all_visible: list[Document] = []
        for doc in docs:
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(self.db, ctx, doc.project_id)
                all_visible.append(doc)
        total = len(all_visible)
        start = (page - 1) * page_size
        paged_docs = all_visible[start : start + page_size]
        visible = [await self._serialize_document(doc, include_chunks=False) for doc in paged_docs]
        return visible, total

    async def get_document(self, ctx: WorkspaceContext, document_id: uuid.UUID) -> DocumentOut:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)
        return await self._serialize_document(doc, include_chunks=True)

    async def update_document(
        self, ctx: WorkspaceContext, document_id: uuid.UUID, payload: DocumentUpdate
    ) -> DocumentOut:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id, require_write=True)

        if payload.title is not None:
            doc.title = payload.title.strip()
        if payload.folder_id is not None:
            folder = await self.repo.get_folder(
                organization_id=ctx.organization_id, folder_id=payload.folder_id
            )
            if folder is None or folder.project_id != doc.project_id:
                raise NotFoundError("Target folder not found in project")
            doc.folder_id = payload.folder_id
        if payload.category is not None:
            doc.category = payload.category.strip()
        if payload.tags is not None:
            doc.tags_json = payload.tags
        if payload.processing_status is not None and payload.processing_status == "archived":
            doc.processing_status = "archived"
        await self.db.flush()
        return await self._serialize_document(doc)

    async def move_document(
        self, ctx: WorkspaceContext, document_id: uuid.UUID, folder_id: uuid.UUID | None
    ) -> DocumentOut:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id, require_write=True)
        if folder_id is not None:
            folder = await self.repo.get_folder(
                organization_id=ctx.organization_id, folder_id=folder_id
            )
            if folder is None or folder.project_id != doc.project_id:
                raise NotFoundError("Target folder not found in document project")
        doc.folder_id = folder_id
        await self.db.flush()
        return await self._serialize_document(doc)

    async def delete_document(self, ctx: WorkspaceContext, document_id: uuid.UUID) -> None:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id, require_write=True)
        doc.deleted_at = utc_now()
        storage = get_storage_provider()
        await storage.delete(doc.storage_path)
        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=doc.project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="document.deleted",
            resource=doc.title,
            resource_type="document",
            resource_id=doc.id,
            module="docs",
        )
        await self.db.flush()

    async def get_download_url(
        self, ctx: WorkspaceContext, document_id: uuid.UUID
    ) -> dict[str, str]:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)
        storage = get_storage_provider()
        signed_url = await storage.create_signed_url(doc.storage_path, expires_in=60)
        return {
            "document_id": str(doc.id),
            "filename": doc.original_filename,
            "mime_type": doc.mime_type,
            "download_url": signed_url,
            "expires_in_seconds": "60",
        }

    async def get_chunks(
        self, ctx: WorkspaceContext, document_id: uuid.UUID
    ) -> list[DocumentChunk]:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)
        return await self.repo.get_chunks(organization_id=ctx.organization_id, document_id=doc.id)

    async def get_raw_content(
        self, ctx: WorkspaceContext, document_id: uuid.UUID
    ) -> tuple[bytes, str, str]:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)
        raw_bytes = await get_storage_provider().download(doc.storage_path)
        return raw_bytes, doc.mime_type or "application/octet-stream", doc.original_filename

    async def get_structured_preview(
        self,
        ctx: WorkspaceContext,
        document_id: uuid.UUID,
        *,
        page: int = 1,
        page_size: int = 50,
        search: str | None = None,
        sort_by: str | None = None,
        sort_dir: str = "asc",
        filter_col: str | None = None,
        filter_val: str | None = None,
        sheet_name: str | None = None,
    ) -> dict[str, Any]:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)

        linked_id = (
            await self.db.execute(
                select(Dataset.id)
                .where(
                    Dataset.organization_id == ctx.organization_id,
                    Dataset.project_id == doc.project_id,
                    Dataset.original_filename == doc.original_filename,
                    Dataset.deleted_at.is_(None),
                )
                .order_by(Dataset.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

        serialized_doc = await self._serialize_document(doc, include_chunks=True)
        raw_bytes = await get_storage_provider().download(doc.storage_path)
        return build_structured_document_preview(
            document_id=str(doc.id),
            updated_at_iso=doc.updated_at.isoformat(),
            filename=doc.original_filename,
            mime_type=doc.mime_type,
            size_bytes=doc.size_bytes,
            processing_status=doc.processing_status,
            summary_text=doc.summary or "",
            raw_bytes=raw_bytes,
            outline=serialized_doc.outline,
            preview_pages=serialized_doc.preview_pages,
            linked_dataset_id=str(linked_id) if linked_id else None,
            page=page,
            page_size=page_size,
            search=search,
            sort_by=sort_by,
            sort_dir=sort_dir,
            filter_col=filter_col,
            filter_val=filter_val,
            sheet_name=sheet_name,
        )

    async def search_knowledge(
        self, ctx: WorkspaceContext, *, query: str, limit: int = 8
    ) -> list[dict[str, Any]]:
        hits = await retrieve_document_chunks(
            self.db,
            organization_id=ctx.organization_id,
            query=query,
            limit=limit * 2,
        )
        results: list[dict[str, Any]] = []
        for chunk, doc, score in hits:
            allowed = False
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(self.db, ctx, doc.project_id)
                allowed = True
            if not allowed:
                continue
            results.append(
                {
                    "document_id": str(doc.id),
                    "filename": doc.original_filename,
                    "page_number": chunk.page_number or 1,
                    "excerpt": chunk.content[:320],
                    "relevance_score": score,
                }
            )
            if len(results) >= limit:
                break
        return results

    async def summarize_document(
        self, ctx: WorkspaceContext, document_id: uuid.UUID, *, model: str | None = None
    ) -> DocumentOut:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)
        chunks = await self.repo.get_chunks(organization_id=ctx.organization_id, document_id=doc.id)
        if not chunks:
            raise BadRequestError("Document contains no extracted text chunks yet")

        excerpt = "\n\n".join(c.content for c in chunks[:10])
        if len(chunks) > 10:
            excerpt += f"\n\n[Note: Summary covers first 10 of {len(chunks)} extracted chunks.]"
        resp = await self.ai.complete(
            messages=build_document_summary_messages(
                filename=doc.original_filename, excerpt=excerpt
            ),
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            project_id=doc.project_id,
            module="docs",
            request_type="document_summarize",
            model=model,
            json_mode=True,
            reference_id=doc.id,
        )
        try:
            parsed = extract_json_object(resp.content)
            doc.summary = str(parsed.get("summary") or resp.content)
            kp_val = parsed.get("key_points")
            if isinstance(kp_val, list):
                doc.key_points_json = [str(x) for x in kp_val]
            ent_val = parsed.get("entities")
            if isinstance(ent_val, list):
                doc.entities_json = [x for x in ent_val if isinstance(x, dict)]
        except ValueError:
            doc.summary = resp.content
        await self.db.flush()
        return await self._serialize_document(doc)

    async def extract_structured(
        self,
        ctx: WorkspaceContext,
        document_id: uuid.UUID,
        payload: DocumentExtractRequest,
    ) -> dict[str, Any]:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)
        chunks = await self.repo.get_chunks(organization_id=ctx.organization_id, document_id=doc.id)
        if not chunks:
            raise BadRequestError("Document contains no extracted text chunks yet")

        text_sample = "\n\n".join(c.content for c in chunks[:10])
        if len(chunks) > 10:
            text_sample += f"\n\n[Note: Extraction covers first 10 of {len(chunks)} chunks.]"
        prompt = payload.instructions or "Extract key entities, dates, metrics, and risks as JSON."
        resp = await self.ai.complete(
            messages=[
                AIChatMessage(
                    role="system",
                    content=f"{SYSTEM_INJECTION_GUARD}\nReturn valid JSON only.",
                ),
                AIChatMessage(
                    role="user",
                    content=(
                        f"Task: {prompt}\nDocument: {doc.original_filename}\n"
                        f"{wrap_untrusted_text('document', text_sample)}"
                    ),
                ),
            ],
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            project_id=doc.project_id,
            module="docs",
            request_type="document_extract",
            model=payload.model,
            json_mode=True,
            reference_id=doc.id,
        )
        try:
            extracted_json = extract_json_object(resp.content)
        except ValueError:
            extracted_json = {"raw_output": resp.content}
        return {
            "document_id": str(doc.id),
            "provider": resp.provider,
            "model": resp.model,
            "extracted": extracted_json,
        }

    async def chat_with_document(
        self,
        ctx: WorkspaceContext,
        document_id: uuid.UUID,
        payload: DocumentChatRequest,
    ) -> dict[str, Any]:
        doc = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=document_id
        )
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id)

        hits = await retrieve_document_chunks(
            self.db,
            organization_id=ctx.organization_id,
            query=payload.question,
            document_ids=[doc.id],
            limit=6,
        )
        if not hits:
            chunks = await self.repo.get_chunks(
                organization_id=ctx.organization_id, document_id=doc.id
            )
            chunk_pairs = [(c.page_number, c.content) for c in chunks[:5]]
            citations = [
                {"page": c.page_number or 1, "excerpt": c.content[:220]} for c in chunks[:3]
            ]
        else:
            chunk_pairs = [(ch.page_number, ch.content) for ch, _, _ in hits]
            citations = [
                {"page": ch.page_number or 1, "excerpt": ch.content[:220]} for ch, _, _ in hits[:4]
            ]

        ext = Path(doc.original_filename).suffix.lower().lstrip(".")
        if ext in DATASET_CAPABLE_FORMATS:
            with suppress(Exception):
                raw_bytes = await get_storage_provider().download(doc.storage_path)
                loaded = load_universal_dataset(raw_bytes, ext)
                df = loaded.dataframe
                plan = AnalysisOperationRegistry.infer_plan_from_question(df, payload.question)
                calc_metrics, calc_summary, _, _ = AnalysisOperationRegistry.execute_plan_with_chart(
                    df, plan
                )
                metrics_snip = json.dumps(calc_metrics, default=str)[:3200]
                dataset_ctx = (
                    f"Full Processed Dataset ({len(df):,} rows x {len(df.columns)} columns):\n"
                    f"Columns: {', '.join(str(c) for c in df.columns)}\n"
                    f"Deterministic Calculation Summary: {calc_summary}\n"
                    f"Metrics JSON: {metrics_snip}"
                )
                chunk_pairs = [(1, dataset_ctx)] + chunk_pairs[:2]
                citations = [
                    {
                        "page": 1,
                        "excerpt": f"Full dataset ({len(df):,} rows × {len(df.columns)} cols): {calc_summary[:160]}",
                    }
                ]

        if not chunk_pairs:
            raise BadRequestError("Document has no extracted text available for QA")

        resp = await self.ai.complete(
            messages=build_document_qa_messages(
                filename=doc.original_filename,
                question=payload.question,
                chunks=chunk_pairs,
            ),
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            project_id=doc.project_id,
            module="docs",
            request_type="document_chat",
            model=payload.model,
            reference_id=doc.id,
        )

        # Reuse supplied conversation thread if authorized, otherwise create a new Doc QA thread.
        conv: Conversation | None = None
        if payload.conversation_id is not None:
            conv = (
                await self.db.execute(
                    select(Conversation).where(
                        Conversation.id == payload.conversation_id,
                        Conversation.organization_id == ctx.organization_id,
                        Conversation.user_id == ctx.user_id,
                        Conversation.deleted_at.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if conv is None:
                raise NotFoundError("Target conversation not found")
        else:
            conv = Conversation(
                organization_id=ctx.organization_id,
                project_id=doc.project_id,
                user_id=ctx.user_id,
                module_context="docs",
                context_modules_json=["docs"],
                context_resource_ids_json=[str(doc.id)],
                title=f"Doc QA: {doc.title[:120]}",
            )
            self.db.add(conv)
            await self.db.flush()
        self.db.add(
            Message(
                organization_id=ctx.organization_id,
                conversation_id=conv.id,
                role="user",
                content=payload.question,
            )
        )
        self.db.add(
            Message(
                organization_id=ctx.organization_id,
                conversation_id=conv.id,
                role="assistant",
                content=resp.content,
                citations_json=citations,
                token_count=resp.usage.total_tokens,
            )
        )
        await self.db.flush()

        return {
            "document_id": str(doc.id),
            "conversation_id": str(conv.id),
            "answer": resp.content,
            "citations": citations,
            "provider": resp.provider,
            "model": resp.model,
        }

    async def compare_documents(
        self, ctx: WorkspaceContext, payload: DocumentCompareRequest
    ) -> dict[str, Any]:
        left = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=payload.left_document_id
        )
        right = await self.repo.get_document(
            organization_id=ctx.organization_id, document_id=payload.right_document_id
        )
        if left is None or right is None:
            raise NotFoundError("One or both documents were not found in workspace")
        await verify_project_access(self.db, ctx, left.project_id)
        await verify_project_access(self.db, ctx, right.project_id)

        left_chunks = await self.repo.get_chunks(
            organization_id=ctx.organization_id, document_id=left.id
        )
        right_chunks = await self.repo.get_chunks(
            organization_id=ctx.organization_id, document_id=right.id
        )
        left_text = "\n".join(c.content for c in left_chunks[:8])
        if len(left_chunks) > 8:
            left_text += f"\n[Note: Truncated to first 8 of {len(left_chunks)} chunks.]"
        right_text = "\n".join(c.content for c in right_chunks[:8])
        if len(right_chunks) > 8:
            right_text += f"\n[Note: Truncated to first 8 of {len(right_chunks)} chunks.]"

        resp = await self.ai.complete(
            messages=build_document_comparison_messages(
                left_name=left.original_filename,
                left_text=left_text,
                right_name=right.original_filename,
                right_text=right_text,
            ),
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            module="docs",
            request_type="document_compare",
            model=payload.model,
            json_mode=True,
        )
        try:
            parsed = json.loads(json.dumps(extract_json_object(resp.content)))
        except ValueError:
            parsed = {
                "summary_of_changes": resp.content,
                "differences": [],
                "similarities": [],
            }
        return {
            "left_document_id": str(left.id),
            "right_document_id": str(right.id),
            "summary_of_changes": parsed.get("summary_of_changes", ""),
            "differences": parsed.get("differences", []),
            "similarities": parsed.get("similarities", []),
            "provider": resp.provider,
            "model": resp.model,
        }
