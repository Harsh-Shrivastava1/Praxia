import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileSpreadsheet,
  GitCompare,
  LayoutGrid,
  List as ListIcon,
  Star,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { ResourceCard } from "@/components/shared/ResourceCard";
import { EmptyState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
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
import { DatasetUploadDialog } from "@/features/data/DatasetUploadDialog";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Dataset } from "@/types/entities";
import { formatDateShort } from "@/utils/formatters";

export default function DataPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const { projects, activeProjectId, setActiveProjectId, activeProject } = useActiveProjectContext();

  const [uploadOpen, setUploadOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState(activeProjectId || "all");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");

  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  const [mergeMode, setMergeMode] = useState<"compare" | "append" | "join">("compare");
  const [joinKey, setJoinKey] = useState("");
  const [joinType, setJoinType] = useState<"inner" | "left" | "outer">("inner");
  const [mergedName, setMergedName] = useState("");
  const [mergePreview, setMergePreview] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (activeProjectId) {
      setProjectFilter(activeProjectId);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (searchParams.get("action") === "upload") {
      setUploadOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const hasOrg = Boolean(activeOrganizationId);
  const { data: datasets = [], isLoading } = useQuery({
    queryKey: queryKeys.data.all(activeOrganizationId),
    queryFn: () => praxiaService.data.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: analyses = [] } = useQuery({
    queryKey: queryKeys.data.analyses(activeOrganizationId),
    queryFn: () => praxiaService.data.listAnalyses(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: docs = [] } = useQuery({
    queryKey: queryKeys.docs.all(activeOrganizationId),
    queryFn: () => praxiaService.docs.list(activeOrganizationId),
    enabled: hasOrg,
  });

  const importDocMutation = useMutation({
    mutationFn: (docId: string) => praxiaService.data.importFromDocument(activeOrganizationId, docId),
    onSuccess: async (ds) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.data.all(activeOrganizationId) });
      toast.success(`Imported "${ds.name}" into Data Intelligence.`);
      void navigate(`/data/${ds.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Unable to import document.");
    },
  });

  const mergeMutation = useMutation({
    mutationFn: () =>
      praxiaService.data.compareOrMerge(activeOrganizationId, {
        leftDatasetId: leftId,
        rightDatasetId: rightId,
        mode: mergeMode,
        joinKey: mergeMode === "join" ? joinKey.trim() || undefined : undefined,
        joinType,
        mergedName: mergedName.trim() || undefined,
      }),
    onSuccess: async (res) => {
      setMergePreview(res.compatibility);
      if (res.mergedDataset) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.data.all(activeOrganizationId) });
        toast.success(`Created combined dataset "${res.mergedDataset.name}".`);
        setMergeOpen(false);
        void navigate(`/data/${res.mergedDataset.id}`);
      } else {
        toast.success("Schema compatibility checked.");
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Compare/merge check failed.");
    },
  });

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects],
  );

  const tabularDocsNotYetDatasets = useMemo(() => {
    const existingNames = new Set(datasets.map((d) => d.originalFilename ?? d.name));
    return docs.filter(
      (doc) =>
        (doc.format === "csv" || doc.format === "xlsx") &&
        (projectFilter === "all" || doc.projectId === projectFilter) &&
        !existingNames.has(doc.filename),
    );
  }, [docs, datasets, projectFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return datasets.filter((ds) => {
      if (projectFilter !== "all" && ds.projectId !== projectFilter) return false;
      if (q && !`${ds.name} ${ds.fileType} ${ds.ownerName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [datasets, projectFilter, search]);

  const columns: Array<DataTableColumn<Dataset>> = [
    {
      key: "name",
      header: "Dataset",
      render: (ds) => (
        <div className="space-y-0.5">
          <Link to={`/data/${ds.id}`} className="font-medium text-foreground hover:underline">
            {ds.name}
          </Link>
          {ds.versionNumber && ds.versionNumber > 1 ? (
            <span className="ml-2 text-[10px] text-muted-foreground">v{ds.versionNumber}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "project",
      header: "Project",
      className: "text-xs text-muted-foreground",
      render: (ds) => (
        <Link to={`/projects/${ds.projectId}`} className="hover:underline">
          {projectMap.get(ds.projectId) ?? "Project"}
        </Link>
      ),
    },
    {
      key: "format",
      header: "Format",
      className: "text-xs uppercase text-muted-foreground",
      render: (ds) => (
        <Badge variant="outline" className="text-[10px] uppercase">
          {ds.fileType}
        </Badge>
      ),
    },
    {
      key: "shape",
      header: "Rows × Columns",
      className: "text-xs tabular-nums text-muted-foreground",
      render: (ds) => `${ds.rowCount.toLocaleString()} × ${ds.columnCount}`,
    },
    {
      key: "quality",
      header: "Quality",
      className: "text-xs tabular-nums text-muted-foreground",
      render: (ds) => {
        const qScore = Number(ds.qualityReport?.quality_score ?? ds.completenessPct);
        return `${qScore.toFixed(1)}/100`;
      },
    },
    {
      key: "status",
      header: "Status",
      render: (ds) => <StatusBadge status={ds.status} />,
    },
    {
      key: "updated",
      header: "Uploaded",
      className: "text-xs text-muted-foreground",
      render: (ds) => formatDateShort(ds.uploadedAt),
    },
    {
      key: "action",
      header: "",
      className: "text-right",
      render: (ds) => (
        <Button variant="outline" size="sm" asChild className="h-7 text-xs">
          <Link to={`/data/${ds.id}`}>Open Workspace</Link>
        </Button>
      ),
    },
  ];

  if (hasOrg && isLoading) return <LoadingState rows={6} label="Loading datasets..." />;

  const uploadDefaultProjectId =
    projectFilter !== "all" ? projectFilter : activeProjectId || projects[0]?.id;

  const leftDs = datasets.find((d) => d.id === leftId);
  const rightDs = datasets.find((d) => d.id === rightId);
  const sharedCols =
    leftDs && rightDs
      ? leftDs.columns
          .map((c) => c.name)
          .filter((name) => rightDs.columns.some((rc) => rc.name === name))
      : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Intelligence"
        description="Upload spreadsheets, databases, JSON, Parquet, or document tables to profile quality, calculate deterministic metrics, ask AI questions, and generate reports."
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "Data" }]}
        badge={`${String(datasets.length)} Datasets`}
        projectBadge={
          activeProject
            ? { id: activeProject.id, name: activeProject.name, color: activeProject.color }
            : null
        }
        secondaryActions={
          datasets.length >= 2 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLeftId(datasets[0]?.id ?? "");
                setRightId(datasets[1]?.id ?? "");
                setMergePreview(null);
                setMergeOpen(true);
              }}
            >
              <GitCompare className="mr-1.5 size-4" />
              Compare / Combine
            </Button>
          ) : null
        }
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                setUploadOpen(true);
              }}
            >
              <Upload className="mr-1.5 size-4" />
              Add dataset
            </Button>
          ) : null
        }
      />

      {tabularDocsNotYetDatasets.length > 0 && canWrite ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-2.5 text-xs">
          <div>
            <span className="font-semibold text-foreground">
              Structured table file detected in Documents:{" "}
            </span>
            <span className="text-muted-foreground">
              &ldquo;{tabularDocsNotYetDatasets[0]?.filename}&rdquo; can be imported into Data Intelligence for interactive profiling, Q&amp;A, and charts.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 bg-white text-xs"
            disabled={importDocMutation.isPending}
            onClick={() => {
              const first = tabularDocsNotYetDatasets[0];
              if (first) importDocMutation.mutate(first.id);
            }}
          >
            {importDocMutation.isPending ? "Importing..." : "Analyze in Data Intelligence"}
          </Button>
        </div>
      ) : null}

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search datasets..."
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
        rightActions={
          <div className="flex items-center gap-1 rounded-md border border-border p-0.5">
            <Button
              variant={viewMode === "table" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2"
              aria-label="Table view"
              onClick={() => {
                setViewMode("table");
              }}
            >
              <ListIcon className="size-3.5" />
            </Button>
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2"
              aria-label="Grid view"
              onClick={() => {
                setViewMode("grid");
              }}
            >
              <LayoutGrid className="size-3.5" />
            </Button>
          </div>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title={
            datasets.length === 0
              ? "Upload a dataset to begin AI analysis"
              : "No matching datasets"
          }
          description={
            datasets.length === 0
              ? "Supports CSV, TSV, Excel (.xlsx/.xlsm), JSON, JSONL, Parquet, XML, SQLite, SQL dumps, and PDF/DOCX tables."
              : "Clear search or project filters to see all datasets."
          }
          action={
            canWrite ? (
              <Button
                size="sm"
                onClick={() => {
                  setUploadOpen(true);
                }}
              >
                <Upload className="mr-1.5 size-4" />
                Add dataset
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === "table" ? (
        <DataTable data={filtered} columns={columns} getRowKey={(ds) => ds.id} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((ds) => (
            <ResourceCard
              key={ds.id}
              title={ds.name}
              to={`/data/${ds.id}`}
              status={ds.status}
              description={`${ds.rowCount.toLocaleString()} rows · ${ds.columnCount} columns · ${ds.completenessPct}% complete`}
              badges={
                <Badge variant="secondary" className="text-[10px] uppercase">
                  {ds.fileType}
                </Badge>
              }
              meta={projectMap.get(ds.projectId) ?? ds.ownerName}
              footerAction={
                <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                  <Link to={`/data/${ds.id}`}>Explore</Link>
                </Button>
              }
            />
          ))}
        </div>
      )}

      {analyses.length > 0 ? (
        <Card className="border-border shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Saved &amp; Recent Analyses</CardTitle>
            <CardDescription className="text-xs">
              Click any item to revisit the dataset, calculation metrics, and charts
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Question / Analysis</TableHead>
                    <TableHead>Dataset</TableHead>
                    <TableHead>Calculated Result</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {analyses.slice(0, 10).map((ana) => (
                    <TableRow key={ana.id}>
                      <TableCell className="text-xs font-medium">
                        <Link
                          to={`/data/${ana.datasetId}`}
                          className="inline-flex items-center gap-1.5 hover:underline"
                        >
                          {ana.isSaved ? <Star className="size-3 fill-amber-400 text-amber-500" /> : null}
                          <span>{ana.name}</span>
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{ana.datasetName}</TableCell>
                      <TableCell className="max-w-md truncate text-xs text-muted-foreground">
                        {ana.calculatedSummary}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateShort(ana.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Compare or Combine Datasets Dialog */}
      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Compare or Combine Datasets</DialogTitle>
            <DialogDescription>
              Check schema compatibility before appending rows or joining on a verified matching key. Unrelated schemas are never auto-merged.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">Primary dataset</label>
                <Select value={leftId} onValueChange={setLeftId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {datasets.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">Second dataset</label>
                <Select value={rightId} onValueChange={setRightId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {datasets.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">Operation</label>
                <Select
                  value={mergeMode}
                  onValueChange={(v) => {
                    setMergeMode(v as "compare" | "append" | "join");
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="compare">Compare schemas only</SelectItem>
                    <SelectItem value="append">Append matching rows</SelectItem>
                    <SelectItem value="join">Join on matching key</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {mergeMode !== "compare" ? (
                <div className="space-y-1">
                  <label className="font-medium">Output dataset name</label>
                  <Input
                    value={mergedName}
                    onChange={(e) => {
                      setMergedName(e.target.value);
                    }}
                    placeholder="Combined Dataset"
                    className="h-9 text-xs"
                  />
                </div>
              ) : null}
            </div>

            {mergeMode === "join" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="font-medium">Shared join key column</label>
                  <Select value={joinKey} onValueChange={setJoinKey}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Pick shared column" />
                    </SelectTrigger>
                    <SelectContent>
                      {sharedCols.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium">Join type</label>
                  <Select
                    value={joinType}
                    onValueChange={(v) => {
                      setJoinType(v as "inner" | "left" | "outer");
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inner">Inner join</SelectItem>
                      <SelectItem value="left">Left join</SelectItem>
                      <SelectItem value="outer">Full outer join</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : null}

            {mergePreview ? (
              <div className="space-y-1.5 rounded-md border border-border bg-muted/30 p-3 text-[11px]">
                <div className="font-semibold text-foreground">Schema Compatibility Report</div>
                <div>
                  Shared columns ({Array.isArray(mergePreview.shared_columns) ? mergePreview.shared_columns.length : 0}):{" "}
                  {(mergePreview.shared_columns as string[] | undefined)?.join(", ") || "None"}
                </div>
                {Array.isArray(mergePreview.only_in_left) && mergePreview.only_in_left.length > 0 ? (
                  <div className="text-muted-foreground">
                    Only in primary: {(mergePreview.only_in_left as string[]).join(", ")}
                  </div>
                ) : null}
                {Array.isArray(mergePreview.only_in_right) && mergePreview.only_in_right.length > 0 ? (
                  <div className="text-muted-foreground">
                    Only in second: {(mergePreview.only_in_right as string[]).join(", ")}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setMergeOpen(false); }}>
              Close
            </Button>
            <Button
              disabled={!leftId || !rightId || leftId === rightId || mergeMutation.isPending}
              onClick={() => {
                mergeMutation.mutate();
              }}
            >
              {mergeMutation.isPending
                ? "Running..."
                : mergeMode === "compare"
                  ? "Check Compatibility"
                  : "Create Combined Dataset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DatasetUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        organizationId={activeOrganizationId}
        projects={projects}
        defaultProjectId={uploadDefaultProjectId}
      />
    </div>
  );
}
