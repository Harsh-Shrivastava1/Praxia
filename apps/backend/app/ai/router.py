"""AI gateway status, provider connectivity check, and test-generation endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends, Query
from pydantic import BaseModel, Field

from app.ai.service import AIService
from app.core.middleware.rate_limit import enforce_ai_rate_limit
from app.core.security.dependencies import get_current_user
from app.modules.users.models import User
from app.shared.responses import ok

router = APIRouter(prefix="/ai", tags=["AI Infrastructure"])


class AITestRequest(BaseModel):
    prompt: str = Field(
        default="Reply with exactly: Praxia Groq integration verified.",
        min_length=1,
        max_length=1000,
    )
    model: str | None = Field(default=None, max_length=120)


@router.get("/status")
async def get_ai_provider_status(probe: bool = Query(default=False)) -> dict[str, Any]:
    """Report Groq, registered provider, and embedding readiness without exposing credentials."""
    status = await AIService().get_status(probe=probe)
    return ok(status, message="AI provider status retrieved")


@router.get("/provider-status")
async def get_live_provider_status(probe: bool = Query(default=True)) -> dict[str, Any]:
    """Report configured provider, API key presence, model, and live connectivity status."""
    full_status = await AIService().get_status(probe=probe)
    raw_provider = full_status.get("provider_status")
    provider_info: dict[str, Any] = dict(raw_provider) if isinstance(raw_provider, dict) else {}
    return ok(
        {
            "ai_enabled": full_status["ai_enabled"],
            "configured_provider": full_status["default_provider"],
            "api_key_configured": provider_info.get("configured", False),
            "configured_model": provider_info.get("default_model"),
            "connectivity_status": provider_info.get("connectivity_status", "unknown"),
            "last_successful_check": provider_info.get("last_successful_check"),
            "last_error_category": provider_info.get("last_error_category"),
            "ready": provider_info.get("ready", False),
            "reason": provider_info.get("reason"),
            "embeddings": full_status["embeddings"],
        },
        message="AI provider connectivity status retrieved",
    )


@router.post("/test", dependencies=[Depends(enforce_ai_rate_limit)])
async def test_ai_generation(
    payload: AITestRequest | None = Body(default=None),
    _current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Execute a real test request against the configured AI provider for authenticated users."""
    req = payload or AITestRequest()
    service = AIService()
    resp = await service.test_provider(prompt=req.prompt, model=req.model)
    status = await service.get_status(probe=False)
    raw_provider = status.get("provider_status")
    provider_info: dict[str, Any] = dict(raw_provider) if isinstance(raw_provider, dict) else {}
    return ok(
        {
            "provider": resp.provider,
            "model": resp.model,
            "content": resp.content,
            "duration_ms": resp.duration_ms,
            "finish_reason": resp.finish_reason,
            "usage": {
                "input_tokens": resp.usage.input_tokens,
                "output_tokens": resp.usage.output_tokens,
                "total_tokens": resp.usage.total_tokens,
            },
            "connectivity_status": provider_info.get("connectivity_status"),
            "last_successful_check": provider_info.get("last_successful_check"),
        },
        message="AI provider test generation succeeded",
    )
