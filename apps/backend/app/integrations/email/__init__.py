"""Email delivery integration boundary (reports unconfigured state honestly)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass

from app.core.config.settings import get_settings


@dataclass(frozen=True, slots=True)
class EmailDispatchResult:
    sent: bool
    provider: str
    status: str
    detail: str


class BaseEmailProvider(ABC):
    @abstractmethod
    async def send_email(
        self, *, to_email: str, subject: str, body_text: str
    ) -> EmailDispatchResult:
        """Attempt transactional email delivery."""


class UnconfiguredEmailProvider(BaseEmailProvider):
    """Explicit placeholder refusing to fabricate email delivery when no provider is configured."""

    async def send_email(
        self, *, to_email: str, subject: str, body_text: str
    ) -> EmailDispatchResult:
        return EmailDispatchResult(
            sent=False,
            provider="unconfigured",
            status="not_configured",
            detail=(
                f"Email delivery is disabled because EMAIL_PROVIDER / EMAIL_API_KEY "
                f"are not configured (target: {to_email})."
            ),
        )


def get_email_provider() -> BaseEmailProvider:
    settings = get_settings()
    if not settings.is_email_configured:
        return UnconfiguredEmailProvider()
    # Real SMTP/Resend/Postmark provider adapters plug in cleanly here.
    return UnconfiguredEmailProvider()
