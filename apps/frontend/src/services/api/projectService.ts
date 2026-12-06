import { apiClient } from "@/lib/apiClient";
import type { Project, ProjectStatus, ProjectVisibility } from "@/types/entities";

interface RawProject {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  color: string;
  owner_id: string;
  owner_name: string;
  status: ProjectStatus;
  visibility: ProjectVisibility;
  member_ids: string[];
  document_count: number;
  dataset_count: number;
  research_count: number;
  agent_count: number;
  workflow_count: number;
  report_count: number;
  created_at: string;
  updated_at: string;
}

function mapProject(raw: RawProject): Project {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    name: raw.name,
    description: raw.description,
    color: raw.color,
    ownerId: raw.owner_id,
    ownerName: raw.owner_name,
    status: raw.status,
    visibility: raw.visibility,
    memberIds: raw.member_ids,
    documentCount: raw.document_count,
    datasetCount: raw.dataset_count,
    researchCount: raw.research_count,
    agentCount: raw.agent_count,
    workflowCount: raw.workflow_count,
    reportCount: raw.report_count,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

export const projectService = {
  async list(organizationId: string): Promise<Project[]> {
    const raw = await apiClient.request<RawProject[]>("/projects", { organizationId });
    return raw.map(mapProject);
  },

  async get(organizationId: string, projectId: string): Promise<Project> {
    const raw = await apiClient.request<RawProject>(`/projects/${projectId}`, {
      organizationId,
    });
    return mapProject(raw);
  },

  async create(
    organizationId: string,
    input: {
      name: string;
      description: string;
      color: string;
      visibility: ProjectVisibility;
      memberIds: string[];
    },
  ): Promise<Project> {
    const raw = await apiClient.request<RawProject>("/projects", {
      method: "POST",
      organizationId,
      body: {
        name: input.name,
        description: input.description,
        color: input.color,
        visibility: input.visibility,
        member_ids: input.memberIds,
      },
    });
    return mapProject(raw);
  },

  async update(
    organizationId: string,
    projectId: string,
    patch: Partial<{
      name: string;
      description: string;
      color: string;
      status: ProjectStatus;
      visibility: ProjectVisibility;
      memberIds: string[];
    }>,
  ): Promise<Project> {
    const raw = await apiClient.request<RawProject>(`/projects/${projectId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.color !== undefined ? { color: patch.color } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
        ...(patch.memberIds !== undefined ? { member_ids: patch.memberIds } : {}),
      },
    });
    return mapProject(raw);
  },

  async remove(organizationId: string, projectId: string): Promise<void> {
    await apiClient.request(`/projects/${projectId}`, {
      method: "DELETE",
      organizationId,
    });
  },
};
