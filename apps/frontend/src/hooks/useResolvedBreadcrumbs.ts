import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router";
import type { BreadcrumbNode } from "@/components/shared/Breadcrumbs";
import { ROUTE_TITLES } from "@/components/navigation/navConfig";
import { useWorkspaceContext } from "@/hooks/useWorkspaceContext";
import { queryKeys } from "@/lib/queryKeys";
import type { Agent, Dataset, Document, Project, Research, Workflow } from "@/types/entities";

/**
 * Resolves friendly titles for nested resource routes (projects, documents,
 * datasets, research, agents, workflows) from active query cache data.
 */
export function useResolvedBreadcrumbs(): BreadcrumbNode[] {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { activeOrganizationId } = useWorkspaceContext();

  const segments = location.pathname.split("/").filter(Boolean);
  if (segments.length === 0) {
    return [{ label: "Overview" }];
  }

  const resolveEntityLabel = (parent: string | undefined, segment: string): string => {
    if (!activeOrganizationId) return ROUTE_TITLES[segment] ?? segment;

    if (parent === "projects") {
      const list = queryClient.getQueryData<Project[]>(queryKeys.projects.all(activeOrganizationId));
      const detail = queryClient.getQueryData<Project>(
        queryKeys.projects.detail(activeOrganizationId, segment),
      );
      return detail?.name ?? list?.find((p) => p.id === segment)?.name ?? "Project";
    }
    if (parent === "docs") {
      const list = queryClient.getQueryData<Document[]>(queryKeys.docs.all(activeOrganizationId));
      const detail = queryClient.getQueryData<Document>(
        queryKeys.docs.detail(activeOrganizationId, segment),
      );
      return detail?.filename ?? list?.find((d) => d.id === segment)?.filename ?? "Document";
    }
    if (parent === "data") {
      const list = queryClient.getQueryData<Dataset[]>(queryKeys.data.all(activeOrganizationId));
      const detail = queryClient.getQueryData<Dataset>(
        queryKeys.data.detail(activeOrganizationId, segment),
      );
      return detail?.name ?? list?.find((d) => d.id === segment)?.name ?? "Dataset";
    }
    if (parent === "research") {
      const list = queryClient.getQueryData<Research[]>(queryKeys.research.all(activeOrganizationId));
      const detail = queryClient.getQueryData<Research>(
        queryKeys.research.detail(activeOrganizationId, segment),
      );
      return detail?.title ?? list?.find((r) => r.id === segment)?.title ?? "Research";
    }
    if (parent === "agents") {
      const list = queryClient.getQueryData<Agent[]>(queryKeys.agents.all(activeOrganizationId));
      const detail = queryClient.getQueryData<Agent>(
        queryKeys.agents.detail(activeOrganizationId, segment),
      );
      return detail?.name ?? list?.find((a) => a.id === segment)?.name ?? "AI Agent";
    }
    if (parent === "flow") {
      const list = queryClient.getQueryData<Workflow[]>(queryKeys.flow.all(activeOrganizationId));
      const detail = queryClient.getQueryData<Workflow>(
        queryKeys.flow.detail(activeOrganizationId, segment),
      );
      return detail?.name ?? list?.find((w) => w.id === segment)?.name ?? "Workflow";
    }

    return ROUTE_TITLES[segment] ?? segment;
  };

  return [
    { label: "Home", to: "/dashboard" },
    ...segments.map((seg, idx) => {
      const parent = idx > 0 ? segments[idx - 1] : undefined;
      const href = `/${segments.slice(0, idx + 1).join("/")}`;
      const label = ROUTE_TITLES[seg] ?? resolveEntityLabel(parent, seg);
      return {
        label,
        to: idx < segments.length - 1 ? href : undefined,
      };
    }),
  ];
}
