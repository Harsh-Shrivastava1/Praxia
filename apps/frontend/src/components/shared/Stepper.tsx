import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface StepItem {
  id: string;
  label: string;
  description?: string;
}

interface StepperProps {
  steps: StepItem[];
  activeIndex: number;
  onSelectStep?: (index: number) => void;
  className?: string;
}

export function Stepper({ steps, activeIndex, onSelectStep, className }: StepperProps) {
  return (
    <div
      className={cn(
        "grid gap-1.5",
        steps.length <= 4
          ? "grid-cols-2 sm:grid-cols-4"
          : steps.length === 5
            ? "grid-cols-2 sm:grid-cols-5"
            : "grid-cols-2 sm:grid-cols-6",
        className,
      )}
    >
      {steps.map((step, idx) => {
        const isDone = idx < activeIndex;
        const isCurrent = idx === activeIndex;
        const clickable = Boolean(onSelectStep);

        return (
          <button
            key={step.id}
            type="button"
            disabled={!clickable}
            onClick={() => {
              onSelectStep?.(idx);
            }}
            className={cn(
              "flex items-center gap-2 rounded-md border px-2.5 py-2 text-left transition-colors",
              isCurrent
                ? "border-primary bg-primary/8 text-foreground"
                : isDone
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                  : "border-border bg-card text-muted-foreground",
              clickable && "hover:border-primary/60 cursor-pointer",
              !clickable && "cursor-default",
            )}
          >
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                isCurrent
                  ? "bg-primary text-primary-foreground"
                  : isDone
                    ? "bg-emerald-600 text-white"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {isDone ? <Check className="size-3" /> : idx + 1}
            </span>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium">{step.label}</div>
              {step.description ? (
                <div className="truncate text-[10px] text-muted-foreground">
                  {step.description}
                </div>
              ) : null}
            </div>
          </button>
        );
      })}
    </div>
  );
}
