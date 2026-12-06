import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  GitBranch,
  History,
  Layers,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Star,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { SmartChartRenderer } from "@/components/charts/SmartChartRenderer";
import { SpreadsheetPreviewTable } from "@/components/data/SpreadsheetPreviewTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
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
import { GuidedReportDialog } from "@/features/insights/GuidedReportDialog";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type {
  ChartKind,
  DatasetAnalysis,
  SmartChartSpec,
  StructuredDatasetAnswer,
} from "@/types/entities";
import { formatBytes, formatDateShort, formatNumber } from "@/utils/formatters";

const SEMANTIC_OPTIONS = [
  "revenue",
  "profit",
  "expense",
  "currency",
  "percentage",
  "quantity",
  "rating",
  "duration",
  "numeric_metric",
  "date",
  "location",
  "category",
  "segment",
  "product",
  "status",
  "payment_method",
  "identifier",
  "customer_id",
  "email_contact",
  "sensitive_pii",
  "boolean_flag",
  "text",
];

function renderAnswerCard(
  item: {
    id: string;
    title: string;
    operation?: string;
    calculatedSummary: string;
    structured?: StructuredDatasetAnswer | null;
    chartSpec?: SmartChartSpec | null;
    explanation: string;
    isSaved?: boolean;
  },
  opts: {
    onToggleSave?: () => void;
    onFollowUp?: (question: string) => void;
    onExportChart?: (spec: SmartChartSpec, fmt: "png" | "svg" | "csv") => void;
  },
) {
  const s = item.structured;
  return (
    <div key={item.id} className="space-y-3 rounded-lg border border-border bg-card p-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2.5">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-foreground">{item.title}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            {item.operation ? (
              <Badge variant="outline" className="font-mono text-[10px]">
                {item.operation}
              </Badge>
            ) : null}
            {s?.source_datasets && s.source_datasets.length > 0 ? (
              <span>Sources: {s.source_datasets.join(", ")}</span>
            ) : null}
            {s?.applied_filters && s.applied_filters.length > 0 ? (
              <Badge variant="secondary" className="text-[10px]">
                Filters: {s.applied_filters.join(" AND ")}
              </Badge>
            ) : null}
          </div>
        </div>
        {opts.onToggleSave ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-[11px]"
            onClick={opts.onToggleSave}
          >
            <Star
              className={`mr-1 size-3 ${
                item.isSaved ? "fill-amber-400 text-amber-500" : "text-muted-foreground"
              }`}
            />
            {item.isSaved ? "Saved" : "Save Analysis"}
          </Button>
        ) : null}
      </div>

      {/* 1. Direct Answer + 2. Actual Calculated Result */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-md border border-blue-200 bg-blue-50/50 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-800">
            Direct Answer
          </div>
          <p className="mt-1 text-xs leading-relaxed font-medium text-foreground">
            {s?.direct_answer || item.calculatedSummary}
          </p>
        </div>
        <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
            <CheckCircle2 className="size-3" />
            Verified Calculation
          </div>
          <p className="mt-1 text-xs leading-relaxed text-foreground">{item.calculatedSummary}</p>
        </div>
      </div>

      {/* 3. Explanation */}
      <div className="rounded-md border border-border bg-muted/20 p-3">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Plain-Language Explanation
        </div>
        <p className="mt-1 leading-relaxed text-foreground">
          {s?.explanation || item.explanation}
        </p>
      </div>

      {/* 4. Auto-Selected Visualization */}
      {item.chartSpec && item.chartSpec.series.length > 0 ? (
        <SmartChartRenderer
          spec={item.chartSpec}
          height={260}
          onExport={
            opts.onExportChart
              ? (fmt) => {
                  if (item.chartSpec) opts.onExportChart?.(item.chartSpec, fmt);
                }
              : undefined
          }
        />
      ) : null}

      {/* 5. Observations + 6. Limitations */}
      {(s?.observations && s.observations.length > 0) || s?.limitations ? (
        <div className="grid gap-3 md:grid-cols-2">
          {s.observations && s.observations.length > 0 ? (
            <div className="rounded-md border border-border p-3">
              <div className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">
                Key Observations
              </div>
              <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                {s.observations.map((obs, idx) => (
                  <li key={idx}>{obs}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {s.limitations ? (
            <div className="rounded-md border border-amber-200/70 bg-amber-50/40 p-3">
              <div className="mb-1 text-[10px] font-semibold uppercase text-amber-900">
                Scope &amp; Limitations
              </div>
              <p className="text-amber-950/90">{s.limitations}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 7. Suggested Follow-Ups */}
      {s?.suggested_followups && s.suggested_followups.length > 0 && opts.onFollowUp ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-medium text-muted-foreground">Follow-up:</span>
          {s.suggested_followups.map((fq) => (
            <Button
              key={fq}
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              onClick={() => {
                opts.onFollowUp?.(fq);
              }}
            >
              {fq}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function DatasetDetailPage() {
  const { datasetId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const recordRecentItem = useAppStore((s) => s.recordRecentItem);

  const [activeTab, setActiveTab] = useState("overview");
  const [reportDialogOpen, setReportDialogOpen] = useState(false);

  // Preview state
  const [rowSearch, setRowSearch] = useState("");
  const [filterCol, setFilterCol] = useState<string>("none");
  const [filterVal, setFilterVal] = useState("");
  const [sortColumn, setSortColumn] = useState<string>("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [livePageSize, setLivePageSize] = useState(50);

  // Analysis Builder state
  const [anaOp, setAnaOp] = useState<string>("group_sum");
  const [anaMetric, setAnaMetric] = useState<string>("");
  const [anaGroup, setAnaGroup] = useState<string>("");
  const [anaSecondGroup, setAnaSecondGroup] = useState<string>("");
  const [anaGranularity, setAnaGranularity] = useState<string>("month");
  const [latestBuiltAnalysis, setLatestBuiltAnalysis] = useState<DatasetAnalysis | null>(null);

  // Visualizations studio state
  const [chartType, setChartType] = useState<ChartKind>("bar");
  const [xCol, setXCol] = useState<string>("");
  const [yCol, setYCol] = useState<string>("");
  const [groupCol, setGroupCol] = useState<string>("none");
  const [chartAgg, setChartAgg] = useState<"sum" | "mean" | "count">("sum");
  const [chartTitle, setChartTitle] = useState("Dataset Visualization");
  const [histColumn, setHistColumn] = useState<string>("");

  // AI Q&A state
  const [activeThreadId, setActiveThreadId] = useState<string>("");
  const [nlQuestion, setNlQuestion] = useState("");
  const [secondaryDatasetIds, setSecondaryDatasetIds] = useState<string[]>([]);
  const [qaFilterCol, setQaFilterCol] = useState<string>("none");
  const [qaFilterOp, setQaFilterOp] = useState<"eq" | "gt" | "lt" | "contains">("eq");
  const [qaFilterVal, setQaFilterVal] = useState("");
  const [latestQaResult, setLatestQaResult] = useState<DatasetAnalysis | null>(null);

  // Cleaning options state
  const [cleanDropDups, setCleanDropDups] = useState(true);
  const [cleanTrim, setCleanTrim] = useState(true);
  const [cleanFillNum, setCleanFillNum] = useState(false);
  const [cleanFillCat, setCleanFillCat] = useState(false);

  const hasOrg = Boolean(activeOrganizationId);

  const {
    data: dataset,
    isLoading,
    isError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.data.detail(activeOrganizationId, datasetId),
    queryFn: () => praxiaService.data.get(activeOrganizationId, datasetId),
    enabled: hasOrg && Boolean(datasetId),
  });

  const { data: allDatasets = [] } = useQuery({
    queryKey: queryKeys.data.all(activeOrganizationId),
    queryFn: () => praxiaService.data.list(activeOrganizationId),
    enabled: hasOrg,
  });

  const { data: projects = [] } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: hasOrg,
  });

  const { data: analyses = [] } = useQuery({
    queryKey: queryKeys.data.analyses(activeOrganizationId),
    queryFn: () => praxiaService.data.listAnalyses(activeOrganizationId),
    enabled: hasOrg,
  });

  const { data: threads = [] } = useQuery({
    queryKey: ["data", activeOrganizationId, datasetId, "threads"],
    queryFn: () => praxiaService.data.listThreads(activeOrganizationId, datasetId),
    enabled: hasOrg && Boolean(datasetId),
  });

  const { data: reports = [] } = useQuery({
    queryKey: queryKeys.insights.reports(activeOrganizationId),
    queryFn: () => praxiaService.insights.listReports(activeOrganizationId),
    enabled: hasOrg,
  });

  useEffect(() => {
    if (!dataset || !activeOrganizationId) return;
    recordRecentItem({
      id: dataset.id,
      organizationId: activeOrganizationId,
      projectId: dataset.projectId,
      type: "dataset",
      title: dataset.name,
      subtitle: `${dataset.rowCount.toLocaleString()} rows · ${dataset.columnCount} cols`,
      route: `/data/${dataset.id}`,
    });
  }, [dataset, activeOrganizationId, recordRecentItem]);

  useEffect(() => {
    if (threads.length > 0 && !activeThreadId) {
      setActiveThreadId(threads[0]?.id ?? "");
    }
  }, [threads, activeThreadId]);

  const invalidateDataset = async () => {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.data.detail(activeOrganizationId, datasetId),
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.data.all(activeOrganizationId),
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.data.statistics(activeOrganizationId, datasetId),
    });
  };

  const selectSheetMutation = useMutation({
    mutationFn: (sheetName: string) =>
      praxiaService.data.selectSheet(activeOrganizationId, datasetId, sheetName),
    onSuccess: async (updated) => {
      await invalidateDataset();
      toast.success(`Switched active sheet/table to "${updated.selectedSheet}".`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to switch sheet.");
    },
  });

  const retryMutation = useMutation({
    mutationFn: () => praxiaService.data.retry(activeOrganizationId, datasetId),
    onSuccess: async () => {
      await invalidateDataset();
      toast.success("Dataset reprocessed successfully.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Reprocessing failed.");
    },
  });

  const updateColumnMutation = useMutation({
    mutationFn: (input: {
      colName: string;
      semanticOverride?: string | null;
      isIdentifier?: boolean;
      isSensitive?: boolean;
    }) =>
      praxiaService.data.updateColumn(activeOrganizationId, datasetId, input.colName, {
        semanticOverride: input.semanticOverride,
        isIdentifier: input.isIdentifier,
        isSensitive: input.isSensitive,
      }),
    onSuccess: async () => {
      await invalidateDataset();
      toast.success("Column semantic profile updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update column.");
    },
  });

  const cleanMutation = useMutation({
    mutationFn: () =>
      praxiaService.data.cleanDataset(activeOrganizationId, datasetId, {
        dropDuplicates: cleanDropDups,
        trimStrings: cleanTrim,
        fillNumericMedian: cleanFillNum,
        fillCategoricalUnknown: cleanFillCat,
      }),
    onSuccess: async (cleaned) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.data.all(activeOrganizationId) });
      toast.success(`Created cleaned dataset "${cleaned.name}" (${cleaned.rowCount.toLocaleString()} rows).`);
      void navigate(`/data/${cleaned.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create cleaned dataset.");
    },
  });

  const createThreadMutation = useMutation({
    mutationFn: () =>
      praxiaService.data.createThread(activeOrganizationId, datasetId, {
        title: `Analysis Thread (${threads.length + 1})`,
        secondaryDatasetIds,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: ["data", activeOrganizationId, datasetId, "threads"],
      });
      setActiveThreadId(created.id);
      toast.success("Started new Q&A thread.");
    },
  });

  const askMutation = useMutation({
    mutationFn: async (prompt: string) => {
      let tid = activeThreadId;
      if (!tid && canWrite) {
        const created = await praxiaService.data.createThread(activeOrganizationId, datasetId, {
          title: prompt.slice(0, 60),
          secondaryDatasetIds,
        });
        tid = created.id;
        setActiveThreadId(created.id);
      }
      const filters =
        qaFilterCol !== "none" && qaFilterVal.trim()
          ? [{ column: qaFilterCol, op: qaFilterOp, value: qaFilterVal.trim() }]
          : undefined;
      return praxiaService.data.ask(activeOrganizationId, datasetId, prompt, {
        threadId: tid || undefined,
        secondaryDatasetIds,
        filters,
      });
    },
    onSuccess: async (res) => {
      setLatestQaResult(res);
      await queryClient.invalidateQueries({ queryKey: queryKeys.data.analyses(activeOrganizationId) });
      await queryClient.invalidateQueries({
        queryKey: ["data", activeOrganizationId, datasetId, "threads"],
      });
      toast.success("Calculated verified answer.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Dataset query failed.");
    },
  });

  const runAnalysisMutation = useMutation({
    mutationFn: (payload: Parameters<typeof praxiaService.data.runAnalysis>[2]) =>
      praxiaService.data.runAnalysis(activeOrganizationId, datasetId, payload),
    onSuccess: async (res) => {
      setLatestBuiltAnalysis(res);
      await queryClient.invalidateQueries({ queryKey: queryKeys.data.analyses(activeOrganizationId) });
      toast.success("Analysis completed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Analysis failed.");
    },
  });

  const toggleSaveMutation = useMutation({
    mutationFn: (input: { analysisId: string; nextSaved: boolean }) =>
      praxiaService.data.updateAnalysis(activeOrganizationId, input.analysisId, {
        isSaved: input.nextSaved,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.data.analyses(activeOrganizationId) });
      toast.success("Updated saved status.");
    },
  });

  const allColumns = useMemo(() => dataset?.columns ?? [], [dataset]);
  const numericColumns = useMemo(
    () => allColumns.filter((c) => c.inferredType === "number"),
    [allColumns],
  );
  const categoricalColumns = useMemo(
    () => allColumns.filter((c) => c.inferredType === "string" && !c.isIdentifier),
    [allColumns],
  );
  const dateColumns = useMemo(
    () => allColumns.filter((c) => c.inferredType === "date"),
    [allColumns],
  );

  const activeX = xCol || categoricalColumns[0]?.name || allColumns[0]?.name || "";
  const activeY = yCol || numericColumns[0]?.name || allColumns[1]?.name || "";
  const activeHistColumn = histColumn || numericColumns[0]?.name || "";
  const resolvedAnaMetric = anaMetric || numericColumns[0]?.name || "";
  const resolvedAnaGroup = anaGroup || categoricalColumns[0]?.name || allColumns[0]?.name || "";
  const resolvedAnaSecondGroup = anaSecondGroup || categoricalColumns[1]?.name || "";

  const {
    data: previewDto,
    isFetching: previewFetching,
    refetch: refetchPreview,
  } = useQuery({
    queryKey: queryKeys.data.preview(
      activeOrganizationId,
      datasetId,
      `${String(page)}:${String(livePageSize)}:${rowSearch}:${sortColumn}:${sortDir}:${filterCol}:${filterVal}`,
    ),
    queryFn: () =>
      praxiaService.data.getPreview(activeOrganizationId, datasetId, {
        page,
        pageSize: livePageSize,
        search: rowSearch,
        sortBy: sortColumn || undefined,
        sortDir,
        filterCol: filterCol === "none" ? undefined : filterCol,
        filterVal: filterVal || undefined,
      }),
    enabled: hasOrg && Boolean(datasetId),
    placeholderData: (prev) => prev,
  });

  const chartXCol = chartType === "histogram" ? activeHistColumn || activeY : activeX;
  const chartYCol =
    chartType === "pie" || chartType === "donut" || chartType === "histogram" || chartType === "heatmap"
      ? undefined
      : activeY || undefined;

  const { data: chartDto } = useQuery({
    queryKey: queryKeys.data.charts(
      activeOrganizationId,
      datasetId,
      `${chartType}:${chartXCol}:${chartYCol ?? ""}:${groupCol}:${chartAgg}`,
    ),
    queryFn: () =>
      praxiaService.data.getCharts(activeOrganizationId, datasetId, {
        chartType,
        xColumn: chartXCol,
        yColumn: chartYCol,
        groupColumn: groupCol === "none" ? undefined : groupCol,
        agg: chartAgg,
      }),
    enabled: hasOrg && Boolean(datasetId) && Boolean(chartXCol),
  });

  if (isLoading) return <LoadingState rows={6} label="Profiling dataset intelligence..." />;
  if (isError || !dataset) {
    return (
      <ErrorState
        title="Unable to load dataset"
        message={loadError instanceof Error ? loadError.message : "Dataset could not be found."}
        onRetry={() => void refetch()}
      />
    );
  }

  const project = projects.find((p) => p.id === dataset.projectId);
  const datasetAnalyses = analyses.filter((a) => a.datasetId === dataset.id);
  const savedAnalyses = datasetAnalyses.filter((a) => a.isSaved);
  const projectReports = reports.filter(
    (r) =>
      r.projectId === dataset.projectId ||
      (r.sourceReferences ?? []).some((sr) => sr.resourceId === dataset.id),
  );
  const otherDatasets = allDatasets.filter((d) => d.id !== dataset.id);

  const qualityReport = (dataset.qualityReport ?? {}) as {
    quality_score?: number;
    quality_breakdown?: Record<string, number | string>;
    issues?: Array<{
      id: string;
      severity: string;
      category: string;
      column: string | null;
      affected_records: number;
      message: string;
      recommended_action: string;
    }>;
    recommendations?: string[];
  };
  const qualityScore = qualityReport.quality_score ?? dataset.completenessPct;
  const sourceMeta = (dataset.sourceMetadata ?? {}) as {
    suggested_questions?: string[];
    primary_date_range?: { column: string; min_date: string; max_date: string; span_days: number };
    warnings?: string[];
  };
  const suggestedQuestions = sourceMeta.suggested_questions ?? [
    "What is overall performance and total KPIs?",
    "Identify missing values, duplicates, and data quality issues",
    "Detect numeric outliers across key metrics",
  ];
  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];

  const totalItems = previewDto ? previewDto.total : dataset.rows.length;
  const pagedRows = previewDto ? previewDto.items : dataset.rows.slice(0, livePageSize);

  const handleExportChart = (spec: SmartChartSpec, fmt: "png" | "svg" | "csv") => {
    void praxiaService.data
      .exportChart(activeOrganizationId, dataset.id, {
        chartType: spec.chart_type || "bar",
        xColumn: spec.x_key || activeX,
        yColumn: spec.y_key && allColumns.some((c) => c.name === spec.y_key) ? spec.y_key : activeY,
        format: fmt,
        title: spec.title,
      })
      .then(() => toast.success(`Exported chart (${fmt.toUpperCase()}).`))
      .catch((err: unknown) =>
        toast.error(err instanceof Error ? err.message : "Failed to export chart."),
      );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={dataset.name}
        description={
          dataset.description ||
          `${dataset.fileType.toUpperCase()} dataset · ${dataset.rowCount.toLocaleString()} records × ${dataset.columnCount} columns · ${dataset.completenessPct}% completeness`
        }
        breadcrumbs={[
          { label: "Home", to: "/dashboard" },
          { label: "Data", to: "/data" },
          { label: dataset.name },
        ]}
        badge={dataset.versionNumber && dataset.versionNumber > 1 ? `v${dataset.versionNumber}` : dataset.fileType.toUpperCase()}
        projectBadge={project ? { id: project.id, name: project.name, color: project.color } : null}
        secondaryActions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={dataset.status} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void praxiaService.data
                  .download(
                    activeOrganizationId,
                    dataset.id,
                    dataset.originalFilename || `${dataset.name}.${dataset.fileType}`,
                    true,
                  )
                  .then(() => toast.success("Downloaded CSV."));
              }}
            >
              <Download className="mr-1.5 size-3.5" />
              Export CSV
            </Button>
          </div>
        }
        primaryAction={
          <Button
            size="sm"
            onClick={() => {
              setReportDialogOpen(true);
            }}
          >
            <BarChart3 className="mr-1.5 size-3.5" />
            Generate report
          </Button>
        }
      />

      {dataset.status === "failed" ? (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>Processing failed: {dataset.errorMessage || "Unable to parse uploaded file."}</span>
            {canWrite ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  retryMutation.mutate();
                }}
                disabled={retryMutation.isPending}
              >
                <RefreshCw className="mr-1.5 size-3.5" />
                Retry processing
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {sourceMeta.warnings && sourceMeta.warnings.length > 0 ? (
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertDescription className="text-xs">
            {sourceMeta.warnings.join(" ")}
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="preview">Data Preview</TabsTrigger>
          <TabsTrigger value="analysis">Analysis</TabsTrigger>
          <TabsTrigger value="ask">AI Assistant</TabsTrigger>
          <TabsTrigger value="visualizations">Visualizations</TabsTrigger>
          <TabsTrigger value="quality">Data Quality</TabsTrigger>
          <TabsTrigger value="reports">Reports ({projectReports.length})</TabsTrigger>
          <TabsTrigger value="history">History &amp; Exports ({datasetAnalyses.length})</TabsTrigger>
        </TabsList>

        {/* 1. OVERVIEW */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Records</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {dataset.rowCount.toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {dataset.sizeBytes ? formatBytes(dataset.sizeBytes) : dataset.fileType.toUpperCase()}
                </div>
              </CardContent>
            </Card>
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Columns</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{dataset.columnCount}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {numericColumns.length} numeric · {categoricalColumns.length} category
                </div>
              </CardContent>
            </Card>
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Quality Score</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-primary">
                  {qualityScore.toFixed(1)}/100
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {dataset.completenessPct}% non-null cells
                </div>
              </CardContent>
            </Card>
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Duplicate Rows</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {dataset.duplicateCount.toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {qualityReport.issues?.length ?? 0} quality issue(s)
                </div>
              </CardContent>
            </Card>
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Date Span</div>
                <div className="mt-1 text-sm font-semibold tabular-nums">
                  {sourceMeta.primary_date_range
                    ? `${sourceMeta.primary_date_range.min_date} → ${sourceMeta.primary_date_range.max_date}`
                    : "No date field"}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {sourceMeta.primary_date_range
                    ? `${sourceMeta.primary_date_range.span_days.toLocaleString()} days`
                    : `Updated ${formatDateShort(dataset.updatedAt || dataset.uploadedAt)}`}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Multi-Worksheet / Multi-Table Picker */}
          {dataset.availableSheets && dataset.availableSheets.length > 1 ? (
            <Card className="border-border shadow-none">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                <div className="flex items-center gap-2">
                  <Layers className="size-4 text-primary" />
                  <span>
                    Multiple worksheets/tables detected ({dataset.availableSheets.length}). Currently profiling:{" "}
                    <strong>{dataset.selectedSheet}</strong>
                  </span>
                </div>
                <Select
                  value={dataset.selectedSheet || ""}
                  disabled={!canWrite || selectSheetMutation.isPending}
                  onValueChange={(sheet) => {
                    selectSheetMutation.mutate(sheet);
                  }}
                >
                  <SelectTrigger className="h-8 w-56 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {dataset.availableSheets.map((s) => (
                      <SelectItem key={s.name} value={s.name}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Suggested Questions */}
            <Card className="border-border shadow-none lg:col-span-7">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Sparkles className="size-4 text-primary" />
                  Suggested Questions for This Dataset
                </CardTitle>
                <CardDescription className="text-xs">
                  Automatically generated from your detected business columns. Click any question to run verified calculations and AI insights.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {suggestedQuestions.map((q) => (
                  <Button
                    key={q}
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={!canWrite || askMutation.isPending}
                    onClick={() => {
                      setActiveTab("ask");
                      askMutation.mutate(q);
                    }}
                  >
                    {q}
                  </Button>
                ))}
              </CardContent>
            </Card>

            {/* Quick Actions & Schema Snapshot */}
            <Card className="border-border shadow-none lg:col-span-5">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Detected Schema &amp; Business Roles</CardTitle>
                <CardDescription className="text-xs">
                  Click Quality tab to customize semantic meanings or create a cleaned version
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                  {allColumns.map((col) => (
                    <Badge key={col.name} variant="secondary" className="text-[11px] font-normal">
                      {col.name} ·{" "}
                      <span className="ml-1 text-primary">
                        {col.semanticOverride || col.semanticType || col.inferredType}
                      </span>
                    </Badge>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" variant="outline" onClick={() => { setActiveTab("preview"); }}>
                    Preview rows
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setActiveTab("analysis"); }}>
                    Analyze metrics
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setActiveTab("visualizations"); }}>
                    Visualize
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* 2. DATA PREVIEW */}
        <TabsContent value="preview" className="space-y-3">
          <SpreadsheetPreviewTable
            columns={allColumns.map((c) => ({
              name: c.name,
              inferredType: c.inferredType,
              semanticType: c.semanticOverride || c.semanticType || null,
              isIdentifier: c.isIdentifier,
              isSensitive: c.isSensitive,
              missingCount: c.missingCount,
              nullPct: c.nullPct,
              uniqueCount: c.uniqueCount,
              duplicateCount: c.duplicateCount,
            }))}
            rows={pagedRows}
            totalMatching={totalItems}
            page={page}
            pageSize={livePageSize}
            onPageChange={setPage}
            onPageSizeChange={(sz) => {
              setLivePageSize(sz);
              setPage(1);
            }}
            search={rowSearch}
            onSearchChange={(v) => {
              setRowSearch(v);
              setPage(1);
            }}
            filterCol={filterCol}
            onFilterColChange={(v) => {
              setFilterCol(v);
              setPage(1);
            }}
            filterVal={filterVal}
            onFilterValChange={(v) => {
              setFilterVal(v);
              setPage(1);
            }}
            sortBy={sortColumn}
            sortDir={sortDir}
            onSortChange={(col, dir) => {
              setSortColumn(col);
              setSortDir(dir);
              setPage(1);
            }}
            onClearFilters={() => {
              setRowSearch("");
              setFilterCol("none");
              setFilterVal("");
              setSortColumn("");
              setSortDir("asc");
              setPage(1);
            }}
            onRefresh={() => {
              void refetchPreview();
            }}
            isFetching={previewFetching}
            summary={{
              rowCount: dataset.rowCount,
              columnCount: dataset.columnCount,
              fileFormat: dataset.fileType,
              sizeBytes: dataset.sizeBytes,
              processingStatus: dataset.status,
              missingCount: allColumns.reduce((acc, c) => acc + c.missingCount, 0),
              duplicateCount: dataset.duplicateCount,
              qualityScore,
              description: dataset.description ?? undefined,
            }}
            availableSheets={dataset.availableSheets}
            selectedSheet={dataset.selectedSheet}
            onSelectSheet={(sh) => {
              if (canWrite && sh !== dataset.selectedSheet) {
                selectSheetMutation.mutate(sh);
              }
            }}
          />
        </TabsContent>

        {/* 3. ANALYSIS WORKSPACE */}
        <TabsContent value="analysis" className="space-y-4">
          {/* Interactive No-Code Analysis Builder */}
          <Card className="border-border shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Interactive Analysis Builder</CardTitle>
              <CardDescription className="text-xs">
                Group, compare, track time trends, or inspect correlations deterministically via DuckDB &amp; Pandas
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="space-y-1">
                  <label className="font-medium">Analysis Type</label>
                  <Select value={anaOp} onValueChange={setAnaOp}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="overview_kpis">Business KPI Overview</SelectItem>
                      <SelectItem value="group_sum">Group Sum Comparison</SelectItem>
                      <SelectItem value="group_mean">Group Average Comparison</SelectItem>
                      <SelectItem value="top_bottom">Top / Bottom Performers</SelectItem>
                      <SelectItem value="time_series">Time-Series Trend</SelectItem>
                      <SelectItem value="cross_tab">2D Cross-Tabulation</SelectItem>
                      <SelectItem value="waterfall_breakdown">Profit Waterfall Bridge</SelectItem>
                      <SelectItem value="funnel_breakdown">Stage / Status Funnel</SelectItem>
                      <SelectItem value="correlations">Correlation Matrix</SelectItem>
                      <SelectItem value="outliers">Outlier Detection</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium">Metric Column</label>
                  <Select value={resolvedAnaMetric} onValueChange={setAnaMetric}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {numericColumns.map((c) => (
                        <SelectItem key={c.name} value={c.name}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium">Group / Dimension</label>
                  <Select value={resolvedAnaGroup} onValueChange={setAnaGroup}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allColumns.map((c) => (
                        <SelectItem key={c.name} value={c.name}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {anaOp === "time_series" ? (
                  <div className="space-y-1">
                    <label className="font-medium">Time Granularity</label>
                    <Select value={anaGranularity} onValueChange={setAnaGranularity}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="day">Daily</SelectItem>
                        <SelectItem value="week">Weekly</SelectItem>
                        <SelectItem value="month">Monthly</SelectItem>
                        <SelectItem value="quarter">Quarterly</SelectItem>
                        <SelectItem value="year">Yearly</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ) : anaOp === "cross_tab" ? (
                  <div className="space-y-1">
                    <label className="font-medium">Breakdown Column</label>
                    <Select value={resolvedAnaSecondGroup} onValueChange={setAnaSecondGroup}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {allColumns.map((c) => (
                          <SelectItem key={c.name} value={c.name}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div />
                )}

                <div className="flex items-end">
                  <Button
                    className="h-9 w-full"
                    disabled={!canWrite || runAnalysisMutation.isPending}
                    onClick={() => {
                      runAnalysisMutation.mutate({
                        operation: anaOp,
                        name: `${anaOp.replace(/_/g, " ").toUpperCase()} — ${resolvedAnaMetric || "Dataset"}`,
                        metric: resolvedAnaMetric || undefined,
                        groupBy: resolvedAnaGroup || undefined,
                        secondaryGroup: anaOp === "cross_tab" ? resolvedAnaSecondGroup || undefined : undefined,
                        dateColumn: dateColumns[0]?.name,
                        granularity: anaGranularity,
                        isSaved: true,
                      });
                    }}
                  >
                    {runAnalysisMutation.isPending ? "Calculating..." : "Run & Save Analysis"}
                  </Button>
                </div>
              </div>

              {latestBuiltAnalysis
                ? renderAnswerCard(
                    {
                      id: latestBuiltAnalysis.id,
                      title: latestBuiltAnalysis.name,
                      operation: latestBuiltAnalysis.operation,
                      calculatedSummary: latestBuiltAnalysis.calculatedSummary,
                      structured: latestBuiltAnalysis.structuredAnswer,
                      chartSpec: latestBuiltAnalysis.chartSpec,
                      explanation: latestBuiltAnalysis.explanation,
                      isSaved: latestBuiltAnalysis.isSaved,
                    },
                    {
                      onToggleSave: () => {
                        toggleSaveMutation.mutate({
                          analysisId: latestBuiltAnalysis.id,
                          nextSaved: !latestBuiltAnalysis.isSaved,
                        });
                      },
                      onExportChart: handleExportChart,
                    },
                  )
                : null}
            </CardContent>
          </Card>

          {/* Complete Statistical Summary Table */}
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">Numerical Column Statistics</CardTitle>
                  <CardDescription className="text-xs">
                    Exact sums, averages, medians, dispersion, and percentiles across {dataset.rowCount.toLocaleString()} records
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {numericColumns.length === 0 ? (
                <p className="text-xs text-muted-foreground">No numeric columns found.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Column</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead className="text-right">Sum</TableHead>
                        <TableHead className="text-right">Mean</TableHead>
                        <TableHead className="text-right">Median</TableHead>
                        <TableHead className="text-right">Min</TableHead>
                        <TableHead className="text-right">Max</TableHead>
                        <TableHead className="text-right">Std Dev</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {numericColumns.map((col) => (
                        <TableRow key={col.name}>
                          <TableCell className="font-mono text-xs font-medium">{col.name}</TableCell>
                          <TableCell className="text-xs capitalize text-primary">
                            {col.semanticOverride || col.semanticType || "metric"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {col.sum !== undefined ? formatNumber(col.sum) : "—"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {col.mean !== undefined ? formatNumber(col.mean) : "—"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {col.median !== undefined ? formatNumber(col.median) : "—"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {col.min !== undefined ? formatNumber(col.min) : "—"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {col.max !== undefined ? formatNumber(col.max) : "—"}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {col.stdDev !== undefined ? formatNumber(col.stdDev) : "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. AI ASSISTANT (Conversational Multi-Turn + Multi-Dataset) */}
        <TabsContent value="ask" className="space-y-4">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-1.5 text-base">
                    <MessageSquare className="size-4 text-primary" />
                    AI Dataset Assistant &amp; Follow-up Threads
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Ask in plain language. Questions are planned against verified columns, computed via DuckDB &amp; Pandas, and explained with evidence &amp; charts.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {threads.length > 0 ? (
                    <Select value={activeThread?.id ?? ""} onValueChange={setActiveThreadId}>
                      <SelectTrigger className="h-8 w-52 text-xs">
                        <SelectValue placeholder="Select thread" />
                      </SelectTrigger>
                      <SelectContent>
                        {threads.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                  {canWrite ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => {
                        createThreadMutation.mutate();
                      }}
                    >
                      <Plus className="mr-1 size-3.5" />
                      New thread
                    </Button>
                  ) : null}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 text-xs">
              {/* Optional Filter & Secondary Dataset Scope */}
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/20 p-2.5">
                <Filter className="size-3.5 text-muted-foreground" />
                <span className="font-medium text-muted-foreground">Optional Filter:</span>
                <Select value={qaFilterCol} onValueChange={setQaFilterCol}>
                  <SelectTrigger className="h-7 w-36 bg-background text-[11px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No filter</SelectItem>
                    {allColumns.map((c) => (
                      <SelectItem key={c.name} value={c.name}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {qaFilterCol !== "none" ? (
                  <>
                    <Select
                      value={qaFilterOp}
                      onValueChange={(v) => { setQaFilterOp(v as "eq" | "gt" | "lt" | "contains"); }}
                    >
                      <SelectTrigger className="h-7 w-24 bg-background text-[11px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="eq">=</SelectItem>
                        <SelectItem value="contains">contains</SelectItem>
                        <SelectItem value="gt">&gt;</SelectItem>
                        <SelectItem value="lt">&lt;</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      value={qaFilterVal}
                      onChange={(e) => { setQaFilterVal(e.target.value); }}
                      placeholder="Value..."
                      className="h-7 w-32 bg-background text-[11px]"
                    />
                  </>
                ) : null}

                {otherDatasets.length > 0 ? (
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Compare with:
                    </span>
                    {otherDatasets.slice(0, 3).map((od) => {
                      const active = secondaryDatasetIds.includes(od.id);
                      return (
                        <button
                          key={od.id}
                          type="button"
                          onClick={() => {
                            setSecondaryDatasetIds((prev) =>
                              active ? prev.filter((id) => id !== od.id) : [...prev, od.id],
                            );
                          }}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            active
                              ? "border-primary bg-primary/10 font-medium text-primary"
                              : "border-border bg-background text-muted-foreground"
                          }`}
                        >
                          {od.name}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {/* Suggested Questions */}
              <div className="flex flex-wrap gap-1.5">
                {suggestedQuestions.map((prompt) => (
                  <Button
                    key={prompt}
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                    disabled={askMutation.isPending || !canWrite}
                    onClick={() => {
                      askMutation.mutate(prompt);
                    }}
                  >
                    {prompt}
                  </Button>
                ))}
              </div>

              {/* Question Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!nlQuestion.trim() || askMutation.isPending) return;
                  const q = nlQuestion.trim();
                  setNlQuestion("");
                  askMutation.mutate(q);
                }}
                className="flex gap-2"
              >
                <Input
                  value={nlQuestion}
                  onChange={(e) => {
                    setNlQuestion(e.target.value);
                  }}
                  placeholder="Ask anything (e.g., Show monthly net_sales_inr trend, then 'Now compare regions')..."
                  className="h-9 text-xs"
                />
                <Button type="submit" size="sm" disabled={!nlQuestion.trim() || askMutation.isPending}>
                  <Send className="mr-1.5 size-3.5" />
                  {askMutation.isPending ? "Analyzing..." : "Ask"}
                </Button>
              </form>

              {/* Thread Conversation Messages OR Latest Answer */}
              <div className="space-y-3">
                {activeThread && activeThread.messages.length > 0
                  ? activeThread.messages
                      .filter((m) => m.role === "assistant")
                      .slice()
                      .reverse()
                      .map((msg, idx) => {
                        const matchedUser =
                          activeThread.messages.find(
                            (u, uIdx) =>
                              u.role === "user" &&
                              uIdx <
                                activeThread.messages.findIndex((am) => am.id === msg.id),
                          ) ?? null;
                        const linkedAna = datasetAnalyses.find((a) => a.id === msg.analysisId);
                        return renderAnswerCard(
                          {
                            id: msg.id,
                            title:
                              linkedAna?.name ??
                              matchedUser?.content ??
                              `Response #${activeThread.messages.length - idx}`,
                            operation: linkedAna?.operation,
                            calculatedSummary: linkedAna?.calculatedSummary ?? msg.content,
                            structured: msg.structuredPayload,
                            chartSpec: msg.chartSpec,
                            explanation: msg.structuredPayload?.explanation ?? msg.content,
                            isSaved: linkedAna?.isSaved,
                          },
                          {
                            onToggleSave: linkedAna
                              ? () => {
                                  toggleSaveMutation.mutate({
                                    analysisId: linkedAna.id,
                                    nextSaved: !linkedAna.isSaved,
                                  });
                                }
                              : undefined,
                            onFollowUp: (fq) => {
                              askMutation.mutate(fq);
                            },
                            onExportChart: handleExportChart,
                          },
                        );
                      })
                  : latestQaResult
                    ? renderAnswerCard(
                        {
                          id: latestQaResult.id,
                          title: latestQaResult.name,
                          operation: latestQaResult.operation,
                          calculatedSummary: latestQaResult.calculatedSummary,
                          structured: latestQaResult.structuredAnswer,
                          chartSpec: latestQaResult.chartSpec,
                          explanation: latestQaResult.explanation,
                          isSaved: latestQaResult.isSaved,
                        },
                        {
                          onFollowUp: (fq) => { askMutation.mutate(fq); },
                          onExportChart: handleExportChart,
                        },
                      )
                    : datasetAnalyses.slice(0, 5).map((ana) =>
                        renderAnswerCard(
                          {
                            id: ana.id,
                            title: ana.name,
                            operation: ana.operation,
                            calculatedSummary: ana.calculatedSummary,
                            structured: ana.structuredAnswer,
                            chartSpec: ana.chartSpec,
                            explanation: ana.explanation,
                            isSaved: ana.isSaved,
                          },
                          {
                            onFollowUp: (fq) => { askMutation.mutate(fq); },
                            onExportChart: handleExportChart,
                          },
                        ),
                      )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. VISUALIZATIONS STUDIO */}
        <TabsContent value="visualizations" className="space-y-4">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Chart Intelligence Studio</CardTitle>
              <CardDescription className="text-xs">
                All charts aggregate across the complete dataset ({dataset.rowCount.toLocaleString()} records) with PNG, SVG, and CSV export
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="space-y-1">
                  <label className="font-medium">Chart Style</label>
                  <Select value={chartType} onValueChange={(v) => { setChartType(v as ChartKind); }}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bar">Vertical Bar</SelectItem>
                      <SelectItem value="horizontal_bar">Horizontal Bar</SelectItem>
                      <SelectItem value="grouped_bar">Grouped Bar</SelectItem>
                      <SelectItem value="stacked_bar">Stacked Bar</SelectItem>
                      <SelectItem value="stacked_pct">100% Stacked Bar</SelectItem>
                      <SelectItem value="line">Line Trend</SelectItem>
                      <SelectItem value="multi_line">Multi-Series Line</SelectItem>
                      <SelectItem value="area">Area Trend</SelectItem>
                      <SelectItem value="stacked_area">Stacked Area</SelectItem>
                      <SelectItem value="pie">Pie Chart</SelectItem>
                      <SelectItem value="donut">Donut Chart</SelectItem>
                      <SelectItem value="treemap">Treemap</SelectItem>
                      <SelectItem value="scatter">Scatter Plot</SelectItem>
                      <SelectItem value="heatmap">Correlation Heatmap</SelectItem>
                      <SelectItem value="histogram">Distribution Histogram</SelectItem>
                      <SelectItem value="boxplot">Box Plot (Quartiles)</SelectItem>
                      <SelectItem value="pareto">Pareto (80/20)</SelectItem>
                      <SelectItem value="funnel">Funnel</SelectItem>
                      <SelectItem value="radar">Radar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium">X-Axis / Category</label>
                  <Select value={activeX} onValueChange={setXCol}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allColumns.map((col) => (
                        <SelectItem key={col.name} value={col.name}>
                          {col.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium">Y-Axis / Metric</label>
                  <Select value={activeY} onValueChange={setYCol}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {numericColumns.map((col) => (
                        <SelectItem key={col.name} value={col.name}>
                          {col.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium">Split By (Optional)</label>
                  <Select value={groupCol} onValueChange={setGroupCol}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {categoricalColumns.map((col) => (
                        <SelectItem key={col.name} value={col.name}>
                          {col.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium">Aggregation</label>
                  <Select
                    value={chartAgg}
                    onValueChange={(v) => { setChartAgg(v as "sum" | "mean" | "count"); }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sum">Sum</SelectItem>
                      <SelectItem value="mean">Average</SelectItem>
                      <SelectItem value="count">Record Count</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Input
                  value={chartTitle}
                  onChange={(e) => { setChartTitle(e.target.value); }}
                  placeholder="Chart Title"
                  className="h-8 max-w-xs text-xs"
                />
                {chartType === "histogram" && numericColumns.length > 0 ? (
                  <Select value={activeHistColumn} onValueChange={setHistColumn}>
                    <SelectTrigger className="h-8 w-44 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {numericColumns.map((col) => (
                        <SelectItem key={col.name} value={col.name}>
                          {col.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </div>

              {chartDto ? (
                <SmartChartRenderer
                  spec={{
                    ...chartDto,
                    title: chartTitle.trim() ? chartTitle : chartDto.title,
                  }}
                  height={360}
                  onExport={(fmt) => {
                    void praxiaService.data
                      .exportChart(activeOrganizationId, dataset.id, {
                        chartType,
                        xColumn: chartXCol,
                        yColumn: chartYCol,
                        groupColumn: groupCol === "none" ? undefined : groupCol,
                        agg: chartAgg,
                        format: fmt,
                        title: chartTitle,
                      })
                      .then(() => toast.success(`Exported chart as ${fmt.toUpperCase()}.`));
                  }}
                />
              ) : (
                <LoadingState rows={3} label="Computing chart..." />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 6. DATA QUALITY & SEMANTIC SCHEMA */}
        <TabsContent value="quality" className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Card className="border-border shadow-none">
              <CardContent className="space-y-2 p-4">
                <div className="text-xs text-muted-foreground">Data Quality Score</div>
                <div className="text-2xl font-semibold tabular-nums text-primary">
                  {qualityScore.toFixed(1)}/100
                </div>
                <Progress value={qualityScore} />
              </CardContent>
            </Card>
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Completeness</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {dataset.completenessPct}%
                </div>
              </CardContent>
            </Card>
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Duplicate Records</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {dataset.duplicateCount.toLocaleString()}
                </div>
              </CardContent>
            </Card>
            <Card className="border-border shadow-none">
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">Issues Detected</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">
                  {qualityReport.issues?.length ?? 0}
                </div>
              </CardContent>
            </Card>
          </div>

          {qualityReport.quality_breakdown ? (
            <Card className="border-border shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Transparent Quality Formula</CardTitle>
                <CardDescription className="text-xs">
                  {String(qualityReport.quality_breakdown.formula ?? "")}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-xs sm:grid-cols-4">
                <div>
                  Completeness:{" "}
                  <strong>
                    {qualityReport.quality_breakdown.completeness_points}/
                    {qualityReport.quality_breakdown.completeness_max}
                  </strong>
                </div>
                <div>
                  Uniqueness:{" "}
                  <strong>
                    {qualityReport.quality_breakdown.uniqueness_points}/
                    {qualityReport.quality_breakdown.uniqueness_max}
                  </strong>
                </div>
                <div>
                  Validity:{" "}
                  <strong>
                    {qualityReport.quality_breakdown.validity_points}/
                    {qualityReport.quality_breakdown.validity_max}
                  </strong>
                </div>
                <div>
                  Consistency:{" "}
                  <strong>
                    {qualityReport.quality_breakdown.consistency_points}/
                    {qualityReport.quality_breakdown.consistency_max}
                  </strong>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Non-Destructive Cleaning Card */}
          {canWrite ? (
            <Card className="border-border shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Wand2 className="size-4 text-primary" />
                  Create Cleaned Dataset Version (Non-Destructive)
                </CardTitle>
                <CardDescription className="text-xs">
                  Original uploaded file is always preserved. Approved cleaning steps create a separate versioned copy.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-4">
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={cleanDropDups}
                      onCheckedChange={(v) => { setCleanDropDups(Boolean(v)); }}
                    />
                    <span>Remove exact duplicate rows ({dataset.duplicateCount})</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={cleanTrim}
                      onCheckedChange={(v) => { setCleanTrim(Boolean(v)); }}
                    />
                    <span>Trim extra text whitespace</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={cleanFillNum}
                      onCheckedChange={(v) => { setCleanFillNum(Boolean(v)); }}
                    />
                    <span>Impute missing numbers with median</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={cleanFillCat}
                      onCheckedChange={(v) => { setCleanFillCat(Boolean(v)); }}
                    />
                    <span>Fill missing categories with &ldquo;Unknown&rdquo;</span>
                  </label>
                </div>
                <Button
                  size="sm"
                  disabled={cleanMutation.isPending}
                  onClick={() => {
                    cleanMutation.mutate();
                  }}
                >
                  {cleanMutation.isPending ? "Creating cleaned copy..." : "Create Cleaned Version"}
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {/* Issues Detected */}
          {qualityReport.issues && qualityReport.issues.length > 0 ? (
            <Card className="border-border shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Detected Issues &amp; Recommendations</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Severity</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Column</TableHead>
                        <TableHead className="text-right">Affected</TableHead>
                        <TableHead>Details</TableHead>
                        <TableHead>Recommended Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {qualityReport.issues.map((iss) => (
                        <TableRow key={iss.id}>
                          <TableCell className="text-xs capitalize">
                            <StatusBadge
                              status={iss.severity === "high" ? "failed" : "warning"}
                              label={iss.severity}
                            />
                          </TableCell>
                          <TableCell className="text-xs font-medium">{iss.category}</TableCell>
                          <TableCell className="font-mono text-xs">{iss.column ?? "Dataset"}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {iss.affected_records.toLocaleString()}
                          </TableCell>
                          <TableCell className="max-w-xs text-xs text-muted-foreground">
                            {iss.message}
                          </TableCell>
                          <TableCell className="max-w-xs text-xs text-muted-foreground">
                            {iss.recommended_action}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Interactive Column Understanding & Semantic Override */}
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Column Understanding &amp; Semantic Correction</CardTitle>
              <CardDescription className="text-xs">
                Detected physical data types vs inferred business meanings. Correct any semantic role below.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Column</TableHead>
                      <TableHead>Physical Type</TableHead>
                      <TableHead>Semantic Role</TableHead>
                      <TableHead className="text-right">Unique</TableHead>
                      <TableHead className="text-right">Missing</TableHead>
                      <TableHead>Flags</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {allColumns.map((col) => (
                      <TableRow key={col.name}>
                        <TableCell className="font-mono text-xs font-medium">{col.name}</TableCell>
                        <TableCell className="text-xs capitalize">{col.inferredType}</TableCell>
                        <TableCell>
                          <Select
                            disabled={!canWrite || updateColumnMutation.isPending}
                            value={col.semanticOverride || col.semanticType || "text"}
                            onValueChange={(val) => {
                              updateColumnMutation.mutate({
                                colName: col.name,
                                semanticOverride: val,
                              });
                            }}
                          >
                            <SelectTrigger className="h-7 w-40 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SEMANTIC_OPTIONS.map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {col.uniqueCount.toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {col.missingCount.toLocaleString()} ({col.nullPct ?? 0}%)
                        </TableCell>
                        <TableCell className="space-x-1 text-xs">
                          {col.isIdentifier ? <Badge variant="secondary">ID</Badge> : null}
                          {col.isSensitive ? (
                            <Badge variant="outline" className="border-amber-300 text-amber-800">
                              <ShieldAlert className="mr-1 size-3" />
                              Sensitive
                            </Badge>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 7. REPORTS */}
        <TabsContent value="reports" className="space-y-4">
          <Card className="border-border shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base">Dataset &amp; Project Reports</CardTitle>
                <CardDescription className="text-xs">
                  Generate multi-page PDF, DOCX, multi-sheet Excel, or CSV/ZIP bundles backed by this dataset
                </CardDescription>
              </div>
              {canWrite ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setReportDialogOpen(true);
                  }}
                >
                  <FileSpreadsheet className="mr-1.5 size-3.5" />
                  Create Data Analysis Report
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2">
              {projectReports.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No reports generated yet for this dataset or project. Click Create Data Analysis Report above.
                </p>
              ) : (
                projectReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-foreground">{rep.title}</div>
                      <div className="text-muted-foreground">
                        {rep.reportType} · {formatDateShort(rep.createdAt)} · {rep.sections.length} section(s)
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(["pdf", "docx", "xlsx", "csv", "zip"] as const).map((fmt) => (
                        <Button
                          key={fmt}
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px] uppercase"
                          onClick={() => {
                            void praxiaService.insights
                              .exportReport(activeOrganizationId, rep.id, rep.title, fmt)
                              .then(() => toast.success(`Exported ${fmt.toUpperCase()}.`));
                          }}
                        >
                          <Download className="mr-1 size-3" />
                          {fmt}
                        </Button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 8. HISTORY & EXPORTS */}
        <TabsContent value="history" className="space-y-4">
          {dataset.parentDatasetId ? (
            <Alert>
              <GitBranch className="size-4" />
              <AlertDescription className="text-xs">
                Version {dataset.versionNumber ?? 2} derived cleanly from{" "}
                <Link to={`/data/${dataset.parentDatasetId}`} className="font-semibold text-primary underline">
                  parent dataset
                </Link>
                . Original upload remains preserved.
              </AlertDescription>
            </Alert>
          ) : null}

          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <History className="size-4 text-primary" />
                Saved &amp; Historical Analyses ({datasetAnalyses.length}) · Pinned ({savedAnalyses.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {datasetAnalyses.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No analyses run yet. Use Analysis or AI Assistant tabs to calculate metrics.
                </p>
              ) : (
                <div className="space-y-2">
                  {datasetAnalyses.map((ana) => (
                    <div
                      key={ana.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 font-medium text-foreground">
                          <span>{ana.name}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {ana.operation}
                          </Badge>
                        </div>
                        <div className="text-muted-foreground">{ana.calculatedSummary}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            toggleSaveMutation.mutate({
                              analysisId: ana.id,
                              nextSaved: !ana.isSaved,
                            });
                          }}
                        >
                          <Star
                            className={`mr-1 size-3.5 ${
                              ana.isSaved ? "fill-amber-400 text-amber-500" : "text-muted-foreground"
                            }`}
                          />
                          {ana.isSaved ? "Saved" : "Save"}
                        </Button>
                        <Badge variant="outline" className="text-[10px]">
                          {formatDateShort(ana.createdAt)}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <GuidedReportDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        organizationId={activeOrganizationId}
        projects={projects}
        defaultProjectId={dataset.projectId}
        defaultSourceModule="data"
        defaultTitle={`${dataset.name} Analysis Report`}
        defaultResourceRef={{ module: "data", resourceId: dataset.id }}
      />
    </div>
  );
}
