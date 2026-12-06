export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

export type PraxiaModuleId =
  | "overview"
  | "projects"
  | "assistant"
  | "docs"
  | "data"
  | "research"
  | "agents"
  | "flow"
  | "insights"
  | "workspace"
  | "settings";

export interface User {
  id: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
  jobTitle: string;
  timezone: string;
  isDemoSession: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  description: string;
  ownerId: string;
  planTier: "starter" | "growth" | "enterprise";
  memberCount: number;
  projectCount: number;
  createdAt: string;
}

export interface Workspace extends Organization {
  currentUserRole: WorkspaceRole;
}

export interface Member {
  id: string;
  organizationId: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  role: WorkspaceRole;
  status: "active" | "suspended";
  joinedAt: string;
  lastActiveAt: string;
}

export interface Invitation {
  id: string;
  organizationId: string;
  email: string;
  role: Exclude<WorkspaceRole, "owner">;
  message?: string;
  status: "pending" | "accepted" | "expired";
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}

export type ProjectStatus = "active" | "in_review" | "archived";
export type ProjectVisibility = "workspace" | "restricted";

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  color: string;
  ownerId: string;
  ownerName: string;
  status: ProjectStatus;
  visibility: ProjectVisibility;
  memberIds: string[];
  documentCount: number;
  datasetCount: number;
  researchCount: number;
  agentCount: number;
  workflowCount: number;
  reportCount: number;
  createdAt: string;
  updatedAt: string;
}

export type DocumentFormat =
  | "pdf"
  | "docx"
  | "txt"
  | "csv"
  | "tsv"
  | "xls"
  | "xlsx"
  | "xlsm"
  | "json"
  | "jsonl"
  | "xml"
  | "image";

export interface SpreadsheetColumnMeta {
  name: string;
  inferredType: "string" | "number" | "date" | "boolean";
  semanticType?: string | null;
  isIdentifier?: boolean;
  isSensitive?: boolean;
  missingCount: number;
  nullPct?: number;
  uniqueCount: number;
  duplicateCount?: number;
}

export interface SpreadsheetSheetMeta {
  name: string;
  has_data?: boolean;
  sample_cols?: number;
  rows?: number;
}

export interface XmlTreeNode {
  tag: string;
  attributes: Record<string, string>;
  text: string;
  children: XmlTreeNode[];
  truncated_children?: number;
}

export interface DocxContentBlock {
  type: "heading" | "paragraph" | "list_item" | "table";
  level?: number;
  text?: string;
  rows?: string[][];
}

export interface DocumentStructuredPreview {
  viewerType: "spreadsheet" | "json" | "xml" | "pdf" | "docx" | "image" | "text";
  fileFormat: string;
  filename: string;
  mimeType: string;
  linkedDatasetId?: string | null;
  selectedSheet?: string | null;
  availableSheets?: SpreadsheetSheetMeta[];
  summary: {
    rowCount: number | null;
    columnCount: number | null;
    missingCount: number | null;
    duplicateCount: number | null;
    completenessPct: number | null;
    qualityScore: number | null;
    processingStatus: string;
    fileFormat: string;
    sizeBytes: number;
    description: string;
  };
  columns?: SpreadsheetColumnMeta[];
  rows?: Array<Record<string, string | number | boolean | null>>;
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  jsonData?: unknown;
  totalItems?: number;
  xmlTree?: XmlTreeNode;
  docxBlocks?: DocxContentBlock[];
  textContent?: string;
  textTruncated?: boolean;
  pageCount?: number;
  pages?: Array<{ page: number; content: string }>;
  outline?: Array<{ title: string; page: number }>;
  imageMeta?: { width?: number; height?: number };
}

export interface DocumentFolder {
  id: string;
  organizationId: string;
  projectId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
}

export interface Document {
  id: string;
  organizationId: string;
  projectId: string;
  folderId: string | null;
  title?: string;
  filename: string;
  mimeType?: string;
  format: DocumentFormat;
  sizeBytes: number;
  ownerName: string;
  category: string;
  tags: string[];
  status: "queued" | "processing" | "ready" | "failed" | "archived";
  embeddingStatus?: string;
  errorMessage?: string | null;
  pageCount: number;
  ocrApplied: boolean;
  summary: string;
  keyPoints: string[];
  entities: Array<{ label: string; value: string; type: string }>;
  outline: Array<{ title: string; page: number }>;
  previewPages: Array<{ page: number; content: string }>;
  uploadedAt: string;
  updatedAt: string;
}

export interface DocumentSearchHit {
  documentId: string;
  filename: string;
  pageNumber: number;
  excerpt: string;
  relevanceScore: number;
  isSampleCitation: boolean;
}

export interface DocumentComparison {
  leftDocumentId: string;
  rightDocumentId: string;
  summaryOfChanges: string;
  differences: Array<{ topic: string; leftText: string; rightText: string }>;
  similarities: string[];
  isDemoResponse: boolean;
}

export interface DatasetColumn {
  name: string;
  inferredType: "string" | "number" | "date" | "boolean";
  semanticType?: string | null;
  semanticOverride?: string | null;
  isIdentifier?: boolean;
  isSensitive?: boolean;
  missingCount: number;
  nullPct?: number;
  invalidCount: number;
  uniqueCount: number;
  duplicateCount?: number;
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  stdDev?: number;
  sum?: number;
  stats?: Record<string, unknown>;
  distribution?: Record<string, unknown>;
}

export type DatasetRow = Record<string, string | number | boolean | null>;

export interface DatasetSheetInfo {
  name: string;
  has_data?: boolean;
  sample_cols?: number;
  rows?: number;
}

export interface Dataset {
  id: string;
  organizationId: string;
  projectId: string;
  name: string;
  description?: string | null;
  originalFilename?: string;
  fileType: string;
  sizeBytes?: number;
  selectedSheet?: string | null;
  availableSheets?: DatasetSheetInfo[];
  rowCount: number;
  columnCount: number;
  duplicateCount: number;
  completenessPct: number;
  ownerName: string;
  status: "uploaded" | "validating" | "processing" | "queued" | "profiling" | "ready" | "failed";
  errorMessage?: string | null;
  parentDatasetId?: string | null;
  versionNumber?: number;
  columns: DatasetColumn[];
  rows: DatasetRow[];
  summaryStats?: Record<string, unknown>;
  qualityReport?: Record<string, unknown>;
  sourceMetadata?: Record<string, unknown>;
  uploadedAt: string;
  updatedAt?: string;
}

export interface DatasetFilterRule {
  column: string;
  op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains";
  value: string | number;
}

export interface SmartChartSpec {
  chart_type: string;
  title?: string;
  subtitle?: string;
  x_key: string;
  y_key: string;
  z_key?: string | null;
  secondary_y_key?: string;
  series_keys?: string[];
  columns?: string[];
  series: Array<Record<string, string | number | boolean | null>>;
}

export interface StructuredDatasetAnswer {
  direct_answer?: string;
  calculated_values?: Record<string, unknown>;
  explanation?: string;
  observations?: string[];
  limitations?: string;
  suggested_followups?: string[];
  source_datasets?: string[];
  applied_filters?: string[];
}

export interface DatasetAnalysis {
  id: string;
  datasetId: string;
  datasetName: string;
  threadId?: string | null;
  name: string;
  operation: string;
  question?: string | null;
  isSaved?: boolean;
  filters?: DatasetFilterRule[];
  metrics?: Record<string, unknown>;
  chartSpec?: SmartChartSpec | null;
  structuredAnswer?: StructuredDatasetAnswer | null;
  calculatedSummary: string;
  explanation: string;
  explanationStatus?: string;
  status: "completed" | "failed";
  createdAt: string;
  isDemoExplanation: boolean;
}

export interface DatasetQAMessage {
  id: string;
  threadId: string;
  role: "user" | "assistant";
  content: string;
  structuredPayload?: StructuredDatasetAnswer | null;
  chartSpec?: SmartChartSpec | null;
  analysisId?: string | null;
  createdAt: string;
}

export interface DatasetQAThread {
  id: string;
  datasetId: string;
  projectId: string;
  title: string;
  secondaryDatasetIds: string[];
  messages: DatasetQAMessage[];
  updatedAt: string;
}

export type ChartKind =
  | "bar"
  | "horizontal_bar"
  | "grouped_bar"
  | "stacked_bar"
  | "stacked_pct"
  | "pie"
  | "donut"
  | "treemap"
  | "line"
  | "area"
  | "stacked_area"
  | "multi_line"
  | "scatter"
  | "bubble"
  | "heatmap"
  | "histogram"
  | "boxplot"
  | "waterfall"
  | "funnel"
  | "pareto"
  | "radar";

export interface ResearchPlanStep {
  id: string;
  subquestion: string;
  searchTopics: string[];
  status: "pending" | "in_progress" | "completed";
}

export interface ResearchSource {
  id: string;
  researchId: string;
  title: string;
  domain: string;
  url: string;
  author?: string;
  publishedAt?: string;
  sourceType: "academic" | "industry_report" | "news" | "regulatory" | "sample_web";
  verificationStatus:
    | "verified"
    | "partially_verified"
    | "sample_verified"
    | "needs_review"
    | "conflicting";
  notes: string;
}

export interface ResearchFinding {
  id: string;
  title: string;
  evidence: string;
  sourceIds: string[];
  status: "supported" | "conflicting" | "unverified";
}

export interface ResearchReportSections {
  executiveSummary: string;
  introduction: string;
  methodology: string;
  findings: string;
  analysis: string;
  conclusion: string;
  references: string[];
}

export interface Research {
  id: string;
  organizationId: string;
  projectId: string | null;
  title: string;
  question: string;
  description: string;
  objective: string;
  scope: string;
  status: "planning" | "active" | "completed";
  plan: ResearchPlanStep[];
  sources: ResearchSource[];
  findings: ResearchFinding[];
  notes: string;
  followUpQuestions: Array<{ question: string; answer: string }>;
  report: ResearchReportSections;
  updatedAt: string;
}

export type AgentCategory =
  | "research"
  | "documents"
  | "data"
  | "reporting"
  | "support"
  | "workflow"
  | "custom";

export type AIProviderId = "groq" | "openai" | "gemini" | "anthropic";

export interface Agent {
  id: string;
  organizationId: string;
  projectId: string | null;
  name: string;
  description: string;
  category: AgentCategory;
  iconName: string;
  roleTitle: string;
  objectives: string;
  systemInstructions: string;
  responseBehavior: string;
  provider: AIProviderId;
  model: string;
  temperature: number;
  maxTokens: number;
  attachedDocumentIds: string[];
  attachedDatasetIds: string[];
  allowedTools: string[];
  workspaceAccess: "current" | "project_only";
  requiresApproval: boolean;
  status: "active" | "paused" | "draft";
  version: number;
  executionCount: number;
  successRate: number;
  lastExecutionAt: string | null;
  createdAt: string;
}

export interface AgentToolCall {
  id: string;
  toolName: string;
  inputSummary: string;
  outputSummary: string;
  durationMs: number;
  status: "succeeded" | "waiting_approval" | "failed";
}

export interface AgentRun {
  id: string;
  organizationId: string;
  agentId: string;
  agentName: string;
  task: string;
  status: "queued" | "running" | "waiting_approval" | "completed" | "failed";
  startedAt: string;
  durationMs: number;
  tokenUsage: number;
  toolCalls: AgentToolCall[];
  output: string;
  error?: string;
  evaluationScore?: number;
  evaluationFeedback?: string;
  isMockExecution: boolean;
}

export type WorkflowTriggerType =
  | "manual"
  | "schedule"
  | "webhook"
  | "document_uploaded"
  | "dataset_created";

export type FlowNodeCategory = "trigger" | "action" | "logic";

export interface WorkflowNodeData {
  id: string;
  kind:
    | "manual_trigger"
    | "schedule_trigger"
    | "webhook_trigger"
    | "document_uploaded"
    | "dataset_created"
    | "process_document"
    | "run_analysis"
    | "execute_agent"
    | "summarize_document"
    | "extract_information"
    | "classify_content"
    | "generate_text"
    | "generate_report"
    | "send_email"
    | "http_request"
    | "condition"
    | "branch"
    | "delay"
    | "approval";
  category: FlowNodeCategory;
  label: string;
  description: string;
  config: Record<string, string>;
  inputMapping: string;
  outputMapping: string;
  isValid: boolean;
  position: { x: number; y: number };
}

export interface WorkflowEdgeData {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface Workflow {
  id: string;
  organizationId: string;
  projectId: string | null;
  name: string;
  description: string;
  triggerType: WorkflowTriggerType;
  status: "active" | "paused" | "draft";
  ownerName: string;
  executionCount: number;
  lastExecutionAt: string | null;
  nodes: WorkflowNodeData[];
  edges: WorkflowEdgeData[];
}

export interface WorkflowStepLog {
  nodeId: string;
  nodeLabel: string;
  status: "succeeded" | "running" | "waiting_approval" | "failed" | "skipped";
  durationMs: number;
  message: string;
  timestamp: string;
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  status: "running" | "waiting_approval" | "succeeded" | "failed";
  startedAt: string;
  durationMs: number;
  logs: WorkflowStepLog[];
  error?: string;
  isMockExecution: boolean;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  triggerType: WorkflowTriggerType;
  nodes: WorkflowNodeData[];
  edges: WorkflowEdgeData[];
}

export type WidgetType =
  | "kpi"
  | "bar_chart"
  | "line_chart"
  | "pie_chart"
  | "table"
  | "activity_feed"
  | "trend"
  | "dataset_summary";

export interface DashboardWidget {
  id: string;
  title: string;
  type: WidgetType;
  span: 1 | 2 | 3;
  dataSource?: string;
  config?: Record<string, unknown>;
  metricValue?: string;
  metricDelta?: string;
  description: string;
  dataSourceLabel: string;
}

export interface InsightsDashboard {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  dateRange: "7d" | "30d" | "90d";
  widgets: DashboardWidget[];
  updatedAt: string;
}

export interface ReportSection {
  id: string;
  kind:
    | "executive_summary"
    | "metrics"
    | "charts"
    | "findings"
    | "recommendations"
    | "appendix";
  title: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface ReportExportRecord {
  id: string;
  reportId: string;
  exportFormat: string;
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export interface Report {
  id: string;
  organizationId: string;
  projectId: string | null;
  title: string;
  reportType: "executive" | "analytical" | "research" | "operational";
  sourceModule: "docs" | "data" | "research" | "projects" | "agents" | "workflows" | "insights";
  sourceReferences?: Array<{ module: string; resourceId: string }>;
  ownerName: string;
  status: "ready" | "draft" | "scheduled";
  sections: ReportSection[];
  references: string[];
  createdAt: string;
}

export type NotificationCategory =
  | "system"
  | "documents"
  | "research"
  | "agents"
  | "workflows"
  | "team";

export interface Notification {
  id: string;
  organizationId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  details: string;
  actionRoute?: string;
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  organizationId: string;
  projectId?: string;
  userName: string;
  action: string;
  resource: string;
  module: PraxiaModuleId;
  status: "success" | "warning" | "failed";
  createdAt: string;
}

export interface SourceReference {
  id: string;
  title: string;
  module: PraxiaModuleId;
  detail: string;
  isSample: boolean;
}

export interface Message {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  sources?: SourceReference[];
  feedback?: "up" | "down" | null;
}

export interface Conversation {
  id: string;
  organizationId: string;
  projectId: string | null;
  title: string;
  contextModules: PraxiaModuleId[];
  contextResourceIds: string[];
  messages: Message[];
  updatedAt: string;
}

export interface UsageSummary {
  storageUsedGb: number;
  storageLimitGb: number;
  aiTokensUsed: number;
  aiTokensLimit: number;
  documentsProcessed: number;
  documentsLimit: number;
  workflowExecutions: number;
  workflowLimit: number;
  isSampleData: boolean;
}

export interface GlobalSearchResult {
  id: string;
  title: string;
  subtitle: string;
  group: "documents" | "projects" | "datasets" | "research" | "agents" | "workflows" | "reports";
  route: string;
}
