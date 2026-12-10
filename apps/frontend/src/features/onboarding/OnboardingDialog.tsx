import {
  ArrowRight,
  BarChart3,
  FolderKanban,
  Sparkles,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { useAppStore } from "@/stores/useAppStore";
import type { Project } from "@/types/entities";

interface OnboardingStepItem {
  number: number;
  title: string;
  description: string;
  icon: LucideIcon;
}

const ONBOARDING_STEPS: OnboardingStepItem[] = [
  {
    number: 1,
    title: "Create a project",
    description: "Organize your files, data and research in one place.",
    icon: FolderKanban,
  },
  {
    number: 2,
    title: "Add your files",
    description: "Upload documents or datasets to get started.",
    icon: Upload,
  },
  {
    number: 3,
    title: "Analyze and create",
    description: "Ask questions, discover insights and generate reports.",
    icon: BarChart3,
  },
];

interface OnboardingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects?: Project[];
}

export function OnboardingDialog({ open, onOpenChange }: OnboardingDialogProps) {
  const navigate = useNavigate();
  const { activeOrganizationId } = useWorkspaceContext();
  const openGlobalCreate = useAppStore((s) => s.openGlobalCreate);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      completeOnboarding();
    }
    onOpenChange(nextOpen);
  };

  const handleSkip = () => {
    completeOnboarding();
    onOpenChange(false);
  };

  const handleCreateFirstProject = () => {
    completeOnboarding();
    if (activeOrganizationId) {
      openGlobalCreate("project");
      return;
    }
    void navigate("/dashboard");
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-5 border-border bg-card p-6 shadow-md sm:max-w-[460px]">
        <DialogHeader className="space-y-1 text-left">
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
            <Sparkles className="size-4 shrink-0 text-primary" />
            Get started with Praxia
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Three simple steps to get your first result.
          </DialogDescription>
        </DialogHeader>

        <ol className="space-y-2.5">
          {ONBOARDING_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <li
                key={item.number}
                className="flex items-start gap-3 rounded-lg border border-border bg-background px-3.5 py-3"
              >
                <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                      {item.number}
                    </span>
                    <span>{item.title}</span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>

        <DialogFooter className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-foreground"
            onClick={handleSkip}
          >
            Skip for now
          </Button>
          <Button type="button" size="sm" onClick={handleCreateFirstProject}>
            Create your first project
            <ArrowRight className="ml-1.5 size-3.5" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
