"""Central ORM model imports so Alembic autogenerate discovers every entity."""

from app.core.database.base import Base
from app.modules.activity.models import ActivityLog, AuditLog
from app.modules.agents.models import (
    Agent,
    AgentEvaluation,
    AgentRun,
    AgentRunStep,
    AgentTool,
    AgentVersion,
)
from app.modules.analytics.models import (
    Dataset,
    DatasetAnalysis,
    DatasetAnalysisResult,
    DatasetColumn,
    DatasetQAMessage,
    DatasetQAThread,
)
from app.modules.authentication.models import PasswordResetToken, UserSession
from app.modules.conversations.models import Conversation, Message, MessageAttachment
from app.modules.documents.models import (
    Document,
    DocumentChunk,
    DocumentEmbedding,
    DocumentFolder,
    DocumentVersion,
)
from app.modules.notifications.models import Notification
from app.modules.organizations.models import (
    Organization,
    OrganizationInvitation,
    OrganizationMember,
)
from app.modules.projects.models import Project, ProjectMember
from app.modules.reports.models import (
    Dashboard,
    DashboardWidget,
    Report,
    ReportExport,
    ReportSection,
)
from app.modules.research.models import (
    ResearchFinding,
    ResearchNote,
    ResearchProject,
    ResearchQuestion,
    ResearchSource,
)
from app.modules.usage.models import UsageRecord
from app.modules.users.models import User, UserSettings
from app.modules.workflows.models import (
    Workflow,
    WorkflowEdge,
    WorkflowExecutionLog,
    WorkflowNode,
    WorkflowRun,
)

__all__ = [
    "ActivityLog",
    "Agent",
    "AgentEvaluation",
    "AgentRun",
    "AgentRunStep",
    "AgentTool",
    "AgentVersion",
    "AuditLog",
    "Base",
    "Conversation",
    "Dashboard",
    "DashboardWidget",
    "Dataset",
    "DatasetAnalysis",
    "DatasetAnalysisResult",
    "DatasetColumn",
    "DatasetQAMessage",
    "DatasetQAThread",
    "Document",
    "DocumentChunk",
    "DocumentEmbedding",
    "DocumentFolder",
    "DocumentVersion",
    "Message",
    "MessageAttachment",
    "Notification",
    "Organization",
    "OrganizationInvitation",
    "OrganizationMember",
    "PasswordResetToken",
    "Project",
    "ProjectMember",
    "Report",
    "ReportExport",
    "ReportSection",
    "ResearchFinding",
    "ResearchNote",
    "ResearchProject",
    "ResearchQuestion",
    "ResearchSource",
    "UsageRecord",
    "User",
    "UserSession",
    "UserSettings",
    "Workflow",
    "WorkflowEdge",
    "WorkflowExecutionLog",
    "WorkflowNode",
    "WorkflowRun",
]
