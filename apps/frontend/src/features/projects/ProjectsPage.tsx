import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FolderKanban,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ConfirmationDialog } from "@/components/shared/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DatePicker } from "@/components/shared/DatePicker";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DataPagination } from "@/components/tables/DataPagination";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CreateProjectDialog } from "@/features/projects/CreateProjectDialog";
import { ProjectCard } from "@/features/projects/ProjectCard";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Project } from "@/types/entities";
import { formatDateShort, formatRelativeTime } from "@/utils/formatters";

export default function ProjectsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();

  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"updated_desc" | "name_asc" | "created_desc">("updated_desc");
  const [createdAfter, setCreatedAfter] = useState<Date | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  useEffect(() => {
    if (searchParams.get("action") === "new") {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const {
    data: projects = [],
    isLoading,
    isError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });

  const { data: members = [] } = useQuery({
    queryKey: queryKeys.workspace.members(activeOrganizationId),
    queryFn: () => praxiaService.workspace.listMembers(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });

  const archiveMutation = useMutation({
    mutationFn: (project: Project) =>
      praxiaService.projects.update(activeOrganizationId, project.id, {
        status: project.status === "archived" ? "active" : "archived",
      }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.all(activeOrganizationId),
      });
      toast.success(
        updated.status === "archived"
          ? `Archived "${updated.name}"`
          : `Restored "${updated.name}" to active`,
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update project status.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (projectId: string) =>
      praxiaService.projects.remove(activeOrganizationId, projectId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.all(activeOrganizationId),
      });
      setDeleteTarget(null);
      toast.success("Project deleted.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete project.");
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => {
        if (statusFilter !== "all" && p.status !== statusFilter) return false;
        if (createdAfter && new Date(p.createdAt) < createdAfter) return false;
        if (q && !`${p.name} ${p.description} ${p.ownerName}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "name_asc") return a.name.localeCompare(b.name);
        if (sortBy === "created_desc") {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [projects, statusFilter, createdAfter, search, sortBy]);

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const columns: Array<DataTableColumn<Project>> = [
    {
      key: "name",
      header: "Project",
      render: (p) => (
        <Link
          to={`/projects/${p.id}`}
          className="flex items-center gap-2 font-medium text-foreground hover:underline"
        >
          <span className="size-2 rounded-full" style={{ backgroundColor: p.color }} />
          {p.name}
        </Link>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: "owner",
      header: "Owner",
      className: "text-xs text-muted-foreground",
      render: (p) => p.ownerName,
    },
    {
      key: "resources",
      header: "Contents",
      className: "text-right text-xs text-muted-foreground tabular-nums",
      render: (p) => `${p.documentCount} docs · ${p.datasetCount} data · ${p.reportCount} reports`,
    },
    {
      key: "created",
      header: "Created",
      className: "text-xs text-muted-foreground",
      render: (p) => formatDateShort(p.createdAt),
    },
    {
      key: "updated",
      header: "Updated",
      className: "text-xs text-muted-foreground",
      render: (p) => formatRelativeTime(p.updatedAt),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (p) =>
        canWrite ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-destructive"
            aria-label={`Delete ${p.name}`}
            onClick={() => {
              setDeleteTarget(p);
            }}
          >
            <Trash2 className="size-3.5" />
          </Button>
        ) : null,
    },
  ];

  if (isLoading) return <LoadingState rows={5} label="Loading projects..." />;
  if (isError) {
    return (
      <ErrorState
        title="Unable to load projects"
        message={loadError instanceof Error ? loadError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Your unified containers linking documents, data, research, AI agents, workflows, and reports."
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "Projects" }]}
        badge={`${String(projects.length)} Projects`}
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                setCreateOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              New project
            </Button>
          ) : null
        }
      />

      <FilterToolbar
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search projects..."
        hasActiveFilters={Boolean(search || statusFilter !== "all" || createdAfter)}
        onClearAll={() => {
          setSearch("");
          setStatusFilter("all");
          setCreatedAfter(undefined);
          setPage(1);
        }}
        filters={
          <>
            <Select
              value={statusFilter}
              onValueChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-9 w-[140px] text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="in_review">In Review</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={sortBy}
              onValueChange={(val) => {
                setSortBy(val as typeof sortBy);
              }}
            >
              <SelectTrigger className="h-9 w-[160px] text-xs">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated_desc">Recently updated</SelectItem>
                <SelectItem value="created_desc">Newest created</SelectItem>
                <SelectItem value="name_asc">Name (A–Z)</SelectItem>
              </SelectContent>
            </Select>

            <DatePicker
              value={createdAfter}
              onChange={(date) => {
                setCreatedAfter(date);
                setPage(1);
              }}
              placeholder="Created after..."
              className="h-9 w-[165px] text-xs"
            />
          </>
        }
        rightActions={
          <div className="flex items-center gap-1 rounded-md border border-border p-0.5">
            <Button
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2.5"
              aria-label="Grid view"
              onClick={() => {
                setViewMode("grid");
              }}
            >
              <LayoutGrid className="size-3.5" />
            </Button>
            <Button
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2.5"
              aria-label="List view"
              onClick={() => {
                setViewMode("list");
              }}
            >
              <ListIcon className="size-3.5" />
            </Button>
          </div>
        }
      />

      {paged.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title={projects.length === 0 ? "Create your first project" : "No projects match your filters"}
          description={
            projects.length === 0
              ? "Projects bring together your documents, spreadsheets, research, automations, and reports."
              : "Try clearing search terms or status filters."
          }
          action={
            canWrite ? (
              <Button
                size="sm"
                onClick={() => {
                  setCreateOpen(true);
                }}
              >
                <Plus className="mr-1.5 size-4" />
                New project
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === "grid" ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {paged.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                members={members}
                canWrite={canWrite}
                onOpen={(id) => {
                  void navigate(`/projects/${id}`);
                }}
                onArchive={(p) => {
                  archiveMutation.mutate(p);
                }}
                onDelete={(p) => {
                  setDeleteTarget(p);
                }}
              />
            ))}
          </div>
          <DataPagination
            page={page}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </>
      ) : (
        <DataTable
          data={paged}
          columns={columns}
          getRowKey={(p) => p.id}
          pagination={{
            page,
            totalPages,
            totalItems: filtered.length,
            pageSize,
            onPageChange: setPage,
          }}
        />
      )}

      <CreateProjectDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        organizationId={activeOrganizationId}
        members={members}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete project?"
        description={`This permanently deletes "${deleteTarget?.name ?? ""}" and its project associations.`}
        confirmLabel="Delete project"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
