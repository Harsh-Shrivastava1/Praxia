"""Canonical enums shared across Praxia modules."""

from __future__ import annotations

from enum import StrEnum


class OrganizationRole(StrEnum):
    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"
    VIEWER = "viewer"


class MemberStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class InvitationStatus(StrEnum):
    PENDING = "pending"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    REVOKED = "revoked"
    EXPIRED = "expired"


class ProjectStatus(StrEnum):
    ACTIVE = "active"
    IN_REVIEW = "in_review"
    ARCHIVED = "archived"


class ProjectVisibility(StrEnum):
    WORKSPACE = "workspace"
    RESTRICTED = "restricted"


class PraxiaModule(StrEnum):
    OVERVIEW = "overview"
    PROJECTS = "projects"
    ASSISTANT = "assistant"
    DOCS = "docs"
    DATA = "data"
    RESEARCH = "research"
    AGENTS = "agents"
    FLOW = "flow"
    INSIGHTS = "insights"
    WORKSPACE = "workspace"
    SETTINGS = "settings"


class DocumentStatus(StrEnum):
    UPLOADED = "uploaded"
    QUEUED = "queued"
    PROCESSING = "processing"
    READY = "ready"
    FAILED = "failed"
    ARCHIVED = "archived"


class DatasetStatus(StrEnum):
    QUEUED = "queued"
    PROFILING = "profiling"
    READY = "ready"
    FAILED = "failed"


class ResearchStatus(StrEnum):
    PLANNING = "planning"
    ACTIVE = "active"
    COMPLETED = "completed"
    ARCHIVED = "archived"


class VerificationStatus(StrEnum):
    VERIFIED = "verified"
    PARTIALLY_VERIFIED = "partially_verified"
    UNVERIFIED = "unverified"
    CONFLICTING = "conflicting"


class AgentStatus(StrEnum):
    ACTIVE = "active"
    PAUSED = "paused"
    DRAFT = "draft"


class ExecutionStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    WAITING_APPROVAL = "waiting_approval"
    COMPLETED = "completed"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    CANCELLED = "cancelled"


class WorkflowTriggerType(StrEnum):
    MANUAL = "manual"
    SCHEDULE = "schedule"
    WEBHOOK = "webhook"
    DOCUMENT_UPLOADED = "document_uploaded"
    DATASET_CREATED = "dataset_created"
