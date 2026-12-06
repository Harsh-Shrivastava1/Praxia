import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Play, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/PageHeader";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { ApiClientError } from "@/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import { formatDurationMs, formatRelativeTime } from "@/utils/formatters";

export default function AgentDetailPage() {
  const { agentId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const recordRecentItem = useAppStore((s) => s.recordRecentItem);

  const [taskInput, setTaskInput] = useState("");
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [evalFeedback, setEvalFeedback] = useState("");
  const [runError, setRunError] = useState<string | null>(null);
  const hasOrg = Boolean(activeOrganizationId);

  const {
    data: agent,
    isLoading,
    isError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.agents.detail(activeOrganizationId, agentId),
    queryFn: () => praxiaService.agents.get(activeOrganizationId, agentId),
    enabled: hasOrg && Boolean(agentId),
  });
  const { data: projects = [] } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: allRuns = [] } = useQuery({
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

  useEffect(() => {
    if (!agent || !activeOrganizationId) return;
    recordRecentItem({
      id: agent.id,
      organizationId: activeOrganizationId,
      projectId: agent.projectId,
      type: "agent",
      title: agent.name,
      subtitle: agent.category,
      route: `/agents/${agent.id}`,
    });
  }, [agent, activeOrganizationId, recordRecentItem]);

  const runMutation = useMutation({
    mutationFn: (vars: { task: string; approved?: boolean }) =>
      praxiaService.agents.execute(activeOrganizationId, agentId, vars.task, vars.approved ?? false),
    onMutate: () => {
      setRunError(null);
    },
    onSuccess: async (run) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.runs(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrganizationId) });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.agents.detail(activeOrganizationId, agentId),
      });
      setSelectedRunId(run.id);
      if (run.status === "waiting_approval") {
        toast.info("Execution paused awaiting your approval.");
      } else {
        setTaskInput("");
        toast.success("Agent run completed.");
      }
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Agent execution failed.";
      setRunError(msg);
      toast.error(msg);
    },
  });

  const approveMutation = useMutation({
    mutationFn: (runId: string) => praxiaService.agents.approveRun(activeOrganizationId, runId),
    onMutate: () => {
      setRunError(null);
    },
    onSuccess: async (run) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.runs(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrganizationId) });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.agents.detail(activeOrganizationId, agentId),
      });
      setSelectedRunId(run.id);
      setTaskInput("");
      toast.success("Agent run approved and completed.");
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Could not approve agent run.";
      setRunError(msg);
      toast.error(msg);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (runId: string) => praxiaService.agents.cancelRun(activeOrganizationId, runId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.runs(activeOrganizationId) });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.agents.detail(activeOrganizationId, agentId),
      });
      toast.info("Agent run cancelled.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to cancel run.");
    },
  });

  const evaluateMutation = useMutation({
    mutationFn: (vars: { runId: string; score: number; feedback: string }) =>
      praxiaService.agents.evaluateRun(activeOrganizationId, vars.runId, vars.score, vars.feedback),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.runs(activeOrganizationId) });
      setEvalFeedback("");
      toast.success("Feedback recorded.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save feedback.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: (patch: Parameters<typeof praxiaService.agents.update>[2]) =>
      praxiaService.agents.update(activeOrganizationId, agentId, patch),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrganizationId) });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.agents.detail(activeOrganizationId, agentId),
      });
      toast.success("Agent settings updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update agent.");
    },
  });

  if (isLoading) return <LoadingState rows={6} label="Loading AI agent..." />;
  if (isError) {
    return (
      <ErrorState
        title="Unable to load agent"
        message={loadError instanceof Error ? loadError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!agent) {
    return (
      <ErrorState
        title="Agent not found"
        message="This agent could not be found in the active workspace."
        onRetry={() => void navigate("/agents")}
      />
    );
  }

  const project = agent.projectId ? projects.find((p) => p.id === agent.projectId) : undefined;
  const agentRuns = allRuns.filter((r) => r.agentId === agent.id);
  const activeRun = agentRuns.find((r) => r.id === selectedRunId) ?? agentRuns[0];
  const attachedDocs = documents.filter((d) => agent.attachedDocumentIds.includes(d.id));
  const attachedDs = datasets.filter((d) => agent.attachedDatasetIds.includes(d.id));

  return (
    <div className="space-y-5">
      <PageHeader
        title={agent.name}
        description={agent.description}
        breadcrumbs={[
          { label: "Home", to: "/dashboard" },
          { label: "AI Agents", to: "/agents" },
          { label: agent.name },
        ]}
        badge={agent.category}
        projectBadge={project ? { id: project.id, name: project.name, color: project.color } : null}
        secondaryActions={<StatusBadge status={agent.status} />}
      />

      <Tabs defaultValue="test" className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="test">Test & Run</TabsTrigger>
          <TabsTrigger value="settings">Instructions & Settings</TabsTrigger>
          <TabsTrigger value="knowledge">
            Knowledge ({attachedDocs.length + attachedDs.length})
          </TabsTrigger>
          <TabsTrigger value="runs">Run History ({agentRuns.length})</TabsTrigger>
        </TabsList>

        {/* 1. Test & Run */}
        <TabsContent value="test" className="grid gap-4 lg:grid-cols-12">
          <Card className="border-border shadow-none lg:col-span-5">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Try a Task</CardTitle>
              <CardDescription className="text-xs">
                Test what this agent produces using your workspace knowledge.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {runError ? (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription className="text-xs">{runError}</AlertDescription>
                </Alert>
              ) : null}
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px]"
                  disabled={!canWrite}
                  onClick={() => {
                    setTaskInput("Summarize key points from attached resources and list recommended next steps.");
                  }}
                >
                  Use example prompt
                </Button>
              </div>
              <Textarea
                rows={4}
                disabled={!canWrite}
                value={taskInput}
                onChange={(e) => {
                  setTaskInput(e.target.value);
                }}
                placeholder="Describe a task for this agent..."
                className="text-xs"
              />
              <Button
                size="sm"
                disabled={!canWrite || !taskInput.trim() || runMutation.isPending || approveMutation.isPending}
                onClick={() => {
                  runMutation.mutate({ task: taskInput.trim(), approved: false });
                }}
              >
                <Play className="mr-1.5 size-3.5" />
                {runMutation.isPending ? "Running..." : "Run task"}
              </Button>

              {runError ? (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription className="text-xs">{runError}</AlertDescription>
                </Alert>
              ) : null}

              <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                <span>
                  {agent.executionCount} total runs · {agent.lastExecutionAt ? `Last run ${formatRelativeTime(agent.lastExecutionAt)}` : "Never run yet"}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border shadow-none lg:col-span-7">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
              <div>
                <CardTitle className="text-sm">Latest Output</CardTitle>
                <CardDescription className="text-xs">
                  {activeRun ? activeRun.task : "Run a task on the left to preview agent output."}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {activeRun?.status === "waiting_approval" && canWrite ? (
                  <>
                    <Button
                      size="sm"
                      disabled={approveMutation.isPending || cancelMutation.isPending}
                      onClick={() => {
                        approveMutation.mutate(activeRun.id);
                      }}
                    >
                      {approveMutation.isPending ? "Completing..." : "Approve & finish"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={approveMutation.isPending || cancelMutation.isPending}
                      onClick={() => {
                        cancelMutation.mutate(activeRun.id);
                      }}
                    >
                      Cancel
                    </Button>
                  </>
                ) : null}
                {activeRun ? <StatusBadge status={activeRun.status} /> : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {activeRun ? (
                <>
                  {activeRun.toolCalls.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="font-medium text-muted-foreground">Steps taken</div>
                      {activeRun.toolCalls.map((tc) => (
                        <div
                          key={tc.id}
                          className="flex items-center justify-between rounded border border-border bg-muted/20 px-2.5 py-1.5"
                        >
                          <div>
                            <span className="font-medium text-foreground">{tc.toolName}</span>{" "}
                            <span className="text-muted-foreground">— {tc.outputSummary}</span>
                          </div>
                          <StatusBadge status={tc.status} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <div className="rounded-md border border-border bg-card p-3">
                    <div className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">
                      {activeRun.isMockExecution ? "Sample Output" : "Agent Response"}
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                      {activeRun.output}
                    </pre>
                  </div>

                  {activeRun.status === "completed" && canWrite ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                      <Input
                        value={evalFeedback}
                        onChange={(e) => {
                          setEvalFeedback(e.target.value);
                        }}
                        placeholder="Optional rating note..."
                        className="h-8 max-w-xs text-xs"
                      />
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((score) => (
                          <Button
                            key={score}
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              evaluateMutation.mutate({
                                runId: activeRun.id,
                                score,
                                feedback: evalFeedback || "Rated by user.",
                              });
                            }}
                          >
                            <Star className="mr-1 size-3 text-amber-500" />
                            {score}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="py-6 text-center text-muted-foreground">
                  No runs yet. Try a sample prompt to inspect how this agent responds.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. Basic & Advanced Instructions */}
        <TabsContent value="settings" className="space-y-4">
          <Card className="max-w-2xl border-border shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Instructions & Guardrails</CardTitle>
              <CardDescription className="text-xs">
                Plain-language rules guiding how this assistant works
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div>
                <label className="font-medium">Role focus</label>
                <Input value={agent.roleTitle} readOnly className="mt-1 bg-muted/30 text-xs" />
              </div>
              <div>
                <label className="font-medium">Behavior instructions</label>
                <Textarea
                  rows={4}
                  value={agent.systemInstructions}
                  readOnly
                  className="mt-1 bg-muted/30 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {agent.allowedTools.map((tool) => (
                  <Badge key={tool} variant="secondary" className="text-[11px]">
                    {tool.replace(/_/g, " ")}
                  </Badge>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <div>
                  <div className="font-medium">Require approval before acting</div>
                  <div className="text-muted-foreground">
                    Pause before taking external or workflow actions
                  </div>
                </div>
                <Switch
                  disabled={!canWrite}
                  checked={agent.requiresApproval}
                  onCheckedChange={(checked) => {
                    updateMutation.mutate({ requiresApproval: checked });
                  }}
                />
              </div>
            </CardContent>
          </Card>

          <ResourceDetailsPanel
            className="max-w-2xl"
            title="Advanced model & execution settings"
            description={`${agent.provider} · ${agent.model} · Temp ${agent.temperature} · Version v${agent.version}`}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <div className="text-muted-foreground">Provider</div>
                <div className="mt-0.5 font-medium uppercase">{agent.provider}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Model Identifier</div>
                <div className="mt-0.5 font-mono font-medium">{agent.model}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Temperature / Tokens</div>
                <div className="mt-0.5 font-medium">
                  {agent.temperature} · max {agent.maxTokens}
                </div>
              </div>
            </div>
          </ResourceDetailsPanel>
        </TabsContent>

        {/* 3. Knowledge */}
        <TabsContent value="knowledge" className="grid gap-4 md:grid-cols-2">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Assigned Documents ({attachedDocs.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {attachedDocs.length === 0 ? (
                <p className="text-muted-foreground">Uses accessible workspace/project documents.</p>
              ) : (
                attachedDocs.map((d) => (
                  <div key={d.id} className="rounded border border-border px-3 py-2">
                    <Link to={`/docs/${d.id}`} className="font-medium hover:underline">
                      {d.filename}
                    </Link>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Assigned Datasets ({attachedDs.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {attachedDs.length === 0 ? (
                <p className="text-muted-foreground">No specific datasets pinned.</p>
              ) : (
                attachedDs.map((ds) => (
                  <div key={ds.id} className="rounded border border-border px-3 py-2">
                    <Link to={`/data/${ds.id}`} className="font-medium hover:underline">
                      {ds.name}
                    </Link>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Run History */}
        <TabsContent value="runs">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Task</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {agentRuns.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="max-w-sm truncate text-xs font-medium">{run.task}</TableCell>
                    <TableCell>
                      <StatusBadge status={run.status} />
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {formatDurationMs(run.durationMs)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatRelativeTime(run.startedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
