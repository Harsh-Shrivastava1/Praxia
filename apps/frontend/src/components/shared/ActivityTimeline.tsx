import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router";
import { EmptyState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import type { ActivityLog } from "@/types/entities";
import { formatRelativeTime } from "@/utils/formatters";

function resolveActivityRoute(item: ActivityLog): string | null {
  if (item.projectId && item.module === "projects") {
    return `/projects/${item.projectId}`;
  }
  switch (item.module) {
    case "docs":
      return "/docs";
    case "data":
      return "/data";
    case "research":
      return "/research";
    case "agents":
      return "/agents";
    case "flow":
      return "/flow";
    case "insights":
      return "/insights";
    case "projects":
      return item.projectId ? `/projects/${item.projectId}` : "/projects";
    case "workspace":
      return "/team";
    default:
      return null;
  }
}

interface ActivityTimelineProps {
  items: ActivityLog[];
  maxItems?: number;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function ActivityTimeline({
  items,
  maxItems = 8,
  emptyTitle = "No activity yet",
  emptyDescription = "Recent work across documents, data, research, and workflows will appear here.",
}: ActivityTimelineProps) {
  const visible = items.slice(0, maxItems);

  if (visible.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="divide-y divide-border">
      {visible.map((item) => {
        const route = resolveActivityRoute(item);
        const content = (
          <div className="flex items-start justify-between gap-3 py-2.5">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <span className="truncate">{item.action}:</span>
                <span className="truncate font-normal text-muted-foreground">{item.resource}</span>
                {route ? (
                  <ArrowUpRight className="size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                ) : null}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {item.userName} · <span className="capitalize">{item.module}</span>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <StatusBadge status={item.status} />
              <span className="text-[10px] text-muted-foreground">
                {formatRelativeTime(item.createdAt)}
              </span>
            </div>
          </div>
        );

        if (route) {
          return (
            <Link
              key={item.id}
              to={route}
              className="group block rounded px-1.5 -mx-1.5 transition-colors hover:bg-muted/40"
            >
              {content}
            </Link>
          );
        }

        return (
          <div key={item.id} className="px-1.5 -mx-1.5">
            {content}
          </div>
        );
      })}
    </div>
  );
}
