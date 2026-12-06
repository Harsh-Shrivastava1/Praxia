"""Model capability metadata and logical configuration resolver."""

from __future__ import annotations

from dataclasses import dataclass

from app.core.config.settings import get_settings


@dataclass(frozen=True, slots=True)
class ModelCapabilities:
    provider: str
    supports_chat: bool = True
    supports_streaming: bool = True
    supports_json_mode: bool = True
    supports_embeddings: bool = False


PROVIDER_CAPABILITIES: dict[str, ModelCapabilities] = {
    "groq": ModelCapabilities(
        provider="groq",
        supports_chat=True,
        supports_streaming=True,
        supports_json_mode=True,
        supports_embeddings=False,
    ),
}


def resolve_model_configuration(
    *, provider: str | None = None, model: str | None = None
) -> tuple[str, str]:
    """Resolve effective provider and model identifier cleanly from request or settings."""
    settings = get_settings()
    chosen_provider = (provider or settings.ai_default_provider or "groq").strip().lower()
    chosen_model = (model or "").strip()
    if not chosen_model and chosen_provider == "groq":
        chosen_model = settings.groq_default_model.strip()
    return chosen_provider, chosen_model
