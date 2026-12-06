import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

const STATUS_TONE_MAP: Record<string, StatusTone> = {
  ready: "success",
  active: "success",
  completed: "success",
  succeeded: "success",
  accepted: "success",
  supported: "success",
  verified: "success",
  sample_verified: "success",
  processing: "info",
  running: "info",
  profiling: "info",
  planning: "info",
  in_review: "warning",
  in_progress: "warning",
  waiting_approval: "warning",
  pending: "warning",
  needs_review: "warning",
  partially_verified: "warning",
  warning: "warning",
  paused: "neutral",
  draft: "neutral",
  archived: "neutral",
  queued: "neutral",
  skipped: "neutral",
  unverified: "neutral",
  failed: "danger",
  expired: "danger",
  conflicting: "danger",
  suspended: "danger",
};

const FRIENDLY_LABELS: Record<string, string> = {
  ready: "Ready",
  queued: "Queued",
  processing: "Processing",
  profiling: "Analyzing",
  waiting_approval: "Needs approval",
  in_review: "In review",
  in_progress: "In progress",
  needs_review: "Needs review",
  sample_verified: "Sample verified",
  verified: "Verified",
  partially_verified: "Partially verified",
};

const TONE_CLASSES: Record<StatusTone, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  danger: "border-red-200 bg-red-50 text-red-700",
  info: "border-blue-200 bg-blue-50 text-blue-700",
  neutral: "border-zinc-200 bg-zinc-100 text-zinc-700",
};

interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const key = status.toLowerCase();
  const tone = STATUS_TONE_MAP[key] ?? "neutral";
  const display = label ?? FRIENDLY_LABELS[key] ?? status.replace(/_/g, " ");

  return (
    <Badge
      variant="outline"
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize",
        TONE_CLASSES[tone],
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          tone === "success" && "bg-emerald-600",
          tone === "warning" && "bg-amber-600",
          tone === "danger" && "bg-red-600",
          tone === "info" && "bg-blue-600",
          tone === "neutral" && "bg-zinc-500",
        )}
      />
      <span>{display}</span>
    </Badge>
  );
}
