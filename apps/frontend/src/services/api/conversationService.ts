import { apiClient } from "@/lib/apiClient";
import type { Conversation, Message, PraxiaModuleId, SourceReference } from "@/types/entities";

interface RawMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  sources?: Array<{
    id: string;
    title: string;
    module: PraxiaModuleId;
    detail: string;
  }>;
  feedback?: "up" | "down" | null;
}

interface RawConversation {
  id: string;
  organization_id: string;
  project_id: string | null;
  title: string;
  context_modules: PraxiaModuleId[];
  context_resource_ids: string[];
  messages: RawMessage[];
  updated_at: string;
}

function mapMessage(raw: RawMessage): Message {
  const mappedSources: SourceReference[] | undefined = raw.sources?.map((s) => ({
    id: s.id,
    title: s.title,
    module: s.module,
    detail: s.detail,
    isSample: false,
  }));
  return {
    id: raw.id,
    conversationId: raw.conversation_id,
    role: raw.role,
    content: raw.content,
    createdAt: raw.created_at,
    sources: mappedSources,
    feedback: raw.feedback ?? null,
  };
}

function mapConversation(raw: RawConversation): Conversation {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    title: raw.title,
    contextModules: raw.context_modules,
    contextResourceIds: raw.context_resource_ids,
    messages: raw.messages.map(mapMessage),
    updatedAt: raw.updated_at,
  };
}

export const conversationService = {
  async list(organizationId: string): Promise<Conversation[]> {
    const raw = await apiClient.request<RawConversation[]>("/conversations", {
      organizationId,
    });
    return raw.map(mapConversation);
  },

  async create(
    organizationId: string,
    input: {
      title: string;
      projectId: string | null;
      contextModules: PraxiaModuleId[];
      contextResourceIds?: string[];
    },
  ): Promise<Conversation> {
    const raw = await apiClient.request<RawConversation>("/conversations", {
      method: "POST",
      organizationId,
      body: {
        title: input.title,
        project_id: input.projectId,
        context_modules: input.contextModules,
        ...(input.contextResourceIds ? { context_resource_ids: input.contextResourceIds } : {}),
      },
    });
    return mapConversation(raw);
  },

  async updateContext(
    organizationId: string,
    conversationId: string,
    input: {
      projectId?: string | null;
      contextModules?: PraxiaModuleId[];
      contextResourceIds?: string[];
    },
  ): Promise<Conversation> {
    const raw = await apiClient.request<RawConversation>(`/conversations/${conversationId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(input.projectId !== undefined ? { project_id: input.projectId } : {}),
        ...(input.contextModules !== undefined ? { context_modules: input.contextModules } : {}),
        ...(input.contextResourceIds !== undefined
          ? { context_resource_ids: input.contextResourceIds }
          : {}),
      },
    });
    return mapConversation(raw);
  },

  async rename(
    organizationId: string,
    conversationId: string,
    title: string,
  ): Promise<Conversation> {
    const raw = await apiClient.request<RawConversation>(
      `/conversations/${conversationId}`,
      {
        method: "PATCH",
        organizationId,
        body: { title },
      },
    );
    return mapConversation(raw);
  },

  async remove(organizationId: string, conversationId: string): Promise<void> {
    await apiClient.request(`/conversations/${conversationId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async sendMessage(
    organizationId: string,
    conversationId: string,
    input: {
      content: string;
      contextModules: PraxiaModuleId[];
      contextResourceIds?: string[];
      attachmentFilename?: string;
    },
  ): Promise<{ userMessage: Message; assistantMessage: Message }> {
    const res = await apiClient.request<{
      user_message: RawMessage;
      assistant_message: RawMessage;
    }>(`/conversations/${conversationId}/messages`, {
      method: "POST",
      organizationId,
      body: {
        content: input.content,
        context_modules: input.contextModules,
        ...(input.contextResourceIds ? { context_resource_ids: input.contextResourceIds } : {}),
        ...(input.attachmentFilename ? { attachment_filename: input.attachmentFilename } : {}),
      },
      timeoutMs: 60_000,
    });
    return {
      userMessage: mapMessage(res.user_message),
      assistantMessage: mapMessage(res.assistant_message),
    };
  },

  async setFeedback(
    organizationId: string,
    conversationId: string,
    messageId: string,
    feedback: "up" | "down" | null,
  ): Promise<void> {
    await apiClient.request(
      `/conversations/${conversationId}/messages/${messageId}/feedback`,
      {
        method: "PATCH",
        organizationId,
        body: { feedback },
      },
    );
  },
};
