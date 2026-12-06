import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bot,
  Clock,
  Compass,
  Database,
  FileText,
  FolderKanban,
  Search,
  Workflow,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { GlobalSearchResult } from "@/types/entities";

const GROUP_LABELS: Record<GlobalSearchResult["group"], string> = {
  projects: "Projects",
  documents: "Documents",
  datasets: "Datasets",
  research: "Research",
  agents: "AI Agents",
  workflows: "Workflows",
  reports: "Reports",
};

const GROUP_ICONS: Record<GlobalSearchResult["group"], typeof FileText> = {
  projects: FolderKanban,
  documents: FileText,
  datasets: Database,
  research: Compass,
  agents: Bot,
  workflows: Workflow,
  reports: BarChart3,
};

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GlobalSearchDialog({ open, onOpenChange }: GlobalSearchDialogProps) {
  const navigate = useNavigate();
  const { activeOrganizationId } = useWorkspaceContext();
  const recentItems = useAppStore((s) => s.recentItems);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const { data: results = [], isFetching } = useQuery({
    queryKey: queryKeys.search.global(activeOrganizationId, query),
    queryFn: () => praxiaService.search.global(activeOrganizationId, query),
    enabled: open && Boolean(activeOrganizationId),
  });

  const groups = useMemo(
    () =>
      (
        ["projects", "documents", "datasets", "research", "agents", "workflows", "reports"] as const
      )
        .map((group) => ({
          group,
          items: results.filter((r) => r.group === group),
        }))
        .filter((entry) => entry.items.length > 0),
    [results],
  );

  const flatResults = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  const orgRecents = recentItems
    .filter((item) => item.organizationId === activeOrganizationId)
    .slice(0, 6);

  const selectResult = (route: string) => {
    onOpenChange(false);
    void navigate(route);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0">
        <DialogHeader className="border-b border-border px-4 py-3">
          <DialogTitle className="text-sm font-medium">Search Workspace</DialogTitle>
          <DialogDescription className="text-xs">
            Find authorized projects, documents, datasets, research, agents, workflows, and reports. Use arrow keys to move and Enter to open.
          </DialogDescription>
        </DialogHeader>
        <div className="border-b border-border px-4 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
              onKeyDown={(e) => {
                if (flatResults.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((idx) => (idx + 1) % flatResults.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((idx) => (idx - 1 + flatResults.length) % flatResults.length);
                } else if (e.key === "Enter") {
                  const chosen = flatResults[activeIndex];
                  if (chosen) {
                    e.preventDefault();
                    selectResult(chosen.route);
                  }
                }
              }}
              placeholder="Search projects, files, datasets, research, agents, workflows..."
              className="border-0 pl-8 shadow-none focus-visible:ring-0"
            />
          </div>
        </div>
        <ScrollArea className="max-h-[420px]">
          <div className="p-3">
            {!query.trim() && orgRecents.length > 0 ? (
              <div className="mb-4 space-y-1">
                <div className="flex items-center gap-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  <Clock className="size-3" />
                  <span>Recently Accessed</span>
                </div>
                {orgRecents.map((item) => (
                  <button
                    key={`recent-${item.type}-${item.id}`}
                    type="button"
                    onClick={() => {
                      selectResult(item.route);
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted"
                  >
                    <span className="truncate font-medium text-foreground">{item.title}</span>
                    <Badge variant="outline" className="ml-3 shrink-0 text-[10px] capitalize">
                      {item.type}
                    </Badge>
                  </button>
                ))}
              </div>
            ) : null}

            {isFetching ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                Searching authorized workspace resources...
              </p>
            ) : groups.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-muted-foreground">
                No matching items found{query.trim() ? ` for "${query}"` : ""}.
              </p>
            ) : (
              <div className="space-y-4">
                {groups.map(({ group, items }) => {
                  const Icon = GROUP_ICONS[group];
                  return (
                    <div key={group} className="space-y-1">
                      <div className="flex items-center justify-between px-2">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                          {GROUP_LABELS[group]}
                        </span>
                        <Badge variant="secondary" className="text-[10px]">
                          {items.length}
                        </Badge>
                      </div>
                      <div className="space-y-0.5">
                        {items.map((item) => {
                          const flatIdx = flatResults.findIndex(
                            (r) => r.group === item.group && r.id === item.id,
                          );
                          const isHighlighted = flatIdx === activeIndex;
                          return (
                            <button
                              key={`${item.group}-${item.id}`}
                              type="button"
                              onClick={() => {
                                selectResult(item.route);
                              }}
                              className={cn(
                                "flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                                isHighlighted ? "bg-muted" : "hover:bg-muted/70",
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <Icon className="size-4 shrink-0 text-muted-foreground" />
                                <span className="truncate font-medium text-foreground">
                                  {item.title}
                                </span>
                              </div>
                              <span className="ml-3 shrink-0 text-xs text-muted-foreground capitalize">
                                {item.subtitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
