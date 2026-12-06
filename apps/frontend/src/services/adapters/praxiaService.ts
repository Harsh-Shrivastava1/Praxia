import {
  agentService,
  aiStatusService,
  activityService,
  analyticsService,
  authService,
  conversationService,
  documentService,
  notificationService,
  organizationService,
  projectService,
  reportService,
  researchService,
  searchService,
  userService,
  workflowService,
} from "@/services/api";
import type { UserPreferencesPatch } from "@/services/api/userService";
import { useAppStore } from "@/stores/useAppStore";
import type {
  Agent,
  PraxiaModuleId,
  Project,
  Report,
  Research,
  User,
  Workflow,
  WorkflowTriggerType,
  WorkspaceRole,
} from "@/types/entities";

/**
 * Primary service adapter routing frontend operations directly to FastAPI
 * endpoints backed by Supabase PostgreSQL.
 */
export const praxiaService = {
  auth: authService,

  ai: {
    getStatus: (probe = false) => aiStatusService.getStatus(probe),
    getProviderStatus: (probe = true) => aiStatusService.getProviderStatus(probe),
    testGeneration: (prompt?: string, model?: string) =>
      aiStatusService.testGeneration(prompt, model),
  },

  user: {
    getProfile: () => userService.getProfile(),
    updateProfile: (patch: Partial<Pick<User, "fullName" | "email" | "jobTitle" | "timezone">>) =>
      userService.updateProfile(patch),
    getPreferences: () => userService.getPreferences(),
    updatePreferences: (patch: UserPreferencesPatch) => userService.updatePreferences(patch),
  },

  workspace: {
    list: () => organizationService.list(),
    create: (input: { name: string; description: string }) => organizationService.create(input),
    update: (orgId: string, patch: { name?: string; description?: string }) =>
      organizationService.update(orgId, patch),
    listMembers: (orgId: string) => organizationService.listMembers(orgId),
    updateMemberRole: (orgId: string, memberId: string, role: Exclude<WorkspaceRole, "owner">) =>
      organizationService.updateMemberRole(orgId, memberId, role),
    removeMember: (orgId: string, memberId: string) =>
      organizationService.removeMember(orgId, memberId),
    listInvitations: (orgId: string) => organizationService.listInvitations(orgId),
    inviteMember: (
      orgId: string,
      input: { email: string; role: Exclude<WorkspaceRole, "owner">; message?: string },
    ) => organizationService.inviteMember(orgId, input),
    revokeInvitation: (orgId: string, invitationId: string) =>
      organizationService.revokeInvitation(orgId, invitationId),
    acceptInvitation: (token: string) => organizationService.acceptInvitation(token),
    getUsage: (orgId: string) => organizationService.getUsage(orgId),
  },

  projects: {
    list: (orgId: string) => projectService.list(orgId),
    get: (orgId: string, projectId: string) => projectService.get(orgId, projectId),
    create: (
      orgId: string,
      input: Pick<Project, "name" | "description" | "color" | "visibility" | "memberIds">,
    ) => projectService.create(orgId, input),
    update: (
      orgId: string,
      projectId: string,
      patch: Partial<Pick<Project, "name" | "description" | "status" | "visibility" | "color" | "memberIds">>,
    ) => projectService.update(orgId, projectId, patch),
    remove: (orgId: string, projectId: string) => projectService.remove(orgId, projectId),
  },

  docs: {
    listFolders: (orgId: string) => documentService.listFolders(orgId),
    createFolder: (orgId: string, input: { name: string; projectId: string; parentId: string | null }) =>
      documentService.createFolder(orgId, input),
    renameFolder: (orgId: string, folderId: string, name: string) =>
      documentService.renameFolder(orgId, folderId, name),
    deleteFolder: (orgId: string, folderId: string) =>
      documentService.deleteFolder(orgId, folderId),
    list: (orgId: string) => documentService.list(orgId),
    get: (orgId: string, docId: string) => documentService.get(orgId, docId),
    uploadFile: (
      orgId: string,
      input: { file: File; projectId: string; folderId: string | null; category?: string },
    ) => documentService.uploadFile(orgId, input),
    downloadFile: (orgId: string, docId: string) => documentService.downloadFile(orgId, docId),
    summarize: (orgId: string, docId: string) => documentService.summarize(orgId, docId),
    extract: (orgId: string, docId: string, fields?: string[]) =>
      documentService.extract(orgId, docId, fields),
    move: (orgId: string, docId: string, folderId: string | null) =>
      documentService.move(orgId, docId, folderId),
    remove: (orgId: string, docId: string) => documentService.remove(orgId, docId),
    ask: (orgId: string, docId: string, question: string, conversationId?: string) =>
      documentService.ask(orgId, docId, question, conversationId),
    compare: (orgId: string, leftId: string, rightId: string) =>
      documentService.compare(orgId, leftId, rightId),
    searchKnowledge: (orgId: string, query: string) =>
      documentService.searchKnowledge(orgId, query),
    getStructuredPreview: (
      orgId: string,
      docId: string,
      opts?: Parameters<typeof documentService.getStructuredPreview>[2],
    ) => documentService.getStructuredPreview(orgId, docId, opts),
    fetchRawBlobUrl: (orgId: string, docId: string) =>
      documentService.fetchRawBlobUrl(orgId, docId),
  },

  data: {
    list: (orgId: string) => analyticsService.list(orgId),
    get: (orgId: string, datasetId: string) => analyticsService.get(orgId, datasetId),
    uploadFile: (
      orgId: string,
      input: { file: File; projectId: string; name?: string; description?: string },
    ) => analyticsService.uploadFile(orgId, input),
    importFromDocument: (orgId: string, documentId: string, name?: string) =>
      analyticsService.importFromDocument(orgId, documentId, name),
    remove: (orgId: string, datasetId: string) => analyticsService.remove(orgId, datasetId),
    retry: (orgId: string, datasetId: string) => analyticsService.retry(orgId, datasetId),
    selectSheet: (orgId: string, datasetId: string, sheetName: string) =>
      analyticsService.selectSheet(orgId, datasetId, sheetName),
    updateColumn: (
      orgId: string,
      datasetId: string,
      columnName: string,
      patch: Parameters<typeof analyticsService.updateColumn>[3],
    ) => analyticsService.updateColumn(orgId, datasetId, columnName, patch),
    cleanDataset: (
      orgId: string,
      datasetId: string,
      input: Parameters<typeof analyticsService.cleanDataset>[2],
    ) => analyticsService.cleanDataset(orgId, datasetId, input),
    compareOrMerge: (
      orgId: string,
      input: Parameters<typeof analyticsService.compareOrMerge>[1],
    ) => analyticsService.compareOrMerge(orgId, input),
    download: (orgId: string, datasetId: string, filename: string, asCsv = false) =>
      analyticsService.download(orgId, datasetId, filename, asCsv),
    getPreview: (
      orgId: string,
      datasetId: string,
      params?: Parameters<typeof analyticsService.getPreview>[2],
    ) => analyticsService.getPreview(orgId, datasetId, params),
    getStatistics: (orgId: string, datasetId: string) =>
      analyticsService.getStatistics(orgId, datasetId),
    getCharts: (
      orgId: string,
      datasetId: string,
      params: Parameters<typeof analyticsService.getCharts>[2],
    ) => analyticsService.getCharts(orgId, datasetId, params),
    exportChart: (
      orgId: string,
      datasetId: string,
      params: Parameters<typeof analyticsService.exportChart>[2],
    ) => analyticsService.exportChart(orgId, datasetId, params),
    listThreads: (orgId: string, datasetId: string) =>
      analyticsService.listThreads(orgId, datasetId),
    createThread: (
      orgId: string,
      datasetId: string,
      input: Parameters<typeof analyticsService.createThread>[2],
    ) => analyticsService.createThread(orgId, datasetId, input),
    runAnalysis: (
      orgId: string,
      datasetId: string,
      input: Parameters<typeof analyticsService.runAnalysis>[2],
    ) => analyticsService.runAnalysis(orgId, datasetId, input),
    listAnalyses: (orgId: string) => analyticsService.listAnalyses(orgId),
    updateAnalysis: (
      orgId: string,
      analysisId: string,
      patch: Parameters<typeof analyticsService.updateAnalysis>[2],
    ) => analyticsService.updateAnalysis(orgId, analysisId, patch),
    ask: (
      orgId: string,
      datasetId: string,
      prompt: string,
      opts?: Parameters<typeof analyticsService.ask>[3],
    ) => analyticsService.ask(orgId, datasetId, prompt, opts),
  },

  research: {
    list: (orgId: string) => researchService.list(orgId),
    get: (orgId: string, researchId: string) => researchService.get(orgId, researchId),
    create: (
      orgId: string,
      input: {
        projectId: string | null;
        title: string;
        question: string;
        description: string;
        objective: string;
        scope: string;
      },
    ) => researchService.create(orgId, input),
    update: (orgId: string, researchId: string, patch: Partial<Research>) =>
      researchService.update(orgId, researchId, patch),
    addSource: (
      orgId: string,
      researchId: string,
      input: {
        title: string;
        url?: string;
        documentId?: string;
        verificationStatus?: "verified" | "partially_verified" | "unverified" | "conflicting";
        excerpt?: string;
      },
    ) => researchService.addSource(orgId, researchId, input),
    addFinding: (
      orgId: string,
      researchId: string,
      input: {
        title: string;
        evidence: string;
        sourceIds?: string[];
        verificationStatus?: "verified" | "partially_verified" | "unverified" | "conflicting";
      },
    ) => researchService.addFinding(orgId, researchId, input),
    addPlanSubquestion: (
      orgId: string,
      researchId: string,
      subquestion: string,
      useAi = false,
    ) => researchService.addPlanSubquestion(orgId, researchId, subquestion, useAi),
    generateAiPlan: (orgId: string, researchId: string) =>
      researchService.generateAiPlan(orgId, researchId),
    updateSource: (
      orgId: string,
      researchId: string,
      sourceId: string,
      patch: Parameters<typeof researchService.updateSource>[3],
    ) => researchService.updateSource(orgId, researchId, sourceId, patch),
    deleteSource: (orgId: string, researchId: string, sourceId: string) =>
      researchService.deleteSource(orgId, researchId, sourceId),
    updateFinding: (
      orgId: string,
      researchId: string,
      findingId: string,
      patch: Parameters<typeof researchService.updateFinding>[3],
    ) => researchService.updateFinding(orgId, researchId, findingId, patch),
    addNote: (
      orgId: string,
      researchId: string,
      input: { title?: string; content: string },
    ) => researchService.addNote(orgId, researchId, input),
    compileReport: (orgId: string, researchId: string, useAiSummary = false) =>
      researchService.compileReport(orgId, researchId, useAiSummary),
  },

  agents: {
    list: (orgId: string) => agentService.list(orgId),
    get: (orgId: string, agentId: string) => agentService.get(orgId, agentId),
    create: (
      orgId: string,
      input: Omit<
        Agent,
        "id" | "organizationId" | "version" | "executionCount" | "successRate" | "lastExecutionAt" | "createdAt"
      >,
    ) => agentService.create(orgId, input),
    update: (orgId: string, agentId: string, patch: Partial<Agent>) =>
      agentService.update(orgId, agentId, patch),
    remove: (orgId: string, agentId: string) => agentService.remove(orgId, agentId),
    listRuns: (orgId: string) => agentService.listRuns(orgId),
    execute: (orgId: string, agentId: string, task: string, approved = true) =>
      agentService.execute(orgId, agentId, task, approved),
    approveRun: (orgId: string, runId: string) => agentService.approveRun(orgId, runId),
    cancelRun: (orgId: string, runId: string) => agentService.cancelRun(orgId, runId),
    evaluateRun: (orgId: string, runId: string, score: number, feedback: string) =>
      agentService.evaluateRun(orgId, runId, score, feedback),
  },

  flow: {
    list: (orgId: string) => workflowService.list(orgId),
    get: (orgId: string, workflowId: string) => workflowService.get(orgId, workflowId),
    listTemplates: (orgId?: string) => {
      const targetOrgId = orgId || useAppStore.getState().activeOrganizationId;
      return workflowService.listTemplates(targetOrgId);
    },
    create: (
      orgId: string,
      input: {
        name: string;
        description: string;
        triggerType: WorkflowTriggerType;
        projectId: string | null;
        nodes?: Workflow["nodes"];
        edges?: Workflow["edges"];
      },
    ) => workflowService.create(orgId, input),
    update: (orgId: string, workflowId: string, patch: Partial<Workflow>) =>
      workflowService.update(orgId, workflowId, patch),
    duplicate: (orgId: string, workflowId: string) => workflowService.duplicate(orgId, workflowId),
    remove: (orgId: string, workflowId: string) => workflowService.remove(orgId, workflowId),
    listRuns: (orgId: string) => workflowService.listRuns(orgId),
    execute: (orgId: string, workflowId: string) => workflowService.execute(orgId, workflowId),
    validate: (orgId: string, workflowId: string) => workflowService.validate(orgId, workflowId),
    retryRun: (orgId: string, runId: string) => workflowService.retryRun(orgId, runId),
  },

  insights: {
    getWorkspaceMetrics: (orgId: string) => reportService.getWorkspaceMetrics(orgId),
    listDashboards: (orgId: string) => reportService.listDashboards(orgId),
    createDashboard: (
      orgId: string,
      input: { name: string; description: string; dateRange?: "7d" | "30d" | "90d" },
    ) =>
      reportService.createDashboard(orgId, {
        name: input.name,
        description: input.description,
        dateRange: input.dateRange ?? "30d",
      }),
    updateDashboard: (
      orgId: string,
      dashboardId: string,
      patch: Parameters<typeof reportService.updateDashboard>[2],
    ) => reportService.updateDashboard(orgId, dashboardId, patch),
    deleteDashboard: (orgId: string, dashboardId: string) =>
      reportService.deleteDashboard(orgId, dashboardId),
    listReports: (orgId: string) => reportService.listReports(orgId),
    createReport: (
      orgId: string,
      input: Pick<Report, "title" | "reportType" | "sourceModule" | "projectId" | "sections"> & {
        selectedSections?: Report["sections"][number]["kind"][];
        sourceReferences?: Array<{ module: string; resourceId: string }>;
        useAiNarrative?: boolean;
      },
    ) => reportService.createReport(orgId, input),
    exportReport: (
      orgId: string,
      reportId: string,
      title: string,
      format: "pdf" | "docx" | "csv" | "xlsx" | "zip",
    ) => reportService.exportReport(orgId, reportId, title, format),
    listExports: (orgId: string, reportId: string) =>
      reportService.listExports(orgId, reportId),
  },

  activity: {
    list: (orgId: string) => activityService.list(orgId),
  },

  notifications: {
    list: (orgId: string) => notificationService.list(orgId),
    markRead: (orgId: string, id: string) => notificationService.markRead(orgId, id),
    markAllRead: (orgId: string) => notificationService.markAllRead(orgId),
    remove: (orgId: string, id: string) => notificationService.remove(orgId, id),
  },

  assistant: {
    list: (orgId: string) => conversationService.list(orgId),
    create: (
      orgId: string,
      input: {
        title: string;
        projectId: string | null;
        contextModules?: PraxiaModuleId[];
        contextResourceIds?: string[];
      },
    ) =>
      conversationService.create(orgId, {
        title: input.title,
        projectId: input.projectId,
        contextModules: input.contextModules ?? [],
        contextResourceIds: input.contextResourceIds,
      }),
    updateContext: (
      orgId: string,
      convId: string,
      input: {
        projectId?: string | null;
        contextModules?: PraxiaModuleId[];
        contextResourceIds?: string[];
      },
    ) => conversationService.updateContext(orgId, convId, input),
    rename: async (orgId: string, convId: string, title: string): Promise<void> => {
      await conversationService.rename(orgId, convId, title);
    },
    remove: (orgId: string, convId: string) => conversationService.remove(orgId, convId),
    sendMessage: (
      orgId: string,
      convId: string,
      content: string,
      contextModules: PraxiaModuleId[],
      attachmentFilename?: string,
      contextResourceIds?: string[],
    ) =>
      conversationService.sendMessage(orgId, convId, {
        content,
        contextModules,
        attachmentFilename,
        contextResourceIds,
      }),
    setFeedback: (orgId: string, convId: string, messageId: string, feedback: "up" | "down") =>
      conversationService.setFeedback(orgId, convId, messageId, feedback),
  },

  search: {
    global: (orgId: string, query: string) => searchService.global(orgId, query),
  },
};
