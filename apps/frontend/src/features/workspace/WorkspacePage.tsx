import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, Calendar, FolderKanban, ShieldCheck, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/StateBlocks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { formatDateShort } from "@/utils/formatters";

export default function WorkspacePage() {
  const queryClient = useQueryClient();
  const { activeWorkspace, activeOrganizationId, role, canAdmin, isLoading } =
    useWorkspaceContext();

  const [name, setName] = useState(activeWorkspace?.name ?? "");
  const [description, setDescription] = useState(activeWorkspace?.description ?? "");

  useEffect(() => {
    if (!activeWorkspace) return;
    setName(activeWorkspace.name);
    setDescription(activeWorkspace.description);
  }, [activeWorkspace]);

  const updateMutation = useMutation({
    mutationFn: () =>
      praxiaService.workspace.update(activeOrganizationId, {
        name: name.trim() || activeWorkspace?.name,
        description: description.trim() || activeWorkspace?.description,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.workspace.all });
      toast.success("Workspace details updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update workspace.");
    },
  });

  if (isLoading) return <LoadingState rows={4} />;
  if (!activeWorkspace) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Workspace Settings"
          description="Select or create a workspace using the workspace switcher in the sidebar."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workspace Overview"
        description="Manage organizational identity, active workspace summary, and role visibility."
        badge={`Your Role: ${role}`}
        secondaryActions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/team">Manage Team & Roles</Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border shadow-none">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">Workspace</div>
              <div className="mt-1 text-sm font-semibold">{activeWorkspace.name}</div>
            </div>
            <Building2 className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card className="border-border shadow-none">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">Members</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {activeWorkspace.memberCount}
              </div>
            </div>
            <Users className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card className="border-border shadow-none">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">Projects</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {activeWorkspace.projectCount}
              </div>
            </div>
            <FolderKanban className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card className="border-border shadow-none">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <div className="text-xs text-muted-foreground">Created</div>
              <div className="mt-1 text-sm font-semibold">
                {formatDateShort(activeWorkspace.createdAt)}
              </div>
            </div>
            <Calendar className="size-4 text-muted-foreground" />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-border shadow-none lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base">Workspace Details</CardTitle>
            <CardDescription className="text-xs">
              {canAdmin
                ? "Owners and Admins can update workspace metadata."
                : "Read-only preview: Your current role cannot modify workspace settings."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Workspace Name</label>
              <Input
                disabled={!canAdmin}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">Description</label>
              <Textarea
                rows={3}
                disabled={!canAdmin}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                }}
              />
            </div>
            <Button
              size="sm"
              disabled={!canAdmin || updateMutation.isPending}
              onClick={() => {
                updateMutation.mutate();
              }}
            >
              Save workspace changes
            </Button>
          </CardContent>
        </Card>

        <Card className="border-border shadow-none lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5 text-base">
              <ShieldCheck className="size-4 text-primary" />
              Role-Based Access Visibility
            </CardTitle>
            <CardDescription className="text-xs">
              RBAC permissions are enforced by the Praxia backend API.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {[
              { roleName: "Owner", desc: "Full workspace ownership, member & role governance." },
              { roleName: "Admin", desc: "Administrative operations and project/team management." },
              { roleName: "Member", desc: "Create and collaborate on permitted module resources." },
              { roleName: "Viewer", desc: "Read-only access across permitted workspaces." },
            ].map((item) => (
              <div
                key={item.roleName}
                className="flex items-start justify-between gap-2 rounded border border-border p-2.5"
              >
                <div>
                  <div className="font-semibold text-foreground">{item.roleName}</div>
                  <p className="text-muted-foreground">{item.desc}</p>
                </div>
                {role === item.roleName.toLowerCase() ? (
                  <Badge variant="default" className="text-[10px]">
                    Active
                  </Badge>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
