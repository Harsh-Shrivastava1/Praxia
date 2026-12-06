import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Download, FolderKanban } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { Stepper } from "@/components/shared/Stepper";
import { ReportSectionContent } from "@/features/insights/ReportSectionContent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Project, Report, ReportSection } from "@/types/entities";
import { formatDateShort } from "@/utils/formatters";

const REPORT_STEPS = [
  { id: "setup", label: "Report details" },
  { id: "sources", label: "Sources & sections" },
  { id: "preview", label: "Preview & export" },
];

interface GuidedReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  projects: Project[];
  defaultProjectId?: string;
  defaultSourceModule?: Report["sourceModule"];
  defaultTitle?: string;
  defaultResourceRef?: { module: string; resourceId: string };
  onGenerated?: (report: Report) => void;
}

export function GuidedReportDialog({
  open,
  onOpenChange,
  organizationId,
  projects,
  defaultProjectId,
  defaultSourceModule,
  defaultTitle,
  defaultResourceRef,
  onGenerated,
}: GuidedReportDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [title, setTitle] = useState(defaultTitle ?? "");
  const [reportType, setReportType] = useState<Report["reportType"]>("executive");
  const [sourceModule, setSourceModule] = useState<Report["sourceModule"]>(
    defaultSourceModule ?? "projects",
  );
  const [projectId, setProjectId] = useState<string>(defaultProjectId || "none");
  const [changeProject, setChangeProject] = useState(false);
  const [selectedSections, setSelectedSections] = useState<ReportSection["kind"][]>([
    "executive_summary",
    "metrics",
    "charts",
    "findings",
    "recommendations",
  ]);
  const [useAiNarrative, setUseAiNarrative] = useState(true);
  const [generatedReport, setGeneratedReport] = useState<Report | null>(null);
  const [exportingFmt, setExportingFmt] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setGeneratedReport(null);
    setTitle(defaultTitle ?? "");
    setSourceModule(defaultSourceModule ?? (defaultProjectId ? "projects" : "data"));
    setProjectId(defaultProjectId || "none");
    setChangeProject(false);
    setUseAiNarrative(true);
  }, [open, defaultProjectId, defaultSourceModule, defaultTitle]);

  const createMutation = useMutation({
    mutationFn: () =>
      praxiaService.insights.createReport(organizationId, {
        title: title.trim(),
        reportType,
        sourceModule,
        projectId: projectId === "none" ? null : projectId,
        selectedSections,
        sourceReferences: [
          ...(projectId !== "none"
            ? [{ module: "projects", resourceId: projectId }]
            : []),
          ...(defaultResourceRef ? [defaultResourceRef] : []),
        ],
        useAiNarrative,
        sections: [],
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.insights.reports(organizationId),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.all(organizationId),
      });
      setGeneratedReport(created);
      setStep(2);
      onGenerated?.(created);
      toast.success(`Report "${created.title}" generated.`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to generate report.");
    },
  });

  const selectedProject = projects.find((p) => p.id === projectId);
  const showLockedChip = Boolean(defaultProjectId) && Boolean(selectedProject) && !changeProject;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Generate Report</DialogTitle>
          <DialogDescription>
            Compile documents, dataset calculations, research, or project activity into a shareable report.
          </DialogDescription>
        </DialogHeader>

        <Stepper
          steps={REPORT_STEPS}
          activeIndex={step}
          onSelectStep={(idx) => {
            if (idx < 2 || generatedReport) setStep(idx);
          }}
        />

        {step === 0 ? (
          <div className="space-y-4 py-1 text-xs">
            {showLockedChip && selectedProject ? (
              <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2">
                <span className="flex items-center gap-2">
                  <FolderKanban className="size-3.5 text-primary" />
                  <span>
                    Scoped to project <strong>{selectedProject.name}</strong>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setChangeProject(true);
                  }}
                  className="font-medium text-primary hover:underline"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="font-medium">Project (optional)</label>
                <Select value={projectId} onValueChange={setProjectId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="All workspace data" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Whole workspace</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-medium">Report title *</label>
              <Input
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                }}
                placeholder="e.g., Q4 Revenue & Contract Briefing"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-medium">Report format / style</label>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    { id: "executive", label: "Executive summary", desc: "Concise briefing for leadership" },
                    { id: "analytical", label: "Data analysis report", desc: "Focus on metrics & data findings" },
                    { id: "research", label: "Research synthesis", desc: "Sources, evidence, and citations" },
                    { id: "operational", label: "Operations review", desc: "Workflows, activity, and status" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setReportType(opt.id);
                    }}
                    className={`rounded-md border p-2.5 text-left transition-colors ${
                      reportType === opt.id
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/40"
                    }`}
                  >
                    <div className="font-semibold text-foreground">{opt.label}</div>
                    <div className="text-[11px] text-muted-foreground">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-4 py-1 text-xs">
            <div className="space-y-1.5">
              <label className="font-medium">Primary data source</label>
              <Select
                value={sourceModule}
                onValueChange={(v) => {
                  setSourceModule(v as Report["sourceModule"]);
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="projects">All project resources</SelectItem>
                  <SelectItem value="docs">Documents</SelectItem>
                  <SelectItem value="data">Datasets & statistics</SelectItem>
                  <SelectItem value="research">Research investigations</SelectItem>
                  <SelectItem value="agents">AI agent executions</SelectItem>
                  <SelectItem value="workflows">Workflow runs</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <ResourceDetailsPanel
              title="Customize included report sections"
              description={`${selectedSections.length} sections included by default`}
            >
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["executive_summary", "Executive summary"],
                    ["metrics", "Key metrics"],
                    ["charts", "Charts & visuals"],
                    ["findings", "Findings"],
                    ["recommendations", "Recommendations"],
                    ["appendix", "Appendix"],
                  ] as const
                ).map(([kind, label]) => (
                  <label key={kind} className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={selectedSections.includes(kind)}
                      onCheckedChange={(checked) => {
                        setSelectedSections((prev) =>
                          checked ? [...prev, kind] : prev.filter((k) => k !== kind),
                        );
                      }}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <label className="mt-3 flex cursor-pointer items-center gap-2 border-t border-border pt-2.5 text-xs">
                <Checkbox
                  checked={useAiNarrative}
                  onCheckedChange={(checked) => {
                    setUseAiNarrative(Boolean(checked));
                  }}
                />
                <span>Synthesize executive summary with Groq AI</span>
              </label>
            </ResourceDetailsPanel>
          </div>
        ) : null}

        {step === 2 && generatedReport ? (
          <div className="space-y-4 py-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
              <span className="flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="size-4 text-emerald-700" />
                Report generated on {formatDateShort(generatedReport.createdAt)}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { label: "PDF", fmt: "pdf" },
                    { label: "DOCX", fmt: "docx" },
                    { label: "Excel", fmt: "xlsx" },
                    { label: "CSV", fmt: "csv" },
                    { label: "ZIP", fmt: "zip" },
                  ] as const
                ).map(({ label, fmt }) => (
                  <Button
                    key={label}
                    variant="outline"
                    size="sm"
                    className="h-7 bg-white text-xs"
                    disabled={exportingFmt !== null}
                    onClick={() => {
                      setExportingFmt(fmt);
                      void praxiaService.insights
                        .exportReport(organizationId, generatedReport.id, generatedReport.title, fmt)
                        .then(() => {
                          toast.success(`Downloaded ${label} report.`);
                        })
                        .catch((err: unknown) => {
                          toast.error(err instanceof Error ? err.message : `Failed to export ${label}.`);
                        })
                        .finally(() => {
                          setExportingFmt(null);
                        });
                    }}
                  >
                    <Download className="mr-1 size-3" />
                    {exportingFmt === fmt ? "..." : label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-border bg-muted/15 p-4">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <h3 className="text-base font-semibold text-foreground">{generatedReport.title}</h3>
                <Badge variant="outline" className="text-[10px] capitalize">
                  {generatedReport.reportType}
                </Badge>
              </div>
              {generatedReport.sections.map((sec) => (
                <div key={sec.id} className="space-y-1.5">
                  <div className="text-xs font-semibold text-foreground">{sec.title}</div>
                  <ReportSectionContent section={sec} />
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <DialogFooter className="flex items-center justify-between gap-2 sm:justify-between">
          {step < 2 ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (step === 0) onOpenChange(false);
                  else setStep(0);
                }}
              >
                {step === 0 ? "Cancel" : "Back"}
              </Button>
              {step === 0 ? (
                <Button
                  type="button"
                  disabled={!title.trim()}
                  onClick={() => {
                    setStep(1);
                  }}
                >
                  Next
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={!title.trim() || createMutation.isPending}
                  onClick={() => {
                    createMutation.mutate();
                  }}
                >
                  {createMutation.isPending ? "Generating..." : "Generate report"}
                </Button>
              )}
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                }}
              >
                Close
              </Button>
              <Button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  void navigate("/insights");
                }}
              >
                Open Reports & Dashboards
                <ArrowRight className="ml-1.5 size-3.5" />
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
