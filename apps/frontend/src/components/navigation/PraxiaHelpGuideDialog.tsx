import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  CheckCircle2,
  CheckSquare,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  FolderOpen,
  Lightbulb,
  MessageSquare,
  Play,
  Rocket,
  Settings,
  Sparkles,
  Users,
  Workflow,
  X,
} from "lucide-react";
import type { ComponentType } from "react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  BEGINNER_CHAPTERS,
  type ChapterIconName,
  type PracticalTaskGuide,
  TRY_IT_YOURSELF_STEPS,
} from "@/components/navigation/helpGuideSections";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

interface PraxiaHelpGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenOnboarding?: () => void;
}

const ICONS: Record<ChapterIconName, ComponentType<{ className?: string }>> = {
  sparkles: Sparkles,
  folder: FolderKanban,
  files: FolderOpen,
  compass: Compass,
  settings: Settings,
  doc: FileText,
  sheet: FileSpreadsheet,
  bot: Bot,
  workflow: Workflow,
  report: BarChart3,
  chat: MessageSquare,
  check: CheckSquare,
  activity: Activity,
  bell: Bell,
  users: Users,
};

function SimpleJourneyVisual({
  onSelectChapter,
}: {
  onSelectChapter: (chapterIndex: number) => void;
}) {
  const steps = [
    { label: "Create a Project", sub: "Make a folder", icon: FolderKanban, targetIdx: 1 },
    { label: "Add Your Files", sub: "Docs or spreadsheets", icon: FileText, targetIdx: 2 },
    { label: "Work on Them", sub: "Explore & ask AI", icon: Compass, targetIdx: 3 },
    { label: "Get Your Results", sub: "Download reports", icon: BarChart3, targetIdx: 3 },
  ];

  return (
    <div className="rounded-xl border border-border bg-muted/25 p-4">
      <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        How Praxia Works in 4 Simple Steps
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {steps.map((step, idx) => {
          const Icon = step.icon;
          return (
            <div key={step.label} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectChapter(step.targetIdx);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/50 hover:bg-primary/5"
              >
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-foreground">
                    {step.label}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">{step.sub}</div>
                </div>
              </button>
              {idx < steps.length - 1 ? (
                <ArrowRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MiniVisualReference({
  hint,
  onNavigate,
  actionLink,
}: {
  hint: NonNullable<PracticalTaskGuide["uiLookHint"]>;
  onNavigate: (to: string) => void;
  actionLink?: { label: string; to: string };
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 px-3.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">Look for this:</span>
        {hint.sidebarItem ? (
          <>
            <span className="inline-flex items-center rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground">
              Left sidebar → {hint.sidebarItem}
            </span>
            <ArrowRight className="size-3 text-muted-foreground" />
          </>
        ) : null}
        <span className="inline-flex items-center rounded-md bg-primary px-2.5 py-0.5 text-[11px] font-medium text-primary-foreground">
          {hint.buttonLabel}
        </span>
        {hint.extraLabel ? (
          <>
            <ArrowRight className="size-3 text-muted-foreground" />
            <span className="inline-flex items-center rounded border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground">
              {hint.extraLabel}
            </span>
          </>
        ) : null}
      </div>

      {actionLink ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 text-[11px]"
          onClick={() => {
            onNavigate(actionLink.to);
          }}
        >
          {actionLink.label}
          <ExternalLink className="ml-1 size-3" />
        </Button>
      ) : null}
    </div>
  );
}

function PracticalTaskView({
  task,
  onNavigate,
}: {
  task: PracticalTaskGuide;
  onNavigate: (to: string) => void;
}) {
  return (
    <div className="space-y-4">
      {task.uiLookHint ? (
        <MiniVisualReference
          hint={task.uiLookHint}
          onNavigate={onNavigate}
          actionLink={task.actionLink}
        />
      ) : null}

      {/* Top 2 Quick Questions: Goal & Location */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs font-semibold text-primary">What do you want to do?</div>
          <p className="mt-1 text-sm leading-relaxed text-foreground">{task.whatYouWantToDo}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs font-semibold text-primary">Where should you go?</div>
          <p className="mt-1 text-sm leading-relaxed text-foreground">{task.whereToGo}</p>
        </div>
      </div>

      {/* What should you do? */}
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="mb-3 text-sm font-semibold text-foreground">What should you do?</div>
        <ol className="space-y-2">
          {task.steps.map((stepText, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed">
              <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {idx + 1}
              </span>
              <span className="text-foreground">{stepText}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Example (practical or prompt list) */}
      {task.exampleText ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm leading-relaxed text-emerald-950">
          <span className="font-semibold">Simple example: </span>
          {task.exampleText}
        </div>
      ) : null}

      {task.examplePrompts && task.examplePrompts.length > 0 ? (
        <div className="rounded-lg border border-border bg-muted/20 p-3.5">
          <div className="mb-2 text-xs font-semibold text-foreground">
            Try asking questions like these:
          </div>
          <div className="flex flex-wrap gap-2">
            {task.examplePrompts.map((prompt) => (
              <span
                key={prompt}
                className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground"
              >
                &ldquo;{prompt}&rdquo;
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* What happens next & What's next */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-muted/15 p-3.5">
          <div className="text-xs font-semibold text-foreground">What happens next?</div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {task.whatHappensNext}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/15 p-3.5">
          <div className="text-xs font-semibold text-foreground">What&apos;s next?</div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {task.whatsNext}
          </p>
        </div>
      </div>
    </div>
  );
}

export function PraxiaHelpGuideDialog({
  open,
  onOpenChange,
  onOpenOnboarding,
}: PraxiaHelpGuideDialogProps) {
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [chapterIndex, setChapterIndex] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string>("");
  const [viewMode, setViewMode] = useState<"chapters" | "try-it">("chapters");
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});

  const chapter = BEGINNER_CHAPTERS[chapterIndex] ?? BEGINNER_CHAPTERS[0];
  const chapterTasks = chapter?.tasks;

  useEffect(() => {
    const firstTask = chapterTasks?.[0]?.id ?? "";
    setSelectedTaskId(firstTask);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    });
  }, [chapterIndex, chapterTasks]);

  useEffect(() => {
    if (viewMode === "try-it") {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }, [viewMode]);

  if (!chapter) return null;
  const ChapterIcon = ICONS[chapter.icon];

  const navigateAndClose = (to: string) => {
    onOpenChange(false);
    void navigate(to);
  };

  const selectChapter = (idx: number) => {
    setViewMode("chapters");
    setChapterIndex(Math.max(0, Math.min(BEGINNER_CHAPTERS.length - 1, idx)));
  };

  const progressPct =
    viewMode === "try-it"
      ? 100
      : Math.round(((chapterIndex + 1) / BEGINNER_CHAPTERS.length) * 100);

  const activeTask =
    chapterTasks?.find((t) => t.id === selectedTaskId) ?? chapterTasks?.[0];

  const handleStartLearning = () => {
    setViewMode("chapters");
    if (chapterIndex === 0) {
      setChapterIndex(1);
    } else {
      setChapterIndex(0);
    }
  };

  const handleSkipOrClose = () => {
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[90vh] max-h-[820px] w-[95vw] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden bg-background p-0 sm:max-w-5xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
              <BookOpen className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-foreground sm:text-lg">
                Learn Praxia — Beginner Guide
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Simple, step-by-step instructions to get started comfortably.
              </DialogDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={handleStartLearning}
            >
              <Play className="mr-1.5 size-3.5" />
              Start Learning
            </Button>
            <Button
              type="button"
              variant={viewMode === "try-it" ? "secondary" : "outline"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                setViewMode((prev) => (prev === "try-it" ? "chapters" : "try-it"));
              }}
            >
              <Rocket className="mr-1.5 size-3.5 text-primary" />
              Try It Yourself
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-muted-foreground"
              onClick={handleSkipOrClose}
            >
              Skip Guide
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label="Close"
              onClick={handleSkipOrClose}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* 5 Chapter Cards Navigation + Progress Bar */}
        <div className="space-y-2.5 border-b border-border bg-muted/20 px-5 py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-foreground">
              {viewMode === "try-it"
                ? "Try It Yourself · Practice Checklist"
                : `Step ${chapter.number} of ${BEGINNER_CHAPTERS.length} · ${chapter.title}`}
            </span>
            <div className="flex items-center gap-2">
              <Progress value={progressPct} className="h-1.5 w-24 sm:w-32" />
              <span className="text-[11px] font-medium text-muted-foreground">
                {progressPct}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {BEGINNER_CHAPTERS.map((ch, idx) => {
              const Icon = ICONS[ch.icon];
              const isActive = viewMode === "chapters" && idx === chapterIndex;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    selectChapter(idx);
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors",
                    isActive
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {ch.number}
                  </span>
                  <Icon className="size-3.5 shrink-0" />
                  <span className="truncate text-xs font-medium">{ch.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Single-Chapter Readable Body */}
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-6">
          {viewMode === "try-it" ? (
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="space-y-1.5 border-b border-border pb-4">
                <Badge variant="secondary" className="text-[11px]">
                  Try It Yourself
                </Badge>
                <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Let&apos;s Create Your First Project
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Follow these 7 easy steps at your own pace. You can jump into any tool anytime —
                  you do not have to follow a fixed order.
                </p>
              </div>

              <ol className="space-y-2.5">
                {TRY_IT_YOURSELF_STEPS.map((item) => {
                  const done = Boolean(checkedSteps[item.stepNumber]);
                  return (
                    <li
                      key={item.stepNumber}
                      className={cn(
                        "flex items-start justify-between gap-3 rounded-lg border p-3.5 transition-colors",
                        done
                          ? "border-emerald-200 bg-emerald-50/50"
                          : "border-border bg-card",
                      )}
                    >
                      <label className="flex flex-1 cursor-pointer items-start gap-3">
                        <Checkbox
                          checked={done}
                          onCheckedChange={(checked) => {
                            setCheckedSteps((prev) => ({
                              ...prev,
                              [item.stepNumber]: Boolean(checked),
                            }));
                          }}
                          className="mt-1"
                        />
                        <div className="space-y-0.5">
                          <div className="text-sm font-semibold text-foreground">
                            {item.stepNumber}. {item.title}
                          </div>
                          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                            {item.instruction}
                          </p>
                        </div>
                      </label>
                      {item.actionLabel && item.to ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 shrink-0 text-xs"
                          onClick={() => {
                            navigateAndClose(item.to as string);
                          }}
                        >
                          {item.actionLabel}
                          <ExternalLink className="ml-1 size-3" />
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ol>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-950">
                <span>
                  Remember: you can explore <strong>Documents</strong>, <strong>Data</strong>, or{" "}
                  <strong>Research</strong> on their own whenever you want.
                </span>
                {onOpenOnboarding ? (
                  <button
                    type="button"
                    onClick={onOpenOnboarding}
                    className="font-semibold underline"
                  >
                    Open setup checklist
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {/* Chapter Heading */}
              <div className="flex items-start gap-3.5 border-b border-border pb-4">
                <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                  <ChapterIcon className="size-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-primary">
                    Chapter {chapter.number}
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                    {chapter.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {chapter.intro}
                  </p>
                </div>
              </div>

              {/* Chapter 1 Visual & Simple Building Blocks */}
              {chapter.id === "welcome" ? (
                <SimpleJourneyVisual onSelectChapter={selectChapter} />
              ) : null}

              {chapter.modulesOverview ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {chapter.modulesOverview.map((mod) => {
                    const ModIcon = ICONS[mod.icon];
                    return (
                      <div
                        key={mod.name}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-card p-3.5"
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
                            <ModIcon className="size-4" />
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-sm font-semibold text-foreground">{mod.name}</div>
                            <p className="text-xs leading-relaxed text-foreground">
                              {mod.plainMeaning}
                            </p>
                            <p className="text-xs text-muted-foreground">{mod.whenToUse}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Sub-topic Switcher for Chapters with multiple practical tasks */}
              {chapter.tasks && chapter.tasks.length > 1 ? (
                <div className="flex flex-wrap gap-2">
                  {chapter.tasks.map((task) => {
                    const TIcon = ICONS[task.icon];
                    const selected = task.id === activeTask?.id;
                    return (
                      <Button
                        key={task.id}
                        type="button"
                        variant={selected ? "default" : "outline"}
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => {
                          setSelectedTaskId(task.id);
                        }}
                      >
                        <TIcon className="mr-1.5 size-3.5" />
                        {task.label}
                      </Button>
                    );
                  })}
                </div>
              ) : null}

              {activeTask ? (
                <PracticalTaskView task={activeTask} onNavigate={navigateAndClose} />
              ) : null}

              {/* Chapter 5 Management Cards */}
              {chapter.manageItems ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {chapter.manageItems.map((item) => {
                    const MIcon = ICONS[item.icon];
                    return (
                      <div
                        key={item.name}
                        className="flex flex-col justify-between gap-2.5 rounded-lg border border-border bg-card p-3.5"
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                            <MIcon className="size-4" />
                          </div>
                          <div className="space-y-0.5">
                            <div className="text-sm font-semibold text-foreground">{item.name}</div>
                            <p className="text-xs leading-relaxed text-muted-foreground">
                              {item.shortExplanation}
                            </p>
                          </div>
                        </div>
                        <div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() => {
                              navigateAndClose(item.to);
                            }}
                          >
                            Open {item.name}
                            <ExternalLink className="ml-1 size-3" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Friendly Tip + Quick Practice CTA */}
              {chapter.tip ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-950 sm:text-sm">
                  <div className="flex items-start gap-2">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-700" />
                    <span>{chapter.tip}</span>
                  </div>
                  {chapter.id === "manage" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 bg-background text-xs"
                      onClick={() => {
                        setViewMode("try-it");
                      }}
                    >
                      <CheckCircle2 className="mr-1.5 size-3.5 text-emerald-700" />
                      Try It Yourself
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Bottom Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-5 py-3">
          {viewMode === "try-it" ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setViewMode("chapters");
                  setChapterIndex(BEGINNER_CHAPTERS.length - 1);
                }}
              >
                <ArrowLeft className="mr-1.5 size-3.5" />
                Back to Chapters
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                disabled={chapterIndex === 0}
                onClick={() => {
                  selectChapter(chapterIndex - 1);
                }}
              >
                <ArrowLeft className="mr-1.5 size-3.5" />
                Previous
              </Button>

              {chapterIndex < BEGINNER_CHAPTERS.length - 1 ? (
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    selectChapter(chapterIndex + 1);
                  }}
                >
                  Next: {BEGINNER_CHAPTERS[chapterIndex + 1]?.shortLabel}
                  <ArrowRight className="ml-1.5 size-3.5" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    setViewMode("try-it");
                  }}
                >
                  Next: Try It Yourself
                  <ArrowRight className="ml-1.5 size-3.5" />
                </Button>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-muted-foreground"
              onClick={handleSkipOrClose}
            >
              Skip Guide
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={handleSkipOrClose}
            >
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
