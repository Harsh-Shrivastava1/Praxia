"""Runtime event-loop helpers ensuring Windows compatibility for async psycopg3."""

from __future__ import annotations

import asyncio
import sys


def selector_loop_factory() -> asyncio.AbstractEventLoop:
    """Return SelectorEventLoop on Windows so async psycopg3 works under uvicorn."""
    if sys.platform == "win32":
        return asyncio.SelectorEventLoop()
    return asyncio.new_event_loop()
