import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { Workspace, WorkspaceRole } from "@/types/entities";

export function useWorkspaceContext(): {
  workspaces: Workspace[];
  activeWorkspace: Workspace | undefined;
  activeOrganizationId: string;
  role: WorkspaceRole;
  canWrite: boolean;
  canAdmin: boolean;
  isOwner: boolean;
  isLoading: boolean;
} {
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const activeOrganizationId = useAppStore((s) => s.activeOrganizationId);
  const setActiveOrganizationId = useAppStore((s) => s.setActiveOrganizationId);

  const { data: workspaces = [], isLoading } = useQuery({
    queryKey: queryKeys.workspace.all,
    queryFn: praxiaService.workspace.list,
    enabled: isAuthenticated,
  });

  const activeWorkspace =
    workspaces.find((w) => w.id === activeOrganizationId) ?? workspaces[0];
  const resolvedOrgId = activeWorkspace?.id ?? "";

  useEffect(() => {
    if (!isAuthenticated || isLoading) {
      return;
    }
    if (resolvedOrgId && resolvedOrgId !== activeOrganizationId) {
      setActiveOrganizationId(resolvedOrgId);
    } else if (!resolvedOrgId && activeOrganizationId) {
      setActiveOrganizationId("");
    }
  }, [
    activeOrganizationId,
    isAuthenticated,
    isLoading,
    resolvedOrgId,
    setActiveOrganizationId,
  ]);

  const role: WorkspaceRole = activeWorkspace?.currentUserRole ?? "viewer";

  return {
    workspaces,
    activeWorkspace,
    activeOrganizationId: resolvedOrgId || activeOrganizationId,
    role,
    canWrite: role === "owner" || role === "admin" || role === "member",
    canAdmin: role === "owner" || role === "admin",
    isOwner: role === "owner",
    isLoading,
  };
}
