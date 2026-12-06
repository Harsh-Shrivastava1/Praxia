import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BarChart3,
  Bot,
  Compass,
  Copy,
  Database,
  FileText,
  Info,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Workflow,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ContextSelector } from "@/components/shared/ContextSelector";
import { ConfirmationDialog } from "@/components/shared/ConfirmationDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useActiveProjectContext } from "@/hooks/useActiveProjectContext";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { ApiClientError } from "@/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { PraxiaModuleId } from "@/types/entities";
import { formatRelativeTime } from "@/utils/formatters";

const SUGGESTED_PROMPTS = [
  "Summarize key points from my project documents",
  "Highlight important trends in my datasets",
  "Compare evidence across research findings",
  "Recommend next steps for this project",
];

export default function AssistantPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { activeWorkspace, activeOrganizationId } = useWorkspaceContext();
  const { projects, activeProjectId } = useActiveProjectContext();
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);

  const [selectedConvId, setSelectedConvId] = useState<string>("");
  const [convSearch, setConvSearch] = useState("");
  const [inputText, setInputText] = useState("");
  const [attachedFilename, setAttachedFilename] = useState<string | null>(null);
  const [attachedResourceIds, setAttachedResourceIds] = useState<string[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(activeProjectId || "all");
  const [selectedContextModules, setSelectedContextModules] = useState<PraxiaModuleId[]>([
    "docs",
    "data",
  ]);
  const [renameModal, setRenameModal] = useState<{ id: string; title: string } | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedConvId("");
    setAttachedFilename(null);
    setAttachedResourceIds([]);
    setChatError(null);
  }, [activeOrganizationId]);

  useEffect(() => {
    if (activeProjectId) {
      setSelectedProjectId(activeProjectId);
    }
  }, [activeProjectId]);

  const hasOrg = Boolean(activeOrganizationId);

  const { data: aiStatus } = useQuery({
    queryKey: queryKeys.ai.status,
    queryFn: () => praxiaService.ai.getStatus(false),
    enabled: hasOrg,
  });

  const {
    data: conversations = [],
    isError: convLoadError,
    error: convLoadErrorObj,
  } = useQuery({
    queryKey: queryKeys.assistant.conversations(activeOrganizationId),
    queryFn: () => praxiaService.assistant.list(activeOrganizationId),
    enabled: hasOrg,
  });

  const activeConv =
    conversations.find((c) => c.id === selectedConvId) ?? conversations[0];

  const createConvMutation = useMutation({
    mutationFn: () =>
      praxiaService.assistant.create(activeOrganizationId, {
        title: "New Workspace Thread",
        projectId: selectedProjectId === "all" ? null : selectedProjectId,
        contextModules: selectedContextModules,
        contextResourceIds: attachedResourceIds,
      }),
    onSuccess: async (created) => {
      setChatError(null);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.assistant.conversations(activeOrganizationId),
      });
      setSelectedConvId(created.id);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create conversation.");
    },
  });

  const renameMutation = useMutation({
    mutationFn: (vars: { id: string; title: string }) =>
      praxiaService.assistant.rename(activeOrganizationId, vars.id, vars.title),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.assistant.conversations(activeOrganizationId),
      });
      setRenameModal(null);
      toast.success("Conversation renamed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to rename conversation.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      praxiaService.assistant.remove(activeOrganizationId, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.assistant.conversations(activeOrganizationId),
      });
      setSelectedConvId("");
      setDeleteTargetId(null);
      toast.success("Conversation deleted.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to delete conversation.");
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      setChatError(null);
      let targetId = activeConv?.id;
      if (!targetId) {
        const created = await praxiaService.assistant.create(activeOrganizationId, {
          title: text.slice(0, 40),
          projectId: selectedProjectId === "all" ? null : selectedProjectId,
          contextModules: selectedContextModules,
          contextResourceIds: attachedResourceIds,
        });
        targetId = created.id;
        setSelectedConvId(targetId);
        await queryClient.invalidateQueries({
          queryKey: queryKeys.assistant.conversations(activeOrganizationId),
        });
      }
      return praxiaService.assistant.sendMessage(
        activeOrganizationId,
        targetId,
        text,
        selectedContextModules,
        attachedFilename ?? undefined,
        attachedResourceIds,
      );
    },
    onSuccess: async () => {
      setInputText("");
      setAttachedFilename(null);
      setAttachedResourceIds([]);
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
            : "Failed to generate assistant response.";
      setChatError(msg);
      toast.error(msg);
    },
  });

  const feedbackMutation = useMutation({
    mutationFn: (vars: { messageId: string; feedback: "up" | "down" }) =>
      praxiaService.assistant.setFeedback(
        activeOrganizationId,
        activeConv?.id ?? "",
        vars.messageId,
        vars.feedback,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.assistant.conversations(activeOrganizationId),
      });
    },
  });

  const filteredConversations = conversations.filter((c) =>
    convSearch.trim()
      ? c.title.toLowerCase().includes(convSearch.trim().toLowerCase())
      : true,
  );

  const scopedProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <div className="grid min-h-[560px] gap-3 lg:h-full lg:grid-cols-12">
      {/* Left: Conversation History Sidebar */}
      <div className="flex flex-col rounded-lg border border-border bg-card lg:col-span-3">
        <div className="space-y-2 border-b border-border p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Conversations</span>
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={!hasOrg}
              onClick={() => {
                createConvMutation.mutate();
              }}
            >
              <Plus className="mr-1 size-3.5" />
              New
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2 size-3.5 text-muted-foreground" />
            <Input
              value={convSearch}
              onChange={(e) => {
                setConvSearch(e.target.value);
              }}
              placeholder="Search threads..."
              className="h-8 pl-7 text-xs"
            />
          </div>
        </div>

        <ScrollArea className="max-h-48 flex-1 p-2 lg:max-h-none">
          <div className="space-y-1">
            {filteredConversations.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                No conversations yet. Ask a question to begin.
              </p>
            ) : (
              filteredConversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between rounded-md px-2.5 py-2 text-xs ${
                    activeConv?.id === conv.id
                      ? "bg-muted font-medium text-foreground"
                      : "text-muted-foreground hover:bg-muted/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedConvId(conv.id);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate">{conv.title}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {formatRelativeTime(conv.updatedAt)}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                    <button
                      type="button"
                      aria-label="Rename conversation"
                      onClick={() => {
                        setRenameModal({ id: conv.id, title: conv.title });
                      }}
                      className="rounded p-1 hover:bg-background"
                    >
                      <Pencil className="size-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={() => {
                        setDeleteTargetId(conv.id);
                      }}
                      className="rounded p-1 text-destructive hover:bg-background"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Center: Main Chat Area */}
      <div className="flex min-h-[420px] flex-col rounded-lg border border-border bg-card lg:col-span-6">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">
              {activeConv?.title ?? "Praxia AI Assistant"}
            </h1>
            <p className="text-[11px] text-muted-foreground">
              {scopedProject
                ? `Focused on project "${scopedProject.name}"`
                : "Grounded across your selected Documents, Data, Research, and AI Agents."}
            </p>
          </div>
          <Badge variant="outline" className="shrink-0 text-[10px] font-normal">
            {aiStatus?.groq.ready ? "Groq Ready" : "AI Provider Needed"}
          </Badge>
        </div>

        <ScrollArea className="flex-1 p-4">
          {aiStatus && !aiStatus.groq.ready ? (
            <Alert className="mb-3">
              <Info className="size-4" />
              <AlertDescription className="text-xs">
                Live assistant responses require <code>GROQ_API_KEY</code> on the backend ({aiStatus.groq.reason ?? "not configured"}). You can still organize projects and launch any guided workflow directly from the right panel.
              </AlertDescription>
            </Alert>
          ) : null}

          {convLoadError ? (
            <Alert variant="destructive" className="mb-3">
              <AlertCircle className="size-4" />
              <AlertDescription className="text-xs">
                {convLoadErrorObj instanceof Error
                  ? convLoadErrorObj.message
                  : "Unable to load conversation history."}
              </AlertDescription>
            </Alert>
          ) : null}

          {chatError ? (
            <Alert variant="destructive" className="mb-3">
              <AlertCircle className="size-4" />
              <AlertDescription className="text-xs">{chatError}</AlertDescription>
            </Alert>
          ) : null}

          {!activeConv || activeConv.messages.length === 0 ? (
            <div className="mx-auto max-w-md space-y-4 py-8 text-center">
              <h2 className="text-sm font-semibold text-foreground">
                Ask about your workspace or start a guided task
              </h2>
              <p className="text-xs text-muted-foreground">
                Praxia automatically uses your active project context. Pick a question below or launch a guided flow.
              </p>
              <div className="flex flex-wrap justify-center gap-1.5">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <Button
                    key={prompt}
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={!hasOrg}
                    onClick={() => {
                      sendMutation.mutate(prompt);
                    }}
                  >
                    {prompt}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {activeConv.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1.5 ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "border border-border bg-background text-foreground"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                    {msg.sources && msg.sources.length > 0 ? (
                      <div className="mt-2.5 flex flex-wrap gap-1 border-t border-border pt-2">
                        {msg.sources.map((src) => (
                          <Badge
                            key={src.id}
                            variant="secondary"
                            className="cursor-pointer text-[10px] font-normal"
                            onClick={() => {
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

                  {msg.role === "assistant" ? (
                    <div className="flex items-center gap-1 text-muted-foreground">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-6"
                        aria-label="Copy response"
                        onClick={() => {
                          void navigator.clipboard.writeText(msg.content);
                          toast.success("Copied to clipboard.");
                        }}
                      >
                        <Copy className="size-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-6"
                        aria-label="Regenerate response"
                        disabled={sendMutation.isPending}
                        onClick={() => {
                          const msgs = activeConv.messages;
                          const idx = msgs.findIndex((m) => m.id === msg.id);
                          const priorUserMsg =
                            idx > 0
                              ? [...msgs.slice(0, idx)].reverse().find((m) => m.role === "user")
                              : undefined;
                          sendMutation.mutate(
                            priorUserMsg?.content ?? "Please provide another clear summary response.",
                          );
                        }}
                      >
                        <RotateCcw className="size-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={`size-6 ${msg.feedback === "up" ? "text-emerald-700" : ""}`}
                        aria-label="Helpful"
                        onClick={() => {
                          feedbackMutation.mutate({ messageId: msg.id, feedback: "up" });
                        }}
                      >
                        <ThumbsUp className="size-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={`size-6 ${msg.feedback === "down" ? "text-red-700" : ""}`}
                        aria-label="Not helpful"
                        onClick={() => {
                          feedbackMutation.mutate({ messageId: msg.id, feedback: "down" });
                        }}
                      >
                        <ThumbsDown className="size-3" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        <div className="border-t border-border p-3">
          {attachedFilename ? (
            <div className="mb-2 flex items-center justify-between rounded bg-muted px-2.5 py-1 text-xs">
              <span>
                {attachedResourceIds.length > 0
                  ? `Document attached for context: ${attachedFilename}`
                  : `Attachment reference: ${attachedFilename}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAttachedFilename(null);
                  setAttachedResourceIds([]);
                }}
                className="text-muted-foreground hover:text-foreground"
              >
                Remove
              </button>
            </div>
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!inputText.trim() || sendMutation.isPending || uploadingAttachment || !hasOrg) return;
              sendMutation.mutate(inputText.trim());
            }}
            className="flex items-center gap-2"
          >
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9 shrink-0"
              aria-label="Attach document for AI context"
              disabled={!hasOrg || uploadingAttachment}
              onClick={() => {
                fileRef.current?.click();
              }}
            >
              <Paperclip className="size-4" />
            </Button>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const targetProjectId =
                  (selectedProjectId !== "all" ? selectedProjectId : undefined) ??
                  projects[0]?.id;
                if (!targetProjectId) {
                  setAttachedFilename(file.name);
                  toast.info("Create a project first to index attached files directly into Docs.");
                  return;
                }
                setUploadingAttachment(true);
                void praxiaService.docs
                  .uploadFile(activeOrganizationId, {
                    file,
                    projectId: targetProjectId,
                    folderId: null,
                  })
                  .then((doc) => {
                    setAttachedFilename(doc.filename);
                    setAttachedResourceIds([doc.id]);
                    if (!selectedContextModules.includes("docs")) {
                      setSelectedContextModules((prev) => [...prev, "docs"]);
                    }
                    void queryClient.invalidateQueries({
                      queryKey: queryKeys.docs.all(activeOrganizationId),
                    });
                    toast.success(`"${doc.filename}" uploaded and attached to assistant context.`);
                  })
                  .catch((err: unknown) => {
                    toast.error(
                      err instanceof Error ? err.message : "Failed to upload attachment.",
                    );
                  })
                  .finally(() => {
                    setUploadingAttachment(false);
                  });
              }}
            />
            <Input
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
              }}
              placeholder="Ask Praxia AI across your selected context..."
              className="h-9 text-xs"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!hasOrg || !inputText.trim() || sendMutation.isPending || uploadingAttachment}
            >
              <Send className="size-3.5" />
            </Button>
          </form>
        </div>
      </div>

      {/* Right: Context & Guided Workflows */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 lg:col-span-3">
        <div className="space-y-1">
          <h2 className="text-xs font-semibold">Workspace Context</h2>
          <p className="text-[11px] text-muted-foreground">
            Active workspace: <strong>{activeWorkspace?.name ?? "None selected"}</strong>
          </p>
        </div>

        <ContextSelector
          projects={projects}
          selectedProjectId={selectedProjectId}
          onProjectChange={setSelectedProjectId}
          selectedModules={selectedContextModules}
          onModulesChange={setSelectedContextModules}
        />

        <div className="space-y-1.5 border-t border-border pt-2.5">
          <div className="text-[11px] font-medium text-muted-foreground">
            Start a Guided Workflow
          </div>
          <div className="grid gap-1.5">
            {(
              [
                { label: "Understand documents", action: "document", icon: FileText },
                { label: "Analyze a dataset", action: "dataset", icon: Database },
                { label: "Conduct research", action: "research", icon: Compass },
                { label: "Create AI agent", action: "agent", icon: Bot },
                { label: "Automate work", action: "workflow", icon: Workflow },
                { label: "Generate a report", action: "report", icon: BarChart3 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <Button
                  key={item.label}
                  variant="outline"
                  size="sm"
                  className="h-8 justify-start gap-2 text-xs font-normal"
                  disabled={!hasOrg}
                  onClick={() => {
                    openGlobalCreate(item.action, {
                      projectId: selectedProjectId === "all" ? undefined : selectedProjectId,
                    });
                  }}
                >
                  <Icon className="size-3.5 text-primary" />
                  <span>{item.label}</span>
                </Button>
              );
            })}
          </div>
        </div>
      </div>

      <Dialog
        open={Boolean(renameModal)}
        onOpenChange={(open) => {
          if (!open) setRenameModal(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename Conversation</DialogTitle>
          </DialogHeader>
          <Input
            value={renameModal?.title ?? ""}
            onChange={(e) => {
              setRenameModal((prev) => (prev ? { ...prev, title: e.target.value } : null));
            }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setRenameModal(null); }}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (renameModal) renameMutation.mutate(renameModal);
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteTargetId)}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetId(null);
        }}
        title="Delete conversation?"
        description="This permanently removes this assistant thread and its messages."
        confirmLabel="Delete"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTargetId) deleteMutation.mutate(deleteTargetId);
        }}
      />
    </div>
  );
}
