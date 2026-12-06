import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Columns3,
  FileSpreadsheet,
  FilterX,
  RefreshCw,
  Search,
} from "lucide-react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DataPagination } from "@/components/tables/DataPagination";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { SpreadsheetColumnMeta, SpreadsheetSheetMeta } from "@/types/entities";
import { formatBytes } from "@/utils/formatters";

export interface SpreadsheetSummaryMeta {
  rowCount: number | null;
  columnCount: number | null;
  fileFormat: string;
  sizeBytes?: number;
  processingStatus: string;
  missingCount: number | null;
  duplicateCount: number | null;
  qualityScore?: number | null;
  description?: string;
}

export interface SpreadsheetPreviewTableProps {
  columns: SpreadsheetColumnMeta[];
  rows: Array<Record<string, string | number | boolean | null>>;
  totalMatching: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  search: string;
  onSearchChange: (val: string) => void;
  filterCol: string;
  onFilterColChange: (col: string) => void;
  filterVal: string;
  onFilterValChange: (val: string) => void;
  sortBy: string;
  sortDir: "asc" | "desc";
  onSortChange: (col: string, dir: "asc" | "desc") => void;
  onClearFilters: () => void;
  onRefresh?: () => void;
  isLoading?: boolean;
  isFetching?: boolean;
  summary?: SpreadsheetSummaryMeta;
  availableSheets?: SpreadsheetSheetMeta[];
  selectedSheet?: string | null;
  onSelectSheet?: (sheetName: string) => void;
  headerActions?: ReactNode;
}

function isCurrencyColumn(col: SpreadsheetColumnMeta): boolean {
  const role = (col.semanticType ?? "").toLowerCase();
  const name = col.name.toLowerCase();
  if (role.includes("currency") || role.includes("revenue") || role.includes("money")) return true;
  return (
    /(price|cost|sales|revenue|profit|discount|amount|inr|usd|eur|gbp|budget)/.test(name) &&
    col.inferredType === "number"
  );
}

function isPercentColumn(col: SpreadsheetColumnMeta): boolean {
  return /(pct|percent|rate|ratio|margin)/.test(col.name.toLowerCase()) && col.inferredType === "number";
}

function getCurrencySymbol(colName: string): string {
  const lower = colName.toLowerCase();
  if (lower.includes("inr")) return "₹";
  if (lower.includes("eur")) return "€";
  if (lower.includes("gbp")) return "£";
  return "";
}

function formatCellValue(
  raw: string | number | boolean | null | undefined,
  col: SpreadsheetColumnMeta,
): { display: string; rawText: string; align: "left" | "right" | "center"; isMissing: boolean } {
  if (raw === null || raw === undefined || raw === "") {
    return {
      display: "missing",
      rawText: "Missing / null value",
      align: col.inferredType === "number" ? "right" : "left",
      isMissing: true,
    };
  }

  if (typeof raw === "boolean") {
    return {
      display: raw ? "true" : "false",
      rawText: raw ? "true" : "false",
      align: "center",
      isMissing: false,
    };
  }

  if (col.inferredType === "number" && typeof raw === "number" && Number.isFinite(raw)) {
    const rawStr = String(raw);
    if (isCurrencyColumn(col)) {
      const sym = getCurrencySymbol(col.name);
      const formatted = new Intl.NumberFormat(undefined, {
        minimumFractionDigits: Number.isInteger(raw) ? 0 : 2,
        maximumFractionDigits: 2,
      }).format(raw);
      return {
        display: sym ? `${sym}${formatted}` : formatted,
        rawText: rawStr,
        align: "right",
        isMissing: false,
      };
    }
    if (isPercentColumn(col) && Math.abs(raw) <= 1) {
      return {
        display: `${(raw * 100).toFixed(1)}%`,
        rawText: rawStr,
        align: "right",
        isMissing: false,
      };
    }
    const formattedNum = new Intl.NumberFormat(undefined, {
      maximumFractionDigits: 4,
    }).format(raw);
    return { display: formattedNum, rawText: rawStr, align: "right", isMissing: false };
  }

  if (col.inferredType === "date") {
    const textVal = String(raw);
    const parsed = Date.parse(textVal);
    if (!Number.isNaN(parsed) && /^\d{4}-\d{2}-\d{2}/.test(textVal)) {
      const pretty = new Date(parsed).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
      return { display: pretty, rawText: textVal, align: "left", isMissing: false };
    }
    return { display: textVal, rawText: textVal, align: "left", isMissing: false };
  }

  const textVal = String(raw);
  return {
    display: textVal,
    rawText: textVal,
    align: col.inferredType === "number" ? "right" : "left",
    isMissing: false,
  };
}

function defaultWidthForColumn(col: SpreadsheetColumnMeta): number {
  const base = Math.max(125, Math.min(240, col.name.length * 9 + 46));
  if (col.inferredType === "number") return Math.max(120, Math.min(190, base));
  return base;
}

export function SpreadsheetPreviewTable({
  columns,
  rows,
  totalMatching,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  search,
  onSearchChange,
  filterCol,
  onFilterColChange,
  filterVal,
  onFilterValChange,
  sortBy,
  sortDir,
  onSortChange,
  onClearFilters,
  onRefresh,
  isLoading = false,
  isFetching = false,
  summary,
  availableSheets = [],
  selectedSheet,
  onSelectSheet,
  headerActions,
}: SpreadsheetPreviewTableProps) {
  const [hiddenCols, setHiddenCols] = useState<string[]>([]);
  const [colSearch, setColSearch] = useState("");
  const [colWidths, setColWidths] = useState<Record<string, number>>({});
  const resizingRef = useRef<{ colName: string; startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const state = resizingRef.current;
      if (!state) return;
      const delta = e.clientX - state.startX;
      const nextWidth = Math.max(96, Math.min(480, state.startWidth + delta));
      setColWidths((prev) => ({ ...prev, [state.colName]: nextWidth }));
    };
    const onMouseUp = () => {
      resizingRef.current = null;
      document.body.style.cursor = "";
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  const startResize = (col: SpreadsheetColumnMeta, e: ReactMouseEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    resizingRef.current = {
      colName: col.name,
      startX: e.clientX,
      startWidth: colWidths[col.name] ?? defaultWidthForColumn(col),
    };
    document.body.style.cursor = "col-resize";
  };

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenCols.includes(c.name)),
    [columns, hiddenCols],
  );

  const filteredColumnList = useMemo(() => {
    const q = colSearch.trim().toLowerCase();
    if (!q) return columns;
    return columns.filter((c) => c.name.toLowerCase().includes(q));
  }, [columns, colSearch]);

  const totalPages = Math.max(1, Math.ceil(totalMatching / Math.max(1, pageSize)));
  const startRow = totalMatching === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(totalMatching, (page - 1) * pageSize + rows.length);
  const overallRows = summary?.rowCount ?? totalMatching;
  const totalCols = summary?.columnCount ?? columns.length;
  const hasFilters = Boolean(
    search.trim() || (filterCol && filterCol !== "none" && filterVal.trim()) || sortBy,
  );

  return (
    <div className="space-y-3">
      {/* Compact Dataset Summary Info Strip */}
      {summary ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="size-4 text-primary" />
              <span className="font-semibold text-foreground">
                {summary.rowCount !== null ? summary.rowCount.toLocaleString() : "—"} rows ·{" "}
                {summary.columnCount !== null ? summary.columnCount : columns.length} columns
              </span>
              <Badge variant="outline" className="text-[10px] uppercase">
                {summary.fileFormat}
              </Badge>
              <StatusBadge status={summary.processingStatus} />
            </div>

            {summary.sizeBytes !== undefined ? (
              <div className="text-muted-foreground">
                Size: <span className="font-medium text-foreground">{formatBytes(summary.sizeBytes)}</span>
              </div>
            ) : null}

            <div className="text-muted-foreground">
              Missing values:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {summary.missingCount !== null ? summary.missingCount.toLocaleString() : "Not yet analyzed"}
              </span>
            </div>

            <div className="text-muted-foreground">
              Duplicate rows:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {summary.duplicateCount !== null
                  ? summary.duplicateCount.toLocaleString()
                  : "Not yet analyzed"}
              </span>
            </div>

            {summary.description ? (
              <p className="basis-full truncate text-[11px] text-muted-foreground">
                {summary.description}
              </p>
            ) : null}
          </div>

          {headerActions ? <div className="flex flex-wrap items-center gap-2">{headerActions}</div> : null}
        </div>
      ) : null}

      {/* Excel Multi-Worksheet Switcher */}
      {availableSheets.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted/20 px-3 py-2">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Worksheets:
          </span>
          {availableSheets.map((sh) => {
            const active = (selectedSheet ?? availableSheets[0]?.name) === sh.name;
            return (
              <button
                key={sh.name}
                type="button"
                onClick={() => {
                  onSelectSheet?.(sh.name);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground font-medium"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                <span>{sh.name}</span>
                {sh.rows !== undefined ? (
                  <span
                    className={cn(
                      "rounded px-1 text-[10px] tabular-nums",
                      active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {sh.rows.toLocaleString()}×{sh.sample_cols ?? "?"}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Compact Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border bg-card px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Global Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                onSearchChange(e.target.value);
              }}
              placeholder="Search records..."
              className="h-8 w-44 pl-8 text-xs sm:w-56"
            />
          </div>

          {/* Column-Specific Filter */}
          <Select
            value={filterCol || "none"}
            onValueChange={(val) => {
              onFilterColChange(val);
            }}
          >
            <SelectTrigger className="h-8 w-40 text-xs">
              <SelectValue placeholder="Filter column" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">All columns</SelectItem>
              {columns.map((c) => (
                <SelectItem key={c.name} value={c.name}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {filterCol && filterCol !== "none" ? (
            <Input
              value={filterVal}
              onChange={(e) => {
                onFilterValChange(e.target.value);
              }}
              placeholder={`Contains in ${filterCol}...`}
              className="h-8 w-40 text-xs"
            />
          ) : null}

          {/* Explicit Sort Selector */}
          <Select
            value={sortBy || "none"}
            onValueChange={(val) => {
              if (val === "none") onSortChange("", "asc");
              else onSortChange(val, sortDir);
            }}
          >
            <SelectTrigger className="h-8 w-36 text-xs">
              <SelectValue placeholder="Sort by..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Default row order</SelectItem>
              {columns.map((c) => (
                <SelectItem key={c.name} value={c.name}>
                  Sort: {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {sortBy ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2 text-xs"
              onClick={() => {
                onSortChange(sortBy, sortDir === "asc" ? "desc" : "asc");
              }}
              title="Toggle sort direction"
            >
              {sortDir === "asc" ? (
                <ArrowUp className="mr-1 size-3.5" />
              ) : (
                <ArrowDown className="mr-1 size-3.5" />
              )}
              {sortDir.toUpperCase()}
            </Button>
          ) : null}

          {/* Column Visibility Controls */}
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs">
                <Columns3 className="mr-1.5 size-3.5" />
                Columns ({visibleColumns.length}/{columns.length})
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 p-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Show / Hide Columns</span>
                  <div className="flex gap-2">
                    {hiddenCols.length > 0 ? (
                      <button
                        type="button"
                        className="text-[11px] font-medium text-primary hover:underline"
                        onClick={() => {
                          setHiddenCols([]);
                        }}
                      >
                        Show all
                      </button>
                    ) : null}
                    {Object.keys(colWidths).length > 0 ? (
                      <button
                        type="button"
                        className="text-[11px] font-medium text-muted-foreground hover:underline"
                        onClick={() => {
                          setColWidths({});
                        }}
                      >
                        Reset widths
                      </button>
                    ) : null}
                  </div>
                </div>
                <Input
                  value={colSearch}
                  onChange={(e) => {
                    setColSearch(e.target.value);
                  }}
                  placeholder="Find column..."
                  className="h-7 text-xs"
                />
                <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                  {filteredColumnList.map((col) => {
                    const visible = !hiddenCols.includes(col.name);
                    return (
                      <label
                        key={col.name}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/50"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Checkbox
                            checked={visible}
                            onCheckedChange={(checked) => {
                              setHiddenCols((prev) =>
                                checked
                                  ? prev.filter((n) => n !== col.name)
                                  : prev.length >= columns.length - 1
                                    ? prev
                                    : [...prev, col.name],
                              );
                            }}
                          />
                          <span className="truncate">{col.name}</span>
                        </div>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {col.inferredType}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs text-muted-foreground"
              onClick={onClearFilters}
            >
              <FilterX className="mr-1 size-3.5" />
              Clear
            </Button>
          ) : null}
        </div>

        {/* Right: Rows Info + Page Size + Refresh */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-foreground tabular-nums">
            {totalMatching > 0
              ? `Rows ${startRow.toLocaleString()}–${endRow.toLocaleString()} of ${totalMatching.toLocaleString()}`
              : "Rows 0 of 0"}
            {totalMatching !== overallRows ? ` (${overallRows.toLocaleString()} total)` : ""}
          </span>
          <span className="hidden text-muted-foreground sm:inline">
            · {totalCols} columns
          </span>

          <Select
            value={String(pageSize)}
            onValueChange={(v) => {
              onPageSizeChange(Number(v));
            }}
          >
            <SelectTrigger className="h-8 w-24 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="25">25 / page</SelectItem>
              <SelectItem value="50">50 / page</SelectItem>
              <SelectItem value="100">100 / page</SelectItem>
              <SelectItem value="250">250 / page</SelectItem>
            </SelectContent>
          </Select>

          {onRefresh ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8"
              disabled={isFetching}
              onClick={onRefresh}
              title="Refresh data"
              aria-label="Refresh dataset preview"
            >
              <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} />
            </Button>
          ) : null}
        </div>
      </div>

      {/* Main Enterprise Spreadsheet Table Viewport */}
      <div className="relative overflow-hidden rounded-lg border border-border bg-card">
        {isLoading && rows.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
            Loading spreadsheet rows...
          </div>
        ) : columns.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-1 p-6 text-center">
            <div className="text-sm font-medium text-foreground">No tabular data in this sheet</div>
            <p className="text-xs text-muted-foreground">
              The selected worksheet appears empty or contains no structured columns.
            </p>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 p-6 text-center">
            <div className="text-sm font-medium text-foreground">No matching rows found</div>
            <p className="text-xs text-muted-foreground">
              Try clearing your search or column filter to view all {overallRows.toLocaleString()} records.
            </p>
            {hasFilters ? (
              <Button type="button" variant="outline" size="sm" onClick={onClearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        ) : (
          <div
            className={cn(
              "max-h-[560px] w-full overflow-auto transition-opacity",
              isFetching && "opacity-60",
            )}
          >
            <table className="w-max min-w-full border-collapse text-xs">
              <thead className="sticky top-0 z-20 bg-muted/95 backdrop-blur-xs">
                <tr className="border-b border-border">
                  <th className="sticky left-0 z-30 w-14 min-w-14 border-r border-border bg-muted px-2.5 py-2 text-center font-semibold text-muted-foreground">
                    #
                  </th>
                  {visibleColumns.map((col) => {
                    const width = colWidths[col.name] ?? defaultWidthForColumn(col);
                    const isSorted = sortBy === col.name;
                    const alignClass = col.inferredType === "number" ? "text-right" : "text-left";
                    return (
                      <th
                        key={col.name}
                        style={{ width: `${String(width)}px`, minWidth: `${String(width)}px` }}
                        className="group relative border-r border-border/70 px-3 py-2 align-top font-semibold text-foreground select-none last:border-r-0"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isSorted) {
                              onSortChange(col.name, sortDir === "asc" ? "desc" : "asc");
                            } else {
                              onSortChange(col.name, "asc");
                            }
                          }}
                          className={cn(
                            "flex w-full items-start justify-between gap-1.5 hover:text-primary",
                            alignClass,
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold">{col.name}</div>
                            <div className="mt-0.5 flex items-center gap-1 text-[10px] font-normal text-muted-foreground">
                              <span>{col.semanticType ?? col.inferredType}</span>
                              {col.missingCount > 0 ? (
                                <span className="text-amber-700">· {col.missingCount} null</span>
                              ) : null}
                            </div>
                          </div>
                          <span className="mt-0.5 shrink-0 text-muted-foreground">
                            {isSorted ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="size-3.5 text-primary" />
                              ) : (
                                <ArrowDown className="size-3.5 text-primary" />
                              )
                            ) : (
                              <ArrowUpDown className="size-3 opacity-35 group-hover:opacity-100" />
                            )}
                          </span>
                        </button>
                        {/* Draggable Column Resize Handle */}
                        <span
                          role="separator"
                          aria-orientation="vertical"
                          onMouseDown={(e) => {
                            startResize(col, e);
                          }}
                          className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40"
                          title="Drag to resize column"
                        />
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {rows.map((row, rIdx) => {
                  const rowNum = (page - 1) * pageSize + rIdx + 1;
                  return (
                    <tr
                      key={String(rowNum)}
                      className="odd:bg-background even:bg-muted/20 hover:bg-primary/5"
                    >
                      <td className="sticky left-0 z-10 border-r border-border bg-card px-2.5 py-2 text-center font-medium text-muted-foreground tabular-nums">
                        {rowNum.toLocaleString()}
                      </td>
                      {visibleColumns.map((col) => {
                        const width = colWidths[col.name] ?? defaultWidthForColumn(col);
                        const formatted = formatCellValue(row[col.name], col);
                        return (
                          <td
                            key={col.name}
                            style={{ maxWidth: `${String(width)}px` }}
                            className={cn(
                              "border-r border-border/50 px-3 py-1.5 align-middle last:border-r-0",
                              formatted.align === "right"
                                ? "text-right tabular-nums"
                                : formatted.align === "center"
                                  ? "text-center"
                                  : "text-left",
                              formatted.isMissing && "bg-amber-50/40",
                            )}
                          >
                            {formatted.isMissing ? (
                              <span className="italic text-amber-700/85">missing</span>
                            ) : (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="block truncate">{formatted.display}</span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="max-w-xs break-words text-xs">
                                  {formatted.rawText}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Controls */}
      {totalMatching > 0 ? (
        <DataPagination
          page={page}
          totalPages={totalPages}
          totalItems={totalMatching}
          pageSize={pageSize}
          onPageChange={onPageChange}
        />
      ) : null}
    </div>
  );
}
