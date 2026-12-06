"""Version 1 API router aggregating all Praxia domain routers under /api/v1."""

from __future__ import annotations

from app.ai.router import router as ai_router
from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.search import router as search_router
from app.modules.activity.router import router as activity_router
from app.modules.agents.router import router as agents_router
from app.modules.analytics.router import router as analytics_router
from app.modules.authentication.router import router as auth_router
from app.modules.conversations.router import router as conversations_router
from app.modules.documents.router import router as documents_router
from app.modules.notifications.router import router as notifications_router
from app.modules.organizations.router import router as organizations_router
from app.modules.projects.router import router as projects_router
from app.modules.reports.router import router as reports_router
from app.modules.research.router import router as research_router
from app.modules.usage.router import router as usage_router
from app.modules.users.router import router as users_router
from app.modules.workflows.router import router as workflows_router
from fastapi import APIRouter

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(ai_router)
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(organizations_router)
api_router.include_router(projects_router)
api_router.include_router(documents_router)
api_router.include_router(analytics_router)
api_router.include_router(research_router)
api_router.include_router(agents_router)
api_router.include_router(workflows_router)
api_router.include_router(reports_router)
api_router.include_router(conversations_router)
api_router.include_router(notifications_router)
api_router.include_router(activity_router)
api_router.include_router(usage_router)
api_router.include_router(search_router)
