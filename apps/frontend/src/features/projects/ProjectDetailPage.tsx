import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Compass,
  Database,
  FileText,
  Plus,
  Settings,
  Sparkles,
  Users,
  Workflow,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { ActivityTimeline } from "@/components/shared/ActivityTimeline";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { type GlobalCreateAction, useAppStore } from "@/stores/useAppStore";
import { formatBytes, formatRelativeTime } from "@/utils/formatters";

const settingsSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().min(4).max(400),
  status: z.enum(["active", "in_review", "archived"]),
  visibility: z.enum(["workspace", "restricted"]),
});

type ProjectSettingsForm = z.infer<typeof settingsSchema>;

export default function ProjectDetailPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const setActiveProjectId = useAppStore((s) => s.setActiveProjectId);
  const recordRecentItem = useAppStore((s) => s.recordRecentItem);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);
  const setAssistantDrawerOpen = useAppStore((s) => s.setAssistantDrawerOpen);

  const [activeTab, setActiveTab] = useState("overview");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const hasOrg = Boolean(activeOrganizationId);

  const { data: project, isLoading } = useQuery({
    queryKey: queryKeys.projects.detail(activeOrganizationId, projectId),
    queryFn: () => praxiaService.projects.get(activeOrganizationId, projectId),
    enabled: hasOrg && Boolean(projectId),
  });

  useEffect(() => {
    if (!project || !activeOrganizationId) return;
    setActiveProjectId(project.id);
    recordRecentItem({
      id: project.id,
      organizationId: activeOrganizationId,
      projectId: project.id,
      type: "project",
      title: project.name,
      subtitle: project.status,
      route: `/projects/${project.id}`,
    });
  }, [project, activeOrganizationId, setActiveProjectId, recordRecentItem]);

  const { data: members = [] } = useQuery({
    queryKey: queryKeys.workspace.members(activeOrganizationId),
    queryFn: () => praxiaService.workspace.listMembers(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: docs = [] } = useQuery({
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
  const { data: activity = [] } = useQuery({
    queryKey: queryKeys.activity.all(activeOrganizationId),
    queryFn: () => praxiaService.activity.list(activeOrganizationId),
    enabled: hasOrg,
  });

  const form = useForm<ProjectSettingsForm>({
    resolver: zodResolver(settingsSchema),
    values: project
      ? {
          name: project.name,
          description: project.description,
          status: project.status,
          visibility: project.visibility,
        }
      : { name: "", description: "", status: "active", visibility: "workspace" },
  });

  const updateMutation = useMutation({
    mutationFn: (values: ProjectSettingsForm) =>
      praxiaService.projects.update(activeOrganizationId, projectId, values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.detail(activeOrganizationId, projectId),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.all(activeOrganizationId),
      });
      setSettingsOpen(false);
      toast.success("Project settings saved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save project settings.");
    },
  });

  if (isLoading) return <LoadingState rows={6} label="Opening project workspace..." />;
  if (!project) {
    return (
      <ErrorState
        title="Project not found"
        message="This project may belong to another workspace or has been removed."
        onRetry={() => void navigate("/projects")}
      />
    );
  }

  const projectDocs = docs.filter((d) => d.projectId === project.id);
  const projectDatasets = datasets.filter((d) => d.projectId === project.id);
  const projectResearch = research.filter((r) => r.projectId === project.id);
  const projectAgents = agents.filter((a) => a.projectId === project.id);
  const projectWorkflows = workflows.filter((w) => w.projectId === project.id);
  const projectReports = reports.filter((r) => r.projectId === project.id);
  const projectActivity = activity.filter((a) => a.projectId === project.id);
  const projectMembers = members.filter((m) => project.memberIds.includes(m.userId));

  const projectAgentIds = new Set(projectAgents.map((a) => a.id));
  const projectWorkflowIds = new Set(projectWorkflows.map((w) => w.id));
  const pendingApprovals = agentRuns.filter(
    (r) => projectAgentIds.has(r.agentId) && r.status === "waiting_approval",
  );
  const failedRuns = flowRuns.filter(
    (r) => projectWorkflowIds.has(r.workflowId) && r.status === "failed",
  );
  const activeFlowsCount = projectWorkflows.filter((w) => w.status === "active").length;

  const createInProject = (action: GlobalCreateAction) => {
    openGlobalCreate(action, {
      projectId: project.id,
      suggestedTitle: action === "report" ? `${project.name} Summary Report` : undefined,
      sourceModule: action === "report" ? "projects" : undefined,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={project.name}
        description={project.description}
        breadcrumbs={[
          { label: "Home", to: "/dashboard" },
          { label: "Projects", to: "/projects" },
          { label: project.name },
        ]}
        badge={project.visibility === "restricted" ? "Restricted" : "Workspace"}
        secondaryActions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={project.status} />
            <div className="hidden items-center gap-1.5 rounded-full border border-border bg-muted/30 px-2.5 py-1 text-[11px] text-muted-foreground sm:inline-flex">
              <Users className="size-3" />
              <span>{projectMembers.length} members</span>
              <span>·</span>
              <span>Updated {formatRelativeTime(project.updatedAt)}</span>
            </div>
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
            {canWrite ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSettingsOpen(true);
                }}
              >
                <Settings className="mr-1.5 size-3.5" />
                Settings
              </Button>
            ) : null}
          </div>
        }
        primaryAction={
          canWrite ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm">
                  <Plus className="mr-1.5 size-4" />
                  Add to project
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                  Auto-linked to {project.name}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => { createInProject("document"); }}>
                  <FileText className="mr-2 size-4" /> Upload document
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => { createInProject("dataset"); }}>
                  <Database className="mr-2 size-4" /> Add dataset
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => { createInProject("research"); }}>
                  <Compass className="mr-2 size-4" /> Start research
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => { createInProject("agent"); }}>
                  <Bot className="mr-2 size-4" /> Create AI agent
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => { createInProject("workflow"); }}>
                  <Workflow className="mr-2 size-4" /> Build workflow
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => { createInProject("report"); }}>
                  <BarChart3 className="mr-2 size-4 text-primary" /> Generate report
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-muted/60 p-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="documents">Documents ({projectDocs.length})</TabsTrigger>
          <TabsTrigger value="data">Data ({projectDatasets.length})</TabsTrigger>
          <TabsTrigger value="research">Research ({projectResearch.length})</TabsTrigger>
          <TabsTrigger value="agents">Agents ({projectAgents.length})</TabsTrigger>
          <TabsTrigger value="workflows">Workflows ({projectWorkflows.length})</TabsTrigger>
          <TabsTrigger value="reports">Reports ({projectReports.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity ({projectActivity.length})</TabsTrigger>
        </TabsList>

        {/* Overview */}
        <TabsContent value="overview" className="space-y-6">
          {/* Resource Summary Strip */}
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { tab: "documents", label: "Documents", count: projectDocs.length, icon: FileText },
              { tab: "data", label: "Datasets", count: projectDatasets.length, icon: Database },
              { tab: "research", label: "Research", count: projectResearch.length, icon: Compass },
              { tab: "agents", label: "AI Agents", count: projectAgents.length, icon: Bot },
              { tab: "workflows", label: "Workflows", count: projectWorkflows.length, icon: Workflow },
              { tab: "reports", label: "Reports", count: projectReports.length, icon: BarChart3 },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.tab);
                  }}
                  className="flex items-center justify-between rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/20"
                >
                  <div>
                    <div className="text-[11px] text-muted-foreground">{item.label}</div>
                    <div className="mt-0.5 text-xl font-semibold text-foreground tabular-nums">
                      {item.count}
                    </div>
                  </div>
                  <Icon className="size-4 text-primary" />
                </button>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Important Resources & Next Steps */}
            <div className="space-y-4 lg:col-span-7">
              <Card className="border-border shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Project Summary & Workflow Status</CardTitle>
                  <CardDescription className="text-xs">
                    Owner: {project.ownerName} · {activeFlowsCount} active workflow(s) · {projectMembers.length} collaborator(s)
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {pendingApprovals.length > 0 || failedRuns.length > 0 ? (
                    <div className="space-y-2">
                      {pendingApprovals.map((run) => (
                        <div
                          key={run.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/50 px-3 py-2"
                        >
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="size-3.5 text-amber-700" />
                            <span>
                              <strong>{run.agentName}</strong> is waiting for approval
                            </span>
                          </div>
                          <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                            <Link to={`/agents/${run.agentId}`}>Review</Link>
                          </Button>
                        </div>
                      ))}
                      {failedRuns.map((run) => (
                        <div
                          key={run.id}
                          className="flex items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50/50 px-3 py-2"
                        >
                          <span className="text-red-800">
                            Workflow <strong>{run.workflowName}</strong> failed on last run
                          </span>
                          <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                            <Link to={`/flow/${run.workflowId}/builder`}>Inspect</Link>
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">
                      {projectDocs.length + projectDatasets.length > 0
                        ? "Resources look ready. Compile findings into a project report or automate updates with a workflow."
                        : "Get started by uploading documents, adding a spreadsheet, or starting research directly inside this project."}
                    </p>
                  )}

                  {canWrite ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button size="sm" variant="outline" onClick={() => { createInProject("document"); }}>
                        Upload document
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => { createInProject("dataset"); }}>
                        Add dataset
                      </Button>
                      <Button size="sm" onClick={() => { createInProject("report"); }}>
                        Generate project report
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              {/* Important Resources & Recent Reports */}
              <Card className="border-border shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Key Project Files & Reports</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {projectDocs.slice(0, 2).map((d) => (
                    <Link
                      key={d.id}
                      to={`/docs/${d.id}`}
                      className="flex items-center justify-between rounded border border-border px-3 py-2 text-xs hover:bg-muted/40"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <FileText className="size-3.5 text-primary" />
                        {d.filename}
                      </span>
                      <StatusBadge status={d.status} />
                    </Link>
                  ))}
                  {projectDatasets.slice(0, 2).map((ds) => (
                    <Link
                      key={ds.id}
                      to={`/data/${ds.id}`}
                      className="flex items-center justify-between rounded border border-border px-3 py-2 text-xs hover:bg-muted/40"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Database className="size-3.5 text-primary" />
                        {ds.name} ({ds.rowCount} rows)
                      </span>
                      <StatusBadge status={ds.status} />
                    </Link>
                  ))}
                  {projectReports.slice(0, 2).map((rep) => (
                    <Link
                      key={rep.id}
                      to="/insights"
                      className="flex items-center justify-between rounded border border-border px-3 py-2 text-xs hover:bg-muted/40"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <BarChart3 className="size-3.5 text-primary" />
                        {rep.title}
                      </span>
                      <StatusBadge status={rep.status} />
                    </Link>
                  ))}
                  {projectDocs.length === 0 && projectDatasets.length === 0 && projectReports.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">
                      No files or reports in this project yet.
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </div>

            {/* Project Team + Recent Activity */}
            <div className="space-y-4 lg:col-span-5">
              <Card className="border-border shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Project Activity</CardTitle>
                </CardHeader>
                <CardContent>
                  <ActivityTimeline items={projectActivity} maxItems={5} />
                </CardContent>
              </Card>

              <Card className="border-border shadow-none">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Team Members ({projectMembers.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {projectMembers.map((m) => (
                    <div key={m.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <Avatar className="size-6 border border-border">
                          <AvatarFallback className="text-[10px]">
                            {m.name
                              .split(" ")
                              .map((x) => x[0])
                              .join("")
                              .slice(0, 2)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium text-foreground">{m.name}</span>
                      </div>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {m.role}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* Documents */}
        <TabsContent value="documents" className="space-y-3">
          {canWrite ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { createInProject("document"); }}>
                <Plus className="mr-1.5 size-4" />
                Upload document to {project.name}
              </Button>
            </div>
          ) : null}
          {projectDocs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No documents in this project yet"
              description="Upload PDFs, Word files, or text directly into this project to summarize and ask questions."
              action={
                canWrite ? (
                  <Button size="sm" onClick={() => { createInProject("document"); }}>
                    Upload document
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Filename</TableHead>
                    <TableHead>Format</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {projectDocs.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell>
                        <Link to={`/docs/${doc.id}`} className="text-xs font-medium hover:underline">
                          {doc.filename}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs uppercase">{doc.format}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatBytes(doc.sizeBytes)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={doc.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                          <Link to={`/docs/${doc.id}`}>Open</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* Data */}
        <TabsContent value="data" className="space-y-3">
          {canWrite ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { createInProject("dataset"); }}>
                <Plus className="mr-1.5 size-4" />
                Add dataset to {project.name}
              </Button>
            </div>
          ) : null}
          {projectDatasets.length === 0 ? (
            <EmptyState
              icon={Database}
              title="No datasets linked to this project"
              description="Add a CSV or Excel workbook to preview rows, verify data quality, and visualize trends."
              action={
                canWrite ? (
                  <Button size="sm" onClick={() => { createInProject("dataset"); }}>
                    Add dataset
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {projectDatasets.map((ds) => (
                <Card key={ds.id} className="border-border shadow-none">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/data/${ds.id}`} className="text-sm font-semibold hover:underline">
                        {ds.name}
                      </Link>
                      <StatusBadge status={ds.status} />
                    </div>
                    <CardDescription className="text-xs">
                      {ds.rowCount} rows · {ds.columnCount} columns · {ds.completenessPct}% complete
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex justify-end pt-0">
                    <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                      <Link to={`/data/${ds.id}`}>
                        Explore <ArrowRight className="ml-1 size-3" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Research */}
        <TabsContent value="research" className="space-y-3">
          {canWrite ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { createInProject("research"); }}>
                <Plus className="mr-1.5 size-4" />
                Start research
              </Button>
            </div>
          ) : null}
          {projectResearch.length === 0 ? (
            <EmptyState
              icon={Compass}
              title="No research investigations yet"
              description="Start a structured research investigation to collect sources, organize findings, and prepare a report."
              action={
                canWrite ? (
                  <Button size="sm" onClick={() => { createInProject("research"); }}>
                    Start research
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {projectResearch.map((res) => (
                <Card key={res.id} className="border-border shadow-none">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/research/${res.id}`} className="text-sm font-semibold hover:underline">
                        {res.title}
                      </Link>
                      <StatusBadge status={res.status} />
                    </div>
                    <CardDescription className="text-xs">{res.question}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Agents */}
        <TabsContent value="agents" className="space-y-3">
          {canWrite ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { createInProject("agent"); }}>
                <Plus className="mr-1.5 size-4" />
                Create AI agent
              </Button>
            </div>
          ) : null}
          {projectAgents.length === 0 ? (
            <EmptyState
              icon={Bot}
              title="No AI agents assigned"
              description="Create an AI agent scoped to this project's documents and datasets."
              action={
                canWrite ? (
                  <Button size="sm" onClick={() => { createInProject("agent"); }}>
                    Create AI agent
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {projectAgents.map((agt) => (
                <Card key={agt.id} className="border-border shadow-none">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/agents/${agt.id}`} className="text-sm font-semibold hover:underline">
                        {agt.name}
                      </Link>
                      <StatusBadge status={agt.status} />
                    </div>
                    <CardDescription className="text-xs">{agt.description}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Workflows */}
        <TabsContent value="workflows" className="space-y-3">
          {canWrite ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { createInProject("workflow"); }}>
                <Plus className="mr-1.5 size-4" />
                Build workflow
              </Button>
            </div>
          ) : null}
          {projectWorkflows.length === 0 ? (
            <EmptyState
              icon={Workflow}
              title="No workflows in this project"
              description="Automate document summaries, dataset checks, and reporting for this project."
              action={
                canWrite ? (
                  <Button size="sm" onClick={() => { createInProject("workflow"); }}>
                    Build workflow
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {projectWorkflows.map((wf) => (
                <Card key={wf.id} className="border-border shadow-none">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/flow/${wf.id}/builder`} className="text-sm font-semibold hover:underline">
                        {wf.name}
                      </Link>
                      <StatusBadge status={wf.status} />
                    </div>
                    <CardDescription className="text-xs">{wf.description}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Reports */}
        <TabsContent value="reports" className="space-y-3">
          {canWrite ? (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => { createInProject("report"); }}>
                <Plus className="mr-1.5 size-4" />
                Generate report
              </Button>
            </div>
          ) : null}
          {projectReports.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No reports compiled yet"
              description="Combine documents, data, or research in this project into an exportable report."
              action={
                canWrite ? (
                  <Button size="sm" onClick={() => { createInProject("report"); }}>
                    Generate report
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {projectReports.map((rep) => (
                <Card key={rep.id} className="border-border shadow-none">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Link to="/insights" className="text-sm font-semibold hover:underline">
                        {rep.title}
                      </Link>
                      <StatusBadge status={rep.status} />
                    </div>
                    <CardDescription className="text-xs capitalize">
                      {rep.reportType} · Source: {rep.sourceModule}
                    </CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Activity */}
        <TabsContent value="activity">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Project Activity</CardTitle>
              <CardDescription className="text-xs">
                Chronological history of updates inside {project.name}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActivityTimeline items={projectActivity} maxItems={20} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Project Settings Modal (Progressive Disclosure from Header) */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Project Settings</DialogTitle>
            <DialogDescription>
              Update project details, status, and workspace visibility.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={(e) => {
                void form.handleSubmit((vals) => {
                  updateMutation.mutate(vals);
                })(e);
              }}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Project name</FormLabel>
                    <FormControl>
                      <Input disabled={!canWrite} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Textarea disabled={!canWrite} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Status</FormLabel>
                      <Select
                        disabled={!canWrite}
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="active">Active</SelectItem>
                          <SelectItem value="in_review">In Review</SelectItem>
                          <SelectItem value="archived">Archived</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="visibility"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Visibility</FormLabel>
                      <Select
                        disabled={!canWrite}
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="workspace">Workspace</SelectItem>
                          <SelectItem value="restricted">Restricted</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => { setSettingsOpen(false); }}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!canWrite || updateMutation.isPending}>
                  Save changes
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
