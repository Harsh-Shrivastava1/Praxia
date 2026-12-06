"""SQLAlchemy ORM models for users and per-user preferences."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database.base import (
    GUID,
    Base,
    JSONBType,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    utc_now,
)


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Authenticated Praxia user account."""

    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(320), unique=True, index=True, nullable=False)
    password_hash: Mapped[str | None] = mapped_column(Text, nullable=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    job_title: Mapped[str] = mapped_column(String(120), nullable=False, default="Workspace Member")
    auth_provider: Mapped[str] = mapped_column(String(30), nullable=False, default="local")
    oauth_subject_id: Mapped[str | None] = mapped_column(String(255), nullable=True, unique=True)
    is_email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    settings: Mapped[UserSettings | None] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )


class UserSettings(UUIDPrimaryKeyMixin, Base):
    """Personal preferences, timezone, notification toggles, and default workspace."""

    __tablename__ = "user_settings"

    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    default_organization_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(),
        ForeignKey(
            "organizations.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_user_settings_default_org",
        ),
        nullable=True,
    )
    theme: Mapped[str] = mapped_column(String(20), nullable=False, default="light")
    timezone: Mapped[str] = mapped_column(String(60), nullable=False, default="UTC")
    default_ai_provider: Mapped[str] = mapped_column(String(40), nullable=False, default="groq")
    default_ai_model: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    notification_prefs_json: Mapped[dict[str, Any]] = mapped_column(
        JSONBType(), nullable=False, default=dict
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
    )

    user: Mapped[User] = relationship(back_populates="settings")
