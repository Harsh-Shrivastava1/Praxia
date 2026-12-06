import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bot,
  CheckSquare,
  Compass,
  Database,
  FileText,
  FolderKanban,
  LayoutDashboard,
  MessageSquare,
  Plus,
  Settings,
  Workflow,
} from "lucide-react";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { type GlobalCreateAction, useAppStore } from "@/stores/useAppStore";

export function CommandPalette() {
  const navigate = useNavigate();
  const open = useAppStore((s) => s.commandMenuOpen);
  const setOpen = useAppStore((s) => s.setCommandMenuOpen);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);
  const recentItems = useAppStore((s) => s.recentItems);
  const { activeOrganizationId } = useWorkspaceContext();
  const { activeProject } = useActiveProjectContext();

  const { data: projects = [] } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: open && Boolean(activeOrganizationId),
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen]);

  const go = (route: string) => {
    setOpen(false);
    void navigate(route);
  };

  const triggerCreate = (action: GlobalCreateAction) => {
    setOpen(false);
    openGlobalCreate(action, { projectId: activeProject?.id || undefined });
  };

  const orgRecents = recentItems.filter((item) => item.organizationId === activeOrganizationId).slice(0, 5);

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Jump to a project, search modules, or start a task..." />
      <CommandList>
        <CommandEmpty>No matching command found.</CommandEmpty>

        {orgRecents.length > 0 ? (
          <>
            <CommandGroup heading="Recent Work">
              {orgRecents.map((item) => (
                <CommandItem key={`${item.type}-${item.id}`} onSelect={() => { go(item.route); }}>
                  <FolderKanban className="mr-2 size-4 text-primary" />
                  <span className="truncate">{item.title}</span>
                  <CommandShortcut className="capitalize">{item.type}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
          </>
        ) : null}

        <CommandGroup heading={activeProject ? `Create in "${activeProject.name}"` : "Create"}>
          <CommandItem onSelect={() => { triggerCreate("project"); }}>
            <Plus className="mr-2 size-4" />
            New Project
          </CommandItem>
          <CommandItem onSelect={() => { triggerCreate("document"); }}>
            <Plus className="mr-2 size-4" />
            Upload Document
            <CommandShortcut>Docs</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => { triggerCreate("dataset"); }}>
            <Plus className="mr-2 size-4" />
            Add Dataset
            <CommandShortcut>Data</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => { triggerCreate("research"); }}>
            <Plus className="mr-2 size-4" />
            Start Research
            <CommandShortcut>Research</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => { triggerCreate("agent"); }}>
            <Plus className="mr-2 size-4" />
            Create AI Agent
            <CommandShortcut>Agents</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => { triggerCreate("workflow"); }}>
            <Plus className="mr-2 size-4" />
            Create Workflow
            <CommandShortcut>Workflows</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => { triggerCreate("report"); }}>
            <Plus className="mr-2 size-4" />
            Generate Report
            <CommandShortcut>Outputs</CommandShortcut>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading="Navigate">
          <CommandItem onSelect={() => { go("/dashboard"); }}>
            <LayoutDashboard className="mr-2 size-4" />
            Overview
          </CommandItem>
          <CommandItem onSelect={() => { go("/my-work"); }}>
            <CheckSquare className="mr-2 size-4" />
            My Work
          </CommandItem>
          <CommandItem onSelect={() => { go("/projects"); }}>
            <FolderKanban className="mr-2 size-4" />
            Projects
          </CommandItem>
          <CommandItem onSelect={() => { go("/assistant"); }}>
            <MessageSquare className="mr-2 size-4" />
            AI Assistant
          </CommandItem>
          <CommandItem onSelect={() => { go("/docs"); }}>
            <FileText className="mr-2 size-4" />
            Documents
          </CommandItem>
          <CommandItem onSelect={() => { go("/data"); }}>
            <Database className="mr-2 size-4" />
            Data
          </CommandItem>
          <CommandItem onSelect={() => { go("/research"); }}>
            <Compass className="mr-2 size-4" />
            Research
          </CommandItem>
          <CommandItem onSelect={() => { go("/agents"); }}>
            <Bot className="mr-2 size-4" />
            AI Agents
          </CommandItem>
          <CommandItem onSelect={() => { go("/flow"); }}>
            <Workflow className="mr-2 size-4" />
            Workflows
          </CommandItem>
          <CommandItem onSelect={() => { go("/insights"); }}>
            <BarChart3 className="mr-2 size-4" />
            Reports & Dashboards
          </CommandItem>
          <CommandItem onSelect={() => { go("/settings"); }}>
            <Settings className="mr-2 size-4" />
            Settings
          </CommandItem>
        </CommandGroup>

        {projects.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Open Project">
              {projects.map((proj) => (
                <CommandItem key={proj.id} onSelect={() => { go(`/projects/${proj.id}`); }}>
                  <FolderKanban className="mr-2 size-4" />
                  <span>{proj.name}</span>
                  <CommandShortcut>{proj.status}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}
