export const queryKeys = {
  workspace: {
    all: ["workspaces"] as const,
    detail: (orgId: string) => ["workspaces", orgId] as const,
    members: (orgId: string) => ["workspaces", orgId, "members"] as const,
    invitations: (orgId: string) => ["workspaces", orgId, "invitations"] as const,
    usage: (orgId: string) => ["workspaces", orgId, "usage"] as const,
  },
  projects: {
    all: (orgId: string) => ["projects", orgId] as const,
    detail: (orgId: string, projectId: string) => ["projects", orgId, projectId] as const,
  },
  docs: {
    all: (orgId: string) => ["docs", orgId] as const,
    folders: (orgId: string) => ["docs", orgId, "folders"] as const,
    detail: (orgId: string, docId: string) => ["docs", orgId, docId] as const,
  },
  ai: {
    status: ["ai-status"] as const,
    providerStatus: ["ai-provider-status"] as const,
  },
  data: {
    all: (orgId: string) => ["datasets", orgId] as const,
    detail: (orgId: string, datasetId: string) => ["datasets", orgId, datasetId] as const,
    analyses: (orgId: string) => ["datasets", orgId, "analyses"] as const,
    preview: (orgId: string, datasetId: string, paramsKey = "default") =>
      ["datasets", orgId, datasetId, "preview", paramsKey] as const,
    statistics: (orgId: string, datasetId: string) =>
      ["datasets", orgId, datasetId, "statistics"] as const,
    charts: (orgId: string, datasetId: string, chartKey: string) =>
      ["datasets", orgId, datasetId, "charts", chartKey] as const,
  },
  research: {
    all: (orgId: string) => ["research", orgId] as const,
    detail: (orgId: string, researchId: string) => ["research", orgId, researchId] as const,
  },
  agents: {
    all: (orgId: string) => ["agents", orgId] as const,
    detail: (orgId: string, agentId: string) => ["agents", orgId, agentId] as const,
    runs: (orgId: string) => ["agents", orgId, "runs"] as const,
  },
  flow: {
    all: (orgId: string) => ["workflows", orgId] as const,
    detail: (orgId: string, workflowId: string) => ["workflows", orgId, workflowId] as const,
    runs: (orgId: string) => ["workflows", orgId, "runs"] as const,
    templates: (orgId: string) => ["workflows", orgId, "templates"] as const,
  },
  insights: {
    dashboards: (orgId: string) => ["insights", orgId, "dashboards"] as const,
    reports: (orgId: string) => ["insights", orgId, "reports"] as const,
    workspaceMetrics: (orgId: string) => ["insights", orgId, "workspace-metrics"] as const,
  },
  assistant: {
    conversations: (orgId: string) => ["assistant", orgId, "conversations"] as const,
  },
  activity: {
    all: (orgId: string) => ["activity", orgId] as const,
  },
  notifications: {
    all: (orgId: string) => ["notifications", orgId] as const,
  },
  search: {
    global: (orgId: string, q: string) => ["global-search", orgId, q] as const,
  },
} as const;
