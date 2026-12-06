import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ConfirmationDialog } from "@/components/shared/ConfirmationDialog";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { ResourceCard } from "@/components/shared/ResourceCard";
import { EmptyState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SimpleWorkflowWizard } from "@/features/flow/SimpleWorkflowWizard";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Workflow, WorkflowTemplate } from "@/types/entities";
import { formatDurationMs, formatRelativeTime } from "@/utils/formatters";

export default function FlowPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const { projects, activeProjectId, setActiveProjectId, activeProject } = useActiveProjectContext();

  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState(activeProjectId || "all");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [initialTemplate, setInitialTemplate] = useState<WorkflowTemplate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Workflow | null>(null);

  useEffect(() => {
    if (activeProjectId) {
      setProjectFilter(activeProjectId);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (searchParams.get("action") === "new") {
      setInitialTemplate(null);
      setWizardOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const hasOrg = Boolean(activeOrganizationId);

  const { data: workflows = [], isLoading } = useQuery({
    queryKey: queryKeys.flow.all(activeOrganizationId),
    queryFn: () => praxiaService.flow.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: runs = [] } = useQuery({
    queryKey: queryKeys.flow.runs(activeOrganizationId),
    queryFn: () => praxiaService.flow.listRuns(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: templates = [] } = useQuery({
    queryKey: queryKeys.flow.templates(activeOrganizationId),
    queryFn: () => praxiaService.flow.listTemplates(activeOrganizationId),
    enabled: hasOrg,
  });

  const toggleMutation = useMutation({
    mutationFn: (vars: { id: string; nextStatus: "active" | "paused" }) =>
      praxiaService.flow.update(activeOrganizationId, vars.id, { status: vars.nextStatus }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(activeOrganizationId) });
      toast.success("Workflow status updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update workflow status.");
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => praxiaService.flow.duplicate(activeOrganizationId, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(activeOrganizationId) });
      toast.success("Workflow duplicated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to duplicate workflow.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => praxiaService.flow.remove(activeOrganizationId, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(activeOrganizationId) });
      setDeleteTarget(null);
      toast.success("Workflow deleted.");
    },
  });

  const runMutation = useMutation({
    mutationFn: (id: string) => praxiaService.flow.execute(activeOrganizationId, id),
    onSuccess: async (run) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.runs(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(activeOrganizationId) });
      toast.success(`Workflow "${run.workflowName}" executed (${run.status}).`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Workflow execution failed.");
    },
  });

  const retryMutation = useMutation({
    mutationFn: (runId: string) => praxiaService.flow.retryRun(activeOrganizationId, runId),
    onSuccess: async (run) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.runs(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.flow.all(activeOrganizationId) });
      toast.success(`Retried "${run.workflowName}" (${run.status}).`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Workflow retry failed.");
    },
  });

  const filteredWorkflows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workflows.filter((wf) => {
      if (projectFilter !== "all" && wf.projectId !== projectFilter) return false;
      if (q && !`${wf.name} ${wf.description} ${wf.triggerType}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [workflows, projectFilter, search]);

  if (hasOrg && isLoading) return <LoadingState rows={6} label="Loading workflows..." />;

  const defaultProjId =
    projectFilter !== "all" ? projectFilter : activeProjectId || undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workflows"
        description="Automate routine work by connecting triggers to document summaries, data checks, agents, and reports."
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "Workflows" }]}
        badge={`${String(workflows.length)} Workflows`}
        projectBadge={
          activeProject
            ? { id: activeProject.id, name: activeProject.name, color: activeProject.color }
            : null
        }
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                setInitialTemplate(null);
                setWizardOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Create workflow
            </Button>
          ) : null
        }
      />

      <Tabs defaultValue="library" className="space-y-4">
        <TabsList>
          <TabsTrigger value="library">Workflows ({filteredWorkflows.length})</TabsTrigger>
          <TabsTrigger value="templates">Templates ({templates.length})</TabsTrigger>
          <TabsTrigger value="runs">Run History ({runs.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="library" className="space-y-4">
          <FilterToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search workflows..."
            projects={projects}
            projectFilter={projectFilter}
            onProjectFilterChange={(val) => {
              setProjectFilter(val);
              setActiveProjectId(val === "all" ? "" : val);
            }}
            hasActiveFilters={Boolean(search || projectFilter !== "all")}
            onClearAll={() => {
              setSearch("");
              setProjectFilter("all");
              setActiveProjectId("");
            }}
          />

          {filteredWorkflows.length === 0 ? (
            <EmptyState
              icon={WorkflowIcon}
              title={
                workflows.length === 0
                  ? "Build your first workflow or start with a template"
                  : "No matching workflows"
              }
              description={
                workflows.length === 0
                  ? "Use the guided builder to pick when a flow starts and what steps to run, or customize the visual canvas."
                  : "Clear search or project filters to view all workflows."
              }
              action={
                canWrite ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setInitialTemplate(null);
                      setWizardOpen(true);
                    }}
                  >
                    <Plus className="mr-1.5 size-4" />
                    Create workflow
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredWorkflows.map((wf) => (
                <ResourceCard
                  key={wf.id}
                  title={wf.name}
                  to={`/flow/${wf.id}/builder`}
                  status={wf.status}
                  description={wf.description}
                  badges={
                    <>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        Trigger: {wf.triggerType.replace(/_/g, " ")}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {wf.nodes.length} steps
                      </Badge>
                    </>
                  }
                  headerAction={
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-7">
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/flow/${wf.id}/builder`}>Open visual canvas</Link>
                        </DropdownMenuItem>
                        {canWrite ? (
                          <>
                            <DropdownMenuItem
                              onClick={() => {
                                runMutation.mutate(wf.id);
                              }}
                            >
                              <Play className="mr-2 size-4" />
                              Run now
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                duplicateMutation.mutate(wf.id);
                              }}
                            >
                              <Copy className="mr-2 size-4" />
                              Duplicate
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                toggleMutation.mutate({
                                  id: wf.id,
                                  nextStatus: wf.status === "active" ? "paused" : "active",
                                });
                              }}
                            >
                              {wf.status === "active" ? (
                                <>
                                  <Pause className="mr-2 size-4" /> Pause
                                </>
                              ) : (
                                <>
                                  <Play className="mr-2 size-4" /> Activate
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => {
                                setDeleteTarget(wf);
                              }}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash2 className="mr-2 size-4" /> Delete
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  }
                  meta={`${wf.ownerName} · ${wf.executionCount} run(s)`}
                  footerAction={
                    <div className="flex items-center gap-1.5">
                      {canWrite ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={runMutation.isPending}
                          onClick={() => {
                            runMutation.mutate(wf.id);
                          }}
                        >
                          <Play className="mr-1 size-3" />
                          Run
                        </Button>
                      ) : null}
                      <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                        <Link to={`/flow/${wf.id}/builder`}>Edit canvas</Link>
                      </Button>
                    </div>
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="templates">
          <div className="grid gap-4 md:grid-cols-2">
            {templates.map((tpl) => (
              <Card key={tpl.id} className="border-border shadow-none">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm">{tpl.name}</CardTitle>
                    <Badge variant="outline" className="text-[10px]">
                      Ready-made template
                    </Badge>
                  </div>
                  <CardDescription className="text-xs">{tpl.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between border-t border-border pt-3 text-xs">
                  <span className="text-muted-foreground capitalize">
                    {tpl.nodes.length} steps · {tpl.triggerType.replace(/_/g, " ")}
                  </span>
                  {canWrite ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setInitialTemplate(tpl);
                        setWizardOpen(true);
                      }}
                    >
                      Use template
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="runs" className="space-y-3">
          {runs.length === 0 ? (
            <EmptyState
              title="No workflow runs yet"
              description="Run a workflow manually or upload a trigger file to see execution logs here."
            />
          ) : (
            runs.map((run) => (
              <Card key={run.id} className="border-border shadow-none">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-sm">{run.workflowName}</CardTitle>
                      <StatusBadge status={run.status} />
                    </div>
                    <CardDescription className="text-xs">
                      Started {formatRelativeTime(run.startedAt)} · {formatDurationMs(run.durationMs)}
                    </CardDescription>
                  </div>
                  {run.status === "failed" && canWrite ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={retryMutation.isPending}
                      onClick={() => {
                        retryMutation.mutate(run.id);
                      }}
                    >
                      <RefreshCw className="mr-1.5 size-3.5" />
                      Retry
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-2">
                  {run.error ? (
                    <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                      {run.error}
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    {run.logs.map((log) => (
                      <div
                        key={`${run.id}-${log.nodeId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-muted/20 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <StatusBadge status={log.status} />
                          <span className="font-medium">{log.nodeLabel}</span>
                          <span className="text-muted-foreground">— {log.message}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {formatDurationMs(log.durationMs)}
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>

      <SimpleWorkflowWizard
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        organizationId={activeOrganizationId}
        projects={projects}
        templates={templates}
        defaultProjectId={defaultProjId}
        initialTemplate={initialTemplate}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete workflow?"
        description={`This removes "${deleteTarget?.name ?? ""}" and its schedule/trigger settings.`}
        confirmLabel="Delete workflow"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
