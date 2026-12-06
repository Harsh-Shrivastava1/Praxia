import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderKanban, Play, Sparkles, Workflow as WorkflowIcon } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type {
  Project,
  WorkflowEdgeData,
  WorkflowNodeData,
  WorkflowTemplate,
  WorkflowTriggerType,
} from "@/types/entities";

const WIZARD_STEPS = [
  { id: "trigger", label: "When to run" },
  { id: "actions", label: "What to do" },
  { id: "details", label: "Details" },
  { id: "review", label: "Test & save" },
];

const TRIGGER_CHOICES: Array<{
  type: WorkflowTriggerType;
  nodeKind: WorkflowNodeData["kind"];
  label: string;
  description: string;
}> = [
  {
    type: "document_uploaded",
    nodeKind: "document_uploaded",
    label: "When a document is uploaded",
    description: "Starts automatically whenever a file is added",
  },
  {
    type: "dataset_created",
    nodeKind: "dataset_created",
    label: "When a dataset is added",
    description: "Starts when a new CSV or Excel table arrives",
  },
  {
    type: "manual",
    nodeKind: "manual_trigger",
    label: "Run on demand",
    description: "Trigger manually whenever your team is ready",
  },
  {
    type: "schedule",
    nodeKind: "schedule_trigger",
    label: "On a schedule",
    description: "Runs automatically on a recurring cadence",
  },
  {
    type: "webhook",
    nodeKind: "webhook_trigger",
    label: "From an external webhook",
    description: "Triggered via signed HTTP webhook request",
  },
];

const ACTION_CHOICES: Array<{
  kind: WorkflowNodeData["kind"];
  label: string;
  description: string;
}> = [
  {
    kind: "process_document",
    label: "Process & summarize document",
    description: "Extract readable text, outline, and key findings",
  },
  {
    kind: "run_analysis",
    label: "Analyze spreadsheet data",
    description: "Profile quality, statistics, and trends",
  },
  {
    kind: "execute_agent",
    label: "Ask an AI agent to review",
    description: "Run an AI agent against the project inputs",
  },
  {
    kind: "generate_report",
    label: "Create a finished report",
    description: "Compile summary and findings into Outputs",
  },
  {
    kind: "send_email",
    label: "Notify team / send alert",
    description: "Record completion notification in the workspace",
  },
];

function buildGraphFromGuidedSelections(
  triggerType: WorkflowTriggerType,
  actions: WorkflowNodeData["kind"][],
  includeCondition: boolean,
  requireApproval: boolean,
): { nodes: WorkflowNodeData[]; edges: WorkflowEdgeData[] } {
  const triggerDef = TRIGGER_CHOICES.find((t) => t.type === triggerType) ?? {
    type: "manual" as const,
    nodeKind: "manual_trigger" as const,
    label: "Run on demand",
    description: "Trigger manually whenever your team is ready",
  };
  const nodes: WorkflowNodeData[] = [];
  const edges: WorkflowEdgeData[] = [];

  const ts = String(Date.now());
  const addNode = (
    kind: WorkflowNodeData["kind"],
    category: WorkflowNodeData["category"],
    label: string,
    description: string,
  ) => {
    const idx = nodes.length;
    const id = `node_${ts}_${String(idx + 1)}`;
    nodes.push({
      id,
      kind,
      category,
      label,
      description,
      config: {},
      inputMapping: idx === 0 ? "{{trigger.payload}}" : "{{prev.output}}",
      outputMapping: `{{${kind}.result}}`,
      isValid: true,
      position: { x: 100 + idx * 250, y: 150 },
    });
    if (idx > 0) {
      const prev = nodes[idx - 1];
      if (prev) {
        edges.push({
          id: `edge_${ts}_${String(idx)}`,
          source: prev.id,
          target: id,
        });
      }
    }
  };

  addNode(triggerDef.nodeKind, "trigger", triggerDef.label, triggerDef.description);

  actions.forEach((kind, i) => {
    if (includeCondition && i === 0 && actions.length > 1) {
      addNode(kind, "action", ACTION_CHOICES.find((a) => a.kind === kind)?.label ?? kind, "Step execution");
      addNode("condition", "logic", "Condition check", "Continue only when condition passes");
      return;
    }
    const def = ACTION_CHOICES.find((a) => a.kind === kind);
    addNode(kind, "action", def?.label ?? kind, def?.description ?? "Automated step");
  });

  if (requireApproval) {
    addNode("approval", "logic", "Human review gate", "Pause until team member approves");
  }

  return { nodes, edges };
}

interface SimpleWorkflowWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  projects: Project[];
  templates: WorkflowTemplate[];
  defaultProjectId?: string;
  initialTemplate?: WorkflowTemplate | null;
}

export function SimpleWorkflowWizard({
  open,
  onOpenChange,
  organizationId,
  projects,
  templates,
  defaultProjectId,
  initialTemplate,
}: SimpleWorkflowWizardProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("none");
  const [triggerType, setTriggerType] = useState<WorkflowTriggerType>("document_uploaded");
  const [selectedActions, setSelectedActions] = useState<WorkflowNodeData["kind"][]>([
    "process_document",
    "generate_report",
  ]);
  const [includeCondition, setIncludeCondition] = useState(false);
  const [requireApproval, setRequireApproval] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState<string>(defaultProjectId || projects[0]?.id || "none");
  const [changeProject, setChangeProject] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProjectId(defaultProjectId || projects[0]?.id || "none");
    setChangeProject(false);
    if (initialTemplate) {
      setSelectedTemplateId(initialTemplate.id);
      setTriggerType(initialTemplate.triggerType);
      setName(initialTemplate.name);
      setDescription(initialTemplate.description);
      const actionKinds = initialTemplate.nodes
        .filter((n) => n.category === "action")
        .map((n) => n.kind);
      setSelectedActions(actionKinds.length > 0 ? actionKinds : ["process_document", "generate_report"]);
      setStep(2);
    } else {
      setSelectedTemplateId("none");
      setName("");
      setDescription("");
      setStep(0);
    }
  }, [open, defaultProjectId, initialTemplate, projects]);

  const applyTemplate = (tpl: WorkflowTemplate) => {
    setSelectedTemplateId(tpl.id);
    setTriggerType(tpl.triggerType);
    setName(tpl.name);
    setDescription(tpl.description);
    const actionKinds = tpl.nodes
      .filter((n) => n.category === "action")
      .map((n) => n.kind);
    if (actionKinds.length > 0) {
      setSelectedActions(actionKinds);
    }
  };

  const createMutation = useMutation({
    mutationFn: async (mode: "test" | "canvas") => {
      const tpl = templates.find((t) => t.id === selectedTemplateId);
      const graph = tpl
        ? { nodes: tpl.nodes, edges: tpl.edges }
        : buildGraphFromGuidedSelections(
            triggerType,
            selectedActions,
            includeCondition,
            requireApproval,
          );
      const created = await praxiaService.flow.create(organizationId, {
        name:
          name.trim() ||
          `${TRIGGER_CHOICES.find((t) => t.type === triggerType)?.label ?? "Guided"} automation`,
        description:
          description.trim() ||
          `Guided automation: ${TRIGGER_CHOICES.find((t) => t.type === triggerType)?.label ?? "Trigger"} -> ${selectedActions.length} step(s).`,
        triggerType,
        projectId: projectId === "none" ? null : projectId,
        nodes: graph.nodes,
        edges: graph.edges,
      });

      if (mode === "test") {
        const run = await praxiaService.flow.execute(organizationId, created.id);
        return { created, mode, runStatus: run.status };
      }
      return { created, mode, runStatus: null };
    },
    onSuccess: async ({ created, mode, runStatus }) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(organizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.runs(organizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(organizationId) });
      onOpenChange(false);
      if (mode === "test") {
        toast.success(`Workflow "${created.name}" created & test run finished (${runStatus}).`);
        void navigate("/flow");
      } else {
        toast.success(`Workflow "${created.name}" created. Opening visual canvas.`);
        void navigate(`/flow/${created.id}/builder`);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save workflow.");
    },
  });

  const selectedProject = projects.find((p) => p.id === projectId);
  const showLockedChip = Boolean(defaultProjectId) && Boolean(selectedProject) && !changeProject;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create Guided Workflow</DialogTitle>
          <DialogDescription>
            Choose a trigger and actions in plain language — Praxia wires the steps automatically. You can always customize the visual canvas afterward.
          </DialogDescription>
        </DialogHeader>

        <Stepper steps={WIZARD_STEPS} activeIndex={step} onSelectStep={setStep} />

        <div className="min-h-[270px] space-y-4 py-1">
          {step === 0 ? (
            <div className="space-y-4">
              {templates.length > 0 ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Quick-start from a common template (optional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {templates.map((tpl) => (
                      <Button
                        key={tpl.id}
                        type="button"
                        size="sm"
                        variant={selectedTemplateId === tpl.id ? "default" : "outline"}
                        className="h-7 text-xs"
                        onClick={() => {
                          applyTemplate(tpl);
                        }}
                      >
                        <Sparkles className="mr-1 size-3" />
                        {tpl.name}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2">
                <label className="text-xs font-medium">When should this workflow run?</label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {TRIGGER_CHOICES.map((trig) => (
                    <button
                      key={trig.type}
                      type="button"
                      onClick={() => {
                        setSelectedTemplateId("none");
                        setTriggerType(trig.type);
                      }}
                      className={`rounded-md border p-3 text-left transition-colors ${
                        triggerType === trig.type
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <div className="text-xs font-semibold text-foreground">{trig.label}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">{trig.description}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-medium">What should Praxia do automatically?</label>
                <div className="space-y-2">
                  {ACTION_CHOICES.map((act) => {
                    const checked = selectedActions.includes(act.kind);
                    return (
                      <label
                        key={act.kind}
                        className={`flex cursor-pointer items-start gap-3 rounded-md border p-2.5 text-xs transition-colors ${
                          checked ? "border-primary/40 bg-primary/5" : "border-border hover:bg-muted/40"
                        }`}
                      >
                        <Checkbox
                          checked={checked}
                          className="mt-0.5"
                          onCheckedChange={(isChecked) => {
                            setSelectedTemplateId("none");
                            setSelectedActions((prev) =>
                              isChecked
                                ? [...prev, act.kind]
                                : prev.filter((k) => k !== act.kind),
                            );
                          }}
                        />
                        <div>
                          <div className="font-medium text-foreground">{act.label}</div>
                          <div className="text-[11px] text-muted-foreground">{act.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <ResourceDetailsPanel
                title="Advanced logic options"
                description="Optional approval gates or conditional checks"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">Add condition check</div>
                      <div className="text-[11px] text-muted-foreground">
                        Verify output before moving to downstream actions
                      </div>
                    </div>
                    <Switch checked={includeCondition} onCheckedChange={setIncludeCondition} />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium">Require team approval before completing</div>
                      <div className="text-[11px] text-muted-foreground">
                        Inserts a review gate at the end of the pipeline
                      </div>
                    </div>
                    <Switch checked={requireApproval} onCheckedChange={setRequireApproval} />
                  </div>
                </div>
              </ResourceDetailsPanel>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-3">
              {showLockedChip && selectedProject ? (
                <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
                  <span className="flex items-center gap-2">
                    <FolderKanban className="size-3.5 text-primary" />
                    <span>
                      Connected to project <strong>{selectedProject.name}</strong>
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
                  <label className="text-xs font-medium">Project (optional)</label>
                  <Select value={projectId} onValueChange={setProjectId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">All workspace resources</SelectItem>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium">Workflow name *</label>
                <Input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                  }}
                  placeholder="e.g., Contract Summary & Briefing Flow"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium">Description (optional)</label>
                <Textarea
                  rows={3}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                  }}
                  placeholder="Briefly describe what this automation handles..."
                />
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-3 rounded-md border border-border bg-muted/20 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <WorkflowIcon className="size-4 text-primary" />
                  {name.trim() || "Untitled Workflow"}
                </span>
                <Badge variant="outline" className="capitalize">
                  {triggerType.replace(/_/g, " ")}
                </Badge>
              </div>
              <div className="space-y-1.5 pt-1">
                <div className="font-medium text-foreground">Planned flow:</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary">
                    1. {TRIGGER_CHOICES.find((t) => t.type === triggerType)?.label}
                  </Badge>
                  {selectedActions.map((act, idx) => (
                    <Badge key={act} variant="secondary">
                      {idx + 2}. {ACTION_CHOICES.find((a) => a.kind === act)?.label}
                    </Badge>
                  ))}
                  {requireApproval ? <Badge variant="outline">Human approval</Badge> : null}
                </div>
              </div>
              <p className="border-t border-border pt-2 text-[11px] text-muted-foreground">
                Save and test this automation now, or open the Visual Canvas editor to fine-tune node mappings.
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
          <div className="flex flex-wrap items-center gap-2">
            {step < WIZARD_STEPS.length - 1 ? (
              <Button
                type="button"
                disabled={step === 1 && selectedActions.length === 0}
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
                  disabled={createMutation.isPending}
                  onClick={() => {
                    createMutation.mutate("canvas");
                  }}
                >
                  Open visual canvas
                </Button>
                <Button
                  type="button"
                  disabled={createMutation.isPending}
                  onClick={() => {
                    createMutation.mutate("test");
                  }}
                >
                  <Play className="mr-1.5 size-3.5" />
                  {createMutation.isPending ? "Running..." : "Save & test run"}
                </Button>
              </>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
