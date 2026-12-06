import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Bot,
  Compass,
  Database,
  FileText,
  FolderKanban,
  Info,
  Send,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { ContextSelector } from "@/components/shared/ContextSelector";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { ApiClientError } from "@/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { PraxiaModuleId } from "@/types/entities";

export function AssistantDrawer() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { activeOrganizationId } = useWorkspaceContext();
  const { projects, activeProjectId } = useActiveProjectContext();

  const open = useAppStore((s) => s.assistantDrawerOpen);
  const setOpen = useAppStore((s) => s.setAssistantDrawerOpen);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);

  const [selectedProjectId, setSelectedProjectId] = useState<string>(activeProjectId || "all");
  const [contextModules, setContextModules] = useState<PraxiaModuleId[]>(["docs", "data"]);
  const [activeConvId, setActiveConvId] = useState<string>("");
  const [promptInput, setPromptInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedProjectId(activeProjectId || "all");
    if (location.pathname.startsWith("/data")) {
      setContextModules(["data", "docs"]);
    } else if (location.pathname.startsWith("/research")) {
      setContextModules(["research", "docs"]);
    } else if (location.pathname.startsWith("/agents")) {
      setContextModules(["agents", "docs"]);
    } else {
      setContextModules(["docs", "data"]);
    }
  }, [open, activeProjectId, location.pathname]);

  const hasOrg = Boolean(activeOrganizationId);

  useEffect(() => {
    setActiveConvId("");
    setErrorMsg(null);
  }, [activeOrganizationId]);

  const { data: aiStatus } = useQuery({
    queryKey: queryKeys.ai.status,
    queryFn: () => praxiaService.ai.getStatus(false),
    enabled: open,
  });

  const { data: conversations = [] } = useQuery({
    queryKey: queryKeys.assistant.conversations(activeOrganizationId),
    queryFn: () => praxiaService.assistant.list(activeOrganizationId),
    enabled: open && hasOrg,
  });

  const activeConv =
    conversations.find((c) => c.id === activeConvId) ?? conversations[0];

  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      setErrorMsg(null);
      let convId = activeConv?.id;
      if (!convId) {
        const created = await praxiaService.assistant.create(activeOrganizationId, {
          title: text.slice(0, 40),
          projectId: selectedProjectId === "all" ? null : selectedProjectId,
          contextModules,
        });
        convId = created.id;
        setActiveConvId(convId);
      }
      return praxiaService.assistant.sendMessage(
        activeOrganizationId,
        convId,
        text,
        contextModules,
      );
    },
    onSuccess: async () => {
      setPromptInput("");
      await queryClient.invalidateQueries({
        queryKey: queryKeys.assistant.conversations(activeOrganizationId),
      });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Assistant request failed.";
      setErrorMsg(msg);
      toast.error(msg);
    },
  });

  const currentProject = projects.find(
    (p) => p.id === (selectedProjectId === "all" ? "" : selectedProjectId),
  );

  const docMatch = /^\/docs\/([^/]+)/.exec(location.pathname);
  const dataMatch = /^\/data\/([^/]+)/.exec(location.pathname);
  const researchMatch = /^\/research\/([^/]+)/.exec(location.pathname);

  const suggestedActions = [
    ...(docMatch
      ? [
          { label: "Summarize this document", kind: "prompt" as const },
          { label: "Generate report from document", kind: "report" as const },
        ]
      : []),
    ...(dataMatch
      ? [
          { label: "Explain key dataset metrics", kind: "prompt" as const },
          { label: "Generate data analysis report", kind: "report" as const },
        ]
      : []),
    ...(researchMatch
      ? [{ label: "Check verified findings gaps", kind: "prompt" as const }]
      : []),
    { label: "Summarize project status", kind: "prompt" as const },
  ];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border px-4 py-3.5 text-left">
          <div className="flex items-center justify-between gap-2 pr-6">
            <SheetTitle className="flex items-center gap-2 text-sm">
              <Sparkles className="size-4 text-primary" />
              <span>Praxia AI Assistant</span>
            </SheetTitle>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-primary"
              onClick={() => {
                setOpen(false);
                void navigate("/assistant");
              }}
            >
              Full view
              <ArrowUpRight className="ml-1 size-3" />
            </Button>
          </div>
          <SheetDescription className="text-xs">
            Context-aware help across your active workspace, projects, and guided workflows.
          </SheetDescription>
        </SheetHeader>

        {/* Context Selector Bar */}
        <div className="border-b border-border bg-muted/20 px-4 py-3">
          {currentProject ? (
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-foreground">
              <FolderKanban className="size-3.5 text-primary" />
              <span>Focused on project: {currentProject.name}</span>
            </div>
          ) : null}
          <ContextSelector
            projects={projects}
            selectedProjectId={selectedProjectId}
            onProjectChange={setSelectedProjectId}
            selectedModules={contextModules}
            onModulesChange={setContextModules}
            compact
          />
        </div>

        {/* Guided Shortcuts & Suggested Prompts */}
        <div className="border-b border-border px-4 py-2.5">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Suggested for this view
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestedActions.slice(0, 3).map((act) => (
              <Button
                key={act.label}
                variant="outline"
                size="sm"
                className="h-7 text-[11px]"
                disabled={!hasOrg || sendMutation.isPending}
                onClick={() => {
                  if (act.kind === "report") {
                    setOpen(false);
                    openGlobalCreate("report", {
                      projectId: currentProject?.id,
                      sourceModule: docMatch ? "docs" : dataMatch ? "data" : "projects",
                    });
                    return;
                  }
                  sendMutation.mutate(act.label);
                }}
              >
                {act.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Conversation Area */}
        <ScrollArea className="min-h-0 flex-1 p-4">
          <div className="space-y-3">
            {aiStatus && !aiStatus.groq.ready ? (
              <Alert>
                <Info className="size-4" />
                <AlertDescription className="text-xs">
                  Live AI answers require <code>GROQ_API_KEY</code> in the backend environment ({aiStatus.groq.reason ?? "not configured"}). Guided workflows and deterministic tools remain available below.
                </AlertDescription>
              </Alert>
            ) : null}

            {errorMsg ? (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
              </Alert>
            ) : null}

            {!activeConv || activeConv.messages.length === 0 ? (
              <div className="space-y-3 rounded-lg border border-border bg-card p-3.5 text-xs">
                <div className="font-semibold text-foreground">Start a task directly</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: "Understand docs", action: "document" as const, icon: FileText },
                    { label: "Analyze data", action: "dataset" as const, icon: Database },
                    { label: "Start research", action: "research" as const, icon: Compass },
                    { label: "Create report", action: "report" as const, icon: BarChart3 },
                    { label: "Build AI agent", action: "agent" as const, icon: Bot },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <Button
                        key={item.label}
                        variant="outline"
                        size="sm"
                        className="h-8 justify-start gap-1.5 text-[11px]"
                        onClick={() => {
                          setOpen(false);
                          openGlobalCreate(item.action, { projectId: currentProject?.id });
                        }}
                      >
                        <Icon className="size-3.5 text-primary" />
                        <span className="truncate">{item.label}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            ) : (
              activeConv.messages.slice(-8).map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1 ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-lg px-3 py-2 text-xs leading-relaxed ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "border border-border bg-muted/30 text-foreground"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                    {msg.sources && msg.sources.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1 border-t border-border pt-1.5">
                        {msg.sources.map((src) => (
                          <Badge
                            key={src.id}
                            variant="secondary"
                            className="cursor-pointer text-[10px]"
                            onClick={() => {
                              setOpen(false);
                              const routeMap: Record<string, string> = {
                                overview: "/dashboard",
                                docs: "/docs",
                                data: "/data",
                                research: "/research",
                                agents: "/agents",
                                workflows: "/flow",
                                flow: "/flow",
                                insights: "/insights",
                                projects: "/projects",
                              };
                              const target = routeMap[src.module] ?? "/dashboard";
                              void navigate(target);
                            }}
                          >
                            {src.title}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </ScrollArea>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!promptInput.trim() || sendMutation.isPending || !hasOrg) return;
            sendMutation.mutate(promptInput.trim());
          }}
          className="flex gap-2 border-t border-border p-3"
        >
          <Input
            value={promptInput}
            onChange={(e) => {
              setPromptInput(e.target.value);
            }}
            placeholder={hasOrg ? "Ask across your workspace..." : "Create a workspace first..."}
            disabled={!hasOrg}
            className="h-9 text-xs"
          />
          <Button type="submit" size="sm" disabled={!hasOrg || !promptInput.trim() || sendMutation.isPending}>
            <Send className="size-3.5" />
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
