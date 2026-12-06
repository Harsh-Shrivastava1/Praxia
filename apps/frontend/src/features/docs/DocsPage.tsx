import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  Folder,
  FolderPlus,
  LayoutGrid,
  List as ListIcon,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ConfirmationDialog } from "@/components/shared/ConfirmationDialog";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { DocumentComparisonView } from "@/features/docs/DocumentComparisonView";
import { DocumentUploadDialog } from "@/features/docs/DocumentUploadDialog";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Document } from "@/types/entities";
import { formatBytes, formatDateShort } from "@/utils/formatters";

export default function DocsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const { projects, activeProjectId, setActiveProjectId, activeProject } = useActiveProjectContext();

  const [activeTab, setActiveTab] = useState("library");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [search, setSearch] = useState("");
  const [formatFilter, setFormatFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState(activeProjectId || "all");
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const [folderModal, setFolderModal] = useState<{
    mode: "create" | "rename";
    folderId?: string;
    name: string;
  } | null>(null);
  const [deleteDocTarget, setDeleteDocTarget] = useState<Document | null>(null);
  const [knowledgeQuery, setKnowledgeQuery] = useState("");

  useEffect(() => {
    if (activeProjectId) {
      setProjectFilter(activeProjectId);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (searchParams.get("action") === "upload") {
      setUploadOpen(true);
      setSearchParams({}, { replace: true });
    } else if (searchParams.get("tab") === "compare") {
      setActiveTab("compare");
    }
  }, [searchParams, setSearchParams]);

  const hasOrg = Boolean(activeOrganizationId);

  const {
    data: documents = [],
    isLoading,
    isError,
    error: docsError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.docs.all(activeOrganizationId),
    queryFn: () => praxiaService.docs.list(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: folders = [] } = useQuery({
    queryKey: queryKeys.docs.folders(activeOrganizationId),
    queryFn: () => praxiaService.docs.listFolders(activeOrganizationId),
    enabled: hasOrg,
  });
  const { data: knowledgeHits = [], isFetching: searchingKnowledge } = useQuery({
    queryKey: ["docs-knowledge-search", activeOrganizationId, knowledgeQuery],
    queryFn: () => praxiaService.docs.searchKnowledge(activeOrganizationId, knowledgeQuery),
    enabled: hasOrg && knowledgeQuery.trim().length > 1,
  });

  const folderMutation = useMutation({
    mutationFn: async (input: { mode: "create" | "rename"; folderId?: string; name: string }) => {
      if (input.mode === "create") {
        const targetProjectId =
          (projectFilter !== "all" ? projectFilter : undefined) ??
          projects[0]?.id ??
          "";
        if (!targetProjectId) {
          throw new Error("Create a project first before adding document folders.");
        }
        return praxiaService.docs.createFolder(activeOrganizationId, {
          name: input.name,
          projectId: targetProjectId,
          parentId: selectedFolderId,
        });
      }
      return praxiaService.docs.renameFolder(activeOrganizationId, input.folderId ?? "", input.name);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.docs.folders(activeOrganizationId) });
      setFolderModal(null);
      toast.success("Folder saved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save folder.");
    },
  });

  const deleteFolderMutation = useMutation({
    mutationFn: (folderId: string) => praxiaService.docs.deleteFolder(activeOrganizationId, folderId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.docs.folders(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.docs.all(activeOrganizationId) });
      setSelectedFolderId(null);
      toast.success("Folder removed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove folder.");
    },
  });

  const moveDocMutation = useMutation({
    mutationFn: (vars: { docId: string; folderId: string | null }) =>
      praxiaService.docs.move(activeOrganizationId, vars.docId, vars.folderId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.docs.all(activeOrganizationId) });
      toast.success("Document moved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to move document.");
    },
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: string) => praxiaService.docs.remove(activeOrganizationId, docId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.docs.all(activeOrganizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(activeOrganizationId) });
      setDeleteDocTarget(null);
      toast.success("Document deleted.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete document.");
    },
  });

  const projectNameById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects],
  );
  const folderNameById = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders],
  );

  const projectScopedDocs = useMemo(
    () =>
      projectFilter === "all"
        ? documents
        : documents.filter((doc) => doc.projectId === projectFilter),
    [documents, projectFilter],
  );

  const visibleFolders = useMemo(
    () =>
      projectFilter === "all"
        ? folders
        : folders.filter((f) => f.projectId === projectFilter),
    [folders, projectFilter],
  );

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projectScopedDocs.filter((doc) => {
      if (selectedFolderId && doc.folderId !== selectedFolderId) return false;
      if (formatFilter !== "all" && doc.format !== formatFilter) return false;
      if (
        q &&
        !`${doc.filename} ${doc.category} ${doc.tags.join(" ")} ${doc.ownerName}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [projectScopedDocs, selectedFolderId, formatFilter, search]);

  if (hasOrg && isLoading) return <LoadingState rows={6} label="Loading documents..." />;
  if (hasOrg && isError) {
    return (
      <ErrorState
        title="Unable to load documents"
        message={docsError instanceof Error ? docsError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }

  const uploadDefaultProjectId =
    projectFilter !== "all" ? projectFilter : activeProjectId || projects[0]?.id;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents"
        description="Upload contracts, briefs, or files to read summaries, ask questions, compare versions, and compile reports."
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "Documents" }]}
        badge={`${String(documents.length)} Documents`}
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
                setFolderModal({ mode: "create", name: "" });
              }}
            >
              <FolderPlus className="mr-1.5 size-4" />
              New folder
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
              Upload document
            </Button>
          ) : null
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="library">Library ({filteredDocs.length})</TabsTrigger>
          <TabsTrigger value="compare">Compare Files</TabsTrigger>
          <TabsTrigger value="knowledge">Search Contents</TabsTrigger>
        </TabsList>

        <TabsContent value="library" className="space-y-4">
          <FilterToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search documents..."
            projects={projects}
            projectFilter={projectFilter}
            onProjectFilterChange={(val) => {
              setProjectFilter(val);
              setSelectedFolderId(null);
              setActiveProjectId(val === "all" ? "" : val);
            }}
            hasActiveFilters={Boolean(search || formatFilter !== "all" || projectFilter !== "all" || selectedFolderId)}
            onClearAll={() => {
              setSearch("");
              setFormatFilter("all");
              setProjectFilter("all");
              setActiveProjectId("");
              setSelectedFolderId(null);
            }}
            filters={
              <Select value={formatFilter} onValueChange={setFormatFilter}>
                <SelectTrigger className="h-9 w-[130px] text-xs">
                  <SelectValue placeholder="Format" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All formats</SelectItem>
                  <SelectItem value="pdf">PDF</SelectItem>
                  <SelectItem value="docx">Word (DOCX)</SelectItem>
                  <SelectItem value="txt">Text</SelectItem>
                  <SelectItem value="csv">CSV</SelectItem>
                  <SelectItem value="xlsx">Excel</SelectItem>
                  <SelectItem value="image">Image</SelectItem>
                </SelectContent>
              </Select>
            }
            rightActions={
              <div className="flex items-center gap-1 rounded-md border border-border p-0.5">
                <Button
                  variant={viewMode === "list" ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 px-2"
                  aria-label="List view"
                  onClick={() => {
                    setViewMode("list");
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

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Folder Navigation */}
            <Card className="h-fit border-border shadow-none lg:col-span-3">
              <CardContent className="space-y-2 p-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-foreground">Folders</span>
                  {selectedFolderId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFolderId(null);
                      }}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Show all
                    </button>
                  ) : null}
                </div>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFolderId(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs ${
                      selectedFolderId === null
                        ? "bg-muted font-medium text-foreground"
                        : "text-muted-foreground hover:bg-muted/60"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Folder className="size-3.5" />
                      All files
                    </span>
                    <span className="tabular-nums">{projectScopedDocs.length}</span>
                  </button>

                  {visibleFolders.map((folder) => (
                    <div
                      key={folder.id}
                      className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs ${
                        selectedFolderId === folder.id
                          ? "bg-muted font-medium text-foreground"
                          : "text-muted-foreground hover:bg-muted/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFolderId(folder.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <Folder className="size-3.5 shrink-0" />
                        <span className="truncate">{folder.name}</span>
                      </button>
                      {canWrite ? (
                        <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                          <button
                            type="button"
                            aria-label={`Rename ${folder.name}`}
                            onClick={() => {
                              setFolderModal({
                                mode: "rename",
                                folderId: folder.id,
                                name: folder.name,
                              });
                            }}
                            className="rounded p-1 hover:bg-background"
                          >
                            <Pencil className="size-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${folder.name}`}
                            onClick={() => {
                              deleteFolderMutation.mutate(folder.id);
                            }}
                            className="rounded p-1 text-destructive hover:bg-background"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Documents List / Grid */}
            <div className="space-y-3 lg:col-span-9">
              {filteredDocs.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title={
                    documents.length === 0
                      ? "Your documents will appear here"
                      : "No matching documents"
                  }
                  description={
                    documents.length === 0
                      ? "Upload a PDF, Word file, or spreadsheet to summarize it and ask questions."
                      : "Try clearing search terms, folder selection, or project filters."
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
                        Upload document
                      </Button>
                    ) : undefined
                  }
                />
              ) : viewMode === "list" ? (
                <div className="overflow-x-auto rounded-lg border border-border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Document</TableHead>
                        <TableHead>Project</TableHead>
                        <TableHead>Format</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Updated</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredDocs.map((doc) => (
                        <TableRow key={doc.id}>
                          <TableCell>
                            <div className="space-y-0.5">
                              <Link
                                to={`/docs/${doc.id}`}
                                className="font-medium text-foreground hover:underline"
                              >
                                {doc.filename}
                              </Link>
                              <div className="text-[11px] text-muted-foreground">
                                {formatBytes(doc.sizeBytes)}
                                {doc.folderId ? ` · ${folderNameById.get(doc.folderId) ?? "Folder"}` : ""}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            <Link to={`/projects/${doc.projectId}`} className="hover:underline">
                              {projectNameById.get(doc.projectId) ?? "Project"}
                            </Link>
                          </TableCell>
                          <TableCell className="text-xs uppercase text-muted-foreground">
                            {doc.format}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={doc.status} />
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDateShort(doc.uploadedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="size-7">
                                  <MoreHorizontal className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link to={`/docs/${doc.id}`}>Open document</Link>
                                </DropdownMenuItem>
                                {canWrite ? (
                                  <>
                                    <DropdownMenuSub>
                                      <DropdownMenuSubTrigger>Move to folder</DropdownMenuSubTrigger>
                                      <DropdownMenuSubContent>
                                        <DropdownMenuItem
                                          onClick={() => {
                                            moveDocMutation.mutate({
                                              docId: doc.id,
                                              folderId: null,
                                            });
                                          }}
                                        >
                                          All files (no folder)
                                        </DropdownMenuItem>
                                        {folders.map((f) => (
                                          <DropdownMenuItem
                                            key={f.id}
                                            onClick={() => {
                                              moveDocMutation.mutate({
                                                docId: doc.id,
                                                folderId: f.id,
                                              });
                                            }}
                                          >
                                            {f.name}
                                          </DropdownMenuItem>
                                        ))}
                                      </DropdownMenuSubContent>
                                    </DropdownMenuSub>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => {
                                        setDeleteDocTarget(doc);
                                      }}
                                      className="text-destructive focus:text-destructive"
                                    >
                                      Delete
                                    </DropdownMenuItem>
                                  </>
                                ) : null}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredDocs.map((doc) => (
                    <Card key={doc.id} className="border-border shadow-none">
                      <CardContent className="space-y-2.5 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={`/docs/${doc.id}`}
                            className="truncate text-sm font-semibold text-foreground hover:underline"
                          >
                            {doc.filename}
                          </Link>
                          <StatusBadge status={doc.status} />
                        </div>
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {doc.summary || "Ready to summarize and explore."}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="uppercase">
                            {doc.format} · {formatBytes(doc.sizeBytes)}
                          </span>
                          <span>{projectNameById.get(doc.projectId) ?? doc.ownerName}</span>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="compare">
          <DocumentComparisonView organizationId={activeOrganizationId} documents={documents} />
        </TabsContent>

        <TabsContent value="knowledge" className="space-y-4">
          <Card className="border-border shadow-none">
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Search Across All Documents</h2>
                  <p className="text-xs text-muted-foreground">
                    Find exact passages and page references across uploaded workspace files.
                  </p>
                </div>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                <Input
                  value={knowledgeQuery}
                  onChange={(e) => {
                    setKnowledgeQuery(e.target.value);
                  }}
                  placeholder="Search phrases across documents (e.g., 'renewal', 'EMEA', 'pricing')..."
                  className="pl-8"
                />
              </div>

              {knowledgeQuery.trim().length <= 1 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  Type at least 2 characters to search across document contents.
                </p>
              ) : searchingKnowledge ? (
                <LoadingState rows={2} label="Searching documents..." />
              ) : knowledgeHits.length === 0 ? (
                <EmptyState
                  title="No matching excerpts found"
                  description="Try broader keywords to search across your files."
                />
              ) : (
                <div className="space-y-2.5">
                  {knowledgeHits.map((hit) => (
                    <Link
                      key={`${hit.documentId}-${String(hit.pageNumber)}`}
                      to={`/docs/${hit.documentId}`}
                      className="block rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">{hit.filename}</span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="secondary" className="text-[10px]">
                            Page {hit.pageNumber}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {Math.round(hit.relevanceScore * 100)}% match
                          </Badge>
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground">{hit.excerpt}</p>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <DocumentUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        organizationId={activeOrganizationId}
        projects={projects}
        folders={folders}
        defaultFolderId={selectedFolderId}
        defaultProjectId={uploadDefaultProjectId}
      />

      <Dialog
        open={Boolean(folderModal)}
        onOpenChange={(open) => {
          if (!open) setFolderModal(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {folderModal?.mode === "create" ? "Create Folder" : "Rename Folder"}
            </DialogTitle>
          </DialogHeader>
          <Input
            value={folderModal?.name ?? ""}
            onChange={(e) => {
              setFolderModal((prev) => (prev ? { ...prev, name: e.target.value } : null));
            }}
            placeholder="Folder name"
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setFolderModal(null);
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={!folderModal?.name.trim() || folderMutation.isPending}
              onClick={() => {
                if (folderModal) folderMutation.mutate(folderModal);
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteDocTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteDocTarget(null);
        }}
        title="Delete document?"
        description={`This removes "${deleteDocTarget?.filename ?? ""}" from your workspace.`}
        confirmLabel="Delete document"
        isPending={deleteDocMutation.isPending}
        onConfirm={() => {
          if (deleteDocTarget) deleteDocMutation.mutate(deleteDocTarget.id);
        }}
      />
    </div>
  );
}
