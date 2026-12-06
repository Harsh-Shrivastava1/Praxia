import { apiClient, setAccessToken } from "@/lib/apiClient";

export interface AuthMembershipDto {
  organization_id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "member" | "viewer";
  plan_tier: "starter" | "growth" | "enterprise";
}

export interface AuthUserDto {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  job_title: string;
  auth_provider: string;
  is_email_verified: boolean;
  is_active: boolean;
}

export interface AuthSessionResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: AuthUserDto;
  timezone: string;
  memberships: AuthMembershipDto[];
  default_organization_id: string | null;
}

export interface AuthMeResponse {
  user: AuthUserDto;
  settings: {
    id: string;
    user_id: string;
    default_organization_id: string | null;
    theme: string;
    timezone: string;
    default_ai_provider: string;
    default_ai_model: string;
    notification_prefs_json: Record<string, boolean>;
  };
  memberships: AuthMembershipDto[];
}

export const authService = {
  async register(input: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    workspaceName?: string;
  }): Promise<AuthSessionResponse> {
    const res = await apiClient.request<AuthSessionResponse>("/auth/register", {
      method: "POST",
      body: {
        full_name: input.fullName,
        email: input.email,
        password: input.password,
        confirm_password: input.confirmPassword,
        ...(input.workspaceName ? { workspace_name: input.workspaceName } : {}),
      },
    });
    setAccessToken(res.access_token);
    return res;
  },

  async login(input: { email: string; password: string }): Promise<AuthSessionResponse> {
    const res = await apiClient.request<AuthSessionResponse>("/auth/login", {
      method: "POST",
      body: { email: input.email, password: input.password },
    });
    setAccessToken(res.access_token);
    return res;
  },

  async refresh(): Promise<AuthSessionResponse> {
    const res = await apiClient.request<AuthSessionResponse>("/auth/refresh", {
      method: "POST",
      skipAuthRefresh: true,
    });
    setAccessToken(res.access_token);
    return res;
  },

  async logout(): Promise<void> {
    try {
      await apiClient.request<{ logged_out: boolean }>("/auth/logout", {
        method: "POST",
        skipAuthRefresh: true,
      });
    } finally {
      setAccessToken(null);
    }
  },

  async me(): Promise<AuthMeResponse> {
    return apiClient.request<AuthMeResponse>("/auth/me");
  },

  async forgotPassword(email: string): Promise<{
    email_sent: boolean;
    email_configured: boolean;
    status: string;
    message: string;
  }> {
    return apiClient.request("/auth/forgot-password", {
      method: "POST",
      body: { email },
    });
  },

  async resetPassword(input: {
    token: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<{ password_reset: boolean }> {
    return apiClient.request("/auth/reset-password", {
      method: "POST",
      body: {
        token: input.token,
        new_password: input.newPassword,
        confirm_password: input.confirmPassword,
      },
    });
  },
};
