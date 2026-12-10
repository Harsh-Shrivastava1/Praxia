import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FolderKanban,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError } from "@/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Project } from "@/types/entities";
import { formatBytes } from "@/utils/formatters";

const ALLOWED_DATASET_EXTS = new Set([
  "csv",
  "tsv",
  "xls",
  "xlsx",
  "xlsm",
  "json",
  "jsonl",
  "parquet",
  "xml",
  "sqlite",
  "db",
  "sql",
  "pdf",
  "docx",
  "txt",
]);

const MAX_SIZE_BYTES = 25 * 1024 * 1024;

interface QueuedDatasetFile {
  localId: string;
  file: File;
  name: string;
  ext: string;
  status: "queued" | "uploading" | "ready" | "failed";
  progress: number;
  error?: string;
  datasetId?: string;
  rowCount?: number;
  columnCount?: number;
}

interface DatasetUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  projects: Project[];
  defaultProjectId?: string;
}

export function DatasetUploadDialog({
  open,
  onOpenChange,
  organizationId,
  projects,
  defaultProjectId,
}: DatasetUploadDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [projectId, setProjectId] = useState(defaultProjectId || projects[0]?.id || "");
  const [changeProject, setChangeProject] = useState(false);
  const [description, setDescription] = useState("");
  const [queue, setQueue] = useState<QueuedDatasetFile[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProjectId(defaultProjectId || projects[0]?.id || "");
    setChangeProject(false);
    setDescription("");
    setQueue([]);
  }, [open, defaultProjectId, projects]);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const added: QueuedDatasetFile[] = [];
    for (const file of Array.from(fileList)) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!ALLOWED_DATASET_EXTS.has(ext)) {
        added.push({
          localId: `${file.name}-${String(Date.now())}-${String(Math.random())}`,
          file,
          name: file.name,
          ext: ext || "unknown",
          status: "failed",
          progress: 0,
          error: `Unsupported extension '.${ext || "none"}'. Supported: CSV, TSV, XLS/XLSX/XLSM, JSON/JSONL, Parquet, XML, SQLite/DB, SQL, PDF, DOCX, TXT.`,
        });
        continue;
      }
      if (file.size === 0 || file.size > MAX_SIZE_BYTES) {
        added.push({
          localId: `${file.name}-${String(Date.now())}-${String(Math.random())}`,
          file,
          name: file.name,
          ext,
          status: "failed",
          progress: 0,
          error:
            file.size === 0
              ? "File is empty."
              : `File exceeds ${formatBytes(MAX_SIZE_BYTES)} maximum upload size.`,
        });
        continue;
      }
      added.push({
        localId: `${file.name}-${String(Date.now())}-${String(Math.random())}`,
        file,
        name: file.name.replace(/\.[^.]+$/, ""),
        ext,
        status: "queued",
        progress: 0,
      });
    }
    setQueue((prev) => [...prev, ...added]);
  };

  const uploadSingle = async (item: QueuedDatasetFile) => {
    const targetProjectId = projectId || projects[0]?.id || "";
    if (!targetProjectId) {
      toast.error("Please create a project before uploading datasets.");
      return;
    }

    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId
          ? { ...q, status: "uploading", progress: 45, error: undefined }
          : q,
      ),
    );
    try {
      const ds = await praxiaService.data.uploadFile(organizationId, {
        file: item.file,
        projectId: targetProjectId,
        name: item.name.trim() || item.file.name,
        description: description.trim() || undefined,
      });
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: "ready",
                progress: 100,
                datasetId: ds.id,
                rowCount: ds.rowCount,
                columnCount: ds.columnCount,
              }
            : q,
        ),
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.data.all(organizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(organizationId) });
      return ds;
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Dataset upload failed.";
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId ? { ...q, status: "failed", progress: 0, error: msg } : q,
        ),
      );
      return null;
    }
  };

  const handleUploadAll = async () => {
    const pending = queue.filter((q) => q.status === "queued");
    if (pending.length === 0) return;
    setIsProcessing(true);
    let lastCreatedId: string | undefined;
    let successCount = 0;
    for (const item of pending) {
      const created = await uploadSingle(item);
      if (created) {
        successCount += 1;
        lastCreatedId = created.id;
      }
    }
    setIsProcessing(false);
    if (successCount > 0) {
      toast.success(
        successCount === 1
          ? "Dataset profiled and ready for analysis."
          : `${String(successCount)} datasets profiled and ready.`,
      );
      if (queue.length === 1 && lastCreatedId) {
        onOpenChange(false);
        void navigate(`/data/${lastCreatedId}`);
      }
    }
  };

  const selectedProject = projects.find((p) => p.id === projectId);
  const showLockedChip = Boolean(defaultProjectId) && Boolean(selectedProject) && !changeProject;
  const readyCount = queue.filter((q) => q.status === "ready").length;
  const queuedCount = queue.filter((q) => q.status === "queued").length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] gap-5 overflow-y-auto p-6 sm:max-w-2xl sm:p-7">
        <DialogHeader className="space-y-1.5 text-left">
          <DialogTitle className="text-lg">Upload Datasets</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            Supports CSV, TSV, Excel (.xlsx/.xlsm/.xls), JSON, JSONL, Parquet, XML, SQLite
            (.sqlite/.db), SQL dumps, PDF/DOCX tables, and structured TXT.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1 text-xs">
          {showLockedChip && selectedProject ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3.5 py-2.5">
              <span className="flex items-center gap-2">
                <FolderKanban className="size-3.5 text-primary" />
                <span>
                  Saving into project <strong>{selectedProject.name}</strong>
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setChangeProject(true);
                }}
                className="font-medium text-primary hover:underline"
              >
                Change
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-foreground">Project</label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger className="h-9 w-full text-xs">
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              inputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              addFiles(e.dataTransfer.files);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/20 px-6 py-8 text-center transition-colors hover:border-primary/40 hover:bg-muted/40"
          >
            <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UploadCloud className="size-5" />
            </div>
            <p className="mt-3 text-sm font-medium text-foreground">
              Drop one or more datasets here, or click to browse
            </p>
            <p className="mt-1.5 max-w-md text-[11px] leading-relaxed text-muted-foreground">
              Max 25 MB per file · Automatic schema detection, semantic roles, quality scoring &amp;
              DuckDB indexing
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".csv,.tsv,.xls,.xlsx,.xlsm,.json,.jsonl,.parquet,.xml,.sqlite,.db,.sql,.pdf,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-foreground">
              Description / context (optional)
            </label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
              }}
              placeholder="e.g., FY2024–2026 regional retail sales transactions and return rates"
              className="py-2.5 text-xs"
            />
          </div>

          {queue.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>Upload Queue ({queue.length} file(s))</span>
                <span>{readyCount} ready</span>
              </div>
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {queue.map((item) => (
                  <div
                    key={item.localId}
                    className="space-y-1.5 rounded-md border border-border bg-card p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <FileSpreadsheet className="size-4 shrink-0 text-primary" />
                        <Input
                          value={item.name}
                          disabled={item.status !== "queued"}
                          onChange={(e) => {
                            const val = e.target.value;
                            setQueue((prev) =>
                              prev.map((q) =>
                                q.localId === item.localId ? { ...q, name: val } : q,
                              ),
                            );
                          }}
                          className="h-7 text-xs"
                        />
                        <Badge variant="outline" className="shrink-0 text-[10px] uppercase">
                          {item.ext}
                        </Badge>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {formatBytes(item.file.size)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <StatusBadge
                          status={item.status === "uploading" ? "processing" : item.status}
                          label={item.status}
                        />
                        {item.status === "failed" &&
                        ALLOWED_DATASET_EXTS.has(item.ext) &&
                        item.file.size > 0 &&
                        item.file.size <= MAX_SIZE_BYTES ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-7"
                            aria-label="Retry upload"
                            onClick={() => {
                              void uploadSingle({ ...item, status: "queued" });
                            }}
                          >
                            <RefreshCw className="size-3" />
                          </Button>
                        ) : null}
                        {item.status === "ready" && item.datasetId ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() => {
                              onOpenChange(false);
                              void navigate(`/data/${item.datasetId}`);
                            }}
                          >
                            Open
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            disabled={item.status === "uploading"}
                            onClick={() => {
                              setQueue((prev) => prev.filter((q) => q.localId !== item.localId));
                            }}
                          >
                            <Trash2 className="size-3.5 text-muted-foreground" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {item.status === "uploading" ? (
                      <Progress value={item.progress} className="h-1.5" />
                    ) : null}
                    {item.status === "ready" ? (
                      <div className="flex items-center gap-1 text-[11px] text-emerald-700">
                        <CheckCircle2 className="size-3" />
                        <span>
                          Validated &amp; profiled ({item.rowCount?.toLocaleString()} rows ×{" "}
                          {item.columnCount} columns)
                        </span>
                      </div>
                    ) : null}
                    {item.error ? (
                      <div className="flex items-start gap-1 text-[11px] text-red-700">
                        <AlertCircle className="mt-0.5 size-3 shrink-0" />
                        <span>{item.error}</span>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <DialogFooter className="gap-2.5 pt-2">
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {readyCount > 0 ? "Close" : "Cancel"}
          </Button>
          <Button
            disabled={queuedCount === 0 || isProcessing}
            onClick={() => {
              void handleUploadAll();
            }}
          >
            {isProcessing
              ? "Uploading & Profiling..."
              : queuedCount > 1
                ? `Upload & Profile (${queuedCount})`
                : "Save & Explore Data"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
