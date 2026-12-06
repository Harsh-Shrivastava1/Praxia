"""HTTP routes for Praxia AI Assistant conversations and messages."""

from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.middleware.rate_limit import enforce_ai_rate_limit
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.conversations.schemas import (
    ConversationCreate,
    ConversationUpdate,
    MessageFeedbackUpdate,
    SendMessageRequest,
)
from app.modules.conversations.service import ConversationService
from app.shared.responses import ok

router = APIRouter(prefix="/conversations", tags=["Conversations"])


@router.get("")
async def list_conversations(
    project_id: uuid.UUID | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("assistant:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ConversationService(db)
    convs = await service.list_conversations(ctx, project_id=project_id)
    return ok([c.model_dump(mode="json") for c in convs], message="Conversations retrieved")


@router.post("", status_code=201)
async def create_conversation(
    payload: ConversationCreate,
    ctx: WorkspaceContext = Depends(require_permission("assistant:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ConversationService(db)
    conv = await service.create_conversation(ctx, payload)
    return ok(conv.model_dump(mode="json"), message="Conversation created")


@router.get("/{conversation_id}")
async def get_conversation(
    conversation_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("assistant:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ConversationService(db)
    conv = await service.get_conversation(ctx, conversation_id)
    return ok(conv.model_dump(mode="json"), message="Conversation retrieved")


@router.patch("/{conversation_id}")
async def update_conversation(
    conversation_id: uuid.UUID,
    payload: ConversationUpdate,
    ctx: WorkspaceContext = Depends(require_permission("assistant:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ConversationService(db)
    conv = await service.update_conversation(ctx, conversation_id, payload)
    return ok(conv.model_dump(mode="json"), message="Conversation updated")


@router.delete("/{conversation_id}")
async def delete_conversation(
    conversation_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("assistant:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ConversationService(db)
    await service.delete_conversation(ctx, conversation_id)
    return ok({"deleted": True, "id": str(conversation_id)}, message="Conversation deleted")


@router.get("/{conversation_id}/messages")
async def list_conversation_messages(
    conversation_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("assistant:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ConversationService(db)
    msgs = await service.list_messages(ctx, conversation_id)
    return ok([m.model_dump(mode="json") for m in msgs], message="Messages retrieved")


@router.post("/{conversation_id}/messages", dependencies=[Depends(enforce_ai_rate_limit)])
async def send_conversation_message(
    conversation_id: uuid.UUID,
    payload: SendMessageRequest,
    ctx: WorkspaceContext = Depends(require_permission("assistant:write")),
    db: AsyncSession = Depends(get_db_session),
) -> Any:
    service = ConversationService(db)
    if payload.stream:
        conv, messages, citations = await service.prepare_stream_message(
            ctx, conversation_id, payload
        )

        async def _sse() -> AsyncIterator[str]:
            async for chunk in service.stream_prepared_message(
                ctx, conv, payload, messages, citations
            ):
                yield f"data: {json.dumps({'delta': chunk})}\n\n"
            yield "data: [DONE]\n\n"

        return StreamingResponse(_sse(), media_type="text/event-stream")

    result = await service.send_message(ctx, conversation_id, payload)
    return ok(result, message="Message processed")


@router.patch("/{conversation_id}/messages/{message_id}/feedback")
async def set_message_feedback(
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    payload: MessageFeedbackUpdate,
    ctx: WorkspaceContext = Depends(require_permission("assistant:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = ConversationService(db)
    msg = await service.set_message_feedback(ctx, conversation_id, message_id, payload)
    return ok(msg.model_dump(mode="json"), message="Feedback updated")
