import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

interface ResourceDetailsPanelProps {
  title?: string;
  description?: string;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}

export function ResourceDetailsPanel({
  title = "Advanced & technical details",
  description,
  defaultOpen = false,
  children,
  className,
}: ResourceDetailsPanelProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={cn("rounded-lg border border-border bg-card", className)}
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-muted/40"
        >
          <div>
            <div className="text-xs font-semibold text-foreground">{title}</div>
            {description ? (
              <div className="text-[11px] text-muted-foreground">{description}</div>
            ) : null}
          </div>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-border px-4 py-3 text-xs">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
