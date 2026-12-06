import { apiClient } from "@/lib/apiClient";
import type {
  Workflow,
  WorkflowEdgeData,
  WorkflowNodeData,
  WorkflowRun,
  WorkflowTemplate,
  WorkflowTriggerType,
} from "@/types/entities";

interface RawWorkflow {
  id: string;
  organization_id: string;
  project_id: string | null;
  name: string;
  description: string;
  trigger_type: WorkflowTriggerType;
  status: Workflow["status"];
  owner_name: string;
  execution_count: number;
  last_execution_at: string | null;
  nodes: Array<{
    id: string;
    kind: WorkflowNodeData["kind"];
    category: WorkflowNodeData["category"];
    label: string;
    description: string;
    config?: Record<string, string> | null;
    input_mapping?: string | null;
    output_mapping?: string | null;
    is_valid: boolean;
    position?: { x: number; y: number } | null;
  }>;
  edges?: WorkflowEdgeData[] | null;
}

interface RawWorkflowRun {
  id: string;
  workflow_id: string;
  workflow_name: string;
  status: WorkflowRun["status"];
  started_at: string | null;
  duration_ms: number;
  logs?: Array<{
    node_id: string;
    node_label: string;
    status: "succeeded" | "running" | "waiting_approval" | "failed" | "skipped";
    duration_ms: number;
    message: string;
    timestamp: string;
  }> | null;
  error?: string | null;
}

function mapWorkflow(raw: RawWorkflow): Workflow {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    name: raw.name,
    description: raw.description,
    triggerType: raw.trigger_type,
    status: raw.status,
    ownerName: raw.owner_name,
    executionCount: raw.execution_count,
    lastExecutionAt: raw.last_execution_at,
    nodes: raw.nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      category: n.category,
      label: n.label,
      description: n.description,
      config: n.config ?? {},
      inputMapping: n.input_mapping ?? "",
      outputMapping: n.output_mapping ?? "",
      isValid: n.is_valid,
      position: n.position ?? { x: 100, y: 100 },
    })),
    edges: raw.edges ?? [],
  };
}

function mapRun(raw: RawWorkflowRun): WorkflowRun {
  return {
    id: raw.id,
    workflowId: raw.workflow_id,
    workflowName: raw.workflow_name,
    status: raw.status,
    startedAt: raw.started_at ?? new Date().toISOString(),
    durationMs: raw.duration_ms,
    logs: (raw.logs ?? []).map((l) => ({
      nodeId: l.node_id,
      nodeLabel: l.node_label,
      status: l.status,
      durationMs: l.duration_ms,
      message: l.message,
      timestamp: l.timestamp,
    })),
    error: raw.error ?? undefined,
    isMockExecution: false,
  };
}

export const workflowService = {
  async list(organizationId: string): Promise<Workflow[]> {
    const raw = await apiClient.request<RawWorkflow[]>("/workflows", { organizationId });
    return raw.map(mapWorkflow);
  },

  async get(organizationId: string, workflowId: string): Promise<Workflow> {
    const raw = await apiClient.request<RawWorkflow>(`/workflows/${workflowId}`, {
      organizationId,
    });
    return mapWorkflow(raw);
  },

  async listTemplates(organizationId: string): Promise<WorkflowTemplate[]> {
    const raw = await apiClient.request<
      Array<{
        id: string;
        name: string;
        description: string;
        trigger_type: WorkflowTriggerType;
        nodes: RawWorkflow["nodes"];
        edges?: WorkflowEdgeData[] | null;
      }>
    >("/workflows/templates", { organizationId });
    return raw.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      triggerType: t.trigger_type,
      nodes: t.nodes.map((n) => ({
        id: n.id,
        kind: n.kind,
        category: n.category,
        label: n.label,
        description: n.description,
        config: n.config ?? {},
        inputMapping: n.input_mapping ?? "",
        outputMapping: n.output_mapping ?? "",
        isValid: n.is_valid,
        position: n.position ?? { x: 100, y: 100 },
      })),
      edges: t.edges ?? [],
    }));
  },

  async create(
    organizationId: string,
    input: {
      name: string;
      description: string;
      triggerType: WorkflowTriggerType;
      projectId: string | null;
      nodes?: WorkflowNodeData[];
      edges?: WorkflowEdgeData[];
    },
  ): Promise<Workflow> {
    const defaultTriggerKind: WorkflowNodeData["kind"] =
      input.triggerType === "manual"
        ? "manual_trigger"
        : input.triggerType === "schedule"
          ? "schedule_trigger"
          : input.triggerType === "webhook"
            ? "webhook_trigger"
            : input.triggerType === "document_uploaded"
              ? "document_uploaded"
              : "dataset_created";

    const initialNodes =
      input.nodes && input.nodes.length > 0
        ? input.nodes
        : [
            {
              id: "node_trigger_1",
              kind: defaultTriggerKind,
              category: "trigger" as const,
              label: "Trigger",
              description: "Entry trigger",
              config: {},
              inputMapping: "",
              outputMapping: "",
              isValid: true,
              position: { x: 120, y: 140 },
            },
          ];

    const raw = await apiClient.request<RawWorkflow>("/workflows", {
      method: "POST",
      organizationId,
      body: {
        project_id: input.projectId,
        name: input.name,
        description: input.description,
        trigger_type: input.triggerType,
        status: "draft",
        nodes: initialNodes.map((n) => ({
          id: n.id,
          category: n.category,
          kind: n.kind,
          label: n.label,
          description: n.description,
          config: n.config,
          input_mapping: n.inputMapping,
          output_mapping: n.outputMapping,
          is_valid: n.isValid,
          position: n.position,
        })),
        edges: (input.edges ?? []).map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
        })),
      },
    });
    return mapWorkflow(raw);
  },

  async update(
    organizationId: string,
    workflowId: string,
    patch: Partial<Workflow>,
  ): Promise<Workflow> {
    const raw = await apiClient.request<RawWorkflow>(`/workflows/${workflowId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.nodes !== undefined
          ? {
              nodes: patch.nodes.map((n) => ({
                id: n.id,
                category: n.category,
                kind: n.kind,
                label: n.label,
                description: n.description,
                config: n.config,
                input_mapping: n.inputMapping,
                output_mapping: n.outputMapping,
                is_valid: n.isValid,
                position: n.position,
              })),
            }
          : {}),
        ...(patch.edges !== undefined
          ? {
              edges: patch.edges.map((e) => ({
                id: e.id,
                source: e.source,
                target: e.target,
                label: e.label,
              })),
            }
          : {}),
      },
    });
    return mapWorkflow(raw);
  },

  async duplicate(organizationId: string, workflowId: string): Promise<Workflow> {
    const raw = await apiClient.request<RawWorkflow>(`/workflows/${workflowId}/duplicate`, {
      method: "POST",
      organizationId,
    });
    return mapWorkflow(raw);
  },

  async remove(organizationId: string, workflowId: string): Promise<void> {
    await apiClient.request(`/workflows/${workflowId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async listRuns(organizationId: string): Promise<WorkflowRun[]> {
    const raw = await apiClient.request<RawWorkflowRun[]>("/workflows/runs", {
      organizationId,
    });
    return raw.map(mapRun);
  },

  async execute(organizationId: string, workflowId: string): Promise<WorkflowRun> {
    const raw = await apiClient.request<RawWorkflowRun>(`/workflows/${workflowId}/execute`, {
      method: "POST",
      organizationId,
      body: { trigger_payload: {} },
    });
    return mapRun(raw);
  },

  async validate(
    organizationId: string,
    workflowId: string,
  ): Promise<{
    is_valid: boolean;
    execution_order: string[];
    issues: Array<{ code: string; message: string; node_key?: string | null }>;
  }> {
    return apiClient.request(`/workflows/${workflowId}/validate`, {
      method: "POST",
      organizationId,
    });
  },

  async retryRun(organizationId: string, runId: string): Promise<WorkflowRun> {
    const raw = await apiClient.request<RawWorkflowRun>(`/workflows/runs/${runId}/retry`, {
      method: "POST",
      organizationId,
    });
    return mapRun(raw);
  },
};
