import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useParams } from "react-router";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import { praxiaService } from "@/services/adapters/praxiaService";
import { useAppStore } from "@/stores/useAppStore";
import type { Project } from "@/types/entities";

/**
 * Resolves the active project context for the user's current route or sticky selection.
 * Entering `/projects/:projectId` binds that project automatically; users can also clear
 * or switch the active project filter from module toolbars and the Global Create modal.
 */
export function useActiveProjectContext(): {
  projects: Project[];
  activeProject: Project | undefined;
  activeProjectId: string;
  routeProjectId: string | undefined;
  setActiveProjectId: (projectId: string) => void;
  isLoading: boolean;
} {
  const { projectId: routeProjectId } = useParams();
  const { activeOrganizationId } = useWorkspaceContext();
  const storedProjectId = useAppStore((s) => s.activeProjectId);
  const setActiveProjectId = useAppStore((s) => s.setActiveProjectId);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: queryKeys.projects.all(activeOrganizationId),
    queryFn: () => praxiaService.projects.list(activeOrganizationId),
    enabled: Boolean(activeOrganizationId),
  });

  useEffect(() => {
    if (routeProjectId && projects.some((p) => p.id === routeProjectId)) {
      if (storedProjectId !== routeProjectId) {
        setActiveProjectId(routeProjectId);
      }
    }
  }, [projects, routeProjectId, setActiveProjectId, storedProjectId]);

  useEffect(() => {
    if (!isLoading && storedProjectId && !projects.some((p) => p.id === storedProjectId)) {
      setActiveProjectId("");
    }
  }, [isLoading, projects, setActiveProjectId, storedProjectId]);

  const effectiveId = routeProjectId || storedProjectId;
  const activeProject = projects.find((p) => p.id === effectiveId);

  return {
    projects,
    activeProject,
    activeProjectId: activeProject?.id ?? "",
    routeProjectId,
    setActiveProjectId,
    isLoading,
  };
}
