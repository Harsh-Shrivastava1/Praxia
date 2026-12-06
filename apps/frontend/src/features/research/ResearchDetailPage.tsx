import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/PageHeader";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Stepper } from "@/components/shared/Stepper";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { Research, ResearchFinding } from "@/types/entities";

const RESEARCH_STAGES = [
  { id: "plan", label: "Planning" },
  { id: "sources", label: "Gathering evidence" },
  { id: "review", label: "Reviewing sources" },
  { id: "findings", label: "Organizing findings" },
  { id: "report", label: "Report ready" },
];

export default function ResearchDetailPage() {
  const { researchId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeOrganizationId, canWrite } = useWorkspaceContext();
  const recordRecentItem = useAppStore((s) => s.recordRecentItem);
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);

  const [activeTab, setActiveTab] = useState("plan");
  const [newSubquestion, setNewSubquestion] = useState("");
  const [newSourceTitle, setNewSourceTitle] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [newFindingTitle, setNewFindingTitle] = useState("");
  const [newFindingEvidence, setNewFindingEvidence] = useState("");
  const [newFindingStatus, setNewFindingStatus] =
    useState<ResearchFinding["status"]>("unverified");
  const [notesDraft, setNotesDraft] = useState("");
  const [useAiSummary, setUseAiSummary] = useState(true);
  const [reportPreview, setReportPreview] = useState(true);

  const hasOrg = Boolean(activeOrganizationId);

  const {
    data: research,
    isLoading,
    isError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.research.detail(activeOrganizationId, researchId),
    queryFn: () => praxiaService.research.get(activeOrganizationId, researchId),
    enabled: hasOrg && Boolean(researchId),
  });

  useEffect(() => {
    if (research) {
      setNotesDraft(research.notes);
    }
  }, [research]);

  const { data: projects = [] } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: hasOrg,
  });

  useEffect(() => {
    if (!research || !activeOrganizationId) return;
    recordRecentItem({
      id: research.id,
      organizationId: activeOrganizationId,
      projectId: research.projectId,
      type: "research",
      title: research.title,
      subtitle: `${research.sources.length} sources · ${research.findings.length} findings`,
      route: `/research/${research.id}`,
    });
  }, [research, activeOrganizationId, recordRecentItem]);

  const invalidateResearch = async () => {
    await queryClient.invalidateQueries({
      queryKey: queryKeys.research.detail(activeOrganizationId, researchId),
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.research.all(activeOrganizationId),
    });
  };

  const updateMutation = useMutation({
    mutationFn: (patch: Partial<Research>) =>
      praxiaService.research.update(activeOrganizationId, researchId, patch),
    onSuccess: invalidateResearch,
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update research.");
    },
  });

  const generateAiPlanMutation = useMutation({
    mutationFn: () => praxiaService.research.generateAiPlan(activeOrganizationId, researchId),
    onSuccess: async () => {
      await invalidateResearch();
      toast.success("Generated AI subquestions from your research question.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to generate AI research plan.");
    },
  });

  const updateSourceMutation = useMutation({
    mutationFn: (vars: {
      sourceId: string;
      verificationStatus: "verified" | "partially_verified" | "unverified" | "conflicting";
    }) =>
      praxiaService.research.updateSource(activeOrganizationId, researchId, vars.sourceId, {
        verificationStatus: vars.verificationStatus,
      }),
    onSuccess: async () => {
      await invalidateResearch();
      toast.success("Source verification status updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update source.");
    },
  });

  const deleteSourceMutation = useMutation({
    mutationFn: (sourceId: string) =>
      praxiaService.research.deleteSource(activeOrganizationId, researchId, sourceId),
    onSuccess: async () => {
      await invalidateResearch();
      toast.success("Source removed.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove source.");
    },
  });

  const updateFindingMutation = useMutation({
    mutationFn: (vars: {
      findingId: string;
      verificationStatus: "verified" | "partially_verified" | "unverified" | "conflicting";
    }) =>
      praxiaService.research.updateFinding(activeOrganizationId, researchId, vars.findingId, {
        verificationStatus: vars.verificationStatus,
      }),
    onSuccess: async () => {
      await invalidateResearch();
      toast.success("Finding status updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update finding.");
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: (content: string) =>
      praxiaService.research.addNote(activeOrganizationId, researchId, { content }),
    onSuccess: async () => {
      await invalidateResearch();
      toast.success("Research note saved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to save note.");
    },
  });

  const addPlanMutation = useMutation({
    mutationFn: async (subquestion: string) => {
      await praxiaService.research.addPlanSubquestion(activeOrganizationId, researchId, subquestion);
    },
    onSuccess: async () => {
      setNewSubquestion("");
      await invalidateResearch();
      toast.success("Added subquestion to your research plan.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to add research step.");
    },
  });

  const addSourceMutation = useMutation({
    mutationFn: async (input: { title: string; url: string }) => {
      await praxiaService.research.addSource(activeOrganizationId, researchId, {
        title: input.title,
        url: input.url,
        verificationStatus: "unverified",
      });
    },
    onSuccess: async () => {
      setNewSourceTitle("");
      setNewSourceUrl("");
      await invalidateResearch();
      toast.success("Source saved (marked for verification).");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to add source.");
    },
  });

  const addFindingMutation = useMutation({
    mutationFn: async (input: {
      title: string;
      evidence: string;
      status: ResearchFinding["status"];
    }) => {
      const mappedVerification =
        input.status === "supported"
          ? "verified"
          : input.status === "conflicting"
            ? "conflicting"
            : "unverified";
      await praxiaService.research.addFinding(activeOrganizationId, researchId, {
        title: input.title,
        evidence: input.evidence,
        sourceIds: (research?.sources ?? []).slice(0, 1).map((s) => s.id),
        verificationStatus: mappedVerification,
      });
    },
    onSuccess: async () => {
      setNewFindingTitle("");
      setNewFindingEvidence("");
      await invalidateResearch();
      toast.success("Finding saved.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to record finding.");
    },
  });

  const compileReportMutation = useMutation({
    mutationFn: () =>
      praxiaService.research.compileReport(
        activeOrganizationId,
        researchId,
        useAiSummary,
      ),
    onSuccess: async () => {
      await invalidateResearch();
      setReportPreview(true);
      setActiveTab("report");
      toast.success("Research report compiled.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to compile research report.");
    },
  });

  if (isLoading) return <LoadingState rows={6} label="Loading research investigation..." />;
  if (isError) {
    return (
      <ErrorState
        title="Unable to load research"
        message={loadError instanceof Error ? loadError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!research) {
    return (
      <ErrorState
        title="Research workspace not found"
        message="This research session could not be located."
        onRetry={() => void navigate("/research")}
      />
    );
  }

  const project = research.projectId
    ? projects.find((p) => p.id === research.projectId)
    : undefined;

  const hasSources = research.sources.length > 0;
  const hasFindings = research.findings.length > 0;
  const hasReportContent = Boolean(research.report.executiveSummary.trim());
  const isEvidenceComplete = hasSources && hasFindings;

  // Honest computed stage index based on real evidence presence
  const computedStageIndex =
    hasSources && hasFindings && (research.status === "completed" || hasReportContent)
      ? 4
      : hasFindings
        ? 3
        : hasSources
          ? 2
          : research.plan.length > 0
            ? 1
            : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title={research.title}
        description={research.question}
        breadcrumbs={[
          { label: "Home", to: "/dashboard" },
          { label: "Research", to: "/research" },
          { label: research.title },
        ]}
        projectBadge={project ? { id: project.id, name: project.name, color: project.color } : null}
        secondaryActions={
          <Select
            disabled={!canWrite || updateMutation.isPending}
            value={research.status}
            onValueChange={(val) => {
              void updateMutation
                .mutateAsync({ status: val as Research["status"] })
                .then(() => {
                  toast.success(`Stage updated to ${val}`);
                });
            }}
          >
            <SelectTrigger className="h-8 w-[135px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="planning">Planning</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
            </SelectContent>
          </Select>
        }
        primaryAction={
          <Button
            size="sm"
            onClick={() => {
              openGlobalCreate("report", {
                projectId: research.projectId ?? undefined,
                sourceModule: "research",
                suggestedTitle: `${research.title} Research Report`,
              });
            }}
          >
            <BarChart3 className="mr-1.5 size-3.5" />
            Save to Outputs
          </Button>
        }
      />

      {/* 5-Stage Research Progress Stepper */}
      <Stepper
        steps={RESEARCH_STAGES}
        activeIndex={computedStageIndex}
        onSelectStep={(idx) => {
          if (idx === 0) setActiveTab("plan");
          else if (idx === 1 || idx === 2) setActiveTab("sources");
          else if (idx === 3) setActiveTab("findings");
          else setActiveTab("report");
        }}
      />

      {!isEvidenceComplete ? (
        <Alert>
          <AlertCircle className="size-4" />
          <AlertDescription className="text-xs">
            Research evidence incomplete:{" "}
            {!hasSources && !hasFindings
              ? "Add at least one source and record findings so conclusions stay evidence-backed."
              : !hasSources
                ? "Add supporting or conflicting sources to verify claims."
                : "Record key findings in the Findings tab before finalizing your report."}
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="plan">1. Research Plan ({research.plan.length})</TabsTrigger>
          <TabsTrigger value="sources">2. Sources ({research.sources.length})</TabsTrigger>
          <TabsTrigger value="findings">3. Findings ({research.findings.length})</TabsTrigger>
          <TabsTrigger value="notes">Notes & Q&A</TabsTrigger>
          <TabsTrigger value="report">4. Report</TabsTrigger>
        </TabsList>

        {/* 1. Plan & Context */}
        <TabsContent value="plan" className="space-y-4">
          <Card className="border-border shadow-none">
            <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Subquestions to Answer</CardTitle>
                <CardDescription className="text-xs">
                  Break your main question into smaller steps to track progress clearly
                </CardDescription>
              </div>
              {canWrite ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={generateAiPlanMutation.isPending}
                  onClick={() => {
                    generateAiPlanMutation.mutate();
                  }}
                >
                  <Sparkles className="mr-1.5 size-3.5 text-primary" />
                  {generateAiPlanMutation.isPending ? "Planning..." : "Generate with AI"}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {research.plan.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No subquestions added yet. Add your first subquestion below.
                </p>
              ) : (
                research.plan.map((step) => (
                  <div
                    key={step.id}
                    className="flex flex-col justify-between gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-foreground">{step.subquestion}</div>
                      <div className="flex flex-wrap gap-1">
                        {step.searchTopics.map((topic) => (
                          <Badge key={topic} variant="secondary" className="text-[10px] font-normal">
                            {topic}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <Select
                      disabled={!canWrite}
                      value={step.status}
                      onValueChange={(nextStatus) => {
                        const updated = research.plan.map((p) =>
                          p.id === step.id
                            ? { ...p, status: nextStatus as typeof step.status }
                            : p,
                        );
                        updateMutation.mutate({ plan: updated });
                      }}
                    >
                      <SelectTrigger className="h-8 w-[140px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="in_progress">In Progress</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ))
              )}

              {canWrite ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newSubquestion.trim() || addPlanMutation.isPending) return;
                    addPlanMutation.mutate(newSubquestion.trim());
                  }}
                  className="flex gap-2 pt-2"
                >
                  <Input
                    value={newSubquestion}
                    onChange={(e) => {
                      setNewSubquestion(e.target.value);
                    }}
                    placeholder="Add a subquestion to investigate..."
                    className="h-9 text-xs"
                  />
                  <Button type="submit" size="sm" disabled={addPlanMutation.isPending}>
                    <Plus className="mr-1 size-3.5" />
                    Add step
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>

          <ResourceDetailsPanel
            title="Objective, scope & investigation context"
            description={research.scope || "Scope details"}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="font-medium text-foreground">Objective</div>
                <p className="mt-0.5 text-muted-foreground">{research.objective}</p>
              </div>
              <div>
                <div className="font-medium text-foreground">Scope</div>
                <p className="mt-0.5 text-muted-foreground">{research.scope}</p>
              </div>
            </div>
          </ResourceDetailsPanel>
        </TabsContent>

        {/* 2. Sources */}
        <TabsContent value="sources" className="space-y-4">
          {canWrite ? (
            <Card className="border-border shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Add Reference Source</CardTitle>
                <CardDescription className="text-xs">
                  New sources are marked as unverified until reviewed against evidence
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newSourceTitle.trim() || addSourceMutation.isPending) return;
                    addSourceMutation.mutate({
                      title: newSourceTitle.trim(),
                      url: newSourceUrl.trim(),
                    });
                  }}
                  className="grid gap-2 sm:grid-cols-3"
                >
                  <Input
                    value={newSourceTitle}
                    onChange={(e) => {
                      setNewSourceTitle(e.target.value);
                    }}
                    placeholder="Source title or paper name"
                    className="h-9 text-xs"
                  />
                  <Input
                    value={newSourceUrl}
                    onChange={(e) => {
                      setNewSourceUrl(e.target.value);
                    }}
                    placeholder="https://example.org/source"
                    className="h-9 text-xs"
                  />
                  <Button type="submit" size="sm" className="h-9" disabled={addSourceMutation.isPending}>
                    <Plus className="mr-1.5 size-3.5" />
                    Add source
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {research.sources.length === 0 ? (
            <EmptyState
              title="No sources saved yet"
              description="Add a URL or document reference above to back up your findings."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {research.sources.map((src) => (
                <Card key={src.id} className="border-border shadow-none">
                  <CardHeader className="space-y-1.5 pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-sm leading-snug">{src.title}</CardTitle>
                      <StatusBadge status={src.verificationStatus} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>{src.domain}</span>
                      {src.author ? <span>· {src.author}</span> : null}
                      {src.publishedAt ? <span>· {src.publishedAt}</span> : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <p className="text-muted-foreground">{src.notes}</p>
                    <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px] font-normal">
                          {src.sourceType}
                        </Badge>
                        {canWrite ? (
                          <Select
                            value={
                              src.verificationStatus === "verified" ||
                              src.verificationStatus === "partially_verified" ||
                              src.verificationStatus === "conflicting"
                                ? src.verificationStatus
                                : "unverified"
                            }
                            onValueChange={(val) => {
                              updateSourceMutation.mutate({
                                sourceId: src.id,
                                verificationStatus: val as
                                  | "verified"
                                  | "partially_verified"
                                  | "unverified"
                                  | "conflicting",
                              });
                            }}
                          >
                            <SelectTrigger className="h-6 w-[115px] text-[10px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="verified">Verified</SelectItem>
                              <SelectItem value="partially_verified">Partial</SelectItem>
                              <SelectItem value="conflicting">Conflicting</SelectItem>
                              <SelectItem value="unverified">Unverified</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex max-w-[160px] items-center gap-1 truncate text-[11px] text-muted-foreground">
                          <ExternalLink className="size-3 shrink-0" />
                          <span className="truncate">{src.url}</span>
                        </span>
                        {canWrite ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-6 text-destructive"
                            aria-label="Delete source"
                            onClick={() => {
                              deleteSourceMutation.mutate(src.id);
                            }}
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* 3. Findings */}
        <TabsContent value="findings" className="space-y-4">
          {canWrite ? (
            <Card className="border-border shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Record Finding & Evidence Status</CardTitle>
                <CardDescription className="text-xs">
                  Mark clearly whether the claim is Verified / Supported, Conflicting, or still Unverified
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (
                      !newFindingTitle.trim() ||
                      !newFindingEvidence.trim() ||
                      addFindingMutation.isPending
                    ) {
                      return;
                    }
                    addFindingMutation.mutate({
                      title: newFindingTitle.trim(),
                      evidence: newFindingEvidence.trim(),
                      status: newFindingStatus,
                    });
                  }}
                  className="space-y-2"
                >
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      value={newFindingTitle}
                      onChange={(e) => {
                        setNewFindingTitle(e.target.value);
                      }}
                      placeholder="Key finding headline"
                      className="h-9 text-xs sm:col-span-2"
                    />
                    <Select
                      value={newFindingStatus}
                      onValueChange={(v) => {
                        setNewFindingStatus(v as ResearchFinding["status"]);
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="supported">Verified / Supported</SelectItem>
                        <SelectItem value="conflicting">Conflicting</SelectItem>
                        <SelectItem value="unverified">Unverified</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={newFindingEvidence}
                      onChange={(e) => {
                        setNewFindingEvidence(e.target.value);
                      }}
                      placeholder="Supporting quote or evidence summary..."
                      className="h-9 text-xs"
                    />
                    <Button type="submit" size="sm" className="h-9" disabled={addFindingMutation.isPending}>
                      Add finding
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {research.findings.length === 0 ? (
            <EmptyState
              title="No findings recorded yet"
              description="Capture verified insights or conflicting points from your sources above."
            />
          ) : (
            <div className="space-y-3">
              {research.findings.map((finding) => (
                <Card key={finding.id} className="border-border shadow-none">
                  <CardContent className="space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {finding.status === "supported" ? (
                          <CheckCircle2 className="size-4 text-emerald-700" />
                        ) : (
                          <AlertTriangle className="size-4 text-amber-700" />
                        )}
                        <h3 className="text-sm font-semibold">{finding.title}</h3>
                      </div>
                      <StatusBadge
                        status={finding.status}
                        label={
                          finding.status === "supported"
                            ? "Verified"
                            : finding.status === "conflicting"
                              ? "Conflicting"
                              : "Unverified"
                        }
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">{finding.evidence}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>Linked sources: {finding.sourceIds.length}</span>
                      {canWrite ? (
                        <Select
                          value={
                            finding.status === "supported"
                              ? "verified"
                              : finding.status === "conflicting"
                                ? "conflicting"
                                : "unverified"
                          }
                          onValueChange={(val) => {
                            updateFindingMutation.mutate({
                              findingId: finding.id,
                              verificationStatus: val as
                                | "verified"
                                | "conflicting"
                                | "unverified",
                            });
                          }}
                        >
                          <SelectTrigger className="h-6 w-[115px] text-[10px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="verified">Verified</SelectItem>
                            <SelectItem value="conflicting">Conflicting</SelectItem>
                            <SelectItem value="unverified">Unverified</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Notes */}
        <TabsContent value="notes" className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Research Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                rows={8}
                disabled={!canWrite}
                value={notesDraft}
                onChange={(e) => {
                  setNotesDraft(e.target.value);
                }}
                placeholder="Write synthesis notes or observations..."
                className="text-xs"
              />
              {canWrite ? (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      !notesDraft.trim() ||
                      addNoteMutation.isPending ||
                      updateMutation.isPending
                    }
                    onClick={() => {
                      addNoteMutation.mutate(notesDraft.trim());
                    }}
                  >
                    {addNoteMutation.isPending ? "Saving..." : "Save note"}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="border-border shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Follow-Up Questions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Alert>
                <AlertCircle className="size-4" />
                <AlertDescription className="text-xs">
                  Live external web search is not connected. Add verified sources and findings in Tabs 2–3, then compile your report.
                </AlertDescription>
              </Alert>
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {research.followUpQuestions.map((qa, idx) => (
                  <div key={idx} className="rounded-md border border-border bg-muted/20 p-2.5 text-xs">
                    <div className="font-semibold text-foreground">{qa.question}</div>
                    <p className="mt-1 text-muted-foreground">{qa.answer}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. Report */}
        <TabsContent value="report" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                variant={reportPreview ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setReportPreview(true);
                }}
              >
                Preview Report
              </Button>
              <Button
                variant={!reportPreview ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setReportPreview(false);
                }}
              >
                Edit Sections
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canWrite ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={compileReportMutation.isPending}
                    onClick={() => {
                      setUseAiSummary((v) => !v);
                    }}
                  >
                    <Sparkles className={`mr-1.5 size-3.5 ${useAiSummary ? "text-primary" : "text-muted-foreground"}`} />
                    {useAiSummary ? "AI Synthesis: On" : "AI Synthesis: Off"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={compileReportMutation.isPending}
                    onClick={() => {
                      compileReportMutation.mutate();
                    }}
                  >
                    <RefreshCw className="mr-1.5 size-3.5" />
                    {compileReportMutation.isPending ? "Compiling..." : "Refresh from findings"}
                  </Button>
                </>
              ) : null}
              <Button
                size="sm"
                onClick={() => {
                  openGlobalCreate("report", {
                    projectId: research.projectId ?? undefined,
                    sourceModule: "research",
                    suggestedTitle: `${research.title} Research Report`,
                  });
                }}
              >
                <BarChart3 className="mr-1.5 size-3.5" />
                Save & Export Report
              </Button>
            </div>
          </div>

          {reportPreview ? (
            <Card className="border-border shadow-none">
              <CardContent className="mx-auto max-w-3xl space-y-5 p-6 sm:p-8">
                <div className="border-b border-border pb-4">
                  <Badge variant="outline" className="mb-2 text-[10px]">
                    {isEvidenceComplete ? "Evidence-Backed Briefing" : "Draft (Incomplete Evidence)"}
                  </Badge>
                  <h2 className="text-xl font-semibold">{research.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{research.question}</p>
                </div>
                {(
                  [
                    ["Executive Summary", research.report.executiveSummary],
                    ["Introduction", research.report.introduction],
                    ["Methodology", research.report.methodology],
                    ["Findings", research.report.findings],
                    ["Analysis", research.report.analysis],
                    ["Conclusion", research.report.conclusion],
                  ] as const
                ).map(([heading, body]) => (
                  <section key={heading} className="space-y-1">
                    <h3 className="text-sm font-semibold text-foreground">{heading}</h3>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                      {body || "Section not compiled yet."}
                    </p>
                  </section>
                ))}
                <section className="space-y-1 border-t border-border pt-4">
                  <h3 className="text-sm font-semibold text-foreground">References</h3>
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {research.report.references.length === 0 ? (
                      <li>No cited sources added yet.</li>
                    ) : (
                      research.report.references.map((ref) => <li key={ref}>{ref}</li>)
                    )}
                  </ul>
                </section>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-border shadow-none">
              <CardContent className="grid gap-4 p-5 md:grid-cols-2">
                {(
                  [
                    ["executiveSummary", "Executive Summary"],
                    ["introduction", "Introduction"],
                    ["methodology", "Methodology"],
                    ["findings", "Findings"],
                    ["analysis", "Analysis"],
                    ["conclusion", "Conclusion"],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1.5">
                    <label className="text-xs font-medium">{label}</label>
                    <Textarea
                      rows={4}
                      disabled={!canWrite}
                      value={research.report[key]}
                      onChange={(e) => {
                        updateMutation.mutate({
                          report: { ...research.report, [key]: e.target.value },
                        });
                      }}
                      className="text-xs"
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
