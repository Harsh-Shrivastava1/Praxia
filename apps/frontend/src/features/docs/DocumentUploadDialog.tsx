import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, CheckCircle2, FileUp, FolderKanban, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { ApiClientError } from "@/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Document, DocumentFolder, Project } from "@/types/entities";
import { formatBytes } from "@/utils/formatters";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [
  "pdf",
  "docx",
  "txt",
  "csv",
  "tsv",
  "xls",
  "xlsx",
  "xlsm",
  "json",
  "jsonl",
  "xml",
  "png",
  "jpg",
  "jpeg",
  "webp",
];

function mapExtensionToFormat(ext: string): Document["format"] | null {
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "txt") return "txt";
  if (ext === "csv") return "csv";
  if (ext === "tsv") return "tsv";
  if (ext === "xls") return "xls";
  if (ext === "xlsx") return "xlsx";
  if (ext === "xlsm") return "xlsm";
  if (ext === "json") return "json";
  if (ext === "jsonl") return "jsonl";
  if (ext === "xml") return "xml";
  if (["png", "jpg", "jpeg", "webp"].includes(ext)) return "image";
  return null;
}

interface UploadQueueItem {
  id: string;
  docId?: string;
  filename: string;
  sizeBytes: number;
  progress: number;
  status: "uploading" | "completed" | "failed";
  error?: string;
}

interface DocumentUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  projects: Project[];
  folders: DocumentFolder[];
  defaultFolderId: string | null;
  defaultProjectId?: string;
}

export function DocumentUploadDialog({
  open,
  onOpenChange,
  organizationId,
  projects,
  folders,
  defaultFolderId,
  defaultProjectId,
}: DocumentUploadDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [projectId, setProjectId] = useState(defaultProjectId || projects[0]?.id || "");
  const [folderId, setFolderId] = useState<string>(defaultFolderId ?? "none");
  const [category, setCategory] = useState("General");
  const [changeProjectExpanded, setChangeProjectExpanded] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);

  useEffect(() => {
    if (!open) return;
    setProjectId(defaultProjectId || projects[0]?.id || "");
    setFolderId(defaultFolderId ?? "none");
    setChangeProjectExpanded(false);
  }, [open, defaultProjectId, defaultFolderId, projects]);

  const uploadMutation = useMutation({
    mutationFn: (payload: { file: File }) => {
      const targetProjectId = projectId || projects[0]?.id || "";
      if (!targetProjectId) {
        return Promise.reject(new Error("Please create a project before uploading documents."));
      }
      return praxiaService.docs.uploadFile(organizationId, {
        file: payload.file,
        projectId: targetProjectId,
        folderId: folderId === "none" ? null : folderId,
        category: category.trim() || undefined,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.docs.all(organizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(organizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.activity.all(organizationId) });
    },
  });

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    for (const file of Array.from(files)) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const format = mapExtensionToFormat(ext);
      const itemId = `${file.name}-${String(Date.now())}`;

      if (!format || !ALLOWED_EXTENSIONS.includes(ext)) {
        setQueue((prev) => [
          {
            id: itemId,
            filename: file.name,
            sizeBytes: file.size,
            progress: 0,
            status: "failed",
            error:
              "Unsupported file format. Accepted: PDF, DOCX, TXT, CSV, TSV, XLS/XLSX/XLSM, JSON/JSONL, XML, PNG/JPG/WEBP.",
          },
          ...prev,
        ]);
        continue;
      }

      if (file.size > MAX_FILE_BYTES) {
        setQueue((prev) => [
          {
            id: itemId,
            filename: file.name,
            sizeBytes: file.size,
            progress: 0,
            status: "failed",
            error: "File exceeds 25 MB upload limit.",
          },
          ...prev,
        ]);
        continue;
      }

      setQueue((prev) => [
        { id: itemId, filename: file.name, sizeBytes: file.size, progress: 45, status: "uploading" },
        ...prev,
      ]);

      try {
        const uploaded = await uploadMutation.mutateAsync({ file });
        setQueue((prev) =>
          prev.map((q) =>
            q.id === itemId ? { ...q, docId: uploaded.id, progress: 100, status: "completed" } : q,
          ),
        );
        toast.success(`"${file.name}" is ready to explore.`);
      } catch (err) {
        const message =
          err instanceof ApiClientError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Document upload failed.";
        setQueue((prev) =>
          prev.map((q) =>
            q.id === itemId
              ? { ...q, progress: 0, status: "failed", error: message }
              : q,
          ),
        );
        toast.error(message);
      }
    }
  };

  const selectedProject = projects.find((p) => p.id === (projectId || projects[0]?.id));
  const showLockedProjectChip = Boolean(defaultProjectId) && Boolean(selectedProject) && !changeProjectExpanded;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Upload Documents</DialogTitle>
          <DialogDescription>
            Upload files to automatically extract text so you can summarize, ask questions, and create reports.
          </DialogDescription>
        </DialogHeader>

        {showLockedProjectChip && selectedProject ? (
          <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
            <span className="flex items-center gap-2">
              <FolderKanban className="size-3.5 text-primary" />
              <span>
                Saving automatically into <strong>{selectedProject.name}</strong>
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setChangeProjectExpanded(true);
              }}
              className="font-medium text-primary hover:underline"
            >
              Change project
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Project</label>
            {projects.length === 0 ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Create a project first so your documents stay organized.
              </div>
            ) : (
              <Select
                value={projectId || projects[0]?.id || ""}
                onValueChange={setProjectId}
              >
                <SelectTrigger className="h-9 text-xs">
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
            )}
          </div>
        )}

        <div
          role="button"
          tabIndex={0}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => {
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => {
            inputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              inputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
            dragging ? "border-primary bg-primary/5" : "border-border bg-muted/20 hover:bg-muted/40"
          }`}
        >
          <UploadCloud className="size-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium text-foreground">
            Drop documents here, or click to select files
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Supports PDF, Word, Text, CSV/TSV, Excel, JSON/XML, and Images (up to 25 MB)
          </p>
          <Button type="button" variant="outline" size="sm" className="mt-4">
            <FileUp className="mr-1.5 size-3.5" />
            Choose Files
          </Button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.csv,.tsv,.xls,.xlsx,.xlsm,.json,.jsonl,.xml,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
            }}
          />
        </div>

        <ResourceDetailsPanel
          title="Folder & processing options"
          description="Optional folder placement and category label"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Folder</label>
              <Select value={folderId} onValueChange={setFolderId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Root (No folder)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No folder</SelectItem>
                  {folders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Category label</label>
              <Input
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                }}
                placeholder="e.g., Contracts, Briefings"
                className="h-9 text-xs"
              />
            </div>
          </div>
          <p className="mt-2.5 text-[11px] text-muted-foreground">
            Text extraction and OCR for images/scans run automatically during upload when available on the server.
          </p>
        </ResourceDetailsPanel>

        {queue.length > 0 ? (
          <div className="max-h-48 space-y-2 overflow-y-auto pt-1">
            {queue.map((item) => (
              <div
                key={item.id}
                className="space-y-1.5 rounded-md border border-border bg-background p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {item.status === "completed" ? (
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-700" />
                    ) : item.status === "failed" ? (
                      <AlertCircle className="size-4 shrink-0 text-red-700" />
                    ) : null}
                    <span className="truncate font-medium">{item.filename}</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {formatBytes(item.sizeBytes)}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      status={item.status === "completed" ? "ready" : item.status === "uploading" ? "processing" : "failed"}
                    />
                    {item.status === "completed" && item.docId ? (
                      <Button
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          onOpenChange(false);
                          void navigate(`/docs/${item.docId}`);
                        }}
                      >
                        Open
                        <ArrowRight className="ml-1 size-3" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                {item.status === "uploading" ? <Progress value={item.progress} /> : null}
                {item.error ? <p className="text-[11px] text-red-700">{item.error}</p> : null}
              </div>
            ))}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
