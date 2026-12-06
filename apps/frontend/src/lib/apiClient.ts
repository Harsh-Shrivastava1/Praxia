import type { NormalizedApiError } from "@/types/common";

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status?: number;
  public readonly details?: NormalizedApiError["details"];

  constructor(error: NormalizedApiError) {
    super(error.message);
    this.name = "ApiClientError";
    this.code = error.code;
    this.status = error.status;
    this.details = error.details;
  }
}

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1";

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  organizationId?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  skipAuthRefresh?: boolean;
}

interface StandardSuccessEnvelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

interface StandardErrorEnvelope {
  success: false;
  error?: {
    code?: string;
    message?: string;
    details?: NormalizedApiError["details"];
  };
}

async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
      });
      if (!response.ok) {
        setAccessToken(null);
        unauthorizedHandler?.();
        return null;
      }
      const parsed = (await response.json()) as { data?: { access_token?: string } };
      const nextToken = parsed.data?.access_token ?? null;
      setAccessToken(nextToken);
      return nextToken;
    } catch {
      setAccessToken(null);
      unauthorizedHandler?.();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function refreshSessionToken(): Promise<string | null> {
  return refreshAccessTokenSingleFlight();
}

export const apiClient = {
  async request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const execute = async (overrideToken?: string | null): Promise<Response> => {
      const controller = new AbortController();
      const timeout = window.setTimeout(
        () => {
          controller.abort();
        },
        options.timeoutMs ?? 45_000,
      );

      const isFormData = options.body instanceof FormData;
      const tokenToUse = overrideToken !== undefined ? overrideToken : inMemoryAccessToken;

      const headers: Record<string, string> = {
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...(options.organizationId ? { "X-Organization-Id": options.organizationId } : {}),
        ...(tokenToUse ? { Authorization: `Bearer ${tokenToUse}` } : {}),
        ...(options.headers ?? {}),
      };

      try {
        return await fetch(`${API_BASE_URL}${path}`, {
          method: options.method ?? "GET",
          credentials: "include",
          headers,
          body:
            options.body === undefined
              ? undefined
              : isFormData
                ? (options.body as FormData)
                : JSON.stringify(options.body),
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw new ApiClientError({
            code: "REQUEST_TIMEOUT",
            message: "The server took too long to respond.",
            status: 408,
          });
        }
        throw new ApiClientError({
          code: "NETWORK_ERROR",
          message: "Unable to connect to the Praxia backend server.",
        });
      } finally {
        window.clearTimeout(timeout);
      }
    };

    let response = await execute();

    const isAuthEndpoint =
      path.startsWith("/auth/login") ||
      path.startsWith("/auth/register") ||
      path.startsWith("/auth/refresh");

    if (response.status === 401 && !options.skipAuthRefresh && !isAuthEndpoint) {
      const refreshed = await refreshAccessTokenSingleFlight();
      if (refreshed) {
        response = await execute(refreshed);
      }
    }

    if (!response.ok) {
      let parsedError: StandardErrorEnvelope | null = null;
      try {
        parsedError = (await response.json()) as StandardErrorEnvelope;
      } catch {
        parsedError = null;
      }
      const baseMessage =
        parsedError?.error?.message ??
        `Request failed with status ${String(response.status)}`;
      const details = parsedError?.error?.details;
      let detailSuffix = "";
      if (Array.isArray(details) && details.length > 0) {
        detailSuffix = details
          .slice(0, 3)
          .map((item: unknown) => {
            if (item !== null && typeof item === "object") {
              const rec = item as { field?: unknown; message?: unknown };
              const fieldStr = typeof rec.field === "string" ? rec.field : "";
              const msgStr = typeof rec.message === "string" ? rec.message : "";
              if (fieldStr && msgStr) {
                return `${fieldStr}: ${msgStr}`;
              }
              if (msgStr) {
                return msgStr;
              }
            }
            return typeof item === "string" ? item : "";
          })
          .filter(Boolean)
          .join("; ");
      }
      throw new ApiClientError({
        code: parsedError?.error?.code ?? `HTTP_${String(response.status)}`,
        message: detailSuffix && !baseMessage.includes(detailSuffix)
          ? `${baseMessage} (${detailSuffix})`
          : baseMessage,
        status: response.status,
        details: parsedError?.error?.details,
      });
    }

    const payload = (await response.json()) as unknown;
    if (
      payload &&
      typeof payload === "object" &&
      "success" in payload &&
      "data" in payload
    ) {
      return (payload as StandardSuccessEnvelope<T>).data;
    }
    return payload as T;
  },

  async downloadFile(
    path: string,
    filename: string,
    options: { organizationId?: string } = {},
  ): Promise<void> {
    const runFetch = async (tokenOverride?: string | null) => {
      const token = tokenOverride === undefined ? inMemoryAccessToken : tokenOverride;
      return fetch(`${API_BASE_URL}${path}`, {
        method: "GET",
        credentials: "include",
        headers: {
          ...(options.organizationId ? { "X-Organization-Id": options.organizationId } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
    };

    let response = await runFetch();
    if (response.status === 401) {
      const refreshed = await refreshAccessTokenSingleFlight();
      if (refreshed) {
        response = await runFetch(refreshed);
      }
    }
    if (!response.ok) {
      let parsedError: StandardErrorEnvelope | null = null;
      try {
        parsedError = (await response.json()) as StandardErrorEnvelope;
      } catch {
        parsedError = null;
      }
      throw new ApiClientError({
        code: parsedError?.error?.code ?? "DOWNLOAD_FAILED",
        message:
          parsedError?.error?.message ??
          `Failed to download file (${String(response.status)})`,
        status: response.status,
        details: parsedError?.error?.details,
      });
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
