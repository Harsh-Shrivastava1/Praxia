import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Copy,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { ActivityTimeline } from "@/components/shared/ActivityTimeline";
import { ConfirmationDialog } from "@/components/shared/ConfirmationDialog";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ReportSectionContent } from "@/features/insights/ReportSectionContent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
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
import { GuidedReportDialog } from "@/features/insights/GuidedReportDialog";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { DashboardWidget, Report, WidgetType } from "@/types/entities";
import { formatDateShort } from "@/utils/formatters";

const CHART_COLORS = ["#1d4ed8", "#0f766e", "#475569", "#d97706"];

export default function InsightsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const { projects, activeProjectId, setActiveProjectId, activeProject } = useActiveProjectContext();

  const [reportSearch, setReportSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState(activeProjectId || "all");
  const [selectedDashId, setSelectedDashId] = useState<string>("");
  const [createDashOpen, setCreateDashOpen] = useState(false);
  const [newDashName, setNewDashName] = useState("");
  const [newDashDesc, setNewDashDesc] = useState("");
  const [renameDashOpen, setRenameDashOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [deleteDashTargetId, setDeleteDashTargetId] = useState<string | null>(null);

  const [addWidgetOpen, setAddWidgetOpen] = useState(false);
  const [widgetTitle, setWidgetTitle] = useState("");
  const [widgetType, setWidgetType] = useState<WidgetType>("bar_chart");
  const [widgetSpan, setWidgetSpan] = useState<"1" | "2" | "3">("1");
  const [editingWidget, setEditingWidget] = useState<DashboardWidget | null>(null);

  const [createReportOpen, setCreateReportOpen] = useState(false);
  const [previewReport, setPreviewReport] = useState<Report | null>(null);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  useEffect(() => {
    if (activeProjectId) {
      setProjectFilter(activeProjectId);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (searchParams.get("action") === "new-report") {
      setCreateReportOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const hasOrg = Boolean(activeOrganizationId);

  const {
    data: dashboards = [],
    isLoading,
    isError: dashError,
    error: dashErrObj,
    refetch: refetchDashboards,
  } = useQuery({
    queryKey: queryKeys.insights.dashboards(activeOrganizationId),
    queryFn: () => praxiaService.insights.listDashboards(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: reports = [], isError: reportsError } = useQuery({
    queryKey: queryKeys.insights.reports(activeOrganizationId),
    queryFn: () => praxiaService.insights.listReports(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: activity = [] } = useQuery({
    queryKey: queryKeys.activity.all(activeOrganizationId),
    queryFn: () => praxiaService.activity.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: workspaceMetrics } = useQuery({
    queryKey: queryKeys.insights.workspaceMetrics(activeOrganizationId),
    queryFn: () => praxiaService.insights.getWorkspaceMetrics(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: reportExports = [], refetch: refetchReportExports } = useQuery({
    queryKey: ["report-exports", activeOrganizationId, previewReport?.id ?? ""],
    queryFn: () =>
      praxiaService.insights.listExports(activeOrganizationId, previewReport?.id ?? ""),
    enabled: hasOrg && Boolean(previewReport?.id),
  });

  const activeDashboard = useMemo(
    () => dashboards.find((d) => d.id === selectedDashId) ?? dashboards[0],
    [dashboards, selectedDashId],
  );

  const filteredReports = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return reports.filter((r) => {
      if (projectFilter !== "all" && r.projectId !== projectFilter) return false;
      if (q && !`${r.title} ${r.reportType} ${r.sourceModule}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [reports, projectFilter, reportSearch]);

  const createDashMutation = useMutation({
    mutationFn: () =>
      praxiaService.insights.createDashboard(activeOrganizationId, {
        name: newDashName.trim(),
        description: newDashDesc.trim() || "Workspace summary dashboard.",
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.insights.dashboards(activeOrganizationId),
      });
      setSelectedDashId(created.id);
      setCreateDashOpen(false);
      setNewDashName("");
      setNewDashDesc("");
      toast.success(`Created dashboard "${created.name}".`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create dashboard.");
    },
  });

  const updateDashMutation = useMutation({
    mutationFn: (patch: Parameters<typeof praxiaService.insights.updateDashboard>[2]) =>
      praxiaService.insights.updateDashboard(activeOrganizationId, activeDashboard?.id ?? "", patch),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.insights.dashboards(activeOrganizationId),
      });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update dashboard.");
    },
  });

  const deleteDashMutation = useMutation({
    mutationFn: (id: string) => praxiaService.insights.deleteDashboard(activeOrganizationId, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.insights.dashboards(activeOrganizationId),
      });
      setSelectedDashId("");
      setDeleteDashTargetId(null);
      toast.success("Dashboard removed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove dashboard.");
    },
  });

  if (hasOrg && isLoading) return <LoadingState rows={6} label="Loading reports and dashboards..." />;
  if (hasOrg && (dashError || reportsError)) {
    return (
      <ErrorState
        title="Unable to load Insights"
        message={dashErrObj instanceof Error ? dashErrObj.message : "Request failed."}
        onRetry={() => void refetchDashboards()}
      />
    );
  }

  const activeMixData = workspaceMetrics?.module_mix ?? [];

  const activeBarData = workspaceMetrics
    ? [
        { name: "Docs", revenue: workspaceMetrics.documents, cost: workspaceMetrics.projects },
        { name: "Data", revenue: workspaceMetrics.datasets, cost: workspaceMetrics.research },
        {
          name: "Agents",
          revenue: workspaceMetrics.agents,
          cost: workspaceMetrics.agent_executions,
        },
        {
          name: "Workflows",
          revenue: workspaceMetrics.workflows,
          cost: workspaceMetrics.workflow_executions,
        },
        { name: "Reports", revenue: workspaceMetrics.reports, cost: 0 },
      ]
    : [];

  const moveWidget = (idx: number, delta: number) => {
    if (!activeDashboard) return;
    const target = idx + delta;
    if (target < 0 || target >= activeDashboard.widgets.length) return;
    const next = [...activeDashboard.widgets];
    const [removed] = next.splice(idx, 1);
    if (!removed) return;
    next.splice(target, 0, removed);
    updateDashMutation.mutate({ widgets: next });
  };

  const defaultProjId =
    projectFilter !== "all" ? projectFilter : activeProjectId || undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Dashboards"
        description="Compile finished briefings across documents, data, and research, or inspect workspace dashboards."
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "Reports & Dashboards" }]}
        badge={`${String(reports.length)} Reports`}
        projectBadge={
          activeProject
            ? { id: activeProject.id, name: activeProject.name, color: activeProject.color }
            : null
        }
        secondaryActions={
          canWrite ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCreateDashOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              New dashboard
            </Button>
          ) : null
        }
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                setCreateReportOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Generate report
            </Button>
          ) : null
        }
      />

      <Tabs defaultValue="reports" className="space-y-4">
        <TabsList>
          <TabsTrigger value="reports">Reports ({filteredReports.length})</TabsTrigger>
          <TabsTrigger value="dashboards">Dashboards ({dashboards.length})</TabsTrigger>
        </TabsList>

        {/* Report Library */}
        <TabsContent value="reports" className="space-y-4">
          <FilterToolbar
            search={reportSearch}
            onSearchChange={setReportSearch}
            searchPlaceholder="Search reports..."
            projects={projects}
            projectFilter={projectFilter}
            onProjectFilterChange={(val) => {
              setProjectFilter(val);
              setActiveProjectId(val === "all" ? "" : val);
            }}
            hasActiveFilters={Boolean(reportSearch || projectFilter !== "all")}
            onClearAll={() => {
              setReportSearch("");
              setProjectFilter("all");
              setActiveProjectId("");
            }}
          />

          {filteredReports.length === 0 ? (
            <EmptyState
              icon={FileSpreadsheet}
              title={
                reports.length === 0
                  ? "Generate a report from your project resources"
                  : "No matching reports"
              }
              description={
                reports.length === 0
                  ? "Select a project, document, dataset, or research investigation to build an exportable report."
                  : "Clear filters to view all saved reports."
              }
              action={
                canWrite ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setCreateReportOpen(true);
                    }}
                  >
                    <Plus className="mr-1.5 size-4" />
                    Generate report
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Report Title</TableHead>
                    <TableHead>Format</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReports.map((rep) => (
                    <TableRow key={rep.id}>
                      <TableCell className="text-xs font-medium">{rep.title}</TableCell>
                      <TableCell className="text-xs capitalize">{rep.reportType}</TableCell>
                      <TableCell className="text-xs capitalize">{rep.sourceModule}</TableCell>
                      <TableCell>
                        <StatusBadge status={rep.status} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateShort(rep.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setPreviewReport(rep);
                          }}
                        >
                          Preview & export
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* Dashboards */}
        <TabsContent value="dashboards" className="space-y-4">
          {dashboards.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No dashboards created yet"
              description="Create a dashboard to combine workspace charts, counts, and activity into one view."
              action={
                canWrite ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setCreateDashOpen(true);
                    }}
                  >
                    <Plus className="mr-1.5 size-4" />
                    New dashboard
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={activeDashboard?.id ?? ""}
                    onValueChange={(id) => {
                      setSelectedDashId(id);
                    }}
                  >
                    <SelectTrigger className="h-9 w-[230px] text-xs font-medium">
                      <SelectValue placeholder="Select dashboard" />
                    </SelectTrigger>
                    <SelectContent>
                      {dashboards.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {activeDashboard ? (
                    <Select
                      disabled={!canWrite}
                      value={activeDashboard.dateRange}
                      onValueChange={(val) => {
                        updateDashMutation.mutate({ dateRange: val as "7d" | "30d" | "90d" });
                      }}
                    >
                      <SelectTrigger className="h-9 w-[125px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="7d">Last 7 days</SelectItem>
                        <SelectItem value="30d">Last 30 days</SelectItem>
                        <SelectItem value="90d">Last 90 days</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : null}
                </div>

                {activeDashboard && canWrite ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setRenameValue(activeDashboard.name);
                        setRenameDashOpen(true);
                      }}
                    >
                      <Pencil className="mr-1.5 size-3.5" />
                      Rename
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void praxiaService.insights
                          .createDashboard(activeOrganizationId, {
                            name: `${activeDashboard.name} (Copy)`,
                            description: activeDashboard.description,
                          })
                          .then(async (copy) => {
                            await praxiaService.insights.updateDashboard(
                              activeOrganizationId,
                              copy.id,
                              { widgets: activeDashboard.widgets },
                            );
                            await queryClient.invalidateQueries({
                              queryKey: queryKeys.insights.dashboards(activeOrganizationId),
                            });
                            setSelectedDashId(copy.id);
                            toast.success("Dashboard duplicated.");
                          })
                          .catch((err: unknown) => {
                            toast.error(
                              err instanceof Error ? err.message : "Failed to duplicate dashboard.",
                            );
                          });
                      }}
                    >
                      <Copy className="mr-1.5 size-3.5" />
                      Duplicate
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setAddWidgetOpen(true);
                      }}
                    >
                      <Plus className="mr-1.5 size-3.5" />
                      Add widget
                    </Button>
                    {dashboards.length > 1 ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-destructive"
                        aria-label="Delete dashboard"
                        onClick={() => {
                          setDeleteDashTargetId(activeDashboard.id);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {activeDashboard ? (
                activeDashboard.widgets.length === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="This dashboard has no widgets yet"
                    description="Add a chart, activity feed, or metric widget to start tracking workspace outputs."
                    action={
                      canWrite ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            setAddWidgetOpen(true);
                          }}
                        >
                          <Plus className="mr-1.5 size-4" />
                          Add widget
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-3">
                    {activeDashboard.widgets.map((widget, idx) => (
                      <Card
                        key={widget.id}
                        className={`border-border shadow-none ${
                          widget.span === 3
                            ? "lg:col-span-3"
                            : widget.span === 2
                              ? "lg:col-span-2"
                              : "lg:col-span-1"
                        }`}
                      >
                        <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <CardTitle className="text-sm">{widget.title}</CardTitle>
                              <Badge variant="outline" className="text-[10px] font-normal">
                                {widget.dataSourceLabel}
                              </Badge>
                            </div>
                            <CardDescription className="text-xs">{widget.description}</CardDescription>
                          </div>
                          {canWrite ? (
                            <div className="flex items-center gap-0.5">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-6"
                                disabled={idx === 0}
                                onClick={() => {
                                  moveWidget(idx, -1);
                                }}
                                aria-label="Move widget earlier"
                              >
                                <ArrowLeft className="size-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-6"
                                disabled={idx === activeDashboard.widgets.length - 1}
                                onClick={() => {
                                  moveWidget(idx, 1);
                                }}
                                aria-label="Move widget later"
                              >
                                <ArrowRight className="size-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-6"
                                onClick={() => {
                                  setEditingWidget(widget);
                                }}
                                aria-label="Edit widget"
                              >
                                <Pencil className="size-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-6 text-destructive"
                                onClick={() => {
                                  updateDashMutation.mutate({
                                    widgets: activeDashboard.widgets.filter((w) => w.id !== widget.id),
                                  });
                                }}
                                aria-label="Remove widget"
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            </div>
                          ) : null}
                        </CardHeader>

                        <CardContent>
                          {widget.type === "kpi" || widget.type === "trend" ? (
                            <div className="flex items-baseline justify-between pt-2">
                              <span className="text-2xl font-semibold tabular-nums">
                                {widget.metricValue ??
                                  (workspaceMetrics
                                    ? String(
                                        workspaceMetrics.documents +
                                          workspaceMetrics.datasets +
                                          workspaceMetrics.workflows,
                                      )
                                    : "Data unavailable")}
                              </span>
                              {widget.metricDelta ? (
                                <span className="text-xs font-medium text-emerald-700">
                                  {widget.metricDelta}
                                </span>
                              ) : null}
                            </div>
                          ) : widget.type === "bar_chart" ? (
                            activeBarData.length === 0 ? (
                              <p className="py-10 text-center text-xs text-muted-foreground">
                                Metric series unavailable until workspace activity is recorded.
                              </p>
                            ) : (
                              <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart data={activeBarData}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                                    <YAxis tick={{ fontSize: 11 }} />
                                    <RechartsTooltip />
                                    <Bar
                                      dataKey="revenue"
                                      name="Items"
                                      fill="#1d4ed8"
                                      radius={[4, 4, 0, 0]}
                                    />
                                    <Bar
                                      dataKey="cost"
                                      name="Runs / Links"
                                      fill="#94a3b8"
                                      radius={[4, 4, 0, 0]}
                                    />
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            )
                          ) : widget.type === "line_chart" ? (
                            activeBarData.length === 0 ? (
                              <p className="py-10 text-center text-xs text-muted-foreground">
                                Trend data not yet available.
                              </p>
                            ) : (
                              <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                  <LineChart data={activeBarData}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                                    <YAxis tick={{ fontSize: 11 }} />
                                    <RechartsTooltip />
                                    <Line type="monotone" dataKey="revenue" stroke="#1d4ed8" strokeWidth={2} />
                                  </LineChart>
                                </ResponsiveContainer>
                              </div>
                            )
                          ) : widget.type === "pie_chart" ? (
                            activeMixData.length === 0 ? (
                              <p className="py-10 text-center text-xs text-muted-foreground">
                                Distribution unavailable yet.
                              </p>
                            ) : (
                              <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                  <PieChart>
                                    <Pie data={activeMixData} dataKey="value" nameKey="name" outerRadius={72} label>
                                      {activeMixData.map((_, i) => (
                                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                                      ))}
                                    </Pie>
                                    <RechartsTooltip />
                                  </PieChart>
                                </ResponsiveContainer>
                              </div>
                            )
                          ) : widget.type === "activity_feed" ? (
                            <ActivityTimeline items={activity} maxItems={4} />
                          ) : (
                            <p className="text-xs text-muted-foreground">
                              {widget.description || `${widget.type.replace(/_/g, " ")} widget`}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )
              ) : null}
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Guided Report Dialog */}
      <GuidedReportDialog
        open={createReportOpen}
        onOpenChange={setCreateReportOpen}
        organizationId={activeOrganizationId}
        projects={projects}
        defaultProjectId={defaultProjId}
      />

      {/* Create Dashboard Modal */}
      <Dialog open={createDashOpen} onOpenChange={setCreateDashOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Dashboard</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={newDashName}
              onChange={(e) => {
                setNewDashName(e.target.value);
              }}
              placeholder="Dashboard title"
            />
            <Textarea
              value={newDashDesc}
              onChange={(e) => {
                setNewDashDesc(e.target.value);
              }}
              placeholder="Description (optional)"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setCreateDashOpen(false); }}>
              Cancel
            </Button>
            <Button
              disabled={!newDashName.trim() || createDashMutation.isPending}
              onClick={() => {
                createDashMutation.mutate();
              }}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Dashboard Modal */}
      <Dialog open={renameDashOpen} onOpenChange={setRenameDashOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename Dashboard</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => {
              setRenameValue(e.target.value);
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setRenameDashOpen(false); }}>
              Cancel
            </Button>
            <Button
              disabled={!renameValue.trim() || updateDashMutation.isPending}
              onClick={() => {
                void updateDashMutation
                  .mutateAsync({ name: renameValue.trim() })
                  .then(() => {
                    setRenameDashOpen(false);
                    toast.success("Dashboard renamed.");
                  });
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Widget Modal */}
      <Dialog open={addWidgetOpen} onOpenChange={setAddWidgetOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Widget</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Module Activity Mix", type: "pie_chart" as const },
                { label: "Workspace Bar Chart", type: "bar_chart" as const },
                { label: "Recent Activity Feed", type: "activity_feed" as const },
              ].map((tpl) => (
                <Button
                  key={tpl.label}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => {
                    setWidgetTitle(tpl.label);
                    setWidgetType(tpl.type);
                  }}
                >
                  {tpl.label}
                </Button>
              ))}
            </div>
            <div className="space-y-1">
              <label className="font-medium">Widget Title</label>
              <Input
                value={widgetTitle}
                onChange={(e) => {
                  setWidgetTitle(e.target.value);
                }}
                placeholder="e.g., Activity Overview"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium">Display Type</label>
                <Select value={widgetType} onValueChange={(v) => { setWidgetType(v as WidgetType); }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bar_chart">Bar Chart</SelectItem>
                    <SelectItem value="line_chart">Line Chart</SelectItem>
                    <SelectItem value="pie_chart">Pie Chart</SelectItem>
                    <SelectItem value="activity_feed">Activity Feed</SelectItem>
                    <SelectItem value="kpi">Workspace Count</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Width</label>
                <Select value={widgetSpan} onValueChange={(v) => { setWidgetSpan(v as "1" | "2" | "3"); }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 Column</SelectItem>
                    <SelectItem value="2">2 Columns</SelectItem>
                    <SelectItem value="3">Full Width</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setAddWidgetOpen(false); }}>
              Cancel
            </Button>
            <Button
              disabled={!widgetTitle.trim() || !activeDashboard || updateDashMutation.isPending}
              onClick={() => {
                if (!activeDashboard) return;
                const created: DashboardWidget = {
                  id: `wid_${String(Date.now())}`,
                  title: widgetTitle.trim(),
                  type: widgetType,
                  span: Number(widgetSpan) as 1 | 2 | 3,
                  metricValue:
                    widgetType === "kpi" || widgetType === "trend"
                      ? workspaceMetrics
                        ? String(workspaceMetrics.documents + workspaceMetrics.datasets)
                        : undefined
                      : undefined,
                  description: "Workspace dashboard widget",
                  dataSourceLabel: "Workspace Data",
                };
                void updateDashMutation
                  .mutateAsync({ widgets: [...activeDashboard.widgets, created] })
                  .then(() => {
                    setWidgetTitle("");
                    setAddWidgetOpen(false);
                    toast.success("Widget added.");
                  });
              }}
            >
              Add Widget
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Widget Modal */}
      <Dialog
        open={Boolean(editingWidget)}
        onOpenChange={(open) => {
          if (!open) setEditingWidget(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Widget</DialogTitle>
          </DialogHeader>
          {editingWidget ? (
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium">Title</label>
                <Input
                  value={editingWidget.title}
                  onChange={(e) => {
                    setEditingWidget({ ...editingWidget, title: e.target.value });
                  }}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Description</label>
                <Input
                  value={editingWidget.description}
                  onChange={(e) => {
                    setEditingWidget({ ...editingWidget, description: e.target.value });
                  }}
                />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setEditingWidget(null); }}>
              Cancel
            </Button>
            <Button
              disabled={updateDashMutation.isPending}
              onClick={() => {
                if (!activeDashboard || !editingWidget) return;
                void updateDashMutation
                  .mutateAsync({
                    widgets: activeDashboard.widgets.map((w) =>
                      w.id === editingWidget.id ? editingWidget : w,
                    ),
                  })
                  .then(() => {
                    setEditingWidget(null);
                    toast.success("Widget updated.");
                  });
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Report Preview Dialog */}
      <Dialog
        open={Boolean(previewReport)}
        onOpenChange={(open) => {
          if (!open) setPreviewReport(null);
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
          {previewReport ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4 pr-6">
                <div>
                  <Badge variant="outline" className="mb-1.5 text-[10px]">
                    Report Preview
                  </Badge>
                  <h2 className="text-xl font-semibold text-foreground">{previewReport.title}</h2>
                  <p className="text-xs text-muted-foreground">
                    Author: {previewReport.ownerName} · {formatDateShort(previewReport.createdAt)} · Source:{" "}
                    {previewReport.sourceModule}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { label: "PDF", fmt: "pdf" },
                      { label: "DOCX", fmt: "docx" },
                      { label: "Excel", fmt: "xlsx" },
                      { label: "CSV", fmt: "csv" },
                      { label: "ZIP", fmt: "zip" },
                    ] as const
                  ).map(({ label, fmt }) => (
                    <Button
                      key={label}
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      disabled={exportingFormat !== null}
                      onClick={() => {
                        setExportingFormat(fmt);
                        void praxiaService.insights
                          .exportReport(
                            activeOrganizationId,
                            previewReport.id,
                            previewReport.title,
                            fmt,
                          )
                          .then(() => {
                            toast.success(`Exported "${previewReport.title}" as ${label}.`);
                            void refetchReportExports();
                          })
                          .catch((err: unknown) => {
                            toast.error(
                              err instanceof Error ? err.message : `Failed to export ${label}.`,
                            );
                          })
                          .finally(() => {
                            setExportingFormat(null);
                          });
                      }}
                    >
                      <Download className="mr-1 size-3" />
                      {exportingFormat === fmt ? "..." : label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                {previewReport.sections.map((sec) => (
                  <section key={sec.id} className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-foreground">{sec.title}</h3>
                    <ReportSectionContent section={sec} />
                  </section>
                ))}
              </div>

              {reportExports.length > 0 ? (
                <div className="border-t border-border pt-3">
                  <h4 className="text-xs font-semibold text-foreground">Export History</h4>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {reportExports.slice(0, 8).map((exp) => (
                      <Badge key={exp.id} variant="secondary" className="text-[10px] font-normal">
                        {exp.exportFormat.toUpperCase()} · {exp.filename} ({Math.max(1, Math.round(exp.sizeBytes / 1024))} KB)
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              {previewReport.references.length > 0 ? (
                <div className="border-t border-border pt-3">
                  <h4 className="text-xs font-semibold text-foreground">Sources & References</h4>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {previewReport.references.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteDashTargetId)}
        onOpenChange={(open) => {
          if (!open) setDeleteDashTargetId(null);
        }}
        title="Delete dashboard?"
        description="This removes this dashboard and its widget layout from the workspace."
        confirmLabel="Delete dashboard"
        isPending={deleteDashMutation.isPending}
        onConfirm={() => {
          if (deleteDashTargetId) deleteDashMutation.mutate(deleteDashTargetId);
        }}
      />
    </div>
  );
}
