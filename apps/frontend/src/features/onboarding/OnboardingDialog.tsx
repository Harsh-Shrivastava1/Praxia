import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Compass,
  Database,
  FileText,
  FolderKanban,
  Sparkles,
  Workflow,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Stepper } from "@/components/shared/Stepper";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { type GlobalCreateAction, useAppStore } from "@/stores/useAppStore";
import type { Project } from "@/types/entities";

const ONBOARDING_STEPS = [
  { id: "welcome", label: "Welcome" },
  { id: "workspace", label: "Workspace" },
  { id: "project", label: "First Project" },
  { id: "goal", label: "Choose Goal" },
  { id: "launch", label: "Get Started" },
];

type OnboardingGoal = {
  id: GlobalCreateAction;
  title: string;
  description: string;
  icon: typeof FileText;
};

const GOAL_OPTIONS: OnboardingGoal[] = [
  {
    id: "document",
    title: "Understand documents",
    description: "Upload contracts or PDFs to summarize, ask questions, and extract key facts.",
    icon: FileText,
  },
  {
    id: "dataset",
    title: "Analyze data",
    description: "Upload CSV or Excel sheets to check quality, calculate stats, and build charts.",
    icon: Database,
  },
  {
    id: "research",
    title: "Conduct research",
    description: "Organize questions, collect evidence, verify findings, and draft cited reports.",
    icon: Compass,
  },
  {
    id: "workflow",
    title: "Automate tasks",
    description: "Run an AI agent or connect triggers and actions into a repeatable workflow.",
    icon: Workflow,
  },
  {
    id: "report",
    title: "Create reports",
    description: "Compile finished summaries, charts, and recommendations ready for export.",
    icon: BarChart3,
  },
];

interface OnboardingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: Project[];
}

export function OnboardingDialog({ open, onOpenChange, projects }: OnboardingDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { workspaces, activeWorkspace, activeOrganizationId } = useWorkspaceContext();
  const setActiveOrganizationId = useAppStore((s) => s.setActiveOrganizationId);
  const setActiveProjectId = useAppStore((s) => s.setActiveProjectId);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const [step, setStep] = useState(0);
  const [wsName, setWsName] = useState("");
  const [wsDesc, setWsDesc] = useState("");
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? "");
  const [selectedGoal, setSelectedGoal] = useState<GlobalCreateAction>("document");

  const createWorkspaceMutation = useMutation({
    mutationFn: () =>
      praxiaService.workspace.create({
        name: wsName.trim(),
        description: wsDesc.trim() || "Primary team workspace.",
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspace.all });
      setActiveOrganizationId(created.id);
      toast.success(`Workspace "${created.name}" ready.`);
      setStep(2);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not create workspace.");
    },
  });

  const createProjectMutation = useMutation({
    mutationFn: () =>
      praxiaService.projects.create(activeOrganizationId, {
        name: projName.trim(),
        description:
          projDesc.trim() || "Workspace project grouping files, analysis, and outputs.",
        color: "#1d4ed8",
        visibility: "workspace",
        memberIds: [],
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(activeOrganizationId) });
      setSelectedProjectId(created.id);
      setActiveProjectId(created.id);
      toast.success(`Project "${created.name}" created.`);
      setStep(3);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not create project.");
    },
  });

  const handleLaunch = () => {
    const resolvedProjectId = selectedProjectId || projects[0]?.id || undefined;
    if (resolvedProjectId) {
      setActiveProjectId(resolvedProjectId);
    }
    completeOnboarding();
    if (resolvedProjectId && selectedGoal === "project") {
      void navigate(`/projects/${resolvedProjectId}`);
      return;
    }
    openGlobalCreate(selectedGoal, { projectId: resolvedProjectId });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            Welcome to Praxia
          </DialogTitle>
          <DialogDescription>
            One connected workspace to turn documents, spreadsheets, and research into finished reports and automations.
          </DialogDescription>
        </DialogHeader>

        <Stepper steps={ONBOARDING_STEPS} activeIndex={step} onSelectStep={setStep} />

        <div className="min-h-[230px] py-2 text-xs">
          {step === 0 ? (
            <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
              <h3 className="text-sm font-semibold text-foreground">
                How Praxia organizes your work
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-md border border-border bg-card p-3">
                  <FolderKanban className="size-4 text-primary" />
                  <div className="mt-2 font-semibold text-foreground">1. Start a Project</div>
                  <p className="mt-0.5 text-muted-foreground">
                    Projects keep documents, spreadsheets, research, and reports grouped together.
                  </p>
                </div>
                <div className="rounded-md border border-border bg-card p-3">
                  <Bot className="size-4 text-primary" />
                  <div className="mt-2 font-semibold text-foreground">2. Analyze & Automate</div>
                  <p className="mt-0.5 text-muted-foreground">
                    Ask questions, verify metrics, or set up simple AI automations.
                  </p>
                </div>
                <div className="rounded-md border border-border bg-card p-3">
                  <BarChart3 className="size-4 text-primary" />
                  <div className="mt-2 font-semibold text-foreground">3. Export Outputs</div>
                  <p className="mt-0.5 text-muted-foreground">
                    Compile finished briefings and download PDF, DOCX, Excel, or CSV deliverables.
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-3">
              {workspaces.length > 0 && activeWorkspace ? (
                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                  <div className="font-semibold text-foreground">
                    Active Workspace: {activeWorkspace.name}
                  </div>
                  <p className="text-muted-foreground">{activeWorkspace.description}</p>
                  <p className="text-[11px] text-muted-foreground">
                    You can continue with this workspace or create another workspace below.
                  </p>
                </div>
              ) : null}

              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="font-medium text-foreground">
                  {workspaces.length > 0 ? "Or create another workspace" : "Create your first workspace"}
                </div>
                <Input
                  value={wsName}
                  onChange={(e) => {
                    setWsName(e.target.value);
                  }}
                  placeholder="Workspace name (e.g., Acme Operations)"
                />
                <Textarea
                  rows={2}
                  value={wsDesc}
                  onChange={(e) => {
                    setWsDesc(e.target.value);
                  }}
                  placeholder="What will your team work on here?"
                />
                {wsName.trim().length >= 2 ? (
                  <Button
                    size="sm"
                    disabled={createWorkspaceMutation.isPending}
                    onClick={() => {
                      createWorkspaceMutation.mutate();
                    }}
                  >
                    {createWorkspaceMutation.isPending ? "Creating..." : "Create & use workspace"}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-3">
              {projects.length > 0 ? (
                <div className="space-y-2">
                  <label className="font-medium">Use an existing project</label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {projects.slice(0, 4).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(p.id);
                        }}
                        className={`flex items-center gap-2 rounded-md border p-2.5 text-left transition-colors ${
                          selectedProjectId === p.id
                            ? "border-primary bg-primary/5"
                            : "border-border hover:bg-muted/40"
                        }`}
                      >
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-foreground">{p.name}</div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {p.documentCount} docs · {p.datasetCount} datasets
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="font-medium text-foreground">
                  {projects.length > 0 ? "Or create a fresh project" : "Create your first project"}
                </div>
                <Input
                  value={projName}
                  onChange={(e) => {
                    setProjName(e.target.value);
                  }}
                  placeholder="Project name (e.g., Q1 Vendor Review)"
                />
                <Input
                  value={projDesc}
                  onChange={(e) => {
                    setProjDesc(e.target.value);
                  }}
                  placeholder="Short goal (optional)"
                />
                {projName.trim().length >= 2 && activeOrganizationId ? (
                  <Button
                    size="sm"
                    disabled={createProjectMutation.isPending}
                    onClick={() => {
                      createProjectMutation.mutate();
                    }}
                  >
                    {createProjectMutation.isPending ? "Creating..." : "Create project"}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-2">
              <div className="font-medium text-foreground">What would you like to do first?</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {GOAL_OPTIONS.map((goal) => {
                  const Icon = goal.icon;
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      onClick={() => {
                        setSelectedGoal(goal.id);
                      }}
                      className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors ${
                        selectedGoal === goal.id
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                      <div>
                        <div className="font-semibold text-foreground">{goal.title}</div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {goal.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {step === 4 ? (
            <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="text-sm font-semibold text-foreground">Ready to begin</div>
              <p className="text-muted-foreground">
                We will open the guided workflow for{" "}
                <strong>
                  {GOAL_OPTIONS.find((g) => g.id === selectedGoal)?.title ?? "your selected goal"}
                </strong>
                {selectedProjectId || projects[0]
                  ? ` inside "${projects.find((p) => p.id === (selectedProjectId || projects[0]?.id))?.name ?? "your project"}"`
                  : ""}
                .
              </p>
              <p className="text-[11px] text-muted-foreground">
                Tip: You can always click <strong>+ Create</strong> or <strong>Ask AI</strong> in the top bar from any page.
              </p>
            </div>
          ) : null}
        </div>

        <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              completeOnboarding();
            }}
          >
            Skip for now
          </Button>
          <div className="flex items-center gap-2">
            {step > 0 ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setStep((s) => Math.max(0, s - 1));
                }}
              >
                Back
              </Button>
            ) : null}
            {step < ONBOARDING_STEPS.length - 1 ? (
              <Button
                type="button"
                disabled={step === 1 && !activeOrganizationId}
                onClick={() => {
                  setStep((s) => Math.min(ONBOARDING_STEPS.length - 1, s + 1));
                }}
              >
                Continue
              </Button>
            ) : (
              <Button type="button" onClick={handleLaunch}>
                Start guided workflow
                <ArrowRight className="ml-1.5 size-3.5" />
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
