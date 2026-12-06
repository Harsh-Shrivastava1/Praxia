import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { ResourceDetailsPanel } from "@/components/shared/ResourceDetailsPanel";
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { Member, Project } from "@/types/entities";

const PROJECT_COLORS = [
  { label: "Slate Blue", value: "#1d4ed8" },
  { label: "Teal", value: "#0f766e" },
  { label: "Indigo", value: "#4338ca" },
  { label: "Neutral Slate", value: "#475569" },
];

const projectSchema = z.object({
  name: z.string().min(2, "Project name must be at least 2 characters").max(100),
  description: z.string().max(400),
  color: z.string(),
  visibility: z.enum(["workspace", "restricted"]),
  memberIds: z.array(z.string()),
});

type ProjectFormValues = z.infer<typeof projectSchema>;

interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  members: Member[];
  navigateOnCreate?: boolean;
  onCreated?: (project: Project) => void;
}

export function CreateProjectDialog({
  open,
  onOpenChange,
  organizationId,
  members,
  navigateOnCreate = true,
  onCreated,
}: CreateProjectDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setActiveProjectId = useAppStore((s) => s.setActiveProjectId);
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<ProjectFormValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      name: "",
      description: "",
      color: "#1d4ed8",
      visibility: "workspace",
      memberIds: members.slice(0, 2).map((m) => m.userId),
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: ProjectFormValues) =>
      praxiaService.projects.create(organizationId, {
        ...values,
        description:
          values.description.trim() ||
          `Unified workspace for ${values.name.trim()} documents, data, research, and reports.`,
      }),
    onSuccess: async (created) => {
      setServerError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects.all(organizationId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.activity.all(organizationId) });
      setActiveProjectId(created.id);
      toast.success(`Project "${created.name}" created.`);
      form.reset();
      onOpenChange(false);
      onCreated?.(created);
      if (navigateOnCreate) {
        void navigate(`/projects/${created.id}`);
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : "Failed to create project.";
      setServerError(msg);
      toast.error(msg);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Create Project</DialogTitle>
          <DialogDescription>
            A project keeps your related documents, spreadsheets, research, automations, and reports organized in one place.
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
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Project name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., Q4 Revenue Optimization" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Goal or summary (optional)</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={2}
                      placeholder="What are you working to accomplish in this project?"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <ResourceDetailsPanel
              title="Team access, visibility & appearance"
              description="Optional controls — defaults to accessible by workspace members"
            >
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="color"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Project color</FormLabel>
                        <div className="flex items-center gap-2 pt-1">
                          {PROJECT_COLORS.map((c) => (
                            <button
                              key={c.value}
                              type="button"
                              aria-label={c.label}
                              onClick={() => {
                                field.onChange(c.value);
                              }}
                              className={`size-6 rounded-full border-2 transition-transform ${
                                field.value === c.value
                                  ? "scale-110 border-foreground"
                                  : "border-transparent"
                              }`}
                              style={{ backgroundColor: c.value }}
                            />
                          ))}
                        </div>
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="visibility"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Visibility</FormLabel>
                        <FormControl>
                          <RadioGroup
                            value={field.value}
                            onValueChange={field.onChange}
                            className="flex gap-4 pt-1"
                          >
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="workspace" id="vis-workspace" />
                              <label htmlFor="vis-workspace" className="text-xs font-medium">
                                Workspace
                              </label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem value="restricted" id="vis-restricted" />
                              <label htmlFor="vis-restricted" className="text-xs font-medium">
                                Restricted
                              </label>
                            </div>
                          </RadioGroup>
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                {members.length > 0 ? (
                  <FormField
                    control={form.control}
                    name="memberIds"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">Initial team members</FormLabel>
                        <div className="max-h-32 space-y-2 overflow-y-auto rounded-md border border-border p-2.5">
                          {members.map((member) => {
                            const checked = field.value.includes(member.userId);
                            return (
                              <label
                                key={member.id}
                                className="flex cursor-pointer items-center justify-between text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <Checkbox
                                    checked={checked}
                                    onCheckedChange={(isChecked) => {
                                      if (isChecked) {
                                        field.onChange([...field.value, member.userId]);
                                      } else {
                                        field.onChange(
                                          field.value.filter((id) => id !== member.userId),
                                        );
                                      }
                                    }}
                                  />
                                  <span className="font-medium text-foreground">{member.name}</span>
                                </div>
                                <span className="text-muted-foreground capitalize">{member.role}</span>
                              </label>
                            );
                          })}
                        </div>
                      </FormItem>
                    )}
                  />
                ) : null}
              </div>
            </ResourceDetailsPanel>

            {serverError ? <p className="text-xs text-red-700">{serverError}</p> : null}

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
                {createMutation.isPending ? "Creating..." : "Create & open project"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
