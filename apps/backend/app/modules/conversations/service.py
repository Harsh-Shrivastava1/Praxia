"""Service layer for multi-module Praxia AI Assistant conversations."""

from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from contextlib import suppress
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.guardrails import SYSTEM_INJECTION_GUARD, wrap_untrusted_text
from app.ai.providers.base import AIChatMessage
from app.ai.service import AIService
from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    AIProviderNotConfiguredError,
    NotFoundError,
    PermissionDeniedError,
)
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.integrations.storage import get_storage_provider
from app.modules.agents.models import Agent
from app.modules.analytics.interfaces import AnalyticsInterface
from app.modules.analytics.models import Dataset
from app.modules.conversations.models import Conversation, Message, MessageAttachment
from app.modules.conversations.repository import ConversationRepository
from app.modules.conversations.schemas import (
    ConversationCreate,
    ConversationOut,
    ConversationUpdate,
    MessageFeedbackUpdate,
    MessageOut,
    SendMessageRequest,
)
from app.modules.documents.interfaces import DocumentsInterface
from app.modules.reports.models import Report
from app.modules.research.models import ResearchProject
from app.processing.datasets.profiler import AnalysisOperationRegistry, load_dataframe


class ConversationService:
    """Manages persistent workspace assistant threads and permission-scoped context retrieval."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = ConversationRepository(db)
        self.docs_if = DocumentsInterface(db)
        self.analytics_if = AnalyticsInterface(db)
        self.ai = AIService(db)

    def _serialize_message(self, msg: Message) -> MessageOut:
        return MessageOut(
            id=msg.id,
            conversation_id=msg.conversation_id,
            role=msg.role,
            content=msg.content,
            sources=list(msg.citations_json or []),
            feedback=msg.feedback,
            token_count=msg.token_count,
            created_at=msg.created_at,
        )

    def _serialize_conv(self, conv: Conversation) -> ConversationOut:
        return ConversationOut(
            id=conv.id,
            organization_id=conv.organization_id,
            project_id=conv.project_id,
            title=conv.title,
            module_context=conv.module_context,
            context_modules=list(conv.context_modules_json or []),
            context_resource_ids=list(conv.context_resource_ids_json or []),
            messages=[self._serialize_message(m) for m in conv.messages],
            updated_at=conv.updated_at,
        )

    async def list_conversations(
        self, ctx: WorkspaceContext, *, project_id: uuid.UUID | None = None
    ) -> list[ConversationOut]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        items = await self.repo.list_conversations(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            project_id=project_id,
        )
        return [self._serialize_conv(c) for c in items]

    async def create_conversation(
        self, ctx: WorkspaceContext, payload: ConversationCreate
    ) -> ConversationOut:
        if payload.project_id is not None:
            await verify_project_access(self.db, ctx, payload.project_id)
        conv = Conversation(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            user_id=ctx.user_id,
            module_context=payload.module_context,
            context_modules_json=payload.context_modules,
            context_resource_ids_json=[str(rid) for rid in payload.context_resource_ids],
            title=payload.title.strip(),
        )
        self.db.add(conv)
        await self.db.flush()
        reloaded = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conv.id,
        )
        assert reloaded is not None
        return self._serialize_conv(reloaded)

    async def get_conversation(
        self, ctx: WorkspaceContext, conversation_id: uuid.UUID
    ) -> ConversationOut:
        conv = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conversation_id,
        )
        if conv is None:
            raise NotFoundError("Conversation not found")
        return self._serialize_conv(conv)

    async def update_conversation(
        self,
        ctx: WorkspaceContext,
        conversation_id: uuid.UUID,
        payload: ConversationUpdate,
    ) -> ConversationOut:
        conv = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conversation_id,
        )
        if conv is None:
            raise NotFoundError("Conversation not found")
        if payload.project_id is not None:
            await verify_project_access(self.db, ctx, payload.project_id)
            conv.project_id = payload.project_id
        if payload.title is not None:
            conv.title = payload.title.strip()
        if payload.context_modules is not None:
            conv.context_modules_json = payload.context_modules
        if payload.context_resource_ids is not None:
            conv.context_resource_ids_json = [str(x) for x in payload.context_resource_ids]
        await self.db.flush()
        reloaded = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conv.id,
        )
        assert reloaded is not None
        return self._serialize_conv(reloaded)

    async def delete_conversation(self, ctx: WorkspaceContext, conversation_id: uuid.UUID) -> None:
        conv = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conversation_id,
        )
        if conv is None:
            raise NotFoundError("Conversation not found")
        conv.deleted_at = utc_now()
        await self.db.flush()

    async def list_messages(
        self, ctx: WorkspaceContext, conversation_id: uuid.UUID
    ) -> list[MessageOut]:
        conv = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conversation_id,
        )
        if conv is None:
            raise NotFoundError("Conversation not found")
        return [self._serialize_message(m) for m in conv.messages]

    async def set_message_feedback(
        self,
        ctx: WorkspaceContext,
        conversation_id: uuid.UUID,
        message_id: uuid.UUID,
        payload: MessageFeedbackUpdate,
    ) -> MessageOut:
        conv = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conversation_id,
        )
        if conv is None:
            raise NotFoundError("Conversation not found")
        msg = await self.repo.get_message(
            organization_id=ctx.organization_id,
            conversation_id=conv.id,
            message_id=message_id,
        )
        if msg is None:
            raise NotFoundError("Message not found")
        msg.feedback = payload.feedback
        await self.db.flush()
        return self._serialize_message(msg)

    async def _build_authorized_context(
        self,
        ctx: WorkspaceContext,
        conv: Conversation,
        query: str,
        modules: list[str],
        resource_ids: list[uuid.UUID] | None = None,
    ) -> tuple[str, list[dict[str, Any]]]:
        context_snippets: list[str] = []
        citations: list[dict[str, Any]] = []
        scoped_ids: list[uuid.UUID] = list(resource_ids or [])
        if not scoped_ids and conv.context_resource_ids_json:
            for raw_id in conv.context_resource_ids_json:
                with suppress(ValueError):
                    scoped_ids.append(uuid.UUID(str(raw_id)))

        if "docs" in modules:
            hits = await self.docs_if.search_authorized_chunks(
                ctx,
                query=query,
                document_ids=scoped_ids or None,
                project_id=conv.project_id if not scoped_ids else None,
                limit=4,
            )
            for ch, doc, _score in hits:
                citations.append(
                    {
                        "id": str(doc.id),
                        "title": doc.original_filename,
                        "module": "docs",
                        "detail": f"Page {ch.page_number or 1}: {ch.content[:140]}",
                    }
                )
                context_snippets.append(
                    f"[Doc: {doc.original_filename} p.{ch.page_number or 1}]\n"
                    + wrap_untrusted_text(f"doc_{doc.id}", ch.content, max_chars=2500)
                )

        if "data" in modules:
            ds_stmt = select(Dataset).where(
                Dataset.organization_id == ctx.organization_id,
                Dataset.deleted_at.is_(None),
            )
            if conv.project_id is not None and not scoped_ids:
                ds_stmt = ds_stmt.where(Dataset.project_id == conv.project_id)
            if scoped_ids:
                ds_stmt = ds_stmt.where(Dataset.id.in_(scoped_ids))
            ds_rows = list((await self.db.execute(ds_stmt.limit(6))).scalars().all())
            for ds in ds_rows:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, ds.project_id)
                    allowed = True
                if not allowed:
                    continue
                calc_note = ""
                with suppress(Exception):
                    raw_bytes = await get_storage_provider().download(ds.storage_path)
                    df = load_dataframe(raw_bytes, ds.file_format, selected_sheet=ds.selected_sheet)
                    plan = AnalysisOperationRegistry.infer_plan_from_question(df, query)
                    metrics, calc_summary, _ = AnalysisOperationRegistry.execute_plan(df, plan)
                    calc_note = (
                        f"\nPython Calculation ({plan.get('operation')}): {calc_summary}\n"
                        f"Exact Metrics JSON: {json.dumps(metrics, default=str)[:3500]}"
                    )
                citations.append(
                    {
                        "id": str(ds.id),
                        "title": ds.name,
                        "module": "data",
                        "detail": f"{ds.row_count} rows, {ds.completeness_pct}% complete",
                    }
                )
                context_snippets.append(
                    f"[Dataset: {ds.name}] rows={ds.row_count}, cols={ds.column_count}, "
                    f"completeness={ds.completeness_pct}%{calc_note}"
                )

        if "research" in modules:
            rp_stmt = select(ResearchProject).where(
                ResearchProject.organization_id == ctx.organization_id,
                ResearchProject.deleted_at.is_(None),
            )
            if conv.project_id is not None and not scoped_ids:
                rp_stmt = rp_stmt.where(ResearchProject.project_id == conv.project_id)
            if scoped_ids:
                rp_stmt = rp_stmt.where(ResearchProject.id.in_(scoped_ids))
            rp_rows = list((await self.db.execute(rp_stmt.limit(6))).scalars().all())
            for rp in rp_rows:
                if rp.project_id is not None:
                    allowed = False
                    with suppress(PermissionDeniedError, NotFoundError):
                        await verify_project_access(self.db, ctx, rp.project_id)
                        allowed = True
                    if not allowed:
                        continue
                citations.append(
                    {
                        "id": str(rp.id),
                        "title": rp.title,
                        "module": "research",
                        "detail": rp.main_question[:120],
                    }
                )
                context_snippets.append(f"[Research: {rp.title}] {rp.main_question}")

        if "agents" in modules:
            ag_stmt = select(Agent).where(
                Agent.organization_id == ctx.organization_id,
                Agent.deleted_at.is_(None),
            )
            if conv.project_id is not None and not scoped_ids:
                ag_stmt = ag_stmt.where(Agent.project_id == conv.project_id)
            if scoped_ids:
                ag_stmt = ag_stmt.where(Agent.id.in_(scoped_ids))
            ag_rows = list((await self.db.execute(ag_stmt.limit(6))).scalars().all())
            for ag in ag_rows:
                if ag.project_id is not None:
                    allowed = False
                    with suppress(PermissionDeniedError, NotFoundError):
                        await verify_project_access(self.db, ctx, ag.project_id)
                        allowed = True
                    if not allowed:
                        continue
                citations.append(
                    {
                        "id": str(ag.id),
                        "title": ag.name,
                        "module": "agents",
                        "detail": f"{ag.category} ({ag.status})",
                    }
                )
                context_snippets.append(f"[Agent: {ag.name}] {ag.description}")

        if "reports" in modules or "insights" in modules:
            rep_stmt = select(Report).where(
                Report.organization_id == ctx.organization_id,
                Report.deleted_at.is_(None),
            )
            if conv.project_id is not None and not scoped_ids:
                rep_stmt = rep_stmt.where(Report.project_id == conv.project_id)
            if scoped_ids:
                rep_stmt = rep_stmt.where(Report.id.in_(scoped_ids))
            rep_rows = list((await self.db.execute(rep_stmt.limit(6))).scalars().all())
            for rep in rep_rows:
                if rep.project_id is not None:
                    allowed = False
                    with suppress(PermissionDeniedError, NotFoundError):
                        await verify_project_access(self.db, ctx, rep.project_id)
                        allowed = True
                    if not allowed:
                        continue
                citations.append(
                    {
                        "id": str(rep.id),
                        "title": rep.title,
                        "module": "insights",
                        "detail": f"{rep.report_type} ({rep.status})",
                    }
                )
                context_snippets.append(
                    f"[Report: {rep.title}] type={rep.report_type}, source={rep.source_module}"
                )

        return "\n\n".join(context_snippets), citations

    async def send_message(
        self,
        ctx: WorkspaceContext,
        conversation_id: uuid.UUID,
        payload: SendMessageRequest,
    ) -> dict[str, Any]:
        conv = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conversation_id,
        )
        if conv is None:
            raise NotFoundError("Conversation not found")

        active_modules = payload.context_modules or list(
            conv.context_modules_json or ["docs", "data"]
        )
        context_text, citations = await self._build_authorized_context(
            ctx,
            conv,
            payload.content,
            active_modules,
            resource_ids=payload.context_resource_ids,
        )

        history_msgs = [
            AIChatMessage(role=m.role, content=m.content)
            for m in conv.messages[-8:]
            if m.role in {"user", "assistant"}
        ]
        ai_messages = [
            AIChatMessage(
                role="system",
                content=(
                    f"{SYSTEM_INJECTION_GUARD}\n"
                    f"You are Praxia AI Assistant inside workspace '{ctx.organization.name}'. "
                    "Synthesize concise, accurate answers strictly from authorized context. "
                    "Never invent numbers not present in Python/DuckDB calculations, "
                    "cite data sources clearly, and avoid raw Markdown symbols."
                ),
            ),
            *history_msgs,
            AIChatMessage(
                role="user",
                content=(
                    f"{payload.content}\n\nAuthorized Context:\n"
                    + (context_text or "No additional context snippets attached.")
                ),
            ),
        ]

        ai_resp = await self.ai.complete(
            messages=ai_messages,
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            project_id=conv.project_id,
            module="assistant",
            request_type="assistant_chat",
            model=payload.model,
            reference_id=conv.id,
        )

        user_msg = Message(
            organization_id=ctx.organization_id,
            conversation_id=conv.id,
            role="user",
            content=payload.content,
        )
        self.db.add(user_msg)
        await self.db.flush()

        if payload.attachment_filename:
            self.db.add(
                MessageAttachment(
                    organization_id=ctx.organization_id,
                    message_id=user_msg.id,
                    resource_type="upload_reference",
                    filename=payload.attachment_filename,
                )
            )

        assistant_msg = Message(
            organization_id=ctx.organization_id,
            conversation_id=conv.id,
            role="assistant",
            content=ai_resp.content,
            citations_json=citations,
            metadata_json={"provider": ai_resp.provider, "model": ai_resp.model},
            token_count=ai_resp.usage.total_tokens,
        )
        self.db.add(assistant_msg)
        conv.updated_at = utc_now()
        await self.db.flush()

        return {
            "user_message": self._serialize_message(user_msg).model_dump(mode="json"),
            "assistant_message": self._serialize_message(assistant_msg).model_dump(mode="json"),
            "provider": ai_resp.provider,
            "model": ai_resp.model,
        }

    async def prepare_stream_message(
        self,
        ctx: WorkspaceContext,
        conversation_id: uuid.UUID,
        payload: SendMessageRequest,
    ) -> tuple[Conversation, list[AIChatMessage], list[dict[str, Any]]]:
        """Validate ownership, AI readiness, and context BEFORE starting SSE stream."""
        conv = await self.repo.get_owned_conversation(
            organization_id=ctx.organization_id,
            user_id=ctx.user_id,
            conversation_id=conversation_id,
        )
        if conv is None:
            raise NotFoundError("Conversation not found")

        ready, reason = self.ai.is_provider_configured(model=payload.model)
        if not ready:
            raise AIProviderNotConfiguredError(reason)

        active_modules = payload.context_modules or list(
            conv.context_modules_json or ["docs", "data"]
        )
        context_text, citations = await self._build_authorized_context(
            ctx,
            conv,
            payload.content,
            active_modules,
            resource_ids=payload.context_resource_ids,
        )
        history_msgs = [
            AIChatMessage(role=m.role, content=m.content)
            for m in conv.messages[-8:]
            if m.role in {"user", "assistant"}
        ]
        messages = [
            AIChatMessage(
                role="system",
                content=(
                    f"{SYSTEM_INJECTION_GUARD}\n"
                    f"You are Praxia AI Assistant inside workspace '{ctx.organization.name}'. "
                    "Synthesize concise, accurate answers strictly from authorized context. "
                    "Never invent numbers not present in Python/DuckDB calculations, "
                    "cite data sources clearly, and avoid raw Markdown symbols."
                ),
            ),
            *history_msgs,
            AIChatMessage(
                role="user",
                content=(
                    f"{payload.content}\n\nAuthorized Context:\n"
                    + (context_text or "No additional context snippets attached.")
                ),
            ),
        ]
        return conv, messages, citations

    async def stream_prepared_message(
        self,
        ctx: WorkspaceContext,
        conv: Conversation,
        payload: SendMessageRequest,
        messages: list[AIChatMessage],
        citations: list[dict[str, Any]],
    ) -> AsyncIterator[str]:
        """Stream AI chunks and persist both messages after completion."""
        user_msg = Message(
            organization_id=ctx.organization_id,
            conversation_id=conv.id,
            role="user",
            content=payload.content,
        )
        self.db.add(user_msg)
        await self.db.flush()

        chunks: list[str] = []
        async for token in self.ai.stream_complete(messages=messages, model=payload.model):
            chunks.append(token)
            yield token

        full_reply = "".join(chunks)
        assistant_msg = Message(
            organization_id=ctx.organization_id,
            conversation_id=conv.id,
            role="assistant",
            content=full_reply,
            citations_json=citations,
        )
        self.db.add(assistant_msg)
        conv.updated_at = utc_now()
        await self.db.commit()
