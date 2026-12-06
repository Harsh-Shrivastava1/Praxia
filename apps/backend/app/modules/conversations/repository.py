"""Repository for Conversations, Messages, and MessageAttachments."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.conversations.models import Conversation, Message


class ConversationRepository:
    """Tenant- and owner-scoped queries for Assistant conversations."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_conversations(
        self,
        *,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
        project_id: uuid.UUID | None = None,
    ) -> list[Conversation]:
        filters = [
            Conversation.organization_id == organization_id,
            Conversation.user_id == user_id,
            Conversation.deleted_at.is_(None),
        ]
        if project_id is not None:
            filters.append(Conversation.project_id == project_id)
        stmt = (
            select(Conversation)
            .options(selectinload(Conversation.messages))
            .where(*filters)
            .order_by(Conversation.updated_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_owned_conversation(
        self,
        *,
        organization_id: uuid.UUID,
        user_id: uuid.UUID,
        conversation_id: uuid.UUID,
    ) -> Conversation | None:
        stmt = (
            select(Conversation)
            .execution_options(populate_existing=True)
            .options(selectinload(Conversation.messages))
            .where(
                Conversation.id == conversation_id,
                Conversation.organization_id == organization_id,
                Conversation.user_id == user_id,
                Conversation.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def get_message(
        self,
        *,
        organization_id: uuid.UUID,
        conversation_id: uuid.UUID,
        message_id: uuid.UUID,
    ) -> Message | None:
        stmt = select(Message).where(
            Message.id == message_id,
            Message.conversation_id == conversation_id,
            Message.organization_id == organization_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()
