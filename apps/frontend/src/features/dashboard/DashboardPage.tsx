import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Compass,
  Database,
  FileText,
  FolderKanban,
  Lightbulb,
  Plus,
  Sparkles,
  Workflow,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { ActivityTimeline } from "@/components/shared/ActivityTimeline";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { type GlobalCreateAction, useAppStore } from "@/stores/useAppStore";
import { formatRelativeTime } from "@/utils/formatters";

const QUICK_GOALS: Array<{
  action: GlobalCreateAction;
  label: string;
  helper: string;
  icon: typeof FileText;
}> = [
  {
    action: "document",
    label: "Upload document",
    helper: "Summarize & ask questions",
    icon: FileText,
  },
  {
    action: "dataset",
    label: "Analyze data",
    helper: "Stats, quality & charts",
    icon: Database,
  },
  {
    action: "research",
    label: "Start research",
    helper: "Organize evidence & report",
    icon: Compass,
  },
  {
    action: "agent",
    label: "Create AI agent",
    helper: "Guided assistant setup",
    icon: Bot,
  },
  {
    action: "workflow",
    label: "Build workflow",
    helper: "Automate repeatable steps",
    icon: Workflow,
  },
  {
    action: "report",
    label: "Generate report",
    helper: "Export PDF, Word, or Excel",
    icon: BarChart3,
  },
];

export default function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActiveOrganizationId = useAppStore((s) => s.setActiveOrganizationId);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const onboardingCompleted = useAppStore((s) => s.onboardingCompleted);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const recentItems = useAppStore((s) => s.recentItems);
  const setAssistantDrawerOpen = useAppStore((s) => s.setAssistantDrawerOpen);

  const {
    workspaces,
    activeWorkspace,
    activeOrganizationId,
    canWrite,
    isLoading: workspacesLoading,
  } = useWorkspaceContext();
  const { activeProject } = useActiveProjectContext();

  const [newWsName, setNewWsName] = useState("");
  const [newWsDesc, setNewWsDesc] = useState("");

  const createWorkspaceMutation = useMutation({
    mutationFn: () =>
      praxiaService.workspace.create({
        name: newWsName.trim(),
        description: newWsDesc.trim(),
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspace.all });
      setActiveOrganizationId(created.id);
      toast.success(`Workspace "${created.name}" created.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create workspace.");
    },
  });

  const hasOrg = Boolean(activeOrganizationId);

  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: praxiaService.user.getProfile,
  });
  const {
    data: docs = [],
    isLoading: docsLoading,
    isError: docsError,
    error: docsErrorObj,
    refetch: refetchDocs,
  } = useQuery({
    queryKey: queryKeys.docs.all(activeOrganizationId),
    queryFn: () => praxiaService.docs.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: datasets = [] } = useQuery({
    queryKey: queryKeys.data.all(activeOrganizationId),
    queryFn: () => praxiaService.data.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: research = [] } = useQuery({
    queryKey: queryKeys.research.all(activeOrganizationId),
    queryFn: () => praxiaService.research.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: agents = [] } = useQuery({
    queryKey: queryKeys.agents.all(activeOrganizationId),
    queryFn: () => praxiaService.agents.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: agentRuns = [] } = useQuery({
    queryKey: queryKeys.agents.runs(activeOrganizationId),
    queryFn: () => praxiaService.agents.listRuns(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: workflows = [] } = useQuery({
    queryKey: queryKeys.flow.all(activeOrganizationId),
    queryFn: () => praxiaService.flow.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: flowRuns = [] } = useQuery({
    queryKey: queryKeys.flow.runs(activeOrganizationId),
    queryFn: () => praxiaService.flow.listRuns(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: reports = [] } = useQuery({
    queryKey: queryKeys.insights.reports(activeOrganizationId),
    queryFn: () => praxiaService.insights.listReports(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: projects = [] } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: activity = [] } = useQuery({
    queryKey: queryKeys.activity.all(activeOrganizationId),
    queryFn: () => praxiaService.activity.list(activeOrganizationId),
    enabled: hasOrg,
  });

  if (workspacesLoading || (hasOrg && docsLoading)) {
    return <LoadingState rows={6} label="Loading your workspace overview..." />;
  }
  if (hasOrg && docsError) {
    return (
      <ErrorState
        title="Unable to load workspace dashboard"
        message={docsErrorObj instanceof Error ? docsErrorObj.message : "Backend request failed."}
        onRetry={() => void refetchDocs()}
      />
    );
  }

  if (workspaces.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Welcome, ${user?.fullName.split(" ")[0] ?? "User"}`}
          description="Set up your team workspace to organize projects, documents, datasets, research, and reports."
          primaryAction={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setOnboardingOpen(true);
              }}
            >
              <Sparkles className="mr-1.5 size-4" />
              Guided setup
            </Button>
          }
        />
        <div className="flex min-h-[calc(100dvh-15rem)] items-center justify-center py-4">
          <Card className="w-full max-w-lg border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Create Your First Workspace</CardTitle>
              <CardDescription className="text-xs">
                Every project, uploaded file, dataset, and report stays securely organized inside a workspace.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium">Workspace Name</label>
                <Input
                  value={newWsName}
                  onChange={(e) => {
                    setNewWsName(e.target.value);
                  }}
                  placeholder="e.g., Acme Operations"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Description</label>
                <Textarea
                  rows={2}
                  value={newWsDesc}
                  onChange={(e) => {
                    setNewWsDesc(e.target.value);
                  }}
                  placeholder="What will your team track in this workspace?"
                />
              </div>
              <Button
                size="sm"
                disabled={!newWsName.trim() || createWorkspaceMutation.isPending}
                onClick={() => {
                  createWorkspaceMutation.mutate();
                }}
              >
                {createWorkspaceMutation.isPending ? "Creating workspace..." : "Create Workspace"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const todayLabel = format(new Date(), "EEEE, MMMM d");
  const orgRecents = recentItems
    .filter((item) => item.organizationId === activeOrganizationId)
    .slice(0, 4);

  // Build real data-driven recommendations without inventing fake actions
  const recommendations: Array<{
    id: string;
    title: string;
    description: string;
    ctaLabel: string;
    onClick: () => void;
    tone: "warning" | "info";
  }> = [];

  const pendingApprovalRun = agentRuns.find((r) => r.status === "waiting_approval");
  if (pendingApprovalRun) {
    recommendations.push({
      id: `rec-approval-${pendingApprovalRun.id}`,
      title: `Approve agent run: ${pendingApprovalRun.agentName}`,
      description: `Awaiting your review for "${pendingApprovalRun.task}".`,
      ctaLabel: "Review & approve",
      onClick: () => void navigate(`/agents/${pendingApprovalRun.agentId}`),
      tone: "warning",
    });
  }

  const failedWorkflow = flowRuns.find((r) => r.status === "failed");
  if (failedWorkflow) {
    recommendations.push({
      id: `rec-flow-${failedWorkflow.id}`,
      title: `Review failed workflow: ${failedWorkflow.workflowName}`,
      description: failedWorkflow.error ?? "Inspect step logs and retry when ready.",
      ctaLabel: "Review in Workflows",
      onClick: () => void navigate("/my-work"),
      tone: "warning",
    });
  }

  const pendingDoc = docs.find((d) => d.status === "failed" || d.status === "processing");
  if (pendingDoc) {
    recommendations.push({
      id: `rec-doc-${pendingDoc.id}`,
      title:
        pendingDoc.status === "failed"
          ? `Document needs attention: ${pendingDoc.filename}`
          : `Document still processing: ${pendingDoc.filename}`,
      description:
        pendingDoc.status === "failed"
          ? "Check extraction status or upload a clear copy."
          : "Open document to monitor readiness.",
      ctaLabel: "Open document",
      onClick: () => void navigate(`/docs/${pendingDoc.id}`),
      tone: pendingDoc.status === "failed" ? "warning" : "info",
    });
  }

  const activeResearch = research.find((r) => r.status !== "completed" && r.findings.length > 0);
  if (activeResearch) {
    recommendations.push({
      id: `rec-res-${activeResearch.id}`,
      title: `Complete report for "${activeResearch.title}"`,
      description: `${activeResearch.findings.length} finding(s) recorded — compile your research briefing.`,
      ctaLabel: "Open research",
      onClick: () => void navigate(`/research/${activeResearch.id}`),
      tone: "info",
    });
  }

  if (projects.length === 0 && canWrite) {
    recommendations.push({
      id: "rec-first-project",
      title: "Create your first project",
      description: "Group related documents, spreadsheets, and reports in one workspace.",
      ctaLabel: "New project",
      onClick: () => {
        openGlobalCreate("project");
      },
      tone: "info",
    });
  }

  // Build "Continue Your Work" cards from real recent items + active workspace items
  const continueItems: Array<{
    key: string;
    title: string;
    typeLabel: string;
    status: string;
    subtitle: string;
    to: string;
  }> = [
    ...orgRecents.map((item) => ({
      key: `recent-${item.type}-${item.id}`,
      title: item.title,
      typeLabel: item.type,
      status: "active",
      subtitle: `Opened ${formatRelativeTime(item.visitedAt)}`,
      to: item.route,
    })),
    ...projects
      .filter((p) => !orgRecents.some((r) => r.type === "project" && r.id === p.id))
      .slice(0, 3)
      .map((p) => ({
        key: `proj-${p.id}`,
        title: p.name,
        typeLabel: "Project",
        status: p.status,
        subtitle: `${p.documentCount} docs · ${p.datasetCount} datasets · ${formatRelativeTime(p.updatedAt)}`,
        to: `/projects/${p.id}`,
      })),
    ...research
      .filter((r) => r.status !== "completed" && !orgRecents.some((o) => o.type === "research" && o.id === r.id))
      .slice(0, 2)
      .map((r) => ({
        key: `res-${r.id}`,
        title: r.title,
        typeLabel: "Research",
        status: r.status,
        subtitle: `${r.sources.length} sources · ${r.findings.length} findings`,
        to: `/research/${r.id}`,
      })),
    ...docs
      .filter((d) => !orgRecents.some((o) => o.type === "document" && o.id === d.id))
      .slice(0, 2)
      .map((d) => ({
        key: `doc-${d.id}`,
        title: d.filename,
        typeLabel: "Document",
        status: d.status,
        subtitle: `${d.pageCount} pages · ${formatRelativeTime(d.updatedAt)}`,
        to: `/docs/${d.id}`,
      })),
  ].slice(0, 4);

  const overviewStats = [
    { label: "Projects", value: projects.length, to: "/projects" },
    { label: "Documents", value: docs.length, to: "/docs" },
    { label: "Datasets", value: datasets.length, to: "/data" },
    { label: "Research", value: research.length, to: "/research" },
    { label: "AI Agents", value: agents.length, to: "/agents" },
    { label: "Workflows", value: workflows.length, to: "/flow" },
    { label: "Reports", value: reports.length, to: "/insights" },
  ];

  const isBrandNewWorkspace =
    !onboardingCompleted && projects.length === 0 && docs.length === 0 && datasets.length === 0;

  return (
    <div className="space-y-6">
      {/* Section 1 — Welcome */}
      <PageHeader
        title={`Welcome back, ${user?.fullName.split(" ")[0] ?? "User"}`}
        description={`${activeWorkspace?.name ?? "Workspace"} · ${todayLabel} — Start inside a project or pick a task below.`}
        projectBadge={activeProject ? { id: activeProject.id, name: activeProject.name, color: activeProject.color } : null}
        secondaryActions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setAssistantDrawerOpen(true);
            }}
          >
            <Sparkles className="mr-1.5 size-3.5 text-primary" />
            Ask AI
          </Button>
        }
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                openGlobalCreate("project");
              }}
            >
              <Plus className="mr-1.5 size-4" />
              New project
            </Button>
          ) : null
        }
      />

      {isBrandNewWorkspace ? (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center">
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-foreground">New to Praxia? Take the 1-minute guided setup</div>
            <p className="text-muted-foreground">
              Create your first project and jump straight into analyzing documents, data, or research.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              onClick={() => {
                completeOnboarding();
              }}
            >
              Dismiss
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setOnboardingOpen(true);
              }}
            >
              Start setup
            </Button>
          </div>
        </div>
      ) : null}

      {/* Section 2 — Continue your work */}
      <section aria-label="Continue your work" className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Continue your work</h2>
            <p className="text-xs text-muted-foreground">
              Jump back into active projects, documents, and investigations
            </p>
          </div>
          <Button variant="ghost" size="sm" asChild className="text-xs">
            <Link to="/my-work">
              Open My Work <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </Button>
        </div>

        {continueItems.length === 0 ? (
          <EmptyState
            icon={FolderKanban}
            title="Start your first project"
            description="Projects keep related files, datasets, research, and finished reports organized in one place."
            action={
              canWrite ? (
                <Button
                  size="sm"
                  onClick={() => {
                    openGlobalCreate("project");
                  }}
                >
                  <Plus className="mr-1.5 size-4" />
                  Create Project
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {continueItems.map((item) => (
              <Link
                key={item.key}
                to={item.to}
                className="group flex flex-col justify-between rounded-lg border border-border bg-card p-3.5 transition-colors hover:border-zinc-300 hover:bg-muted/20"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground capitalize">
                      {item.typeLabel}
                    </span>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="line-clamp-1 text-sm font-semibold text-foreground group-hover:underline">
                    {item.title}
                  </div>
                  <p className="line-clamp-1 text-xs text-muted-foreground">{item.subtitle}</p>
                </div>
                <div className="mt-3 flex items-center text-xs font-medium text-primary">
                  <span>Open</span>
                  <ArrowRight className="ml-1 size-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Section 3 — Quick actions */}
      <section aria-label="Quick actions" className="rounded-lg border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">What would you like to do?</h2>
            <p className="text-xs text-muted-foreground">
              {activeProject
                ? `New work starts inside "${activeProject.name}" automatically`
                : "Choose a guided workflow to start"}
            </p>
          </div>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_GOALS.map((goal) => {
            const Icon = goal.icon;
            return (
              <button
                key={goal.action}
                type="button"
                disabled={!canWrite}
                onClick={() => {
                  openGlobalCreate(goal.action, { projectId: activeProject?.id || undefined });
                }}
                className="flex items-start gap-3 rounded-md border border-border bg-background p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/30 disabled:opacity-50"
              >
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-primary">
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground">{goal.label}</div>
                  <div className="text-[11px] text-muted-foreground">{goal.helper}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 4 — Compact Workspace Overview */}
      <section aria-label="Workspace overview" className="rounded-lg border border-border bg-card p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Workspace Overview</h2>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {overviewStats.map((stat) => (
            <Link
              key={stat.label}
              to={stat.to}
              className="rounded-md border border-border bg-background px-3 py-2.5 transition-colors hover:bg-muted/40"
            >
              <div className="text-[11px] text-muted-foreground">{stat.label}</div>
              <div className="mt-0.5 text-lg font-semibold text-foreground tabular-nums">
                {stat.value}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Section 5 & Section 6 — Recent Activity + Contextual Recommendations */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-border shadow-none lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-base">Recent Activity</CardTitle>
              <CardDescription className="text-xs">
                Click any update to open the related workspace area
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild className="text-xs">
              <Link to="/activity">
                Full log <ArrowRight className="ml-1 size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <ActivityTimeline items={activity} maxItems={6} />
          </CardContent>
        </Card>

        <Card className="border-border shadow-none lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-base">
              <Lightbulb className="size-4 text-primary" />
              Suggested Next Steps
            </CardTitle>
            <CardDescription className="text-xs">
              Meaningful follow-ups based on your current workspace items
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {recommendations.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50/60 px-3 py-3 text-xs text-emerald-900">
                <CheckCircle2 className="size-4 shrink-0 text-emerald-700" />
                <span>Everything looks caught up. Open a project or generate a report anytime.</span>
              </div>
            ) : (
              recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className={`space-y-2 rounded-md border p-3 text-xs ${
                    rec.tone === "warning"
                      ? "border-amber-200 bg-amber-50/40"
                      : "border-border bg-muted/20"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {rec.tone === "warning" ? (
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-700" />
                    ) : (
                      <Sparkles className="mt-0.5 size-3.5 shrink-0 text-primary" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-foreground">{rec.title}</div>
                      <p className="mt-0.5 text-muted-foreground">{rec.description}</p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" className="h-7 text-xs" onClick={rec.onClick}>
                    {rec.ctaLabel}
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
