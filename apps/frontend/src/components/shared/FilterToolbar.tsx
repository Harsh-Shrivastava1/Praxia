import { Search, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Project } from "@/types/entities";

export interface FilterToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  projects?: Project[];
  projectFilter?: string;
  onProjectFilterChange?: (projectId: string) => void;
  filters?: ReactNode;
  rightActions?: ReactNode;
  onClearAll?: () => void;
  hasActiveFilters?: boolean;
}

export function FilterToolbar({
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  projects,
  projectFilter,
  onProjectFilterChange,
  filters,
  rightActions,
  onClearAll,
  hasActiveFilters,
}: FilterToolbarProps) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              onSearchChange(e.target.value);
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 pl-8 text-xs"
          />
        </div>

        {projects && projects.length > 0 && onProjectFilterChange ? (
          <Select value={projectFilter ?? "all"} onValueChange={onProjectFilterChange}>
            <SelectTrigger className="h-9 w-[170px] text-xs" aria-label="Filter by project">
              <SelectValue placeholder="All projects" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {filters}

        {hasActiveFilters && onClearAll ? (
          <Button variant="ghost" size="sm" onClick={onClearAll} className="h-9 gap-1 px-2 text-xs">
            <X className="size-3.5" />
            Clear
          </Button>
        ) : null}
      </div>

      {rightActions ? <div className="flex flex-wrap items-center gap-2">{rightActions}</div> : null}
    </div>
  );
}
