"""Typed application settings loaded strictly from environment variables."""

from __future__ import annotations

import json
import secrets
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_EPHEMERAL_DEV_SECRET: str | None = None


def _get_or_create_ephemeral_dev_secret() -> str:
    global _EPHEMERAL_DEV_SECRET
    if _EPHEMERAL_DEV_SECRET is None:
        _EPHEMERAL_DEV_SECRET = secrets.token_urlsafe(64)
    return _EPHEMERAL_DEV_SECRET


_BACKEND_ENV_FILE = str(Path(__file__).resolve().parents[3] / ".env")


class Settings(BaseSettings):
    """Central configuration for Praxia modular monolith API and workers."""

    model_config = SettingsConfigDict(
        env_file=(_BACKEND_ENV_FILE, ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    app_name: str = "Praxia"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    # Origins & CORS
    frontend_origin: str = "http://localhost:5173"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    csrf_trusted_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Database (Supabase PostgreSQL target; isolated local DB for dev/tests)
    database_url: str = ""
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_pool_timeout: int = 30
    db_pool_recycle: int = 1800
    db_echo: bool = False
    enable_rls_context: bool = True

    # Auth & Security
    secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 30
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_domain: str | None = None
    refresh_cookie_name: str = "praxia_refresh_token"
    csrf_cookie_name: str = "praxia_csrf_token"

    # Supabase & Private Storage
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = ""
    storage_backend: Literal["supabase", "local"] = "local"
    local_storage_dir: str = "./storage"
    max_upload_size_mb: int = 25

    # Groq AI Infrastructure
    ai_enabled: bool = True
    ai_default_provider: str = "groq"
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_default_model: str = ""
    ai_request_timeout: int = 60
    ai_max_retries: int = 2
    ai_max_input_tokens: int | None = None
    ai_max_output_tokens: int | None = None

    # Embeddings (Separate from Groq chat completions)
    embedding_provider: str = ""
    embedding_model: str = ""
    embedding_api_key: str = ""
    embedding_dimensions: int = 1536

    # Background Processing & Caching
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"
    celery_eager_fallback: bool = False

    # Email Provider Interface
    email_provider: str = ""
    email_api_key: str = ""
    email_from: str = ""

    # Rate Limiting & Observability
    rate_limit_auth_per_minute: int = 30
    rate_limit_ai_per_minute: int = 30
    sentry_dsn: str = ""
    otel_exporter_otlp_endpoint: str = ""
    otel_service_name: str = "praxia-api"

    @field_validator("ai_max_input_tokens", "ai_max_output_tokens", mode="before")
    @classmethod
    def _empty_str_to_none(cls, value: object) -> object:
        if value == "" or value is None:
            return None
        return value

    @field_validator("cookie_domain", mode="before")
    @classmethod
    def _empty_domain_to_none(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @staticmethod
    def _parse_origins(raw: str) -> list[str]:
        stripped = raw.strip()
        if not stripped:
            return []
        if stripped.startswith("["):
            try:
                parsed = json.loads(stripped)
                if isinstance(parsed, list):
                    return [
                        str(item).strip()
                        for item in parsed
                        if str(item).strip() and str(item).strip() != "*"
                    ]
            except json.JSONDecodeError:
                pass
        return [
            item.strip() for item in stripped.split(",") if item.strip() and item.strip() != "*"
        ]

    @property
    def cors_origin_list(self) -> list[str]:
        origins = self._parse_origins(self.cors_origins)
        if self.frontend_origin and self.frontend_origin not in origins:
            origins.append(self.frontend_origin)
        return origins

    @property
    def csrf_origin_list(self) -> list[str]:
        origins = self._parse_origins(self.csrf_trusted_origins)
        for origin in self.cors_origin_list:
            if origin not in origins:
                origins.append(origin)
        return origins

    @property
    def normalized_database_url(self) -> str:
        raw = self.database_url.strip()
        if not raw:
            return ""
        if raw.startswith("postgresql://"):
            return "postgresql+psycopg://" + raw.removeprefix("postgresql://")
        if raw.startswith("postgres://"):
            return "postgresql+psycopg://" + raw.removeprefix("postgres://")
        return raw

    @property
    def is_postgres(self) -> bool:
        return self.normalized_database_url.startswith("postgresql")

    @property
    def is_database_configured(self) -> bool:
        return bool(self.normalized_database_url)

    @property
    def signing_secret(self) -> str:
        key = self.secret_key.strip()
        if key:
            return key
        if self.app_env == "production":
            raise RuntimeError("SECRET_KEY must be configured in production")
        return _get_or_create_ephemeral_dev_secret()

    @property
    def is_ephemeral_secret_active(self) -> bool:
        return not bool(self.secret_key.strip())

    @property
    def is_groq_key_present(self) -> bool:
        return bool(self.ai_enabled and self.groq_api_key.strip())

    @property
    def is_groq_configured(self) -> bool:
        return bool(self.is_groq_key_present and self.groq_default_model.strip())

    @property
    def is_embedding_configured(self) -> bool:
        return bool(self.embedding_provider.strip() and self.embedding_model.strip())

    @property
    def is_supabase_storage_configured(self) -> bool:
        return bool(
            self.supabase_url.strip()
            and self.supabase_service_role_key.strip()
            and self.supabase_storage_bucket.strip()
        )

    @property
    def resolved_local_storage_path(self) -> Path:
        base = Path(self.local_storage_dir)
        if not base.is_absolute():
            backend_root = Path(__file__).resolve().parents[3]
            return (backend_root / base).resolve()
        return base.resolve()

    @property
    def is_email_configured(self) -> bool:
        return bool(
            self.email_provider.strip() and self.email_api_key.strip() and self.email_from.strip()
        )

    @property
    def max_upload_size_bytes(self) -> int:
        return max(1, self.max_upload_size_mb) * 1024 * 1024

    def validate_startup(self) -> None:
        """Fail fast on invalid critical configuration in production."""
        if self.app_env == "production":
            if not self.secret_key.strip() or len(self.secret_key.strip()) < 32:
                raise RuntimeError(
                    "Production startup blocked: SECRET_KEY must be >= 32 characters."
                )
            if not self.is_database_configured:
                raise RuntimeError("Production startup blocked: DATABASE_URL is required.")
            if not self.cookie_secure:
                raise RuntimeError("Production startup blocked: COOKIE_SECURE must be true.")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
