import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Send,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { FilePreviewViewer } from "@/components/docs/FilePreviewViewer";
import { ActivityTimeline } from "@/components/shared/ActivityTimeline";
import { PageHeader } from "@/components/shared/PageHeader";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { ErrorState, LoadingState, ProcessingNotice } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { ApiClientError } from "@/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import { formatBytes, formatDateShort } from "@/utils/formatters";

interface DocChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Array<{ page: number; excerpt: string }>;
}

export default function DocumentDetailPage() {
  const { documentId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const recordRecentItem = useAppStore((s) => s.recordRecentItem);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);

  const [activeTab, setActiveTab] = useState("summary");
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomPct, setZoomPct] = useState(100);
  const [question, setQuestion] = useState("");
  const [chatConversationId, setChatConversationId] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<DocChatMessage[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [linkedDatasetId, setLinkedDatasetId] = useState<string | null>(null);

  const hasOrg = Boolean(activeOrganizationId);

  const {
    data: doc,
    isLoading,
    isError,
    error: docError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.docs.detail(activeOrganizationId, documentId),
    queryFn: () => praxiaService.docs.get(activeOrganizationId, documentId),
    enabled: hasOrg && Boolean(documentId),
  });

  const { data: projects = [] } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: hasOrg,
  });

  const { data: activity = [] } = useQuery({
    queryKey: queryKeys.activity.all(activeOrganizationId),
    queryFn: () => praxiaService.activity.list(activeOrganizationId),
    enabled: hasOrg,
  });

  useEffect(() => {
    if (!doc || !activeOrganizationId) return;
    recordRecentItem({
      id: doc.id,
      organizationId: activeOrganizationId,
      projectId: doc.projectId,
      type: "document",
      title: doc.filename,
      subtitle: `${doc.format.toUpperCase()} · ${doc.pageCount} pages`,
      route: `/docs/${doc.id}`,
    });
  }, [doc, activeOrganizationId, recordRecentItem]);

  const summarizeMutation = useMutation({
    mutationFn: () => praxiaService.docs.summarize(activeOrganizationId, documentId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.docs.detail(activeOrganizationId, documentId),
      });
      setActiveTab("summary");
      toast.success("Document summary refreshed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not generate summary.");
    },
  });

  const extractMutation = useMutation({
    mutationFn: () => praxiaService.docs.extract(activeOrganizationId, documentId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.docs.detail(activeOrganizationId, documentId),
      });
      setActiveTab("extracted");
      toast.success("Structured entities extracted.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not extract structured info.");
    },
  });

  const askMutation = useMutation({
    mutationFn: (q: string) =>
      praxiaService.docs.ask(
        activeOrganizationId,
        documentId,
        q,
        chatConversationId ?? undefined,
      ),
    onMutate: () => {
      setChatError(null);
      setActiveTab("ask");
    },
    onSuccess: (res, asked) => {
      if ("conversationId" in res && typeof res.conversationId === "string") {
        setChatConversationId(res.conversationId);
      }
      setChatHistory((prev) => [
        ...prev,
        { id: `u_${String(Date.now())}`, role: "user", content: asked },
        {
          id: `a_${String(Date.now() + 1)}`,
          role: "assistant",
          content: res.answer,
          citations: res.citations,
        },
      ]);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Document AI query failed.";
      setChatError(msg);
      toast.error(msg);
    },
  });

  const handleDownload = async () => {
    if (!doc) return;
    setDownloading(true);
    try {
      await praxiaService.docs.downloadFile(activeOrganizationId, doc.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download document.");
    } finally {
      setDownloading(false);
    }
  };

  if (isLoading) return <LoadingState rows={6} label="Opening document workspace..." />;
  if (isError) {
    return (
      <ErrorState
        title="Unable to load document"
        message={docError instanceof Error ? docError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!doc) {
    return (
      <ErrorState
        title="Document not found"
        message="This document could not be loaded in the active workspace."
        onRetry={() => void navigate("/docs")}
      />
    );
  }

  const project = projects.find((p) => p.id === doc.projectId);
  const totalPages = Math.max(doc.previewPages.length, 1);
  const docActivity = activity.filter(
    (a) =>
      a.module === "docs" &&
      (a.resource.toLowerCase().includes(doc.filename.toLowerCase()) ||
        a.projectId === doc.projectId),
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={doc.filename}
        description={`${doc.pageCount} page(s) · Uploaded ${formatDateShort(doc.uploadedAt)} by ${doc.ownerName}`}
        breadcrumbs={[
          { label: "Home", to: "/dashboard" },
          { label: "Documents", to: "/docs" },
          { label: doc.filename },
        ]}
        projectBadge={project ? { id: project.id, name: project.name, color: project.color } : null}
        secondaryActions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={doc.status} />
            <Button
              variant="outline"
              size="sm"
              disabled={summarizeMutation.isPending}
              onClick={() => {
                summarizeMutation.mutate();
              }}
            >
              <Sparkles className="mr-1.5 size-3.5 text-primary" />
              {summarizeMutation.isPending ? "Summarizing..." : "Summarize"}
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/docs?tab=compare">
                <GitCompare className="mr-1.5 size-3.5" />
                Compare
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={downloading}
              onClick={() => {
                void handleDownload();
              }}
            >
              <Download className="mr-1.5 size-3.5" />
              {downloading ? "Downloading..." : "Download"}
            </Button>
          </div>
        }
        primaryAction={
          <Button
            size="sm"
            onClick={() => {
              openGlobalCreate("report", {
                projectId: doc.projectId,
                sourceModule: "docs",
                suggestedTitle: `${doc.filename.replace(/\.[^.]+$/, "")} Summary Report`,
              });
            }}
          >
            <BarChart3 className="mr-1.5 size-3.5" />
            Generate report
          </Button>
        }
      />

      <ProcessingNotice
        status={doc.status}
        resourceLabel="Document"
        helpAction={
          doc.status === "failed" ? (
            <Button variant="outline" size="sm" asChild>
              <Link to="/docs?action=upload">Upload replacement</Link>
            </Button>
          ) : undefined
        }
      />

      {doc.status === "failed" && doc.errorMessage ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription className="text-xs">{doc.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="preview">Preview ({totalPages})</TabsTrigger>
          <TabsTrigger value="ask">Ask Questions</TabsTrigger>
          <TabsTrigger value="extracted">Extracted Info ({doc.entities.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        {/* 1. Summary */}
        <TabsContent value="summary" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="border-border shadow-none lg:col-span-8">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Document Summary</CardTitle>
                <CardDescription className="text-xs">
                  Key takeaways extracted from the document text
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <p className="leading-relaxed text-foreground">
                  {doc.summary ||
                    "Text extraction finished. Click 'Summarize' or ask questions using Groq AI when configured."}
                </p>

                {doc.keyPoints.length > 0 ? (
                  <div className="space-y-2 border-t border-border pt-3">
                    <div className="font-semibold text-foreground">Key Points</div>
                    <ul className="list-disc space-y-1.5 pl-4 text-muted-foreground">
                      {doc.keyPoints.map((kp, idx) => (
                        <li key={`${kp}-${String(idx)}`}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card className="border-border shadow-none lg:col-span-4">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Recommended Next Steps</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs"
                  onClick={() => {
                    setActiveTab("ask");
                  }}
                >
                  <Sparkles className="mr-2 size-3.5 text-primary" />
                  Ask questions about this file
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs"
                  onClick={() => {
                    setActiveTab("preview");
                  }}
                >
                  <FileText className="mr-2 size-3.5 text-muted-foreground" />
                  Read page-by-page preview
                </Button>
                <Button
                  size="sm"
                  className="w-full justify-start text-xs"
                  onClick={() => {
                    openGlobalCreate("report", {
                      projectId: doc.projectId,
                      sourceModule: "docs",
                      suggestedTitle: `${doc.filename.replace(/\.[^.]+$/, "")} Summary Report`,
                    });
                  }}
                >
                  <BarChart3 className="mr-2 size-3.5" />
                  Save & generate report
                </Button>
              </CardContent>
            </Card>
          </div>

          <ResourceDetailsPanel
            title="Technical file details"
            description={`${doc.format.toUpperCase()} · ${formatBytes(doc.sizeBytes)} · OCR: ${doc.ocrApplied ? "Applied" : "Not needed"}`}
          >
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <div className="text-muted-foreground">Format</div>
                <div className="mt-0.5 font-medium uppercase">{doc.format}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Size</div>
                <div className="mt-0.5 font-medium">{formatBytes(doc.sizeBytes)}</div>
              </div>
              <div>
                <div className="text-muted-foreground">OCR Applied</div>
                <div className="mt-0.5 font-medium">{doc.ocrApplied ? "Yes" : "No"}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Uploaded By</div>
                <div className="mt-0.5 font-medium">{doc.ownerName}</div>
              </div>
            </div>
          </ResourceDetailsPanel>
        </TabsContent>

        {/* 2. Preview */}
        <TabsContent value="preview" className="space-y-3">
          <FilePreviewViewer
            organizationId={activeOrganizationId}
            document={doc}
            canWrite={canWrite}
            currentPage={currentPage}
            onPageNumberChange={setCurrentPage}
            zoomPct={zoomPct}
            onZoomChange={setZoomPct}
            onLinkedDatasetDetected={setLinkedDatasetId}
          />
        </TabsContent>

        {/* 3. Ask Questions */}
        <TabsContent value="ask" className="space-y-4">
          <Card className="border-border shadow-none">
            <CardHeader className="border-b border-border pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <Sparkles className="size-4 text-primary" />
                    Ask Questions About This{" "}
                    {["csv", "tsv", "xls", "xlsx", "xlsm", "json", "jsonl", "xml"].includes(doc.format)
                      ? "Dataset"
                      : "Document"}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {["csv", "tsv", "xls", "xlsx", "xlsm", "json", "jsonl", "xml"].includes(doc.format)
                      ? "Runs deterministic calculations across all processed rows of your dataset before generating answers."
                      : "Answers include clickable page citations when available."}
                  </CardDescription>
                </div>
                {["csv", "tsv", "xls", "xlsx", "xlsm", "json", "jsonl", "xml"].includes(doc.format) ? (
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-[10px]">
                      <FileSpreadsheet className="mr-1 size-3 text-primary" />
                      Full Dataset Mode
                    </Badge>
                    {linkedDatasetId ? (
                      <Button size="sm" variant="outline" asChild className="h-7 text-xs">
                        <Link to={`/data/${linkedDatasetId}`}>Open Data Workspace</Link>
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1.5">
                {(["csv", "tsv", "xls", "xlsx", "xlsm", "json", "jsonl", "xml"].includes(doc.format)
                  ? [
                      {
                        label: "Total rows, revenue & missing summary",
                        prompt: "Give me an overview of total rows, numeric totals, and missing values in this dataset.",
                      },
                      {
                        label: "Compare totals by category",
                        prompt: "Compare total sales or primary numeric values by category.",
                      },
                      {
                        label: "Identify top performers & regions",
                        prompt: "Which regions or segments perform best overall?",
                      },
                    ]
                  : [
                      { label: "Summarize this document", prompt: "Summarize this document concisely." },
                      { label: "Extract key points", prompt: "Extract the key bullet points." },
                      { label: "Find obligations & deadlines", prompt: "List important dates, obligations, and entities." },
                    ]
                ).map((act) => (
                  <Button
                    key={act.label}
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={askMutation.isPending}
                    onClick={() => {
                      askMutation.mutate(act.prompt);
                    }}
                  >
                    {act.label}
                  </Button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
              {chatError ? (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription className="text-xs">{chatError}</AlertDescription>
                </Alert>
              ) : null}

              <div className="max-h-[380px] space-y-3 overflow-y-auto">
                {chatHistory.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Choose a suggested prompt above or type your own question below.
                  </p>
                ) : (
                  chatHistory.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-md p-3 text-xs ${
                        msg.role === "user"
                          ? "ml-10 bg-primary text-primary-foreground"
                          : "mr-10 border border-border bg-muted/20 text-foreground"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                      {msg.citations && msg.citations.length > 0 ? (
                        <div className="mt-2 space-y-1 border-t border-border pt-2">
                          {msg.citations.map((cit, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                setCurrentPage(cit.page);
                                setActiveTab("preview");
                              }}
                              className="block w-full rounded bg-background px-2.5 py-1.5 text-left text-[11px] text-muted-foreground hover:text-foreground"
                            >
                              <span className="font-medium text-primary">Page {cit.page}:</span>{" "}
                              {cit.excerpt}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!question.trim() || askMutation.isPending) return;
                  const q = question.trim();
                  setQuestion("");
                  askMutation.mutate(q);
                }}
                className="flex gap-2 border-t border-border pt-3"
              >
                <Input
                  value={question}
                  onChange={(e) => {
                    setQuestion(e.target.value);
                  }}
                  placeholder="Ask a question about this document..."
                  className="h-9 text-xs"
                />
                <Button type="submit" size="sm" disabled={!question.trim() || askMutation.isPending}>
                  <Send className="mr-1.5 size-3.5" />
                  Ask
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Extracted Info */}
        <TabsContent value="extracted" className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border shadow-none">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
              <div>
                <CardTitle className="text-sm">Extracted Information</CardTitle>
                <CardDescription className="text-xs">
                  Structured entities detected in the document
                </CardDescription>
              </div>
              {canWrite ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={extractMutation.isPending}
                  onClick={() => {
                    extractMutation.mutate();
                  }}
                >
                  <Sparkles className="mr-1.5 size-3.5 text-primary" />
                  {extractMutation.isPending ? "Extracting..." : "Extract with AI"}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {doc.entities.length === 0 ? (
                <p className="text-muted-foreground">No structured entities detected yet.</p>
              ) : (
                doc.entities.map((ent, idx) => (
                  <div
                    key={`${ent.label}-${String(idx)}`}
                    className="flex items-center justify-between rounded border border-border bg-muted/20 px-3 py-2"
                  >
                    <span className="text-muted-foreground">{ent.label}</span>
                    <span className="font-medium text-foreground">{ent.value}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Document Outline</CardTitle>
              <CardDescription className="text-xs">
                Click any section to jump directly to its page
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              {doc.outline.length === 0 ? (
                <p className="text-muted-foreground">No outline sections extracted.</p>
              ) : (
                doc.outline.map((item, idx) => (
                  <button
                    key={`${item.title}-${String(idx)}`}
                    type="button"
                    onClick={() => {
                      setCurrentPage(item.page);
                      setActiveTab("preview");
                    }}
                    className="flex w-full items-center justify-between rounded border border-border px-3 py-2 text-left transition-colors hover:bg-muted/40"
                  >
                    <span className="truncate font-medium text-foreground">{item.title}</span>
                    <Badge variant="secondary" className="text-[10px]">
                      p.{item.page}
                    </Badge>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. Activity */}
        <TabsContent value="activity">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Document Activity</CardTitle>
              <CardDescription className="text-xs">
                Recent events related to this document and its project
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ActivityTimeline items={docActivity} maxItems={12} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
