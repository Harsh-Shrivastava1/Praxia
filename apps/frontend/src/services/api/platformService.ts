import { apiClient } from "@/lib/apiClient";
import type { ActivityLog, GlobalSearchResult, Notification } from "@/types/entities";

interface RawNotification {
  id: string;
  organization_id: string;
  category: Notification["category"];
  title: string;
  body: string;
  details: string;
  action_route?: string | null;
  is_read: boolean;
  created_at: string;
}

interface RawActivity {
  id: string;
  organization_id: string;
  project_id?: string | null;
  actor_name: string;
  action: string;
  resource: string;
  module: ActivityLog["module"];
  status: ActivityLog["status"];
  created_at: string;
}

export const notificationService = {
  async list(organizationId: string): Promise<Notification[]> {
    const res = await apiClient.request<{ items: RawNotification[] }>(
      "/notifications?page=1&page_size=50",
      { organizationId },
    );
    return res.items.map((n) => ({
      id: n.id,
      organizationId: n.organization_id,
      category: n.category,
      title: n.title,
      body: n.body,
      details: n.details,
      actionRoute: n.action_route ?? undefined,
      isRead: n.is_read,
      createdAt: n.created_at,
    }));
  },

  async markRead(organizationId: string, id: string): Promise<void> {
    await apiClient.request(`/notifications/${id}/read`, {
      method: "PATCH",
      organizationId,
    });
  },

  async markAllRead(organizationId: string): Promise<void> {
    await apiClient.request("/notifications/read-all", {
      method: "POST",
      organizationId,
    });
  },

  async remove(organizationId: string, id: string): Promise<void> {
    await apiClient.request(`/notifications/${id}`, {
      method: "DELETE",
      organizationId,
    });
  },
};

export const activityService = {
  async list(organizationId: string): Promise<ActivityLog[]> {
    const res = await apiClient.request<{ items: RawActivity[] }>(
      "/activity?page=1&page_size=50",
      { organizationId },
    );
    return res.items.map((a) => ({
      id: a.id,
      organizationId: a.organization_id,
      projectId: a.project_id ?? undefined,
      userName: a.actor_name,
      action: a.action,
      resource: a.resource,
      module: a.module,
      status: a.status,
      createdAt: a.created_at,
    }));
  },
};

export const searchService = {
  async global(organizationId: string, query: string): Promise<GlobalSearchResult[]> {
    if (!query.trim()) return [];
    return apiClient.request<GlobalSearchResult[]>(
      `/search?q=${encodeURIComponent(query)}`,
      { organizationId },
    );
  },
};
