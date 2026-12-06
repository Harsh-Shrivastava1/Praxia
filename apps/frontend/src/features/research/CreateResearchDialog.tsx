import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderKanban } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { Project } from "@/types/entities";

const researchSchema = z.object({
  title: z.string().min(3, "Enter a research topic title").max(140),
  question: z.string().min(6, "Enter the question you want to answer").max(400),
  description: z.string().max(500),
  objective: z.string().max(300),
  scope: z.string().max(200),
  projectId: z.string(),
});

type ResearchFormValues = z.infer<typeof researchSchema>;

interface CreateResearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  projects: Project[];
  defaultProjectId?: string;
}

export function CreateResearchDialog({
  open,
  onOpenChange,
  organizationId,
  projects,
  defaultProjectId,
}: CreateResearchDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [changeProject, setChangeProject] = useState(false);

  const form = useForm<ResearchFormValues>({
    resolver: zodResolver(researchSchema),
    defaultValues: {
      title: "",
      question: "",
      description: "",
      objective: "",
      scope: "",
      projectId: defaultProjectId || "none",
    },
  });

  useEffect(() => {
    if (!open) return;
    form.setValue("projectId", defaultProjectId || "none");
    setChangeProject(false);
  }, [open, defaultProjectId, form]);

  const createMutation = useMutation({
    mutationFn: (values: ResearchFormValues) =>
      praxiaService.research.create(organizationId, {
        title: values.title.trim(),
        question: values.question.trim(),
        description: values.description.trim() || values.question.trim(),
        objective: values.objective.trim() || `Answer: ${values.question.trim().slice(0, 120)}`,
        scope: values.scope.trim() || "Workspace sources & references",
        projectId: values.projectId === "none" ? null : values.projectId,
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.research.all(organizationId),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.projects.all(organizationId),
      });
      toast.success(`Started research "${created.title}".`);
      form.reset();
      onOpenChange(false);
      void navigate(`/research/${created.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create research.");
    },
  });

  const selectedProject = projects.find((p) => p.id === form.watch("projectId"));
  const showLockedChip = Boolean(defaultProjectId) && Boolean(selectedProject) && !changeProject;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Start Research Investigation</DialogTitle>
          <DialogDescription>
            Enter your topic and main question. You can organize subquestions, sources, and findings next.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={(e) => {
              void form.handleSubmit((vals) => {
                createMutation.mutate(vals);
              })(e);
            }}
            className="space-y-4"
          >
            {showLockedChip && selectedProject ? (
              <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
                <span className="flex items-center gap-2">
                  <FolderKanban className="size-3.5 text-primary" />
                  <span>
                    Linked to project <strong>{selectedProject.name}</strong>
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
            ) : null}

            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Research topic</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., Enterprise Pricing Benchmarks 2026" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="question"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Main research question</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={2}
                      placeholder="What specific question do you want evidence and answers for?"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {!showLockedChip ? (
              <FormField
                control={form.control}
                name="projectId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Project (optional)</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Standalone research" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">Standalone (No project)</SelectItem>
                        {projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
            ) : null}

            <ResourceDetailsPanel
              title="Objective, scope & notes (optional)"
              description="Refine boundaries now or fill them later inside the research plan"
            >
              <div className="space-y-3">
                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs">Context notes</FormLabel>
                      <FormControl>
                        <Input placeholder="Brief background..." {...field} />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="objective"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Expected outcome</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g., Decision brief" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="scope"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Scope</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g., North America" {...field} />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            </ResourceDetailsPanel>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Start research"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
