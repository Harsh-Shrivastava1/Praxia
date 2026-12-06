import { apiClient } from "@/lib/apiClient";

export interface AIStatusDto {
  ai_enabled: boolean;
  default_provider: string;
  registered_providers: string[];
  groq: {
    provider: string;
    configured: boolean;
    model_configured: boolean;
    default_model: string | null;
    ready: boolean;
    reason: string | null;
  };
  embeddings: {
    configured: boolean;
    provider: string | null;
    model: string | null;
  };
}

export interface AIProviderStatusDto {
  ai_enabled: boolean;
  configured_provider: string;
  api_key_configured: boolean;
  configured_model: string | null;
  connectivity_status: string;
  last_successful_check: string | null;
  last_error_category: string | null;
  ready: boolean;
  reason: string | null;
  embeddings: {
    configured: boolean;
    provider: string | null;
    model: string | null;
  };
}

export interface AITestGenerationDto {
  provider: string;
  model: string;
  content: string;
  duration_ms: number;
  finish_reason: string | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
  };
  connectivity_status: string | null;
  last_successful_check: string | null;
}

export const aiStatusService = {
  async getStatus(probe = false): Promise<AIStatusDto> {
    return apiClient.request<AIStatusDto>(probe ? "/ai/status?probe=true" : "/ai/status");
  },

  async getProviderStatus(probe = true): Promise<AIProviderStatusDto> {
    return apiClient.request<AIProviderStatusDto>(
      probe ? "/ai/provider-status?probe=true" : "/ai/provider-status?probe=false",
    );
  },

  async testGeneration(prompt?: string, model?: string): Promise<AITestGenerationDto> {
    return apiClient.request<AITestGenerationDto>("/ai/test", {
      method: "POST",
      body: {
        ...(prompt ? { prompt } : {}),
        ...(model ? { model } : {}),
      },
      timeoutMs: 60_000,
    });
  },
};
