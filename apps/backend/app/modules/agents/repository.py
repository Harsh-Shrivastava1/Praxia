"""Repository for Praxia Agents entities."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.modules.agents.models import Agent, AgentRun, AgentVersion


class AgentRepository:
    """Data access layer for Agents, versions, runs, steps, and evaluations."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_agents(
        self, *, organization_id: uuid.UUID, project_id: uuid.UUID | None = None
    ) -> list[Agent]:
        filters = [Agent.organization_id == organization_id, Agent.deleted_at.is_(None)]
        if project_id is not None:
            filters.append(Agent.project_id == project_id)
        stmt = (
            select(Agent)
            .options(selectinload(Agent.versions).selectinload(AgentVersion.tools))
            .where(*filters)
            .order_by(Agent.created_at.desc())
        )
        return list((await self.db.execute(stmt)).scalars().all())

    async def get_agent(self, *, organization_id: uuid.UUID, agent_id: uuid.UUID) -> Agent | None:
        stmt = (
            select(Agent)
            .execution_options(populate_existing=True)
            .options(selectinload(Agent.versions).selectinload(AgentVersion.tools))
            .where(
                Agent.id == agent_id,
                Agent.organization_id == organization_id,
                Agent.deleted_at.is_(None),
            )
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def list_runs(
        self, *, organization_id: uuid.UUID, agent_id: uuid.UUID | None = None
    ) -> list[tuple[AgentRun, Agent]]:
        stmt = (
            select(AgentRun, Agent)
            .execution_options(populate_existing=True)
            .join(Agent, Agent.id == AgentRun.agent_id)
            .options(selectinload(AgentRun.steps), selectinload(AgentRun.evaluation))
            .where(AgentRun.organization_id == organization_id, Agent.deleted_at.is_(None))
        )
        if agent_id is not None:
            stmt = stmt.where(AgentRun.agent_id == agent_id)
        stmt = stmt.order_by(AgentRun.created_at.desc())
        return [(row[0], row[1]) for row in (await self.db.execute(stmt)).all()]

    async def get_run(
        self, *, organization_id: uuid.UUID, run_id: uuid.UUID
    ) -> tuple[AgentRun, Agent] | None:
        stmt = (
            select(AgentRun, Agent)
            .execution_options(populate_existing=True)
            .join(Agent, Agent.id == AgentRun.agent_id)
            .options(selectinload(AgentRun.steps), selectinload(AgentRun.evaluation))
            .where(
                AgentRun.id == run_id,
                AgentRun.organization_id == organization_id,
                Agent.deleted_at.is_(None),
            )
        )
        row = (await self.db.execute(stmt)).first()
        if row is None:
            return None
        return (row[0], row[1])
