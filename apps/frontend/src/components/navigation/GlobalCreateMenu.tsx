import {
  BarChart3,
  Bot,
  ChevronDown,
  Compass,
  Database,
  FileUp,
  FolderPlus,
  Plus,
  Workflow,
} from "lucide-react";
import { useLocation } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { type GlobalCreateAction, useAppStore } from "@/stores/useAppStore";

interface CreateOption {
  action: GlobalCreateAction;
  label: string;
  description: string;
  icon: typeof Plus;
  matchPathPrefix?: string;
}

const CREATE_OPTIONS: CreateOption[] = [
  {
    action: "project",
    label: "New project",
    description: "Group files, data, and outputs together",
    icon: FolderPlus,
    matchPathPrefix: "/projects",
  },
  {
    action: "document",
    label: "Upload document",
    description: "Extract insights from PDF, Word, or text",
    icon: FileUp,
    matchPathPrefix: "/docs",
  },
  {
    action: "dataset",
    label: "Add dataset",
    description: "Explore CSV or Excel data & statistics",
    icon: Database,
    matchPathPrefix: "/data",
  },
  {
    action: "research",
    label: "Start research",
    description: "Organize questions, sources, and findings",
    icon: Compass,
    matchPathPrefix: "/research",
  },
  {
    action: "agent",
    label: "Create AI agent",
    description: "Automate specialized workspace tasks",
    icon: Bot,
    matchPathPrefix: "/agents",
  },
  {
    action: "workflow",
    label: "Create workflow",
    description: "Automate triggers, actions, and reports",
    icon: Workflow,
    matchPathPrefix: "/flow",
  },
  {
    action: "report",
    label: "Generate report",
    description: "Compile finished summaries & exports",
    icon: BarChart3,
    matchPathPrefix: "/insights",
  },
];

export function GlobalCreateMenu() {
  const location = useLocation();
  const { canWrite, activeOrganizationId } = useWorkspaceContext();
  const { activeProject } = useActiveProjectContext();
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);

  if (!activeOrganizationId || !canWrite) {
    return null;
  }

  const contextualOption = CREATE_OPTIONS.find(
    (opt) =>
      opt.matchPathPrefix &&
      location.pathname.startsWith(opt.matchPathPrefix) &&
      !(opt.action === "project" && /^\/projects\/[^/]+/.test(location.pathname)),
  );
  const remainingOptions = CREATE_OPTIONS.filter((opt) => opt.action !== contextualOption?.action);

  const handleSelect = (action: GlobalCreateAction) => {
    openGlobalCreate(action, {
      projectId: activeProject?.id || undefined,
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" className="h-8 gap-1.5 px-2.5 text-xs">
          <Plus className="size-3.5" />
          <span>Create</span>
          <ChevronDown className="size-3 opacity-75" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {activeProject ? (
          <>
            <DropdownMenuLabel className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Adding to project</span>
              <Badge variant="secondary" className="max-w-[140px] truncate text-[10px]">
                {activeProject.name}
              </Badge>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        ) : (
          <>
            <DropdownMenuLabel className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Create in workspace
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}

        {contextualOption ? (
          <>
            <DropdownMenuItem
              onClick={() => {
                handleSelect(contextualOption.action);
              }}
              className="flex items-start gap-2.5 bg-primary/5 py-2 focus:bg-primary/10"
            >
              <contextualOption.icon className="mt-0.5 size-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-foreground">
                  <span>{contextualOption.label}</span>
                  <span className="text-[10px] font-medium text-primary">Recommended</span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {contextualOption.description}
                </div>
              </div>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}

        {remainingOptions.map((opt) => {
          const Icon = opt.icon;
          return (
            <DropdownMenuItem
              key={opt.action}
              onClick={() => {
                handleSelect(opt.action);
              }}
              className="flex items-start gap-2.5 py-2"
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-foreground">{opt.label}</div>
                <div className="text-[11px] text-muted-foreground">{opt.description}</div>
              </div>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
