import { apiClient } from "@/lib/apiClient";
import type { Invitation, Member, UsageSummary, Workspace, WorkspaceRole } from "@/types/entities";

interface RawOrg {
  id: string;
  name: string;
  slug: string;
  description: string;
  owner_id: string;
  plan_tier: "starter" | "growth" | "enterprise";
  current_user_role: WorkspaceRole;
  member_count: number;
  project_count: number;
  created_at: string;
}

interface RawMember {
  id: string;
  organization_id: string;
  user_id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  role: WorkspaceRole;
  status: "active" | "suspended";
  joined_at: string;
  last_active_at: string;
}

interface RawInvitation {
  id: string;
  organization_id: string;
  email: string;
  role: Exclude<WorkspaceRole, "owner">;
  message?: string | null;
  status: "pending" | "accepted" | "expired";
  invited_by_name: string;
  created_at: string;
  expires_at: string;
  development_preview_token?: string | null;
}

interface RawUsageOverview {
  storage_used_gb: number;
  storage_limit_gb: number;
  ai_tokens_used: number;
  ai_tokens_limit: number;
  documents_processed: number;
  documents_limit: number;
  workflow_executions: number;
  workflow_limit: number;
}

function mapWorkspace(raw: RawOrg): Workspace {
  return {
    id: raw.id,
    name: raw.name,
    slug: raw.slug,
    description: raw.description,
    ownerId: raw.owner_id,
    planTier: raw.plan_tier,
    memberCount: raw.member_count,
    projectCount: raw.project_count,
    createdAt: raw.created_at,
    currentUserRole: raw.current_user_role,
  };
}

export const organizationService = {
  async list(): Promise<Workspace[]> {
    const raw = await apiClient.request<RawOrg[]>("/organizations");
    return raw.map(mapWorkspace);
  },

  async create(input: { name: string; description: string }): Promise<Workspace> {
    const raw = await apiClient.request<RawOrg>("/organizations", {
      method: "POST",
      body: input,
    });
    return mapWorkspace(raw);
  },

  async update(
    organizationId: string,
    patch: { name?: string; description?: string },
  ): Promise<Workspace> {
    const raw = await apiClient.request<RawOrg>(`/organizations/${organizationId}`, {
      method: "PATCH",
      body: patch,
    });
    return mapWorkspace(raw);
  },

  async listMembers(organizationId: string): Promise<Member[]> {
    const raw = await apiClient.request<RawMember[]>(`/organizations/${organizationId}/members`);
    return raw.map((m) => ({
      id: m.id,
      organizationId: m.organization_id,
      userId: m.user_id,
      name: m.name,
      email: m.email,
      avatarUrl: m.avatar_url ?? undefined,
      role: m.role,
      status: m.status,
      joinedAt: m.joined_at,
      lastActiveAt: m.last_active_at,
    }));
  },

  async updateMemberRole(
    organizationId: string,
    memberId: string,
    role: Exclude<WorkspaceRole, "owner">,
  ): Promise<Member> {
    const m = await apiClient.request<RawMember>(
      `/organizations/${organizationId}/members/${memberId}`,
      {
        method: "PATCH",
        body: { role },
      },
    );
    return {
      id: m.id,
      organizationId: m.organization_id,
      userId: m.user_id,
      name: m.name,
      email: m.email,
      avatarUrl: m.avatar_url ?? undefined,
      role: m.role,
      status: m.status,
      joinedAt: m.joined_at,
      lastActiveAt: m.last_active_at,
    };
  },

  async removeMember(organizationId: string, memberId: string): Promise<void> {
    await apiClient.request(`/organizations/${organizationId}/members/${memberId}`, {
      method: "DELETE",
    });
  },

  async listInvitations(organizationId: string): Promise<Invitation[]> {
    const raw = await apiClient.request<RawInvitation[]>(
      `/organizations/${organizationId}/invitations`,
    );
    return raw.map((i) => ({
      id: i.id,
      organizationId: i.organization_id,
      email: i.email,
      role: i.role,
      message: i.message ?? undefined,
      status: i.status,
      invitedBy: i.invited_by_name,
      createdAt: i.created_at,
      expiresAt: i.expires_at,
    }));
  },

  async inviteMember(
    organizationId: string,
    input: { email: string; role: Exclude<WorkspaceRole, "owner">; message?: string },
  ): Promise<Invitation & { developmentPreviewToken?: string }> {
    const i = await apiClient.request<RawInvitation>(
      `/organizations/${organizationId}/invitations`,
      {
        method: "POST",
        body: input,
      },
    );
    return {
      id: i.id,
      organizationId: i.organization_id,
      email: i.email,
      role: i.role,
      message: i.message ?? undefined,
      status: i.status,
      invitedBy: i.invited_by_name,
      createdAt: i.created_at,
      expiresAt: i.expires_at,
      developmentPreviewToken: i.development_preview_token ?? undefined,
    };
  },

  async revokeInvitation(organizationId: string, invitationId: string): Promise<void> {
    await apiClient.request(
      `/organizations/${organizationId}/invitations/${invitationId}`,
      { method: "DELETE" },
    );
  },

  async acceptInvitation(token: string): Promise<Workspace> {
    const raw = await apiClient.request<RawOrg>(`/invitations/${token}/accept`, {
      method: "POST",
    });
    return mapWorkspace(raw);
  },

  async getUsage(organizationId: string): Promise<UsageSummary> {
    const raw = await apiClient.request<RawUsageOverview>("/usage/overview", {
      organizationId,
    });
    return {
      storageUsedGb: raw.storage_used_gb,
      storageLimitGb: raw.storage_limit_gb,
      aiTokensUsed: raw.ai_tokens_used,
      aiTokensLimit: raw.ai_tokens_limit,
      documentsProcessed: raw.documents_processed,
      documentsLimit: raw.documents_limit,
      workflowExecutions: raw.workflow_executions,
      workflowLimit: raw.workflow_limit,
      isSampleData: false,
    };
  },
};
