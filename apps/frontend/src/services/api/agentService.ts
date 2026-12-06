import { apiClient } from "@/lib/apiClient";
import type { AIProviderId, Agent, AgentCategory, AgentRun } from "@/types/entities";

interface RawAgent {
  id: string;
  organization_id: string;
  project_id: string | null;
  name: string;
  description: string;
  category: AgentCategory;
  icon_name: string;
  role_title: string;
  objectives: string;
  system_instructions: string;
  response_behavior: string;
  provider: AIProviderId;
  model: string;
  temperature: number;
  max_tokens: number;
  attached_document_ids: string[];
  attached_dataset_ids: string[];
  allowed_tools: string[];
  workspace_access: "current" | "project_only";
  requires_approval: boolean;
  status: Agent["status"];
  version: number;
  execution_count: number;
  success_rate: number;
  last_execution_at: string | null;
  created_at: string;
}

interface RawAgentRun {
  id: string;
  organization_id: string;
  agent_id: string;
  agent_name: string;
  task: string;
  status: AgentRun["status"];
  started_at: string | null;
  duration_ms: number;
  token_usage: number;
  tool_calls: Array<{
    id: string;
    tool_name: string;
    input_summary: string;
    output_summary: string;
    duration_ms: number;
    status: "succeeded" | "waiting_approval" | "failed";
  }>;
  output: string;
  error?: string | null;
  evaluation_score?: number | null;
  evaluation_feedback?: string | null;
}

function mapAgent(raw: RawAgent): Agent {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    name: raw.name,
    description: raw.description,
    category: raw.category,
    iconName: raw.icon_name,
    roleTitle: raw.role_title,
    objectives: raw.objectives,
    systemInstructions: raw.system_instructions,
    responseBehavior: raw.response_behavior,
    provider: raw.provider,
    model: raw.model,
    temperature: raw.temperature,
    maxTokens: raw.max_tokens,
    attachedDocumentIds: raw.attached_document_ids,
    attachedDatasetIds: raw.attached_dataset_ids,
    allowedTools: raw.allowed_tools,
    workspaceAccess: raw.workspace_access,
    requiresApproval: raw.requires_approval,
    status: raw.status,
    version: raw.version,
    executionCount: raw.execution_count,
    successRate: raw.success_rate,
    lastExecutionAt: raw.last_execution_at,
    createdAt: raw.created_at,
  };
}

function mapRun(raw: RawAgentRun): AgentRun {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    agentId: raw.agent_id,
    agentName: raw.agent_name,
    task: raw.task,
    status: raw.status,
    startedAt: raw.started_at ?? new Date().toISOString(),
    durationMs: raw.duration_ms,
    tokenUsage: raw.token_usage,
    toolCalls: raw.tool_calls.map((t) => ({
      id: t.id,
      toolName: t.tool_name,
      inputSummary: t.input_summary,
      outputSummary: t.output_summary,
      durationMs: t.duration_ms,
      status: t.status,
    })),
    output: raw.output,
    error: raw.error ?? undefined,
    evaluationScore: raw.evaluation_score ?? undefined,
    evaluationFeedback: raw.evaluation_feedback ?? undefined,
    isMockExecution: false,
  };
}

export const agentService = {
  async list(organizationId: string): Promise<Agent[]> {
    const raw = await apiClient.request<RawAgent[]>("/agents", { organizationId });
    return raw.map(mapAgent);
  },

  async get(organizationId: string, agentId: string): Promise<Agent> {
    const raw = await apiClient.request<RawAgent>(`/agents/${agentId}`, {
      organizationId,
    });
    return mapAgent(raw);
  },

  async create(
    organizationId: string,
    input: Omit<
      Agent,
      "id" | "organizationId" | "version" | "executionCount" | "successRate" | "lastExecutionAt" | "createdAt"
    >,
  ): Promise<Agent> {
    const raw = await apiClient.request<RawAgent>("/agents", {
      method: "POST",
      organizationId,
      body: {
        project_id: input.projectId,
        name: input.name,
        description: input.description,
        category: input.category,
        icon_name: input.iconName,
        role_title: input.roleTitle,
        objectives: input.objectives,
        system_instructions: input.systemInstructions,
        response_behavior: input.responseBehavior,
        provider: input.provider,
        model: input.model,
        temperature: input.temperature,
        max_tokens: input.maxTokens,
        attached_document_ids: input.attachedDocumentIds,
        attached_dataset_ids: input.attachedDatasetIds,
        allowed_tools: input.allowedTools,
        workspace_access: input.workspaceAccess,
        requires_approval: input.requiresApproval,
        status: input.status,
      },
    });
    return mapAgent(raw);
  },

  async update(
    organizationId: string,
    agentId: string,
    patch: Partial<Agent>,
  ): Promise<Agent> {
    const raw = await apiClient.request<RawAgent>(`/agents/${agentId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.systemInstructions !== undefined
          ? { system_instructions: patch.systemInstructions }
          : {}),
        ...(patch.provider !== undefined ? { provider: patch.provider } : {}),
        ...(patch.model !== undefined ? { model: patch.model } : {}),
        ...(patch.temperature !== undefined ? { temperature: patch.temperature } : {}),
        ...(patch.allowedTools !== undefined ? { allowed_tools: patch.allowedTools } : {}),
        ...(patch.requiresApproval !== undefined
          ? { requires_approval: patch.requiresApproval }
          : {}),
      },
    });
    return mapAgent(raw);
  },

  async remove(organizationId: string, agentId: string): Promise<void> {
    await apiClient.request(`/agents/${agentId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async listRuns(organizationId: string): Promise<AgentRun[]> {
    const raw = await apiClient.request<RawAgentRun[]>("/agents/runs", { organizationId });
    return raw.map(mapRun);
  },

  async execute(
    organizationId: string,
    agentId: string,
    task: string,
    approved = true,
  ): Promise<AgentRun> {
    const raw = await apiClient.request<RawAgentRun>(`/agents/${agentId}/execute`, {
      method: "POST",
      organizationId,
      body: { task, approved },
      timeoutMs: 60_000,
    });
    return mapRun(raw);
  },

  async approveRun(organizationId: string, runId: string): Promise<AgentRun> {
    const raw = await apiClient.request<RawAgentRun>(`/agents/runs/${runId}/approve`, {
      method: "POST",
      organizationId,
      timeoutMs: 60_000,
    });
    return mapRun(raw);
  },

  async cancelRun(organizationId: string, runId: string): Promise<AgentRun> {
    const raw = await apiClient.request<RawAgentRun>(`/agents/runs/${runId}/cancel`, {
      method: "POST",
      organizationId,
    });
    return mapRun(raw);
  },

  async evaluateRun(
    organizationId: string,
    runId: string,
    score: number,
    feedback: string,
  ): Promise<AgentRun> {
    const raw = await apiClient.request<RawAgentRun>(`/agents/runs/${runId}/feedback`, {
      method: "POST",
      organizationId,
      body: { score, feedback },
    });
    return mapRun(raw);
  },
};
