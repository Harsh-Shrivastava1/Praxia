# Backend Domain Modules (`app/modules/`)

Each directory represents a bounded modular-monolith domain containing its own API schemas, service layer, repository layer, and ORM models (added in Phase 2+):

- `authentication/`: Registration, login, token rotation, logout, and Google OAuth flows.
- `users/`: User profile and personal settings (`user_settings`).
- `organizations/`: Multi-tenant organizations, member roles, and invitations (Praxia Workspace).
- `projects/`: Project lifecycle, project memberships, and resource scoping.
- `conversations/`: AI Assistant conversations and message persistence.
- `documents/`: File metadata, folders, chunking triggers, and RAG Q&A (Praxia Docs).
- `analytics/`: Dataset upload management, statistics, visualizations, and NL analytics (Praxia Data).
- `research/`: Research workspaces, web source synthesis, and citations (Praxia Research).
- `agents/`: Agent configuration, versioning, LangGraph runs, and evaluations (Praxia Agents).
- `workflows/`: Visual workflow definitions, triggers, runs, and step logs (Praxia Flow).
- `reports/`: Cross-module dashboards, KPIs, and PDF/XLSX/CSV exports (Praxia Insights).
- `notifications/`: In-app notifications and real-time delivery hooks.
- `activity/`: Audit trails, activity history feeds, and `usage_records` metering.

> **Architectural Rule:** Modules communicate via explicit service interfaces—never import another module's internal repositories or SQLAlchemy queries directly.
