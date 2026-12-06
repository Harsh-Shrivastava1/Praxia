import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, MoreHorizontal, Pause, Play, Plus, Trash2 } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentWizardDialog } from "@/features/agents/AgentWizardDialog";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Agent } from "@/types/entities";
import { formatDurationMs, formatRelativeTime } from "@/utils/formatters";

const CATEGORIES = [
  "all",
  "documents",
  "data",
  "research",
  "reporting",
  "workflow",
  "support",
  "custom",
] as const;

export default function AgentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const { projects, activeProjectId, setActiveProjectId, activeProject } = useActiveProjectContext();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [projectFilter, setProjectFilter] = useState<string>(activeProjectId || "all");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null);

  useEffect(() => {
    if (activeProjectId) {
      setProjectFilter(activeProjectId);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (searchParams.get("action") === "new") {
      setWizardOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const hasOrg = Boolean(activeOrganizationId);

  const { data: agents = [], isLoading } = useQuery({
    queryKey: queryKeys.agents.all(activeOrganizationId),
    queryFn: () => praxiaService.agents.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: runs = [] } = useQuery({
    queryKey: queryKeys.agents.runs(activeOrganizationId),
    queryFn: () => praxiaService.agents.listRuns(activeOrganizationId),
    enabled: hasOrg,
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

  const toggleStatusMutation = useMutation({
    mutationFn: (vars: { id: string; nextStatus: "active" | "paused" }) =>
      praxiaService.agents.update(activeOrganizationId, vars.id, { status: vars.nextStatus }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrganizationId) });
      toast.success("Agent status updated.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => praxiaService.agents.remove(activeOrganizationId, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(activeOrganizationId) });
      setDeleteTarget(null);
      toast.success("Agent deleted.");
    },
  });

  const filteredAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agents.filter((a) => {
      if (projectFilter !== "all" && a.projectId !== projectFilter) return false;
      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
      if (q && !`${a.name} ${a.description} ${a.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [agents, projectFilter, categoryFilter, search]);

  if (hasOrg && isLoading) return <LoadingState rows={6} label="Loading AI agents..." />;

  const defaultProjId =
    projectFilter !== "all" ? projectFilter : activeProjectId || undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Agents"
        description="Configure specialized assistants with your project files, clear instructions, and safe approval controls."
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "AI Agents" }]}
        badge={`${String(agents.length)} Agents`}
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
                setWizardOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Create AI agent
            </Button>
          ) : null
        }
      />

      <Tabs defaultValue="library" className="space-y-4">
        <TabsList>
          <TabsTrigger value="library">Agents ({filteredAgents.length})</TabsTrigger>
          <TabsTrigger value="executions">Recent Runs ({runs.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="library" className="space-y-4">
          <FilterToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search agents..."
            projects={projects}
            projectFilter={projectFilter}
            onProjectFilterChange={(val) => {
              setProjectFilter(val);
              setActiveProjectId(val === "all" ? "" : val);
            }}
            hasActiveFilters={Boolean(search || categoryFilter !== "all" || projectFilter !== "all")}
            onClearAll={() => {
              setSearch("");
              setCategoryFilter("all");
              setProjectFilter("all");
              setActiveProjectId("");
            }}
            filters={
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="h-9 w-[150px] text-xs capitalize">
                  <SelectValue placeholder="Purpose" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat} className="capitalize">
                      {cat === "all" ? "All purposes" : cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          />

          {filteredAgents.length === 0 ? (
            <EmptyState
              icon={Bot}
              title={
                agents.length === 0
                  ? "Create an agent to automate a specialized task"
                  : "No matching agents"
              }
              description={
                agents.length === 0
                  ? "Pick a name, give plain-English instructions, and connect your project documents or data."
                  : "Try clearing search or category filters."
              }
              action={
                canWrite ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setWizardOpen(true);
                    }}
                  >
                    <Plus className="mr-1.5 size-4" />
                    Create AI agent
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredAgents.map((agent) => (
                <ResourceCard
                  key={agent.id}
                  title={agent.name}
                  to={`/agents/${agent.id}`}
                  status={agent.status}
                  description={agent.description}
                  badges={
                    <>
                      <Badge variant="secondary" className="text-[10px] capitalize">
                        {agent.category}
                      </Badge>
                      {agent.requiresApproval ? (
                        <Badge variant="outline" className="text-[10px]">
                          Approval gate
                        </Badge>
                      ) : null}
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
                          <Link to={`/agents/${agent.id}`}>Test & manage</Link>
                        </DropdownMenuItem>
                        {canWrite ? (
                          <>
                            <DropdownMenuItem
                              onClick={() => {
                                toggleStatusMutation.mutate({
                                  id: agent.id,
                                  nextStatus: agent.status === "active" ? "paused" : "active",
                                });
                              }}
                            >
                              {agent.status === "active" ? (
                                <>
                                  <Pause className="mr-2 size-4" /> Pause agent
                                </>
                              ) : (
                                <>
                                  <Play className="mr-2 size-4" /> Activate agent
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => {
                                setDeleteTarget(agent);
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
                  meta={`${agent.executionCount} run(s)`}
                  footerAction={
                    <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                      <Link to={`/agents/${agent.id}`}>Test & run</Link>
                    </Button>
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="executions" className="space-y-3">
          {runs.length === 0 ? (
            <EmptyState
              title="No agent runs recorded yet"
              description="Open an agent and run a test prompt to inspect execution steps here."
            />
          ) : (
            <div className="space-y-2.5">
              {runs.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-card p-3.5 text-xs sm:flex-row sm:items-center"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Link to={`/agents/${run.agentId}`} className="font-semibold hover:underline">
                        {run.agentName}
                      </Link>
                      <StatusBadge status={run.status} />
                    </div>
                    <p className="text-muted-foreground">{run.task}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-muted-foreground">
                    <span>{formatDurationMs(run.durationMs)}</span>
                    <span>{formatRelativeTime(run.startedAt)}</span>
                    <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                      <Link to={`/agents/${run.agentId}`}>Open</Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <AgentWizardDialog
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        organizationId={activeOrganizationId}
        projects={projects}
        documents={documents}
        datasets={datasets}
        defaultProjectId={defaultProjId}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete AI agent?"
        description={`This removes "${deleteTarget?.name ?? ""}" and its configuration from this workspace.`}
        confirmLabel="Delete agent"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
