import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { FlowNodeCategory, WorkflowNodeData } from "@/types/entities";

type RFNodeData = WorkflowNodeData & Record<string, unknown>;

const NODE_PALETTE: Array<{
  kind: WorkflowNodeData["kind"];
  category: FlowNodeCategory;
  label: string;
  description: string;
}> = [
  { kind: "manual_trigger", category: "trigger", label: "Manual trigger", description: "User-initiated run" },
  { kind: "schedule_trigger", category: "trigger", label: "Schedule trigger", description: "Recurring cadence" },
  { kind: "webhook_trigger", category: "trigger", label: "Webhook trigger", description: "Signed HTTP call" },
  { kind: "document_uploaded", category: "trigger", label: "Document uploaded", description: "When a file is added" },
  { kind: "dataset_created", category: "trigger", label: "Dataset created", description: "When CSV/XLSX is added" },
  { kind: "process_document", category: "action", label: "Process document", description: "Extract text & summary" },
  { kind: "summarize_document", category: "action", label: "Summarize document", description: "AI summary via Groq" },
  { kind: "extract_information", category: "action", label: "Extract info (AI)", description: "Structured AI extraction" },
  { kind: "classify_content", category: "action", label: "Classify content", description: "AI category tagging" },
  { kind: "generate_text", category: "action", label: "Generate AI text", description: "Custom Groq prompt" },
  { kind: "run_analysis", category: "action", label: "Analyze data", description: "Profile & stats" },
  { kind: "execute_agent", category: "action", label: "Run AI agent", description: "Execute assistant" },
  { kind: "generate_report", category: "action", label: "Generate report", description: "Compile briefing" },
  { kind: "send_email", category: "action", label: "Send notification", description: "Notify workspace team" },
  { kind: "http_request", category: "action", label: "HTTP request", description: "External API call" },
  { kind: "condition", category: "logic", label: "Condition check", description: "Branch on result" },
  { kind: "branch", category: "logic", label: "Split path", description: "Parallel or multi-path" },
  { kind: "delay", category: "logic", label: "Wait / delay", description: "Timed pause" },
  { kind: "approval", category: "logic", label: "Human approval", description: "Pause for team review" },
];

function PraxiaFlowNode({ data, selected }: NodeProps<Node<RFNodeData>>) {
  const categoryColors: Record<FlowNodeCategory, string> = {
    trigger: "border-l-blue-600",
    action: "border-l-emerald-600",
    logic: "border-l-amber-600",
  };

  return (
    <div
      className={`min-w-[205px] rounded-md border border-l-4 bg-card px-3 py-2 shadow-xs transition-colors ${
        categoryColors[data.category]
      } ${selected ? "border-primary ring-2 ring-primary/20" : "border-border"}`}
    >
      <Handle type="target" position={Position.Left} className="size-2.5! bg-zinc-400!" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {data.category}
        </span>
        <span
          className={`size-2 rounded-full ${data.isValid ? "bg-emerald-600" : "bg-amber-500"}`}
          title={data.isValid ? "Valid step" : "Needs review"}
        />
      </div>
      <div className="mt-0.5 text-xs font-semibold text-foreground">{data.label}</div>
      <div className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{data.description}</div>
      <Handle type="source" position={Position.Right} className="size-2.5! bg-zinc-400!" />
    </div>
  );
}

const nodeTypes = { praxiaNode: PraxiaFlowNode };

export default function WorkflowBuilderPage() {
  const { workflowId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const recordRecentItem = useAppStore((s) => s.recordRecentItem);

  const hasOrg = Boolean(activeOrganizationId);
  const {
    data: workflow,
    isLoading,
    isError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.flow.detail(activeOrganizationId, workflowId),
    queryFn: () => praxiaService.flow.get(activeOrganizationId, workflowId),
    enabled: hasOrg && Boolean(workflowId),
  });
  const { data: documents = [] } = useQuery({
    queryKey: queryKeys.docs.all(activeOrganizationId),
    queryFn: () => praxiaService.docs.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: datasets = [] } = useQuery({
    queryKey: queryKeys.data.all(activeOrganizationId),
    queryFn: () => praxiaService.data.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: agents = [] } = useQuery({
    queryKey: queryKeys.agents.all(activeOrganizationId),
    queryFn: () => praxiaService.agents.list(activeOrganizationId),
    enabled: hasOrg,
  });

  useEffect(() => {
    if (!workflow || !activeOrganizationId) return;
    recordRecentItem({
      id: workflow.id,
      organizationId: activeOrganizationId,
      projectId: workflow.projectId,
      type: "workflow",
      title: workflow.name,
      subtitle: `${workflow.nodes.length} steps`,
      route: `/flow/${workflow.id}/builder`,
    });
  }, [workflow, activeOrganizationId, recordRecentItem]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<RFNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([] as Edge[]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [validationState, setValidationState] = useState<{
    valid: boolean;
    errors: string[];
    warnings: string[];
  } | null>(null);

  useEffect(() => {
    if (!workflow) return;
    setNodes(
      workflow.nodes.map((n) => ({
        id: n.id,
        type: "praxiaNode",
        position: n.position,
        data: { ...n },
      })),
    );
    setEdges(
      workflow.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label,
      })),
    );
    setSelectedNodeId(workflow.nodes[0]?.id ?? null);
    setDirty(false);
  }, [workflow, setNodes, setEdges]);

  const serializeGraph = () => ({
    nodes: nodes.map((n) => ({
      ...n.data,
      position: n.position,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: typeof e.label === "string" ? e.label : undefined,
    })),
  });

  const saveMutation = useMutation({
    mutationFn: () => praxiaService.flow.update(activeOrganizationId, workflowId, serializeGraph()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.flow.detail(activeOrganizationId, workflowId),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(activeOrganizationId) });
      setDirty(false);
      toast.success("Workflow steps saved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save workflow.");
    },
  });

  const validateMutation = useMutation({
    mutationFn: async () => {
      if (dirty && canWrite) {
        await praxiaService.flow.update(activeOrganizationId, workflowId, serializeGraph());
        setDirty(false);
      }
      return praxiaService.flow.validate(activeOrganizationId, workflowId);
    },
    onSuccess: (res) => {
      const errs = res.issues.map((i) => i.message);
      setValidationState({ valid: res.is_valid, errors: errs, warnings: [] });
      if (res.is_valid) {
        toast.success(`Workflow validated (${res.execution_order.length} ordered step(s)).`);
      } else {
        toast.error(errs[0] ?? "Workflow validation failed.");
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Validation request failed.");
    },
  });

  const runMutation = useMutation({
    mutationFn: async () => {
      if (dirty) {
        await praxiaService.flow.update(activeOrganizationId, workflowId, serializeGraph());
        setDirty(false);
      }
      return praxiaService.flow.execute(activeOrganizationId, workflowId);
    },
    onSuccess: async (run) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.runs(activeOrganizationId) });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.flow.detail(activeOrganizationId, workflowId),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(activeOrganizationId) });
      toast.success(`Workflow run finished (${run.status}) — inspect details in Run History.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Workflow execution failed.");
    },
  });

  if (isLoading) return <LoadingState rows={6} label="Loading visual workflow canvas..." />;
  if (isError) {
    return (
      <ErrorState
        title="Unable to load workflow"
        message={loadError instanceof Error ? loadError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!workflow) {
    return (
      <ErrorState
        title="Workflow not found"
        message="This workflow could not be located in the active workspace."
        onRetry={() => void navigate("/flow")}
      />
    );
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);
  const invalidCount = nodes.filter((n) => !n.data.isValid).length;
  const triggerCount = nodes.filter((n) => n.data.category === "trigger").length;

  const addPaletteNode = (tpl: (typeof NODE_PALETTE)[number]) => {
    const id = `node_${String(Date.now())}`;
    const nextNode: Node<RFNodeData> = {
      id,
      type: "praxiaNode",
      position: { x: 180 + (nodes.length % 4) * 140, y: 90 + (nodes.length % 3) * 110 },
      data: {
        id,
        kind: tpl.kind,
        category: tpl.category,
        label: tpl.label,
        description: tpl.description,
        config: {},
        inputMapping: "{{prev.output}}",
        outputMapping: `{{${tpl.kind}.result}}`,
        isValid: true,
        position: { x: 200, y: 120 },
      },
    };
    setNodes((prev) => [...prev, nextNode]);
    setSelectedNodeId(id);
    setDirty(true);
  };

  const updateSelectedNodeData = (patch: Partial<WorkflowNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((prev) =>
      prev.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n)),
    );
    setDirty(true);
  };

  const removeSelectedNode = () => {
    if (!selectedNodeId) return;
    setNodes((prev) => prev.filter((n) => n.id !== selectedNodeId));
    setEdges((prev) =>
      prev.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId),
    );
    setSelectedNodeId(null);
    setDirty(true);
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Builder Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" size="sm" asChild className="h-8 px-2 text-xs">
            <Link to="/flow">
              <ArrowLeft className="mr-1 size-3.5" />
              Workflows
            </Link>
          </Button>
          <span className="text-sm font-semibold text-foreground">{workflow.name}</span>
          <StatusBadge status={workflow.status} />
          <Badge variant="outline" className="text-[11px] font-normal">
            {dirty ? "Unsaved edits" : "Saved"}
          </Badge>
          {invalidCount > 0 || triggerCount === 0 ? (
            <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[11px] text-amber-800">
              <AlertCircle className="mr-1 size-3" />
              {triggerCount === 0 ? "Needs a trigger" : `${invalidCount} step(s) need attention`}
            </Badge>
          ) : (
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-[11px] text-emerald-700">
              <CheckCircle2 className="mr-1 size-3" />
              {nodes.length} valid step(s)
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={validateMutation.isPending}
            onClick={() => {
              validateMutation.mutate();
            }}
          >
            <ShieldCheck className="mr-1.5 size-3.5" />
            {validateMutation.isPending ? "Checking..." : "Validate"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!canWrite || saveMutation.isPending}
            onClick={() => {
              saveMutation.mutate();
            }}
          >
            <Save className="mr-1.5 size-3.5" />
            Save
          </Button>
          <Button
            size="sm"
            disabled={!canWrite || runMutation.isPending || saveMutation.isPending}
            onClick={() => {
              runMutation.mutate();
            }}
          >
            <Play className="mr-1.5 size-3.5" />
            {runMutation.isPending ? "Running..." : "Run workflow"}
          </Button>
        </div>
      </div>

      {validationState && (validationState.errors.length > 0 || validationState.warnings.length > 0) ? (
        <div
          className={`rounded-md border px-3 py-2 text-xs ${
            validationState.valid
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {validationState.errors.map((err, i) => (
            <div key={`err-${String(i)}`}>Error: {err}</div>
          ))}
          {validationState.warnings.map((warn, i) => (
            <div key={`warn-${String(i)}`}>Warning: {warn}</div>
          ))}
        </div>
      ) : null}

      {/* Main 3-Panel Studio */}
      <div className="grid min-h-[540px] flex-1 gap-3 lg:grid-cols-12">
        {/* Left: Step Palette */}
        <div className="rounded-lg border border-border bg-card lg:col-span-3 xl:col-span-2">
          <div className="border-b border-border px-3 py-2 text-xs font-semibold">
            Add Steps
          </div>
          <ScrollArea className="h-[220px] p-2 lg:h-[calc(100vh-12rem)]">
            <div className="space-y-3">
              {(["trigger", "action", "logic"] as const).map((cat) => (
                <div key={cat} className="space-y-1">
                  <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {cat}s
                  </div>
                  {NODE_PALETTE.filter((n) => n.category === cat).map((item) => (
                    <button
                      key={item.kind}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => {
                        addPaletteNode(item);
                      }}
                      className="flex w-full items-center justify-between rounded border border-border bg-background px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted disabled:opacity-50"
                    >
                      <span className="truncate font-medium">{item.label}</span>
                      <Plus className="size-3 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>

        {/* Center: Interactive Canvas */}
        <div className="min-h-[380px] overflow-hidden rounded-lg border border-border bg-white lg:col-span-6 xl:col-span-7">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={(changes) => {
              onNodesChange(changes);
              if (changes.some((c) => c.type === "position")) setDirty(true);
            }}
            onEdgesChange={(changes) => {
              onEdgesChange(changes);
              setDirty(true);
            }}
            onConnect={(params: Connection) => {
              setEdges((eds) => addEdge(params, eds));
              setDirty(true);
            }}
            onNodeClick={(_, node) => {
              setSelectedNodeId(node.id);
            }}
            fitView
          >
            <Background gap={18} size={1} color="#e4e4e7" />
            <Controls />
            <MiniMap pannable zoomable nodeColor="#cbd5e1" />
          </ReactFlow>
        </div>

        {/* Right: Step Inspector */}
        <div className="rounded-lg border border-border bg-card lg:col-span-3">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-xs font-semibold">Step Settings</span>
            {selectedNode && canWrite ? (
              <Button
                variant="ghost"
                size="icon"
                className="size-6 text-destructive"
                aria-label="Delete selected step"
                onClick={removeSelectedNode}
              >
                <Trash2 className="size-3.5" />
              </Button>
            ) : null}
          </div>

          {selectedNode ? (
            <div className="space-y-3 p-3 text-xs">
              <div className="flex items-center justify-between">
                <Badge variant="secondary" className="capitalize">
                  {selectedNode.data.category}
                </Badge>
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <CheckCircle2
                    className={`size-3 ${selectedNode.data.isValid ? "text-emerald-600" : "text-amber-500"}`}
                  />
                  {selectedNode.data.isValid ? "Ready" : "Needs attention"}
                </span>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Step Name</label>
                <Input
                  disabled={!canWrite}
                  value={selectedNode.data.label}
                  onChange={(e) => {
                    updateSelectedNodeData({ label: e.target.value });
                  }}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">What it does</label>
                <Textarea
                  rows={2}
                  disabled={!canWrite}
                  value={selectedNode.data.description}
                  onChange={(e) => {
                    updateSelectedNodeData({ description: e.target.value });
                  }}
                  className="text-xs"
                />
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2">
                <span className="font-medium">Step enabled / valid</span>
                <Switch
                  disabled={!canWrite}
                  checked={selectedNode.data.isValid}
                  onCheckedChange={(checked) => {
                    updateSelectedNodeData({ isValid: checked });
                  }}
                />
              </div>

              {(selectedNode.data.kind === "process_document" ||
                selectedNode.data.kind === "summarize_document" ||
                selectedNode.data.kind === "extract_information" ||
                selectedNode.data.kind === "classify_content") ? (
                <div className="space-y-2 border-t border-border pt-2">
                  <label className="font-medium">Target Document</label>
                  <Select
                    disabled={!canWrite}
                    value={selectedNode.data.config.document_id ?? "none"}
                    onValueChange={(val) => {
                      updateSelectedNodeData({
                        config: {
                          ...selectedNode.data.config,
                          document_id: val === "none" ? "" : val,
                        },
                      });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Use trigger/project document" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Latest trigger or project doc</SelectItem>
                      {documents.map((doc) => (
                        <SelectItem key={doc.id} value={doc.id}>
                          {doc.filename}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedNode.data.kind === "extract_information" ? (
                    <Input
                      disabled={!canWrite}
                      value={selectedNode.data.config.fields ?? ""}
                      placeholder="Fields (comma-separated, e.g. dates, amounts)"
                      onChange={(e) => {
                        updateSelectedNodeData({
                          config: { ...selectedNode.data.config, fields: e.target.value },
                        });
                      }}
                      className="h-8 text-xs"
                    />
                  ) : null}
                  {selectedNode.data.kind === "classify_content" ? (
                    <Input
                      disabled={!canWrite}
                      value={selectedNode.data.config.categories ?? ""}
                      placeholder="Categories (e.g. legal, finance, ops)"
                      onChange={(e) => {
                        updateSelectedNodeData({
                          config: { ...selectedNode.data.config, categories: e.target.value },
                        });
                      }}
                      className="h-8 text-xs"
                    />
                  ) : null}
                  {selectedNode.data.kind === "summarize_document" ? (
                    <Input
                      disabled={!canWrite}
                      value={selectedNode.data.config.instructions ?? ""}
                      placeholder="Summary focus instructions..."
                      onChange={(e) => {
                        updateSelectedNodeData({
                          config: { ...selectedNode.data.config, instructions: e.target.value },
                        });
                      }}
                      className="h-8 text-xs"
                    />
                  ) : null}
                </div>
              ) : null}

              {selectedNode.data.kind === "generate_text" ? (
                <div className="space-y-1 border-t border-border pt-2">
                  <label className="font-medium">AI Prompt</label>
                  <Textarea
                    rows={3}
                    disabled={!canWrite}
                    value={selectedNode.data.config.prompt ?? ""}
                    placeholder="Enter instructions for Groq AI generation..."
                    onChange={(e) => {
                      updateSelectedNodeData({
                        config: { ...selectedNode.data.config, prompt: e.target.value },
                      });
                    }}
                    className="text-xs"
                  />
                </div>
              ) : null}

              {selectedNode.data.kind === "run_analysis" ? (
                <div className="space-y-2 border-t border-border pt-2">
                  <label className="font-medium">Target Dataset</label>
                  <Select
                    disabled={!canWrite}
                    value={selectedNode.data.config.dataset_id ?? "none"}
                    onValueChange={(val) => {
                      updateSelectedNodeData({
                        config: {
                          ...selectedNode.data.config,
                          dataset_id: val === "none" ? "" : val,
                        },
                      });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Use trigger/project dataset" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Latest trigger or project dataset</SelectItem>
                      {datasets.map((ds) => (
                        <SelectItem key={ds.id} value={ds.id}>
                          {ds.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              {selectedNode.data.kind === "execute_agent" ? (
                <div className="space-y-2 border-t border-border pt-2">
                  <label className="font-medium">Select Agent</label>
                  <Select
                    disabled={!canWrite}
                    value={selectedNode.data.config.agent_id ?? "none"}
                    onValueChange={(val) => {
                      updateSelectedNodeData({
                        config: {
                          ...selectedNode.data.config,
                          agent_id: val === "none" ? "" : val,
                        },
                      });
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Pick agent" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Project default agent</SelectItem>
                      {agents.map((ag) => (
                        <SelectItem key={ag.id} value={ag.id}>
                          {ag.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    disabled={!canWrite}
                    value={selectedNode.data.config.task ?? ""}
                    placeholder="Task prompt for the agent..."
                    onChange={(e) => {
                      updateSelectedNodeData({
                        config: { ...selectedNode.data.config, task: e.target.value },
                      });
                    }}
                    className="h-8 text-xs"
                  />
                </div>
              ) : null}

              {selectedNode.data.kind === "http_request" ? (
                <div className="space-y-1 border-t border-border pt-2">
                  <label className="font-medium">Endpoint URL (https://...)</label>
                  <Input
                    disabled={!canWrite}
                    value={selectedNode.data.config.url ?? ""}
                    placeholder="https://api.example.com/webhook"
                    onChange={(e) => {
                      updateSelectedNodeData({
                        config: { ...selectedNode.data.config, url: e.target.value },
                      });
                    }}
                    className="h-8 text-xs"
                  />
                </div>
              ) : null}

              {selectedNode.data.kind === "condition" ? (
                <div className="space-y-1 border-t border-border pt-2">
                  <label className="font-medium">Condition Expression</label>
                  <Input
                    disabled={!canWrite}
                    value={selectedNode.data.config.condition ?? ""}
                    placeholder="e.g. status == ready"
                    onChange={(e) => {
                      updateSelectedNodeData({
                        config: { ...selectedNode.data.config, condition: e.target.value },
                      });
                    }}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              ) : null}

              {selectedNode.data.kind === "send_email" ? (
                <div className="space-y-2 border-t border-border pt-2">
                  <label className="font-medium">Notification Subject</label>
                  <Input
                    disabled={!canWrite}
                    value={selectedNode.data.config.subject ?? ""}
                    placeholder="Workflow notification title"
                    onChange={(e) => {
                      updateSelectedNodeData({
                        config: { ...selectedNode.data.config, subject: e.target.value },
                      });
                    }}
                    className="h-8 text-xs"
                  />
                </div>
              ) : null}

              <ResourceDetailsPanel
                title="Advanced data mapping"
                description="Input & output variable templates"
              >
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <label className="font-medium">Input Mapping</label>
                    <Input
                      disabled={!canWrite}
                      value={selectedNode.data.inputMapping}
                      onChange={(e) => {
                        updateSelectedNodeData({ inputMapping: e.target.value });
                      }}
                      className="h-8 font-mono text-[11px]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium">Output Mapping</label>
                    <Input
                      disabled={!canWrite}
                      value={selectedNode.data.outputMapping}
                      onChange={(e) => {
                        updateSelectedNodeData({ outputMapping: e.target.value });
                      }}
                      className="h-8 font-mono text-[11px]"
                    />
                  </div>
                </div>
              </ResourceDetailsPanel>
            </div>
          ) : (
            <div className="p-4 text-center text-xs text-muted-foreground">
              Click any step on the canvas to configure it.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
