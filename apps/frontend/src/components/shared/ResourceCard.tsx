import type { ReactNode } from "react";
import { Link } from "react-router";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface ResourceCardProps {
  title: string;
  to?: string;
  description?: string;
  status?: string;
  statusLabel?: string;
  badges?: ReactNode;
  headerAction?: ReactNode;
  meta?: ReactNode;
  footerAction?: ReactNode;
  className?: string;
}

export function ResourceCard({
  title,
  to,
  description,
  status,
  statusLabel,
  badges,
  headerAction,
  meta,
  footerAction,
  className,
}: ResourceCardProps) {
  return (
    <Card className={cn("flex flex-col justify-between border-border shadow-none transition-colors hover:border-zinc-300", className)}>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex items-start justify-between gap-2">
          {to ? (
            <Link to={to} className="min-w-0 text-sm font-semibold text-foreground hover:underline">
              <span className="line-clamp-1">{title}</span>
            </Link>
          ) : (
            <CardTitle className="line-clamp-1 text-sm">{title}</CardTitle>
          )}
          {headerAction}
        </div>
        {status || badges ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {status ? <StatusBadge status={status} label={statusLabel} /> : null}
            {badges}
          </div>
        ) : null}
        {description ? (
          <CardDescription className="line-clamp-2 text-xs">{description}</CardDescription>
        ) : null}
      </CardHeader>
      {meta || footerAction ? (
        <CardFooter className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <div className="min-w-0 truncate">{meta}</div>
          {footerAction}
        </CardFooter>
      ) : (
        <CardContent className="p-0" />
      )}
    </Card>
  );
}
