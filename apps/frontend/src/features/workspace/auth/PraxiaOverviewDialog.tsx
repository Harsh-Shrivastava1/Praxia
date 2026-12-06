import {
  BarChart3,
  Bot,
  FileBarChart2,
  FileText,
  FolderKanban,
  Microscope,
  Workflow,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const CORE_MODULES = [
  {
    name: "Docs",
    icon: FileText,
    summary:
      "Upload PDF, Word, Excel, CSV, or text files to extract clean passages, generate summaries, compare versions, and ask grounded questions with citations.",
  },
  {
    name: "Data",
    icon: BarChart3,
    summary:
      "Profile tabular datasets, inspect data quality and distributions, run deterministic Python statistics, build charts, and explore metrics in plain language.",
  },
  {
    name: "Research",
    icon: Microscope,
    summary:
      "Structure multi-stage investigations with AI-assisted subquestions, attach verified documents or sources, log evidence-backed findings, and compile briefs.",
  },
  {
    name: "Agents",
    icon: Bot,
    summary:
      "Configure specialized AI assistants scoped to authorized project files and tools, with optional human approval gates before executing actions.",
  },
  {
    name: "Flow",
    icon: Workflow,
    summary:
      "Design repeatable multi-step DAG workflows connecting triggers, document processing, AI nodes, agents, and conditional routing with full run logs.",
  },
  {
    name: "Insights",
    icon: FileBarChart2,
    summary:
      "Monitor live workspace KPIs on customizable dashboards and generate cross-module executive reports exported to PDF, DOCX, Excel, or CSV.",
  },
] as const;

const COLLABORATION_STEPS = [
  {
    step: "01",
    title: "Organize in Projects",
    detail:
      "Create a project inside your organization workspace so uploaded files, datasets, and investigations stay connected automatically.",
  },
  {
    step: "02",
    title: "Extract, Verify & Analyze",
    detail:
      "Inspect documents in Docs, run deterministic server-side statistics in Data, and verify evidence across sources in Research.",
  },
  {
    step: "03",
    title: "Automate & Publish",
    detail:
      "Bind Agents and Flow workflows to project context with approval controls, then compile repeatable reports in Insights.",
  },
] as const;

interface PraxiaOverviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PraxiaOverviewDialog({ open, onOpenChange }: PraxiaOverviewDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="space-y-2 border-b border-border pb-4 text-left">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tracking-[-0.02em] text-foreground">
              PRAXIA
            </span>
            <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
              Platform Overview
            </Badge>
          </div>
          <DialogTitle className="text-xl font-semibold tracking-tight text-foreground">
            What is Praxia &amp; How It Works
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            Praxia is an enterprise information intelligence and workflow automation platform built
            to keep files, quantitative analysis, research, AI agents, and executive reporting
            connected inside isolated project workspaces.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-1">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Core Modules
              </h3>
              <span className="text-[11px] text-muted-foreground">
                Connected in one workspace
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CORE_MODULES.map((mod) => {
                const Icon = mod.icon;
                return (
                  <div
                    key={mod.name}
                    className="rounded-md border border-border bg-card p-3.5 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <div className="flex size-7 shrink-0 items-center justify-center rounded border border-border bg-muted/60 text-primary">
                        <Icon className="size-3.5" />
                      </div>
                      <span className="text-sm font-semibold text-foreground">{mod.name}</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {mod.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center gap-2">
              <FolderKanban className="size-3.5 text-primary" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                How Modules Work Together
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {COLLABORATION_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-md border border-border bg-muted/30 p-3"
                >
                  <div className="font-mono text-[11px] font-semibold text-primary">
                    {item.step}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-foreground">{item.title}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>

        <DialogFooter className="border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
