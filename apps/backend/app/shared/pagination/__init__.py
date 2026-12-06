"""Safe bounded pagination parameters and envelope builders."""

from __future__ import annotations

import math

from pydantic import BaseModel, Field

MAX_PAGE_SIZE = 100
DEFAULT_PAGE_SIZE = 25


class PaginationParams(BaseModel):
    page: int = Field(default=1, ge=1, le=10000)
    page_size: int = Field(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE)

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size


class PaginatedData[T](BaseModel):
    items: list[T]
    page: int
    page_size: int
    total: int
    total_pages: int


def build_paginated_data[T](
    items: list[T],
    *,
    page: int,
    page_size: int,
    total: int,
) -> dict[str, object]:
    """Construct standardized paginated list payload."""
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    return {
        "items": items,
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": total_pages,
    }
