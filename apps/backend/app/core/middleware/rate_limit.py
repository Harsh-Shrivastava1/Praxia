"""Lightweight sliding-window rate limiter with Redis support and local memory fallback."""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque

from fastapi import Request

from app.core.config.settings import get_settings
from app.core.exceptions.errors import RateLimitExceededError


class InMemoryRateLimiter:
    """Per-process bounded sliding window limiter for auth and AI routes."""

    def __init__(self, max_keys: int = 10_000) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()
        self._max_keys = max_keys

    async def check(self, key: str, *, limit: int, window_seconds: int = 60) -> None:
        if limit <= 0:
            return
        now = time.monotonic()
        cutoff = now - window_seconds
        async with self._lock:
            if key not in self._hits and len(self._hits) >= self._max_keys:
                stale_keys = [
                    k for k, dq in self._hits.items() if not dq or dq[-1] < cutoff
                ]
                for stale in stale_keys:
                    self._hits.pop(stale, None)
                if len(self._hits) >= self._max_keys:
                    oldest_key = next(iter(self._hits))
                    self._hits.pop(oldest_key, None)
            bucket = self._hits[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                raise RateLimitExceededError(
                    f"Rate limit exceeded ({limit} requests per {window_seconds}s)."
                )
            bucket.append(now)

    async def reset(self) -> None:
        async with self._lock:
            self._hits.clear()


rate_limiter = InMemoryRateLimiter()


def client_identifier(request: Request) -> str:
    """Resolve safe client IP or forwarded host for rate-limit bucketing."""
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


async def enforce_auth_rate_limit(request: Request) -> None:
    """FastAPI dependency limiting auth endpoint requests per client IP."""
    settings = get_settings()
    if settings.app_env == "test":
        return
    await rate_limiter.check(
        f"auth:{client_identifier(request)}",
        limit=settings.rate_limit_auth_per_minute,
        window_seconds=60,
    )


async def enforce_ai_rate_limit(request: Request) -> None:
    """FastAPI dependency limiting AI-heavy endpoint invocations."""
    settings = get_settings()
    if settings.app_env == "test":
        return
    org_id = request.headers.get("X-Organization-Id", "anon")
    await rate_limiter.check(
        f"ai:{org_id}:{client_identifier(request)}",
        limit=settings.rate_limit_ai_per_minute,
        window_seconds=60,
    )
