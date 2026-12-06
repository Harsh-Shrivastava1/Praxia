"""RBAC permission matrix across Praxia organization roles."""

from __future__ import annotations

from app.shared.enums import OrganizationRole

ALL_PERMISSIONS: frozenset[str] = frozenset(
    {
        # Organizations
        "org:read",
        "org:manage_settings",
        "org:delete",
        "org:read_members",
        "org:invite_members",
        "org:manage_members",
        # Projects
        "projects:read",
        "projects:create",
        "projects:update",
        "projects:delete",
        "projects:manage_members",
        # Assistant / Conversations
        "assistant:read",
        "assistant:write",
        "assistant:delete",
        # Praxia Docs
        "documents:read",
        "documents:write",
        "documents:delete",
        # Praxia Data
        "datasets:read",
        "datasets:write",
        "datasets:delete",
        # Praxia Research
        "research:read",
        "research:write",
        "research:delete",
        # Praxia Agents
        "agents:read",
        "agents:write",
        "agents:delete",
        "agents:execute",
        # Praxia Flow
        "workflows:read",
        "workflows:write",
        "workflows:delete",
        "workflows:execute",
        # Praxia Insights
        "reports:read",
        "reports:write",
        "reports:delete",
        # Telemetry & Governance
        "activity:read",
        "usage:read",
    }
)

ROLE_PERMISSIONS: dict[OrganizationRole, frozenset[str]] = {
    OrganizationRole.OWNER: ALL_PERMISSIONS,
    OrganizationRole.ADMIN: ALL_PERMISSIONS - frozenset({"org:delete"}),
    OrganizationRole.MEMBER: frozenset(
        {
            "org:read",
            "org:read_members",
            "projects:read",
            "projects:create",
            "projects:update",
            "projects:manage_members",
            "assistant:read",
            "assistant:write",
            "assistant:delete",
            "documents:read",
            "documents:write",
            "documents:delete",
            "datasets:read",
            "datasets:write",
            "datasets:delete",
            "research:read",
            "research:write",
            "research:delete",
            "agents:read",
            "agents:write",
            "agents:execute",
            "workflows:read",
            "workflows:write",
            "workflows:execute",
            "reports:read",
            "reports:write",
            "activity:read",
            "usage:read",
        }
    ),
    OrganizationRole.VIEWER: frozenset(
        {
            "org:read",
            "org:read_members",
            "projects:read",
            "assistant:read",
            "documents:read",
            "datasets:read",
            "research:read",
            "agents:read",
            "workflows:read",
            "reports:read",
            "activity:read",
            "usage:read",
        }
    ),
}


def has_permission(role: str | OrganizationRole, permission: str) -> bool:
    """Return True if the given role grants the requested permission."""
    try:
        enum_role = OrganizationRole(role)
    except ValueError:
        return False
    return permission in ROLE_PERMISSIONS[enum_role]
