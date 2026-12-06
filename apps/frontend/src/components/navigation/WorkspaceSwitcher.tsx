import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronsUpDown, Plus, Settings2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";

const createWorkspaceSchema = z.object({
  name: z.string().min(2, "Workspace name must be at least 2 characters").max(80),
  description: z.string().min(4, "Provide a brief workspace description").max(280),
});

type CreateWorkspaceForm = z.infer<typeof createWorkspaceSchema>;

interface WorkspaceSwitcherProps {
  collapsed?: boolean;
}

export function WorkspaceSwitcher({ collapsed = false }: WorkspaceSwitcherProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { workspaces, activeWorkspace } = useWorkspaceContext();
  const setActiveOrganizationId = useAppStore((s) => s.setActiveOrganizationId);
  const [createOpen, setCreateOpen] = useState(false);

  const form = useForm<CreateWorkspaceForm>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: "", description: "" },
  });

  const createMutation = useMutation({
    mutationFn: praxiaService.workspace.create,
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspace.all });
      setActiveOrganizationId(created.id);
      setCreateOpen(false);
      form.reset();
      toast.success(`Switched to workspace "${created.name}"`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create workspace.");
    },
  });

  const onSubmit = (values: CreateWorkspaceForm) => {
    createMutation.mutate(values);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            aria-label="Switch workspace"
            className={
              collapsed
                ? "size-9 justify-center border-border bg-background p-0"
                : "h-9 w-full justify-between border-border bg-background px-2.5 text-left font-normal"
            }
          >
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex size-5 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
                <Building2 className="size-3.5" />
              </div>
              {!collapsed ? (
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-foreground">
                    {activeWorkspace?.name ?? "Select workspace"}
                  </div>
                </div>
              ) : null}
            </div>
            {!collapsed ? <ChevronsUpDown className="ml-1 size-3.5 shrink-0 text-muted-foreground" /> : null}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Workspaces
          </DropdownMenuLabel>
          {workspaces.map((ws) => (
            <DropdownMenuItem
              key={ws.id}
              onClick={() => {
                setActiveOrganizationId(ws.id);
                toast.info(`Active workspace: ${ws.name} (${ws.currentUserRole})`);
              }}
              className="flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{ws.name}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="capitalize">{ws.currentUserRole}</span>
                  <span>·</span>
                  <span className="capitalize">{ws.planTier}</span>
                </div>
              </div>
              {ws.id === activeWorkspace?.id ? <Check className="size-4 text-primary" /> : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setCreateOpen(true);
            }}
          >
            <Plus className="mr-2 size-4" />
            Create workspace
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void navigate("/workspace");
            }}
          >
            <Settings2 className="mr-2 size-4" />
            Workspace settings
            <Badge variant="secondary" className="ml-auto text-[10px]">
              {activeWorkspace?.currentUserRole ?? "viewer"}
            </Badge>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Workspace</DialogTitle>
            <DialogDescription>
              Create a new multi-tenant organization workspace for your team, documents, datasets, and workflows.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={(e) => {
                void form.handleSubmit(onSubmit)(e);
              }}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Workspace name</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g., Horizon Operations" {...field} />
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
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Describe what projects and teams belong in this workspace..."
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setCreateOpen(false);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Creating..." : "Create workspace"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}
