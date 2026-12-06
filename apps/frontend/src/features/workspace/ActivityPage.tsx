import { useQuery } from "@tanstack/react-query";
import { Activity, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DataPagination } from "@/components/tables/DataPagination";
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
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { formatDateTime } from "@/utils/formatters";

export default function ActivityPage() {
  const { activeOrganizationId } = useWorkspaceContext();
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: queryKeys.activity.all(activeOrganizationId),
    queryFn: () => praxiaService.activity.list(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (moduleFilter !== "all" && log.module !== moduleFilter) return false;
      if (statusFilter !== "all" && log.status !== statusFilter) return false;
      if (
        q &&
        !`${log.userName} ${log.action} ${log.resource} ${log.module}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, moduleFilter, statusFilter, search]);

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (isLoading) return <LoadingState rows={6} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity History"
        description="Chronological workspace audit log across documents, datasets, research, agents, workflows, and team events."
        badge="Workspace Audit Log"
      />

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by user, action, or resource..."
            className="h-9 pl-8 text-xs"
          />
        </div>
        <Select
          value={moduleFilter}
          onValueChange={(v) => {
            setModuleFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="h-9 w-[140px] text-xs">
            <SelectValue placeholder="Module" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modules</SelectItem>
            <SelectItem value="docs">Docs</SelectItem>
            <SelectItem value="data">Data</SelectItem>
            <SelectItem value="research">Research</SelectItem>
            <SelectItem value="agents">Agents</SelectItem>
            <SelectItem value="flow">Flow</SelectItem>
            <SelectItem value="insights">Insights</SelectItem>
            <SelectItem value="projects">Projects</SelectItem>
            <SelectItem value="workspace">Workspace</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="h-9 w-[130px] text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="success">Success</SelectItem>
            <SelectItem value="warning">Warning</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {paged.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No matching activity logs"
          description="Try clearing search or module filters."
        />
      ) : (
        <div className="rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead>Module</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paged.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="text-xs font-medium">{item.userName}</TableCell>
                  <TableCell className="text-xs">{item.action}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{item.resource}</TableCell>
                  <TableCell className="text-xs capitalize">{item.module}</TableCell>
                  <TableCell className="text-xs text-muted-foreground tabular-nums">
                    {formatDateTime(item.createdAt)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={item.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <DataPagination
        page={page}
        totalPages={totalPages}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={setPage}
      />
    </div>
  );
}
