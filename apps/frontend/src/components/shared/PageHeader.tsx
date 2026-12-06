import { FolderKanban } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Breadcrumbs, type BreadcrumbNode } from "@/components/shared/Breadcrumbs";
import { Badge } from "@/components/ui/badge";

interface PageHeaderProps {
  title: string;
  description: string;
  breadcrumbs?: BreadcrumbNode[];
  badge?: string;
  projectBadge?: {
    id: string;
    name: string;
    color?: string;
  } | null;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  badge,
  projectBadge,
  primaryAction,
  secondaryActions,
}: PageHeaderProps) {
  return (
    <div className="space-y-2 border-b border-border pb-4">
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <Breadcrumbs items={breadcrumbs} className="text-xs" />
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {title}
            </h1>
            {badge ? (
              <Badge variant="secondary" className="font-normal text-muted-foreground">
                {badge}
              </Badge>
            ) : null}
            {projectBadge ? (
              <Link
                to={`/projects/${projectBadge.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                {projectBadge.color ? (
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: projectBadge.color }}
                  />
                ) : (
                  <FolderKanban className="size-3 text-primary" />
                )}
                <span className="max-w-[160px] truncate">{projectBadge.name}</span>
              </Link>
            ) : null}
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
        </div>
        {primaryAction || secondaryActions ? (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {secondaryActions}
            {primaryAction}
          </div>
        ) : null}
      </div>
    </div>
  );
}
