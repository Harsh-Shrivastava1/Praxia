import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface KPIWidgetProps {
  label: string;
  value: string | number;
  icon: LucideIcon;
  trend?: string;
  trendTone?: "positive" | "neutral" | "negative";
  description: string;
  isSample?: boolean;
}

export function KPIWidget({
  label,
  value,
  icon: Icon,
  trend,
  trendTone = "neutral",
  description,
  isSample = false,
}: KPIWidgetProps) {
  return (
    <Card className="border-border bg-card shadow-none">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              {isSample ? (
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  Sample
                </span>
              ) : null}
            </div>
            <div className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {value}
            </div>
          </div>
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50 text-muted-foreground">
            <Icon className="size-4" />
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
          <span className="truncate text-muted-foreground">{description}</span>
          {trend ? (
            <span
              className={cn(
                "shrink-0 font-medium tabular-nums",
                trendTone === "positive" && "text-emerald-700",
                trendTone === "negative" && "text-red-700",
                trendTone === "neutral" && "text-muted-foreground",
              )}
            >
              {trend}
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
