import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MailPlus, Shield, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmationDialog } from "@/components/shared/ConfirmationDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState, LoadingState } from "@/components/shared/StateBlocks";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import type { WorkspaceRole } from "@/types/entities";
import { formatDateShort, formatRelativeTime } from "@/utils/formatters";

const inviteSchema = z.object({
  email: z.string().email("Enter a valid invitee email"),
  role: z.enum(["admin", "member", "viewer"]),
  message: z.string().max(240).optional(),
});

type InviteForm = z.infer<typeof inviteSchema>;

export default function TeamPage() {
  const queryClient = useQueryClient();
  const { activeOrganizationId, activeWorkspace, canAdmin, role } = useWorkspaceContext();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removeMemberTarget, setRemoveMemberTarget] = useState<{ id: string; name: string } | null>(null);

  const {
    data: members = [],
    isLoading,
    isError,
    error: loadError,
    refetch,
  } = useQuery({
    queryKey: queryKeys.workspace.members(activeOrganizationId),
    queryFn: () => praxiaService.workspace.listMembers(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });
  const { data: invitations = [] } = useQuery({
    queryKey: queryKeys.workspace.invitations(activeOrganizationId),
    queryFn: () => praxiaService.workspace.listInvitations(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });

  const form = useForm<InviteForm>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "member", message: "" },
  });

  const inviteMutation = useMutation({
    mutationFn: (vals: InviteForm) =>
      praxiaService.workspace.inviteMember(activeOrganizationId, vals),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspace.invitations(activeOrganizationId),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.activity.all(activeOrganizationId),
      });
      toast.success(
        (created as { developmentPreviewToken?: string }).developmentPreviewToken
          ? `Invitation created for ${created.email}. Preview token: ${(created as { developmentPreviewToken?: string }).developmentPreviewToken}`
          : `Invitation sent to ${created.email}.`,
      );
      form.reset();
      setInviteOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to send invitation.");
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (invitationId: string) =>
      praxiaService.workspace.revokeInvitation(activeOrganizationId, invitationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspace.invitations(activeOrganizationId),
      });
      toast.success("Invitation revoked.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to revoke invitation.");
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: (vars: { memberId: string; nextRole: WorkspaceRole }) =>
      praxiaService.workspace.updateMemberRole(
        activeOrganizationId,
        vars.memberId,
        vars.nextRole === "owner" ? "admin" : vars.nextRole,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspace.members(activeOrganizationId),
      });
      toast.success("Member role updated.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to update member role.");
    },
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) =>
      praxiaService.workspace.removeMember(activeOrganizationId, memberId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspace.members(activeOrganizationId),
      });
      toast.success("Member removed from workspace.");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to remove member.");
    },
  });

  if (isLoading) return <LoadingState rows={5} />;
  if (isError) {
    return (
      <ErrorState
        title="Unable to load team members"
        message={loadError instanceof Error ? loadError.message : "Request failed."}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team & Access Management"
        description={`Manage members, invitations, and role permissions for ${activeWorkspace?.name ?? "workspace"}.`}
        badge={`Your Role: ${role}`}
        primaryAction={
          canAdmin ? (
            <Button
              size="sm"
              onClick={() => {
                setInviteOpen(true);
              }}
            >
              <UserPlus className="mr-1.5 size-4" />
              Invite member
            </Button>
          ) : null
        }
      />

      {!canAdmin ? (
        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          You have <strong className="capitalize">{role}</strong> access in this workspace. Member
          management actions are restricted to Workspace Owners and Admins.
        </div>
      ) : null}

      <Tabs defaultValue="members" className="space-y-4">
        <TabsList>
          <TabsTrigger value="members">Members ({members.length})</TabsTrigger>
          <TabsTrigger value="invitations">Invitations ({invitations.length})</TabsTrigger>
          <TabsTrigger value="roles">Role Matrix</TabsTrigger>
        </TabsList>

        <TabsContent value="members">
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Last Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((member) => {
                  const initials = member.name
                    .split(" ")
                    .map((p) => p[0])
                    .join("")
                    .slice(0, 2);
                  return (
                    <TableRow key={member.id}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <Avatar className="size-7 border border-border">
                            <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
                          </Avatar>
                          <span className="text-xs font-medium">{member.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{member.email}</TableCell>
                      <TableCell>
                        {canAdmin && member.role !== "owner" ? (
                          <Select
                            value={member.role}
                            onValueChange={(nextRole) => {
                              updateRoleMutation.mutate({
                                memberId: member.id,
                                nextRole: nextRole as WorkspaceRole,
                              });
                            }}
                          >
                            <SelectTrigger className="h-7 w-[110px] text-xs capitalize">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="admin">Admin</SelectItem>
                              <SelectItem value="member">Member</SelectItem>
                              <SelectItem value="viewer">Viewer</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <Badge variant="outline" className="text-xs capitalize">
                            {member.role}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={member.status} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateShort(member.joinedAt)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatRelativeTime(member.lastActiveAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        {canAdmin && member.role !== "owner" ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 text-destructive"
                            aria-label={`Remove ${member.name}`}
                            onClick={() => {
                              setRemoveMemberTarget({ id: member.id, name: member.name });
                            }}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="invitations">
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invitee Email</TableHead>
                  <TableHead>Intended Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Invited By</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Expires</TableHead>
                  {canAdmin ? <TableHead className="text-right">Actions</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="text-xs font-medium">{inv.email}</TableCell>
                    <TableCell className="text-xs capitalize">{inv.role}</TableCell>
                    <TableCell>
                      <StatusBadge status={inv.status} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{inv.invitedBy}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateShort(inv.createdAt)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateShort(inv.expiresAt)}
                    </TableCell>
                    {canAdmin ? (
                      <TableCell className="text-right">
                        {inv.status === "pending" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs text-destructive"
                            disabled={revokeInviteMutation.isPending}
                            onClick={() => {
                              revokeInviteMutation.mutate(inv.id);
                            }}
                          >
                            Revoke
                          </Button>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="roles">
          <Card className="border-border shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-1.5 text-base">
                <Shield className="size-4 text-primary" />
                RBAC Permission Matrix
              </CardTitle>
              <CardDescription className="text-xs">
                Workspace permissions enforced by backend policy across Owner, Admin, Member, and Viewer roles.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Capability</TableHead>
                      <TableHead>Owner</TableHead>
                      <TableHead>Admin</TableHead>
                      <TableHead>Member</TableHead>
                      <TableHead>Viewer</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {[
                      ["Manage workspace & ownership", "Yes", "Limited", "No", "No"],
                      ["Invite & manage members", "Yes", "Yes (non-Owner)", "No", "No"],
                      ["Create / manage projects", "Yes", "Yes", "Assigned", "No"],
                      ["Upload Docs, Data & Research", "Yes", "Yes", "Yes", "Read only"],
                      ["Configure & execute Agents / Flows", "Yes", "Yes", "Yes", "Read only"],
                      ["View Activity & Usage", "Yes", "Yes", "Project-scoped", "Limited"],
                    ].map(([cap, o, a, m, v]) => (
                      <TableRow key={cap}>
                        <TableCell className="font-medium">{cap}</TableCell>
                        <TableCell>{o}</TableCell>
                        <TableCell>{a}</TableCell>
                        <TableCell>{m}</TableCell>
                        <TableCell>{v}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MailPlus className="size-4 text-primary" />
              Invite Team Member
            </DialogTitle>
            <DialogDescription>
              Send a role-scoped invitation to collaborate inside this workspace.
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={(e) => {
                void form.handleSubmit((vals) => {
                  inviteMutation.mutate(vals);
                })(e);
              }}
              className="space-y-3.5"
            >
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Work email</FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="teammate@company.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Role</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="member">Member</SelectItem>
                        <SelectItem value="viewer">Viewer</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="message"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Optional message</FormLabel>
                    <FormControl>
                      <Textarea placeholder="Welcome to our Praxia workspace..." {...field} />
                    </FormControl>
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => { setInviteOpen(false); }}>
                  Cancel
                </Button>
                <Button type="submit" disabled={inviteMutation.isPending}>
                  Send invitation
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(removeMemberTarget)}
        onOpenChange={(open) => {
          if (!open) setRemoveMemberTarget(null);
        }}
        title="Remove team member?"
        description={`Remove "${removeMemberTarget?.name ?? ""}" from ${activeWorkspace?.name ?? "this workspace"}?`}
        confirmLabel="Remove member"
        isPending={removeMutation.isPending}
        onConfirm={() => {
          if (removeMemberTarget) {
            removeMutation.mutate(removeMemberTarget.id, {
              onSuccess: () => {
                setRemoveMemberTarget(null);
              },
            });
          }
        }}
      />
    </div>
  );
}
