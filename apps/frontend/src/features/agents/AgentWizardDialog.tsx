import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderKanban } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { Stepper } from "@/components/shared/Stepper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { AIProviderId, AgentCategory, Dataset, Document, Project } from "@/types/entities";

const MODELS_BY_PROVIDER: Record<AIProviderId, string[]> = {
  groq: [
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
    "allam-2-7b",
  ],
  openai: ["gpt-4o", "gpt-4o-mini"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash"],
  anthropic: ["claude-3-7-sonnet", "claude-3-5-haiku"],
};

const TOOL_OPTIONS = [
  { id: "document_search", label: "Search & read project documents" },
  { id: "data_analysis", label: "Inspect datasets & compute metrics" },
  { id: "research_search", label: "Review research sources & findings" },
  { id: "report_generation", label: "Draft & compile reports" },
  { id: "workflow_execution", label: "Trigger automations" },
];

const WIZARD_STEPS = [
  { id: "basics", label: "Basics" },
  { id: "instructions", label: "Instructions" },
  { id: "knowledge", label: "Knowledge" },
  { id: "tools", label: "Tools & Access" },
  { id: "review", label: "Review & Test" },
];

interface AgentWizardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  projects: Project[];
  documents: Document[];
  datasets: Dataset[];
  defaultProjectId?: string;
}

export function AgentWizardDialog({
  open,
  onOpenChange,
  organizationId,
  projects,
  documents,
  datasets,
  defaultProjectId,
}: AgentWizardDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<AgentCategory>("documents");
  const [roleTitle, setRoleTitle] = useState("Workspace Specialist");
  const [objectives, setObjectives] = useState("");
  const [systemInstructions, setSystemInstructions] = useState("");
  const [responseBehavior, setResponseBehavior] = useState("Concise executive summary with cited sources.");
  const [provider, setProvider] = useState<AIProviderId>("groq");
  const [model, setModel] = useState(MODELS_BY_PROVIDER.groq[0] ?? "openai/gpt-oss-120b");
  const [temperature, setTemperature] = useState(0.2);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [projectId, setProjectId] = useState<string>(defaultProjectId || projects[0]?.id || "none");
  const [changeProject, setChangeProject] = useState(false);
  const [attachedDocumentIds, setAttachedDocumentIds] = useState<string[]>([]);
  const [attachedDatasetIds, setAttachedDatasetIds] = useState<string[]>([]);
  const [allowedTools, setAllowedTools] = useState<string[]>(["document_search"]);
  const [workspaceAccess, setWorkspaceAccess] = useState<"current" | "project_only">("project_only");
  const [requiresApproval, setRequiresApproval] = useState(true);

  useEffect(() => {
    if (!open) return;
    setProjectId(defaultProjectId || projects[0]?.id || "none");
    setChangeProject(false);
    setStep(0);
  }, [open, defaultProjectId, projects]);

  const { data: aiStatus } = useQuery({
    queryKey: queryKeys.ai.status,
    queryFn: () => praxiaService.ai.getStatus(false),
    enabled: open,
  });

  useEffect(() => {
    if (!open || !aiStatus?.groq.default_model) return;
    if (provider === "groq") {
      setModel(aiStatus.groq.default_model);
    }
  }, [open, aiStatus?.groq.default_model, provider]);

  const createMutation = useMutation({
    mutationFn: (status: "active" | "draft") =>
      praxiaService.agents.create(organizationId, {
        projectId: projectId === "none" ? null : projectId,
        name: name.trim(),
        description: description.trim() || "Configured specialized workspace agent.",
        category,
        iconName: "Bot",
        roleTitle: roleTitle.trim() || "Workspace Specialist",
        objectives: objectives.trim() || "Execute workspace tasks accurately within assigned scope.",
        systemInstructions:
          systemInstructions.trim() || "Operate strictly within attached knowledge and cite sources clearly.",
        responseBehavior,
        provider,
        model,
        temperature,
        maxTokens,
        attachedDocumentIds,
        attachedDatasetIds,
        allowedTools,
        workspaceAccess,
        requiresApproval,
        status,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.all(organizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(organizationId) });
      toast.success(`Agent "${created.name}" created. Ready to test!`);
      setStep(0);
      setName("");
      setDescription("");
      setObjectives("");
      setSystemInstructions("");
      onOpenChange(false);
      void navigate(`/agents/${created.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create agent.");
    },
  });

  const selectedProject = projects.find((p) => p.id === projectId);
  const showLockedChip = Boolean(defaultProjectId) && Boolean(selectedProject) && !changeProject;
  const canAdvance = step !== 0 || name.trim().length >= 2;

  const projectDocs = projectId !== "none" ? documents.filter((d) => d.projectId === projectId) : documents;
  const otherDocs = projectId !== "none" ? documents.filter((d) => d.projectId !== projectId) : [];
  const orderedDocs = [...projectDocs, ...otherDocs];

  const projectDatasets = projectId !== "none" ? datasets.filter((d) => d.projectId === projectId) : datasets;
  const otherDatasets = projectId !== "none" ? datasets.filter((d) => d.projectId !== projectId) : [];
  const orderedDatasets = [...projectDatasets, ...otherDatasets];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create AI Agent</DialogTitle>
          <DialogDescription>
            Describe what the assistant should help with and which files it can use. Technical settings use safe defaults.
          </DialogDescription>
        </DialogHeader>

        <Stepper
          steps={WIZARD_STEPS}
          activeIndex={step}
          onSelectStep={(idx) => {
            if (idx <= step || name.trim().length >= 2) {
              setStep(idx);
            }
          }}
        />

        <div className="min-h-[260px] space-y-4 py-1">
          {step === 0 ? (
            <div className="space-y-3">
              {showLockedChip && selectedProject ? (
                <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
                  <span className="flex items-center gap-2">
                    <FolderKanban className="size-3.5 text-primary" />
                    <span>
                      Linked to project <strong>{selectedProject.name}</strong>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setChangeProject(true);
                    }}
                    className="font-medium text-primary hover:underline"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-medium">Project context</label>
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Workspace-wide (no single project)</SelectItem>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Agent name *</label>
                  <Input
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                    }}
                    placeholder="e.g., Contract Risk Reviewer"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Primary purpose</label>
                  <Select
                    value={category}
                    onValueChange={(v) => {
                      setCategory(v as AgentCategory);
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="documents">Review documents</SelectItem>
                      <SelectItem value="data">Analyze datasets</SelectItem>
                      <SelectItem value="research">Synthesize research</SelectItem>
                      <SelectItem value="reporting">Draft reports</SelectItem>
                      <SelectItem value="workflow">Automate operations</SelectItem>
                      <SelectItem value="support">Team support</SelectItem>
                      <SelectItem value="custom">Custom specialist</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">What does this agent do?</label>
                <Textarea
                  rows={3}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                  }}
                  placeholder="Describe the agent's job in plain English..."
                />
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Goals & behavior instructions</label>
                <Textarea
                  rows={4}
                  value={systemInstructions}
                  onChange={(e) => {
                    setSystemInstructions(e.target.value);
                  }}
                  placeholder="Example: Review uploaded contracts, flag unusual liability clauses, and cite page numbers."
                  className="text-xs"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Role focus</label>
                  <Input
                    value={roleTitle}
                    onChange={(e) => {
                      setRoleTitle(e.target.value);
                    }}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Preferred response style</label>
                  <Input
                    value={responseBehavior}
                    onChange={(e) => {
                      setResponseBehavior(e.target.value);
                    }}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <ResourceDetailsPanel
                title="Advanced model settings"
                description={`Defaults to ${provider} / ${model} (temp ${temperature.toFixed(1)})`}
              >
                <div className="space-y-3">
                  {aiStatus ? (
                    <div className="rounded border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
                      {aiStatus.groq.ready
                        ? `Groq connected (${aiStatus.groq.default_model ?? "ready"}).`
                        : `Groq note: ${aiStatus.groq.reason ?? "GROQ_API_KEY not configured yet — you can save and configure later."}`}
                    </div>
                  ) : null}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">AI Provider</label>
                      <Select
                        value={provider}
                        onValueChange={(v) => {
                          const nextProv = v as AIProviderId;
                          setProvider(nextProv);
                          setModel(MODELS_BY_PROVIDER[nextProv][0] ?? "");
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="groq">Groq</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Model</label>
                      <Select value={model} onValueChange={setModel}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(provider === "groq" &&
                          aiStatus?.groq.default_model &&
                          !MODELS_BY_PROVIDER.groq.includes(aiStatus.groq.default_model)
                            ? [aiStatus.groq.default_model, ...MODELS_BY_PROVIDER.groq]
                            : MODELS_BY_PROVIDER[provider]
                          ).map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">Creativity (Temperature)</span>
                        <span className="font-mono">{temperature.toFixed(2)}</span>
                      </div>
                      <Slider
                        min={0}
                        max={1}
                        step={0.05}
                        value={[temperature]}
                        onValueChange={(vals) => {
                          setTemperature(vals[0] ?? 0.2);
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">Max Output Tokens</label>
                      <Input
                        type="number"
                        value={maxTokens}
                        onChange={(e) => {
                          setMaxTokens(Number(e.target.value) || 2048);
                        }}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </ResourceDetailsPanel>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Select specific documents and datasets this agent can reference ({selectedProject ? `showing "${selectedProject.name}" first` : "workspace items"}).
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Documents ({attachedDocumentIds.length})</label>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto rounded border border-border p-2.5">
                    {orderedDocs.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No documents uploaded yet.</p>
                    ) : (
                      orderedDocs.map((d) => (
                        <label key={d.id} className="flex cursor-pointer items-center gap-2 text-xs">
                          <Checkbox
                            checked={attachedDocumentIds.includes(d.id)}
                            onCheckedChange={(checked) => {
                              setAttachedDocumentIds((prev) =>
                                checked ? [...prev, d.id] : prev.filter((id) => id !== d.id),
                              );
                            }}
                          />
                          <span className="truncate">{d.filename}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Datasets ({attachedDatasetIds.length})</label>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto rounded border border-border p-2.5">
                    {orderedDatasets.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No datasets uploaded yet.</p>
                    ) : (
                      orderedDatasets.map((ds) => (
                        <label key={ds.id} className="flex cursor-pointer items-center gap-2 text-xs">
                          <Checkbox
                            checked={attachedDatasetIds.includes(ds.id)}
                            onCheckedChange={(checked) => {
                              setAttachedDatasetIds((prev) =>
                                checked ? [...prev, ds.id] : prev.filter((id) => id !== ds.id),
                              );
                            }}
                          />
                          <span className="truncate">{ds.name}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-medium">Allowed capabilities</label>
                <div className="space-y-2 rounded-md border border-border p-3">
                  {TOOL_OPTIONS.map((tool) => (
                    <label key={tool.id} className="flex cursor-pointer items-center gap-2.5 text-xs">
                      <Checkbox
                        checked={allowedTools.includes(tool.id)}
                        onCheckedChange={(checked) => {
                          setAllowedTools((prev) =>
                            checked ? [...prev, tool.id] : prev.filter((id) => id !== tool.id),
                          );
                        }}
                      />
                      <span className="font-medium text-foreground">{tool.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Data access boundary</label>
                  <Select
                    value={workspaceAccess}
                    onValueChange={(v) => {
                      setWorkspaceAccess(v as "current" | "project_only");
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="project_only">Project resources only</SelectItem>
                      <SelectItem value="current">All accessible workspace items</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                  <div>
                    <div className="text-xs font-medium">Ask before acting</div>
                    <div className="text-[11px] text-muted-foreground">
                      Require human approval before finishing actions
                    </div>
                  </div>
                  <Switch checked={requiresApproval} onCheckedChange={setRequiresApproval} />
                </div>
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-3 rounded-md border border-border bg-muted/20 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{name || "Untitled Agent"}</span>
                <Badge variant="outline" className="capitalize">
                  {category}
                </Badge>
              </div>
              <p className="text-muted-foreground">{description || "Specialized workspace assistant."}</p>
              <div className="grid gap-2 pt-2 sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Project:</span>{" "}
                  {selectedProject ? selectedProject.name : "Workspace-wide"}
                </div>
                <div>
                  <span className="text-muted-foreground">Approval gate:</span>{" "}
                  {requiresApproval ? "Enabled (asks before acting)" : "Automatic"}
                </div>
                <div>
                  <span className="text-muted-foreground">Attached knowledge:</span>{" "}
                  {attachedDocumentIds.length} docs, {attachedDatasetIds.length} datasets
                </div>
                <div>
                  <span className="text-muted-foreground">Model runtime:</span> {provider} / {model}
                </div>
              </div>
              <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
                Next step: Click &ldquo;Create &amp; test agent&rdquo; to open the testing console and try a sample prompt.
              </p>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={step === 0}
            onClick={() => {
              setStep((s) => Math.max(0, s - 1));
            }}
          >
            Back
          </Button>
          <div className="flex items-center gap-2">
            {step < WIZARD_STEPS.length - 1 ? (
              <Button
                type="button"
                disabled={!canAdvance}
                onClick={() => {
                  setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
                }}
              >
                Next
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!name.trim() || createMutation.isPending}
                  onClick={() => {
                    createMutation.mutate("draft");
                  }}
                >
                  Save draft
                </Button>
                <Button
                  type="button"
                  disabled={!name.trim() || createMutation.isPending}
                  onClick={() => {
                    createMutation.mutate("active");
                  }}
                >
                  {createMutation.isPending ? "Creating..." : "Create & test agent"}
                </Button>
              </>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
