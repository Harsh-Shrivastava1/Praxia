import { AlertCircle, CheckCircle2, Clock, Inbox, Loader2, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-10 text-center">
      <div className="flex size-10 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </div>
      <h3 className="mt-3.5 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-muted-foreground">{description}</p>
      {action || secondaryAction ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}

interface LoadingStateProps {
  rows?: number;
  label?: string;
}

export function LoadingState({ rows = 4, label }: LoadingStateProps) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-5">
      {label ? (
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin text-primary" />
          <span>{label}</span>
        </div>
      ) : null}
      <Skeleton className="h-5 w-48" />
      {Array.from({ length: rows }).map((_, idx) => (
        <Skeleton key={idx} className="h-10 w-full" />
      ))}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  action?: ReactNode;
}

export function ErrorState({
  title = "Unable to load view",
  message,
  onRetry,
  action,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-red-50/60 px-6 py-10 text-center">
      <AlertCircle className="size-6 text-red-700" />
      <h3 className="mt-3 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-muted-foreground">{message}</p>
      {onRetry || action ? (
        <div className="mt-4 flex items-center gap-2">
          {onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}

interface ProcessingNoticeProps {
  status: "queued" | "processing" | "profiling" | "ready" | "failed" | "archived";
  resourceLabel?: string;
  helpAction?: ReactNode;
}

export function ProcessingNotice({
  status,
  resourceLabel = "Item",
  helpAction,
}: ProcessingNoticeProps) {
  if (status === "ready") return null;

  if (status === "failed") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 text-xs">
        <div className="flex items-start gap-2.5">
          <XCircle className="mt-0.5 size-4 shrink-0 text-red-700" />
          <div>
            <div className="font-semibold text-red-900">{resourceLabel} processing failed</div>
            <p className="text-red-800">
              Praxia could not extract readable content from this file. Check that the file is not password-protected or corrupted, or upload a clean copy.
            </p>
          </div>
        </div>
        {helpAction}
      </div>
    );
  }

  if (status === "queued" || status === "processing" || status === "profiling") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-3 text-xs">
        <div className="flex items-start gap-2.5">
          {status === "queued" ? (
            <Clock className="mt-0.5 size-4 shrink-0 text-blue-700" />
          ) : (
            <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-blue-700" />
          )}
          <div>
            <div className="font-semibold text-blue-950">
              {status === "queued"
                ? `${resourceLabel} queued`
                : status === "profiling"
                  ? `Analyzing ${resourceLabel.toLowerCase()} structure`
                  : `Processing ${resourceLabel.toLowerCase()}`}
            </div>
            <p className="text-blue-900/80">
              Praxia is extracting structured content so you can summarize, search, or generate reports.
            </p>
          </div>
        </div>
        {helpAction}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
      <CheckCircle2 className="size-4 shrink-0" />
      <span>This {resourceLabel.toLowerCase()} is archived and read-only.</span>
    </div>
  );
}
