import { FolderKanban } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PraxiaModuleId, Project } from "@/types/entities";

const DEFAULT_SCOPE_OPTIONS: Array<{ id: PraxiaModuleId; label: string }> = [
  { id: "docs", label: "Documents" },
  { id: "data", label: "Data" },
  { id: "research", label: "Research" },
  { id: "agents", label: "AI Agents" },
];

interface ContextSelectorProps {
  projects: Project[];
  selectedProjectId: string;
  onProjectChange: (projectId: string) => void;
  selectedModules?: PraxiaModuleId[];
  onModulesChange?: (modules: PraxiaModuleId[]) => void;
  compact?: boolean;
}

export function ContextSelector({
  projects,
  selectedProjectId,
  onProjectChange,
  selectedModules,
  onModulesChange,
  compact = false,
}: ContextSelectorProps) {
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <FolderKanban className="size-3.5 text-primary" />
          <span>Project Context</span>
        </label>
        <Select value={selectedProjectId || "all"} onValueChange={onProjectChange}>
          <SelectTrigger className={compact ? "h-8 text-xs" : "h-9 text-xs"}>
            <SelectValue placeholder="All workspace projects" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All workspace resources</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selectedModules && onModulesChange ? (
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-foreground">Included Sources</div>
          <div className={compact ? "grid grid-cols-2 gap-1.5" : "space-y-1.5"}>
            {DEFAULT_SCOPE_OPTIONS.map((mod) => (
              <label
                key={mod.id}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-muted/40"
              >
                <Checkbox
                  checked={selectedModules.includes(mod.id)}
                  onCheckedChange={(checked) => {
                    onModulesChange(
                      checked
                        ? [...selectedModules, mod.id]
                        : selectedModules.filter((id) => id !== mod.id),
                    );
                  }}
                />
                <span>{mod.label}</span>
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
