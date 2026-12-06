import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  FolderKanban,
  RefreshCw,
  Workflow,
} from "lucide-react";
import { Link } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import { formatRelativeTime } from "@/utils/formatters";

export default function MyWorkPage() {
  const queryClient = useQueryClient();
  const { activeOrganizationId, activeWorkspace, canWrite } = useWorkspaceContext();
  const recentItems = useAppStore((s) => s.recentItems);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);
  const hasOrg = Boolean(activeOrganizationId);

  const { data: projects = [], isLoading: projectsLoading } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: documents = [] } = useQuery({
    queryKey: queryKeys.docs.all(activeOrganizationId),
    queryFn: () => praxiaService.docs.list(activeOrganizationId),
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

  const retryWorkflowMutation = useMutation({
    mutationFn: (runId: string) => praxiaService.flow.retryRun(activeOrganizationId, runId),
    onSuccess: async (run) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.runs(activeOrganizationId) });
      toast.success(`Retried "${run.workflowName}" (${run.status}).`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to retry workflow.");
    },
  });

  if (hasOrg && projectsLoading) return <LoadingState rows={6} label="Loading your tasks and projects..." />;

  const pendingApprovals = agentRuns.filter((r) => r.status === "waiting_approval");
  const failedFlowRuns = flowRuns.filter((r) => r.status === "failed");
  const failedDocs = documents.filter((d) => d.status === "failed");
  const processingDocs = documents.filter((d) => d.status === "queued" || d.status === "processing");
  const inProgressResearch = research.filter((r) => r.status !== "completed");
  const draftAgents = agents.filter((a) => a.status === "draft");
  const pausedFlows = workflows.filter((w) => w.status === "paused");
  const orgRecents = recentItems.filter((item) => item.organizationId === activeOrganizationId).slice(0, 6);

  const needsAttentionCount =
    pendingApprovals.length + failedFlowRuns.length + failedDocs.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Work"
        description={`Pending approvals, failed runs, active investigations, and recent work across ${activeWorkspace?.name ?? "your workspace"}.`}
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "My Work" }]}
        badge={needsAttentionCount > 0 ? `${needsAttentionCount} needing attention` : undefined}
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                openGlobalCreate("project");
              }}
            >
              Start new project
            </Button>
          ) : null
        }
      />

      {/* Attention Needed */}
      <Card className="border-border shadow-none">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="size-4 text-amber-600" />
                Needs your attention
              </CardTitle>
              <CardDescription className="text-xs">
                Approvals waiting on your review and runs or files that encountered an issue.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {needsAttentionCount === 0 ? (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="size-4 text-emerald-700" />
              <span>No pending approvals or failed tasks right now.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingApprovals.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-col justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/40 p-3 sm:flex-row sm:items-center"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Bot className="size-3.5 text-amber-700" />
                      <span>{run.agentName}</span>
                      <StatusBadge status={run.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">{run.task}</p>
                  </div>
                  <Button size="sm" variant="outline" asChild className="h-8 text-xs">
                    <Link to={`/agents/${run.agentId}`}>
                      Review & approve <ArrowRight className="ml-1 size-3" />
                    </Link>
                  </Button>
                </div>
              ))}

              {failedFlowRuns.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-col justify-between gap-2 rounded-md border border-red-200 bg-red-50/50 p-3 sm:flex-row sm:items-center"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Workflow className="size-3.5 text-red-700" />
                      <span>{run.workflowName}</span>
                      <StatusBadge status={run.status} />
                    </div>
                    <p className="text-xs text-red-800">{run.error ?? "Workflow execution stopped."}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {canWrite ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={retryWorkflowMutation.isPending}
                        onClick={() => {
                          retryWorkflowMutation.mutate(run.id);
                        }}
                      >
                        <RefreshCw className="mr-1 size-3" />
                        Retry run
                      </Button>
                    ) : null}
                    <Button size="sm" variant="outline" asChild className="h-8 text-xs">
                      <Link to={`/flow/${run.workflowId}/builder`}>Inspect flow</Link>
                    </Button>
                  </div>
                </div>
              ))}

              {failedDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between gap-2 rounded-md border border-red-200 bg-red-50/50 p-3 sm:flex-row sm:items-center"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <FileText className="size-3.5 text-red-700" />
                      <span>{doc.filename}</span>
                      <StatusBadge status={doc.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Text extraction failed — inspect file or re-upload.
                    </p>
                  </div>
                  <Button size="sm" variant="outline" asChild className="h-8 text-xs">
                    <Link to={`/docs/${doc.id}`}>Open document</Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Active & In-Progress Work */}
        <Card className="border-border shadow-none lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">In progress across projects</CardTitle>
            <CardDescription className="text-xs">
              Active research investigations, queued documents, drafts, and paused automations
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {inProgressResearch.length === 0 &&
            processingDocs.length === 0 &&
            draftAgents.length === 0 &&
            pausedFlows.length === 0 ? (
              <EmptyState
                title="No unfinished items queued"
                description="Create a project or upload a document to start your next deliverable."
                action={
                  canWrite ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        openGlobalCreate("document");
                      }}
                    >
                      Upload document
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {inProgressResearch.map((res) => (
                  <Link
                    key={res.id}
                    to={`/research/${res.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Compass className="size-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">
                          {res.title}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          Research · {res.sources.length} sources · {res.findings.length} findings
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={res.status} />
                  </Link>
                ))}
                {processingDocs.map((doc) => (
                  <Link
                    key={doc.id}
                    to={`/docs/${doc.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText className="size-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">
                          {doc.filename}
                        </div>
                        <div className="text-[11px] text-muted-foreground">Document processing</div>
                      </div>
                    </div>
                    <StatusBadge status={doc.status} />
                  </Link>
                ))}
                {draftAgents.map((agent) => (
                  <Link
                    key={agent.id}
                    to={`/agents/${agent.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Bot className="size-4 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">
                          {agent.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground">Draft AI agent</div>
                      </div>
                    </div>
                    <StatusBadge status={agent.status} />
                  </Link>
                ))}
                {pausedFlows.map((wf) => (
                  <Link
                    key={wf.id}
                    to={`/flow/${wf.id}/builder`}
                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Workflow className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">
                          {wf.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground">Paused workflow</div>
                      </div>
                    </div>
                    <StatusBadge status={wf.status} />
                  </Link>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        {/* Recent Items + Projects */}
        <Card className="border-border shadow-none lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-1.5 text-base">
              <Clock className="size-4 text-primary" />
              Recently opened
            </CardTitle>
            <CardDescription className="text-xs">
              Pick up immediately where you left off
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {orgRecents.length > 0 ? (
              orgRecents.map((item) => (
                <Link
                  key={`${item.type}-${item.id}`}
                  to={item.route}
                  className="flex items-center justify-between gap-2 rounded-md border border-border p-2.5 text-xs transition-colors hover:bg-muted/40"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">{item.title}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      <span className="capitalize">{item.type}</span> · {formatRelativeTime(item.visitedAt)}
                    </div>
                  </div>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                </Link>
              ))
            ) : (
              projects.slice(0, 4).map((proj) => (
                <Link
                  key={proj.id}
                  to={`/projects/${proj.id}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-border p-2.5 text-xs transition-colors hover:bg-muted/40"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FolderKanban className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate font-medium text-foreground">{proj.name}</span>
                  </div>
                  <StatusBadge status={proj.status} />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
