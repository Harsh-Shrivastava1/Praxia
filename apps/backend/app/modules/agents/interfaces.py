"""Cross-module interfaces exposed by Praxia Agents for Workflows and Assistant."""

from __future__ import annotations

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security.dependencies import WorkspaceContext
from app.modules.agents.schemas import AgentExecuteRequest, AgentRunOut


class AgentsInterface:
    """Allows Praxia Flow and Assistant to trigger authorized agent runs cleanly."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def execute_for_workflow(
        self,
        ctx: WorkspaceContext,
        *,
        agent_id: uuid.UUID,
        task: str,
        workflow_run_id: uuid.UUID,
        approved: bool = True,
    ) -> AgentRunOut:
        from app.modules.agents.service import AgentService

        service = AgentService(self.db)
        return await service.execute_agent(
            ctx,
            agent_id,
            AgentExecuteRequest(task=task, approved=approved),
            workflow_run_id=workflow_run_id,
        )
