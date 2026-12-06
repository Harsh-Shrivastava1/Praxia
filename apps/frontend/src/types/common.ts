export type SortDirection = "asc" | "desc";

export interface PaginationParams {
  page: number;
  pageSize: number;
}

export interface PaginatedResult<T> {
  items: T[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface NormalizedApiError {
  code: string;
  message: string;
  status?: number;
  details?: ApiErrorDetail[];
  requestId?: string;
}

export type ResourceProcessingStatus = "queued" | "processing" | "ready" | "failed" | "archived";

export type DemoModeLabel = "Sample / Demo Data";
