import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  Table2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { SpreadsheetPreviewTable } from "@/components/data/SpreadsheetPreviewTable";
import { ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Document, XmlTreeNode } from "@/types/entities";
import { formatBytes } from "@/utils/formatters";

interface FilePreviewViewerProps {
  organizationId: string;
  document: Document;
  canWrite: boolean;
  currentPage: number;
  onPageNumberChange: (page: number) => void;
  zoomPct: number;
  onZoomChange: (zoom: number) => void;
  onLinkedDatasetDetected?: (datasetId: string | null) => void;
}

function JsonTreeNode({
  label,
  value,
  depth = 0,
  expandAllSignal,
}: {
  label?: string;
  value: unknown;
  depth?: number;
  expandAllSignal: { version: number; open: boolean };
}) {
  const [expanded, setExpanded] = useState(depth < 2);

  useEffect(() => {
    if (expandAllSignal.version > 0) {
      setExpanded(expandAllSignal.open);
    }
  }, [expandAllSignal]);

  const isArray = Array.isArray(value);
  const isObject = typeof value === "object" && value !== null && !isArray;

  if (!isArray && !isObject) {
    let valText = "null";
    let colorClass = "text-muted-foreground italic";
    if (typeof value === "string") {
      valText = `"${value}"`;
      colorClass = "text-emerald-700";
    } else if (typeof value === "number") {
      valText = String(value);
      colorClass = "text-blue-700 tabular-nums";
    } else if (typeof value === "boolean") {
      valText = value ? "true" : "false";
      colorClass = "text-amber-700 font-medium";
    }
    return (
      <div className="flex items-baseline gap-1.5 py-0.5 font-mono text-xs leading-relaxed">
        {label !== undefined ? (
          <span className="shrink-0 font-semibold text-foreground">{label}:</span>
        ) : null}
        <span className={`break-all ${colorClass}`}>{valText}</span>
      </div>
    );
  }

  const entries: Array<[string, unknown]> = isArray
    ? value.map((item, idx) => [`[${String(idx)}]`, item])
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-xs">
      <button
        type="button"
        onClick={() => {
          setExpanded((prev) => !prev);
        }}
        className="flex items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-muted/60"
      >
        {expanded ? (
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        {label !== undefined ? (
          <span className="font-semibold text-foreground">{label}:</span>
        ) : null}
        <span className="text-muted-foreground">
          {isArray ? `Array(${entries.length})` : `Object{${entries.length}}`}
        </span>
      </button>
      {expanded ? (
        <div className="ml-4 border-l border-border pl-3">
          {entries.map(([k, v]) => (
            <JsonTreeNode
              key={k}
              label={k}
              value={v}
              depth={depth + 1}
              expandAllSignal={expandAllSignal}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function XmlNodeView({
  node,
  depth = 0,
  expandAllSignal,
}: {
  node: XmlTreeNode;
  depth?: number;
  expandAllSignal: { version: number; open: boolean };
}) {
  const [expanded, setExpanded] = useState(depth < 2);

  useEffect(() => {
    if (expandAllSignal.version > 0) {
      setExpanded(expandAllSignal.open);
    }
  }, [expandAllSignal]);

  const attrs = Object.entries(node.attributes);
  const hasChildren = node.children.length > 0;

  return (
    <div className="font-mono text-xs leading-relaxed">
      <div className="flex flex-wrap items-center gap-1 py-0.5">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => {
              setExpanded((prev) => !prev);
            }}
            className="inline-flex items-center rounded p-0.5 hover:bg-muted/60"
          >
            {expanded ? (
              <ChevronDown className="size-3.5 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-3.5 text-muted-foreground" />
            )}
          </button>
        ) : (
          <span className="inline-block w-4" />
        )}
        <span className="font-semibold text-blue-700">&lt;{node.tag}</span>
        {attrs.map(([k, v]) => (
          <span key={k} className="text-[11px]">
            <span className="text-amber-700"> {k}</span>=
            <span className="text-emerald-700">&quot;{v}&quot;</span>
          </span>
        ))}
        <span className="font-semibold text-blue-700">
          {!hasChildren && !node.text ? " /&gt;" : "&gt;"}
        </span>
        {!hasChildren && node.text ? (
          <>
            <span className="text-foreground">{node.text}</span>
            <span className="font-semibold text-blue-700">&lt;/{node.tag}&gt;</span>
          </>
        ) : null}
      </div>

      {hasChildren && expanded ? (
        <div className="ml-5 border-l border-border pl-3">
          {node.text ? <div className="py-0.5 text-foreground">{node.text}</div> : null}
          {node.children.map((ch, idx) => (
            <XmlNodeView
              key={`${ch.tag}-${String(idx)}`}
              node={ch}
              depth={depth + 1}
              expandAllSignal={expandAllSignal}
            />
          ))}
          {node.truncated_children && node.truncated_children > 0 ? (
            <div className="py-0.5 text-[11px] italic text-muted-foreground">
              ... {node.truncated_children} additional child element(s) omitted
            </div>
          ) : null}
          <div className="font-semibold text-blue-700">&lt;/{node.tag}&gt;</div>
        </div>
      ) : null}
    </div>
  );
}

export function FilePreviewViewer({
  organizationId,
  document: doc,
  canWrite,
  currentPage,
  onPageNumberChange,
  zoomPct,
  onZoomChange,
  onLinkedDatasetDetected,
}: FilePreviewViewerProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterCol, setFilterCol] = useState("none");
  const [filterVal, setFilterVal] = useState("");
  const [debouncedFilterVal, setDebouncedFilterVal] = useState("");
  const [sortBy, setSortBy] = useState("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selectedSheet, setSelectedSheet] = useState<string | undefined>(undefined);
  const [subMode, setSubMode] = useState<"primary" | "text" | "table">("primary");
  const [expandAllSignal, setExpandAllSignal] = useState({ version: 0, open: true });
  const [rawBlobUrl, setRawBlobUrl] = useState<string | null>(null);
  const [rawLoading, setRawLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => {
      clearTimeout(t);
    };
  }, [searchInput]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedFilterVal(filterVal);
      setPage(1);
    }, 250);
    return () => {
      clearTimeout(t);
    };
  }, [filterVal]);

  useEffect(() => {
    setPage(1);
    setSearchInput("");
    setDebouncedSearch("");
    setFilterCol("none");
    setFilterVal("");
    setDebouncedFilterVal("");
    setSortBy("");
    setSortDir("asc");
    setSelectedSheet(undefined);
    setSubMode("primary");
  }, [doc.id]);

  const {
    data: preview,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      "document-structured-preview",
      organizationId,
      doc.id,
      page,
      pageSize,
      debouncedSearch,
      sortBy,
      sortDir,
      filterCol,
      debouncedFilterVal,
      selectedSheet ?? "",
    ],
    queryFn: () =>
      praxiaService.docs.getStructuredPreview(organizationId, doc.id, {
        page,
        pageSize,
        search: debouncedSearch || undefined,
        sortBy: sortBy || undefined,
        sortDir,
        filterCol: filterCol !== "none" ? filterCol : undefined,
        filterVal: debouncedFilterVal || undefined,
        sheetName: selectedSheet,
      }),
    enabled: Boolean(organizationId && doc.id),
    placeholderData: (prev) => prev,
  });

  useEffect(() => {
    if (preview && onLinkedDatasetDetected) {
      onLinkedDatasetDetected(preview.linkedDatasetId ?? null);
    }
  }, [preview, onLinkedDatasetDetected]);

  const previewViewerType = preview?.viewerType;

  // Fetch inline Blob URL cleanly for binary visual PDF & Images
  useEffect(() => {
    if (previewViewerType !== "pdf" && previewViewerType !== "image") return;
    let active = true;
    let createdUrl: string | null = null;
    setRawLoading(true);
    void praxiaService.docs
      .fetchRawBlobUrl(organizationId, doc.id)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setRawBlobUrl(url);
      })
      .catch(() => {
        if (active) setRawBlobUrl(null);
      })
      .finally(() => {
        if (active) setRawLoading(false);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [organizationId, doc.id, previewViewerType]);

  const promoteMutation = useMutation({
    mutationFn: () => praxiaService.data.importFromDocument(organizationId, doc.id),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.data.all(organizationId) });
      toast.success(`Opened "${created.name}" in Data Intelligence.`);
      void navigate(`/data/${created.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not open dataset workspace.");
    },
  });

  if (isLoading) {
    return <LoadingState rows={6} label={`Loading ${doc.filename} preview...`} />;
  }

  if (isError && !preview) {
    return (
      <ErrorState
        title="Unable to render file preview"
        message={error instanceof Error ? error.message : "Preview request failed."}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  if (!preview) return null;

  const openAnalyticsButton = canWrite ? (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-8 text-xs"
      disabled={promoteMutation.isPending}
      onClick={() => {
        if (preview.linkedDatasetId) {
          void navigate(`/data/${preview.linkedDatasetId}`);
        } else {
          promoteMutation.mutate();
        }
      }}
    >
      <Sparkles className="mr-1.5 size-3.5 text-primary" />
      {promoteMutation.isPending
        ? "Opening Data Intelligence..."
        : preview.linkedDatasetId
          ? "Open in Data Intelligence"
          : "Analyze in Data Intelligence"}
    </Button>
  ) : null;

  const renderSpreadsheetBlock = () => (
    <SpreadsheetPreviewTable
      columns={preview.columns ?? []}
      rows={preview.rows ?? []}
      totalMatching={preview.pagination?.total ?? preview.rows?.length ?? 0}
      page={page}
      pageSize={pageSize}
      onPageChange={setPage}
      onPageSizeChange={(sz) => {
        setPageSize(sz);
        setPage(1);
      }}
      search={searchInput}
      onSearchChange={setSearchInput}
      filterCol={filterCol}
      onFilterColChange={(col) => {
        setFilterCol(col);
        setPage(1);
      }}
      filterVal={filterVal}
      onFilterValChange={setFilterVal}
      sortBy={sortBy}
      sortDir={sortDir}
      onSortChange={(col, dir) => {
        setSortBy(col);
        setSortDir(dir);
        setPage(1);
      }}
      onClearFilters={() => {
        setSearchInput("");
        setDebouncedSearch("");
        setFilterCol("none");
        setFilterVal("");
        setDebouncedFilterVal("");
        setSortBy("");
        setSortDir("asc");
        setPage(1);
      }}
      onRefresh={() => {
        void refetch();
      }}
      isLoading={isLoading}
      isFetching={isFetching}
      summary={{
        rowCount: preview.summary.rowCount,
        columnCount: preview.summary.columnCount,
        fileFormat: preview.summary.fileFormat,
        sizeBytes: preview.summary.sizeBytes,
        processingStatus: preview.summary.processingStatus,
        missingCount: preview.summary.missingCount,
        duplicateCount: preview.summary.duplicateCount,
        qualityScore: preview.summary.qualityScore,
        description: preview.summary.description,
      }}
      availableSheets={preview.availableSheets}
      selectedSheet={selectedSheet ?? preview.selectedSheet}
      onSelectSheet={(sh) => {
        setSelectedSheet(sh);
        setSortBy("");
        setFilterCol("none");
        setFilterVal("");
        setPage(1);
      }}
      headerActions={openAnalyticsButton}
    />
  );

  // 1. SPREADSHEET (CSV, TSV, XLS, XLSX, XLSM, Parquet, SQLite, SQL)
  if (preview.viewerType === "spreadsheet") {
    return renderSpreadsheetBlock();
  }

  // 2. JSON / JSONL
  if (preview.viewerType === "json") {
    const canShowTable = Boolean(preview.columns && preview.columns.length > 0);
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Code2 className="size-4 text-primary" />
            <span className="font-semibold">
              {preview.fileFormat.toUpperCase()} Structured Preview
            </span>
            {preview.totalItems !== undefined ? (
              <Badge variant="secondary" className="text-[10px]">
                {preview.totalItems.toLocaleString()} top-level item(s)
              </Badge>
            ) : null}
            <span className="text-muted-foreground">
              {formatBytes(preview.summary.sizeBytes)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {subMode !== "table" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setExpandAllSignal((s) => ({ version: s.version + 1, open: true }));
                  }}
                >
                  Expand all
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setExpandAllSignal((s) => ({ version: s.version + 1, open: false }));
                  }}
                >
                  Collapse all
                </Button>
              </>
            ) : null}
            {canShowTable ? (
              <Button
                type="button"
                variant={subMode === "table" ? "default" : "outline"}
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setSubMode((m) => (m === "table" ? "primary" : "table"));
                }}
              >
                <Table2 className="mr-1.5 size-3.5" />
                {subMode === "table" ? "View JSON Tree" : "View as Table"}
              </Button>
            ) : null}
            {openAnalyticsButton}
          </div>
        </div>

        {subMode === "table" && canShowTable ? (
          renderSpreadsheetBlock()
        ) : (
          <Card className="border-border shadow-none">
            <ScrollArea className="h-[520px] p-4">
              <JsonTreeNode value={preview.jsonData} expandAllSignal={expandAllSignal} />
            </ScrollArea>
          </Card>
        )}
      </div>
    );
  }

  // 3. XML
  if (preview.viewerType === "xml") {
    const canShowTable = Boolean(preview.columns && preview.columns.length > 0);
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <Code2 className="size-4 text-primary" />
            <span className="font-semibold">XML Document Structure</span>
            <span className="text-muted-foreground">
              {formatBytes(preview.summary.sizeBytes)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {subMode !== "table" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setExpandAllSignal((s) => ({ version: s.version + 1, open: true }));
                  }}
                >
                  Expand all
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setExpandAllSignal((s) => ({ version: s.version + 1, open: false }));
                  }}
                >
                  Collapse all
                </Button>
              </>
            ) : null}
            {canShowTable ? (
              <Button
                type="button"
                variant={subMode === "table" ? "default" : "outline"}
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setSubMode((m) => (m === "table" ? "primary" : "table"));
                }}
              >
                <Table2 className="mr-1.5 size-3.5" />
                {subMode === "table" ? "View XML Tree" : "View as Table"}
              </Button>
            ) : null}
          </div>
        </div>

        {subMode === "table" && canShowTable ? (
          renderSpreadsheetBlock()
        ) : (
          <Card className="border-border shadow-none">
            <ScrollArea className="h-[520px] p-4">
              {preview.xmlTree ? (
                <XmlNodeView node={preview.xmlTree} expandAllSignal={expandAllSignal} />
              ) : (
                <p className="text-xs text-muted-foreground">No XML nodes parsed.</p>
              )}
            </ScrollArea>
          </Card>
        )}
      </div>
    );
  }

  // 4. DOCX Formatted Preview
  if (preview.viewerType === "docx") {
    const blocks = preview.docxBlocks ?? [];
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <FileText className="size-4 text-primary" />
            <span className="font-semibold">Word Document Preview</span>
            <span className="text-muted-foreground">
              {formatBytes(preview.summary.sizeBytes)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              onClick={() => {
                onZoomChange(Math.max(75, zoomPct - 15));
              }}
              aria-label="Zoom out"
            >
              <ZoomOut className="size-3.5" />
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">{zoomPct}%</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              onClick={() => {
                onZoomChange(Math.min(150, zoomPct + 15));
              }}
              aria-label="Zoom in"
            >
              <ZoomIn className="size-3.5" />
            </Button>
          </div>
        </div>

        <ScrollArea className="h-[560px] rounded-lg border border-border bg-muted/30 p-5">
          <div
            className="mx-auto min-h-[460px] max-w-3xl space-y-3 rounded border border-border bg-white p-7 text-foreground shadow-xs"
            style={{ fontSize: `${String(Math.round((13 * zoomPct) / 100))}px` }}
          >
            {blocks.length === 0 ? (
              <pre className="whitespace-pre-wrap font-sans leading-relaxed">
                {doc.previewPages[0]?.content ?? "No text content extracted from this document."}
              </pre>
            ) : (
              blocks.map((block, idx) => {
                if (block.type === "heading") {
                  const sizeClass =
                    block.level === 1
                      ? "text-xl font-bold pt-2"
                      : block.level === 2
                        ? "text-base font-semibold pt-2"
                        : "text-sm font-semibold pt-1";
                  return (
                    <div key={idx} className={sizeClass}>
                      {block.text}
                    </div>
                  );
                }
                if (block.type === "list_item") {
                  return (
                    <div key={idx} className="flex gap-2 pl-3 leading-relaxed">
                      <span className="text-primary">•</span>
                      <span>{block.text}</span>
                    </div>
                  );
                }
                if (block.type === "table" && block.rows && block.rows.length > 0) {
                  const [hdr, ...body] = block.rows;
                  return (
                    <div key={idx} className="overflow-x-auto rounded border border-border my-2">
                      <table className="w-full border-collapse text-xs">
                        {hdr ? (
                          <thead className="bg-muted/60">
                            <tr className="border-b border-border">
                              {hdr.map((cell, ci) => (
                                <th key={ci} className="border-r border-border/60 px-2.5 py-1.5 text-left font-semibold last:border-r-0">
                                  {cell}
                                </th>
                              ))}
                            </tr>
                          </thead>
                        ) : null}
                        <tbody className="divide-y divide-border/60">
                          {body.map((r, ri) => (
                            <tr key={ri} className="odd:bg-background even:bg-muted/20">
                              {r.map((cell, ci) => (
                                <td key={ci} className="border-r border-border/50 px-2.5 py-1.5 last:border-r-0">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }
                return (
                  <p key={idx} className="leading-relaxed text-foreground">
                    {block.text}
                  </p>
                );
              })
            )}
          </div>
        </ScrollArea>
      </div>
    );
  }

  // 5. PDF Document Preview (Embedded PDF + Text Pages + Detected Tables)
  if (preview.viewerType === "pdf") {
    const pages = preview.pages ?? doc.previewPages;
    const totalPages = Math.max(pages.length, preview.pageCount ?? 1, 1);
    const activePage = pages.find((p) => p.page === currentPage) ?? pages[0];
    const hasTables = Boolean(preview.columns && preview.columns.length > 0);

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant={subMode === "primary" ? "default" : "outline"}
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setSubMode("primary");
              }}
            >
              <FileText className="mr-1.5 size-3.5" />
              PDF Viewer ({totalPages}p)
            </Button>
            <Button
              type="button"
              variant={subMode === "text" ? "default" : "outline"}
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setSubMode("text");
              }}
            >
              Extracted Text Pages
            </Button>
            {hasTables ? (
              <Button
                type="button"
                variant={subMode === "table" ? "default" : "outline"}
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setSubMode("table");
                }}
              >
                <FileSpreadsheet className="mr-1.5 size-3.5" />
                Detected Tables
              </Button>
            ) : null}
          </div>

          {subMode === "text" ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-7"
                  disabled={currentPage <= 1}
                  onClick={() => {
                    onPageNumberChange(Math.max(1, currentPage - 1));
                  }}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="size-3.5" />
                </Button>
                <span className="px-2 text-xs text-muted-foreground tabular-nums">
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-7"
                  disabled={currentPage >= totalPages}
                  onClick={() => {
                    onPageNumberChange(Math.min(totalPages, currentPage + 1));
                  }}
                  aria-label="Next page"
                >
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  onClick={() => {
                    onZoomChange(Math.max(75, zoomPct - 15));
                  }}
                  aria-label="Zoom out"
                >
                  <ZoomOut className="size-3.5" />
                </Button>
                <span className="text-xs text-muted-foreground tabular-nums">{zoomPct}%</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  onClick={() => {
                    onZoomChange(Math.min(150, zoomPct + 15));
                  }}
                  aria-label="Zoom in"
                >
                  <ZoomIn className="size-3.5" />
                </Button>
              </div>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">
              {formatBytes(preview.summary.sizeBytes)}
            </span>
          )}
        </div>

        {subMode === "table" && hasTables ? (
          renderSpreadsheetBlock()
        ) : subMode === "text" ? (
          <ScrollArea className="h-[560px] rounded-lg border border-border bg-muted/30 p-5">
            <div
              className="mx-auto min-h-[460px] max-w-3xl rounded border border-border bg-white p-6 text-foreground shadow-xs"
              style={{ fontSize: `${String(Math.round((13 * zoomPct) / 100))}px` }}
            >
              <pre className="whitespace-pre-wrap font-sans leading-relaxed">
                {activePage?.content ?? "Preview text is not available for this page."}
              </pre>
            </div>
          </ScrollArea>
        ) : rawLoading ? (
          <div className="flex h-[560px] items-center justify-center rounded-lg border border-border bg-card text-xs text-muted-foreground">
            <RefreshCw className="mr-2 size-4 animate-spin" />
            Rendering PDF preview...
          </div>
        ) : rawBlobUrl ? (
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <iframe
              title={doc.filename}
              src={rawBlobUrl}
              className="h-[600px] w-full bg-white"
            />
          </div>
        ) : (
          <ScrollArea className="h-[560px] rounded-lg border border-border bg-muted/30 p-5">
            <div className="mx-auto min-h-[460px] max-w-3xl rounded border border-border bg-white p-6 text-foreground shadow-xs">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed">
                {activePage?.content ?? "PDF preview unavailable."}
              </pre>
            </div>
          </ScrollArea>
        )}
      </div>
    );
  }

  // 6. Image Preview
  if (preview.viewerType === "image") {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <ImageIcon className="size-4 text-primary" />
            <span className="font-semibold">Image Preview</span>
            {preview.imageMeta?.width ? (
              <Badge variant="secondary" className="text-[10px] tabular-nums">
                {preview.imageMeta.width} × {preview.imageMeta.height}px
              </Badge>
            ) : null}
            <span className="text-muted-foreground">
              {formatBytes(preview.summary.sizeBytes)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              onClick={() => {
                onZoomChange(Math.max(50, zoomPct - 25));
              }}
              aria-label="Zoom out"
            >
              <ZoomOut className="size-3.5" />
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">{zoomPct}%</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              onClick={() => {
                onZoomChange(Math.min(200, zoomPct + 25));
              }}
              aria-label="Zoom in"
            >
              <ZoomIn className="size-3.5" />
            </Button>
          </div>
        </div>
        <div className="flex min-h-[420px] items-center justify-center overflow-auto rounded-lg border border-border bg-muted/20 p-6">
          {rawBlobUrl ? (
            <img
              src={rawBlobUrl}
              alt={doc.filename}
              style={{ transform: `scale(${String(zoomPct / 100)})`, transformOrigin: "center" }}
              className="max-h-[500px] rounded border border-border bg-white shadow-xs transition-transform"
            />
          ) : (
            <span className="text-xs text-muted-foreground">Loading image preview...</span>
          )}
        </div>
      </div>
    );
  }

  // 7. Plain Text / Readable TXT Viewer (with optional Table View if structured)
  const canShowTxtTable = Boolean(preview.columns && preview.columns.length > 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <FileText className="size-4 text-primary" />
          <span className="font-semibold">Text Document Preview</span>
          <span className="text-muted-foreground">{formatBytes(preview.summary.sizeBytes)}</span>
          {preview.textTruncated ? (
            <Badge variant="outline" className="text-[10px]">
              Showing first 200 KB
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {canShowTxtTable ? (
            <Button
              type="button"
              variant={subMode === "table" ? "default" : "outline"}
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setSubMode((m) => (m === "table" ? "primary" : "table"));
              }}
            >
              <Table2 className="mr-1.5 size-3.5" />
              {subMode === "table" ? "View Text" : "View Detected Table"}
            </Button>
          ) : null}
          {subMode !== "table" ? (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => {
                  onZoomChange(Math.max(75, zoomPct - 15));
                }}
                aria-label="Zoom out"
              >
                <ZoomOut className="size-3.5" />
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">{zoomPct}%</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => {
                  onZoomChange(Math.min(150, zoomPct + 15));
                }}
                aria-label="Zoom in"
              >
                <ZoomIn className="size-3.5" />
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {subMode === "table" && canShowTxtTable ? (
        renderSpreadsheetBlock()
      ) : (
        <ScrollArea className="h-[540px] rounded-lg border border-border bg-white p-6">
          <pre
            className="mx-auto max-w-4xl whitespace-pre-wrap font-mono leading-relaxed text-foreground"
            style={{ fontSize: `${String(Math.round((13 * zoomPct) / 100))}px` }}
          >
            {preview.textContent ?? doc.previewPages[0]?.content ?? "Empty text file."}
          </pre>
        </ScrollArea>
      )}
    </div>
  );
}
