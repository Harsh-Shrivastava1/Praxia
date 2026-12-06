import { useQuery } from "@tanstack/react-query";
import { Compass, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { FilterToolbar } from "@/components/shared/FilterToolbar";
import { PageHeader } from "@/components/shared/PageHeader";
import { ResourceCard } from "@/components/shared/ResourceCard";
import { EmptyState, LoadingState } from "@/components/shared/StateBlocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CreateResearchDialog } from "@/features/research/CreateResearchDialog";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { formatRelativeTime } from "@/utils/formatters";

export default function ResearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const { projects, activeProjectId, setActiveProjectId, activeProject } = useActiveProjectContext();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState(activeProjectId || "all");
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (activeProjectId) {
      setProjectFilter(activeProjectId);
    }
  }, [activeProjectId]);

  useEffect(() => {
    if (searchParams.get("action") === "new") {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const hasOrg = Boolean(activeOrganizationId);

  const { data: items = [], isLoading } = useQuery({
    queryKey: queryKeys.research.all(activeOrganizationId),
    queryFn: () => praxiaService.research.list(activeOrganizationId),
    enabled: hasOrg,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (projectFilter !== "all" && item.projectId !== projectFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (q && !`${item.title} ${item.question} ${item.scope}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, projectFilter, statusFilter, search]);

  if (hasOrg && isLoading) return <LoadingState rows={6} label="Loading research workspaces..." />;

  const defaultProjId =
    projectFilter !== "all" ? projectFilter : activeProjectId || undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Research"
        description="Investigate a question step by step: build a plan, gather sources, verify findings, and compile a cited report."
        breadcrumbs={[{ label: "Home", to: "/dashboard" }, { label: "Research" }]}
        badge={`${String(items.length)} Investigations`}
        projectBadge={
          activeProject
            ? { id: activeProject.id, name: activeProject.name, color: activeProject.color }
            : null
        }
        primaryAction={
          canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                setCreateOpen(true);
              }}
            >
              <Plus className="mr-1.5 size-4" />
              Start research
            </Button>
          ) : null
        }
      />

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search research topics or questions..."
        projects={projects}
        projectFilter={projectFilter}
        onProjectFilterChange={(val) => {
          setProjectFilter(val);
          setActiveProjectId(val === "all" ? "" : val);
        }}
        hasActiveFilters={Boolean(search || statusFilter !== "all" || projectFilter !== "all")}
        onClearAll={() => {
          setSearch("");
          setStatusFilter("all");
          setProjectFilter("all");
          setActiveProjectId("");
        }}
        filters={
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-[150px] text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              <SelectItem value="planning">Planning</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Compass}
          title={
            items.length === 0
              ? "Start a research project to organize questions, sources, and findings"
              : "No research workspaces match"
          }
          description={
            items.length === 0
              ? "Enter a research question and collect verified evidence into an exportable report."
              : "Clear search or filters to view all research workspaces."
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
                Start research
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => (
            <ResourceCard
              key={item.id}
              title={item.title}
              to={`/research/${item.id}`}
              status={item.status}
              description={item.question}
              badges={
                <>
                  <Badge variant="secondary" className="text-[10px] font-normal">
                    {item.sources.length} sources
                  </Badge>
                  <Badge variant="secondary" className="text-[10px] font-normal">
                    {item.findings.length} findings
                  </Badge>
                </>
              }
              meta={`Updated ${formatRelativeTime(item.updatedAt)}`}
              footerAction={
                <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                  <Link to={`/research/${item.id}`}>Continue</Link>
                </Button>
              }
            />
          ))}
        </div>
      )}

      <CreateResearchDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        organizationId={activeOrganizationId}
        projects={projects}
        defaultProjectId={defaultProjId}
      />
    </div>
  );
}
