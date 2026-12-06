import { apiClient } from "@/lib/apiClient";
import type { AIProviderId, User } from "@/types/entities";

export interface UserPreferencesDto {
  appearance: {
    compactDensity: boolean;
    showSampleBadges: boolean;
  };
  notifications: {
    emailAlerts: boolean;
    inAppAlerts: boolean;
    workflowFailuresOnly: boolean;
  };
  ai: {
    defaultProvider: AIProviderId;
    defaultModel: string;
    citationMode: "strict" | "balanced";
  };
  defaultOrganizationId: string | null;
}

export interface UserPreferencesPatch {
  appearance?: Partial<UserPreferencesDto["appearance"]>;
  notifications?: Partial<UserPreferencesDto["notifications"]>;
  ai?: Partial<UserPreferencesDto["ai"]>;
  defaultOrganizationId?: string | null;
}

interface RawUserProfile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  job_title: string;
  timezone?: string;
}

interface RawUserSettings {
  default_organization_id: string | null;
  theme: string;
  timezone: string;
  default_ai_provider: string;
  default_ai_model: string;
  notification_prefs_json?: Record<string, unknown> | null;
}

function mapUser(raw: RawUserProfile): User {
  return {
    id: raw.id,
    fullName: raw.full_name,
    email: raw.email,
    avatarUrl: raw.avatar_url ?? undefined,
    jobTitle: raw.job_title,
    timezone: raw.timezone ?? "UTC",
    isDemoSession: false,
  };
}

function mapSettings(raw: RawUserSettings): UserPreferencesDto {
  const prefs = raw.notification_prefs_json ?? {};
  const rawAppearance = prefs.appearance as
    | { compactDensity?: boolean; showSampleBadges?: boolean }
    | undefined;
  const rawNotifications = prefs.notifications as
    | { emailAlerts?: boolean; inAppAlerts?: boolean; workflowFailuresOnly?: boolean }
    | undefined;
  const rawAi = prefs.ai as
    | { citationMode?: "strict" | "balanced" }
    | undefined;

  return {
    appearance: {
      compactDensity: Boolean(rawAppearance?.compactDensity),
      showSampleBadges: Boolean(rawAppearance?.showSampleBadges),
    },
    notifications: {
      emailAlerts:
        rawNotifications?.emailAlerts ??
        (prefs.emailNotifications !== undefined ? Boolean(prefs.emailNotifications) : true),
      inAppAlerts: rawNotifications?.inAppAlerts ?? true,
      workflowFailuresOnly:
        rawNotifications?.workflowFailuresOnly ?? Boolean(prefs.workflowFailureAlerts),
    },
    ai: {
      defaultProvider: (raw.default_ai_provider as AIProviderId | "") || "groq",
      defaultModel: raw.default_ai_model || "",
      citationMode: rawAi?.citationMode ?? "strict",
    },
    defaultOrganizationId: raw.default_organization_id,
  };
}

export const userService = {
  async getProfile(): Promise<User> {
    const raw = await apiClient.request<RawUserProfile>("/users/me");
    return mapUser(raw);
  },

  async updateProfile(patch: Partial<User>): Promise<User> {
    const raw = await apiClient.request<RawUserProfile>("/users/me", {
      method: "PATCH",
      body: {
        ...(patch.fullName !== undefined ? { full_name: patch.fullName } : {}),
        ...(patch.jobTitle !== undefined ? { job_title: patch.jobTitle } : {}),
        ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
        ...(patch.avatarUrl !== undefined ? { avatar_url: patch.avatarUrl } : {}),
      },
    });
    return mapUser(raw);
  },

  async getPreferences(): Promise<UserPreferencesDto> {
    const raw = await apiClient.request<RawUserSettings>("/users/me/settings");
    return mapSettings(raw);
  },

  async updatePreferences(patch: UserPreferencesPatch): Promise<UserPreferencesDto> {
    const current = await userService.getPreferences();
    const merged: UserPreferencesDto = {
      appearance: { ...current.appearance, ...(patch.appearance ?? {}) },
      notifications: { ...current.notifications, ...(patch.notifications ?? {}) },
      ai: { ...current.ai, ...(patch.ai ?? {}) },
      defaultOrganizationId:
        patch.defaultOrganizationId !== undefined
          ? patch.defaultOrganizationId
          : current.defaultOrganizationId,
    };

    const raw = await apiClient.request<RawUserSettings>("/users/me/settings", {
      method: "PATCH",
      body: {
        ...(patch.defaultOrganizationId !== undefined
          ? { default_organization_id: patch.defaultOrganizationId }
          : {}),
        default_ai_provider: merged.ai.defaultProvider,
        default_ai_model: merged.ai.defaultModel,
        notification_prefs_json: {
          appearance: merged.appearance,
          notifications: merged.notifications,
          ai: { citationMode: merged.ai.citationMode },
        },
      },
    });
    return mapSettings(raw);
  },
};
