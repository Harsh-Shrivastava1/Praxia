import { apiClient } from "@/lib/apiClient";
import type {
  Dataset,
  DatasetAnalysis,
  DatasetColumn,
  DatasetFilterRule,
  DatasetQAThread,
  DatasetRow,
  DatasetSheetInfo,
  SmartChartSpec,
  StructuredDatasetAnswer,
} from "@/types/entities";

interface RawDatasetColumn {
  name: string;
  inferred_type: DatasetColumn["inferredType"];
  semantic_type?: string | null;
  semantic_override?: string | null;
  is_identifier?: boolean;
  is_sensitive?: boolean;
  missing_count: number;
  null_pct?: number;
  invalid_count: number;
  unique_count: number;
  duplicate_count?: number;
  stats: Record<string, unknown>;
  distribution?: Record<string, unknown>;
}

interface RawDataset {
  id: string;
  organization_id: string;
  project_id: string;
  name: string;
  description?: string | null;
  original_filename?: string;
  file_type: string;
  size_bytes?: number;
  selected_sheet?: string | null;
  available_sheets?: DatasetSheetInfo[];
  row_count: number;
  column_count: number;
  duplicate_count: number;
  completeness_pct: number;
  owner_name: string;
  status: Dataset["status"];
  error_message?: string | null;
  parent_dataset_id?: string | null;
  version_number?: number;
  columns: RawDatasetColumn[];
  rows: DatasetRow[];
  summary_stats?: Record<string, unknown>;
  quality_report?: Record<string, unknown>;
  source_metadata?: Record<string, unknown>;
  uploaded_at: string;
  updated_at?: string;
}

interface RawAnalysis {
  id: string;
  dataset_id: string;
  dataset_name: string;
  thread_id?: string | null;
  name: string;
  operation: string;
  question?: string | null;
  is_saved?: boolean;
  filters?: DatasetFilterRule[];
  metrics?: Record<string, unknown>;
  chart_spec?: SmartChartSpec | null;
  structured_answer?: StructuredDatasetAnswer | null;
  calculated_summary: string;
  ai_explanation: string | null;
  explanation_status: string;
  status: "completed" | "failed";
  created_at: string;
}

interface RawQAThread {
  id: string;
  dataset_id: string;
  project_id: string;
  title: string;
  secondary_dataset_ids: string[];
  messages: Array<{
    id: string;
    thread_id: string;
    role: string;
    content: string;
    structured_payload?: StructuredDatasetAnswer | null;
    chart_spec?: SmartChartSpec | null;
    analysis_id?: string | null;
    created_at: string;
  }>;
  updated_at: string;
}

function asNum(val: unknown): number | undefined {
  return typeof val === "number" ? val : undefined;
}

function mapDataset(raw: RawDataset): Dataset {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    name: raw.name,
    description: raw.description ?? null,
    originalFilename: raw.original_filename,
    fileType: raw.file_type,
    sizeBytes: raw.size_bytes,
    selectedSheet: raw.selected_sheet ?? null,
    availableSheets: raw.available_sheets ?? [],
    rowCount: raw.row_count,
    columnCount: raw.column_count,
    duplicateCount: raw.duplicate_count,
    completenessPct: raw.completeness_pct,
    ownerName: raw.owner_name,
    status: raw.status,
    errorMessage: raw.error_message ?? null,
    parentDatasetId: raw.parent_dataset_id ?? null,
    versionNumber: raw.version_number ?? 1,
    columns: raw.columns.map((c) => ({
      name: c.name,
      inferredType: c.inferred_type,
      semanticType: c.semantic_type ?? null,
      semanticOverride: c.semantic_override ?? null,
      isIdentifier: Boolean(c.is_identifier),
      isSensitive: Boolean(c.is_sensitive),
      missingCount: c.missing_count,
      nullPct: c.null_pct ?? 0,
      invalidCount: c.invalid_count,
      uniqueCount: c.unique_count,
      duplicateCount: c.duplicate_count ?? 0,
      mean: asNum(c.stats.mean),
      median: asNum(c.stats.median),
      min: asNum(c.stats.min),
      max: asNum(c.stats.max),
      stdDev: asNum(c.stats.std_dev),
      sum: asNum(c.stats.sum),
      stats: c.stats,
      distribution: c.distribution ?? {},
    })),
    rows: raw.rows,
    summaryStats: raw.summary_stats ?? {},
    qualityReport: raw.quality_report ?? {},
    sourceMetadata: raw.source_metadata ?? {},
    uploadedAt: raw.uploaded_at,
    updatedAt: raw.updated_at,
  };
}

function mapAnalysis(raw: RawAnalysis): DatasetAnalysis {
  return {
    id: raw.id,
    datasetId: raw.dataset_id,
    datasetName: raw.dataset_name,
    threadId: raw.thread_id ?? null,
    name: raw.name,
    operation: raw.operation,
    question: raw.question ?? null,
    isSaved: Boolean(raw.is_saved),
    filters: raw.filters ?? [],
    metrics: raw.metrics ?? {},
    chartSpec: raw.chart_spec ?? null,
    structuredAnswer: raw.structured_answer ?? null,
    calculatedSummary: raw.calculated_summary,
    explanation:
      raw.ai_explanation ??
      raw.structured_answer?.explanation ??
      `Calculated deterministically (${raw.explanation_status}).`,
    explanationStatus: raw.explanation_status,
    status: raw.status,
    createdAt: raw.created_at,
    isDemoExplanation: false,
  };
}

function mapThread(raw: RawQAThread): DatasetQAThread {
  return {
    id: raw.id,
    datasetId: raw.dataset_id,
    projectId: raw.project_id,
    title: raw.title,
    secondaryDatasetIds: raw.secondary_dataset_ids,
    messages: raw.messages.map((m) => ({
      id: m.id,
      threadId: m.thread_id,
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
      structuredPayload: m.structured_payload ?? null,
      chartSpec: m.chart_spec ?? null,
      analysisId: m.analysis_id ?? null,
      createdAt: m.created_at,
    })),
    updatedAt: raw.updated_at,
  };
}

export interface DatasetPreviewDto {
  items: Array<Record<string, string | number | boolean | null>>;
  total: number;
  page: number;
  page_size: number;
}

export interface DatasetStatisticsDto {
  columns: Array<{
    name: string;
    inferred_type: string;
    semantic_type?: string | null;
    stats: Record<string, unknown>;
    distribution?: Record<string, unknown>;
  }>;
  summary_stats: Record<string, unknown>;
}

export const analyticsService = {
  async list(organizationId: string): Promise<Dataset[]> {
    const raw = await apiClient.request<RawDataset[]>("/analytics/datasets", {
      organizationId,
    });
    return raw.map(mapDataset);
  },

  async get(organizationId: string, datasetId: string): Promise<Dataset> {
    const raw = await apiClient.request<RawDataset>(
      `/analytics/datasets/${datasetId}`,
      { organizationId },
    );
    return mapDataset(raw);
  },

  async remove(organizationId: string, datasetId: string): Promise<void> {
    await apiClient.request(`/analytics/datasets/${datasetId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async retry(organizationId: string, datasetId: string): Promise<Dataset> {
    const raw = await apiClient.request<RawDataset>(
      `/analytics/datasets/${datasetId}/retry`,
      { method: "POST", organizationId },
    );
    return mapDataset(raw);
  },

  async selectSheet(
    organizationId: string,
    datasetId: string,
    sheetName: string,
  ): Promise<Dataset> {
    const raw = await apiClient.request<RawDataset>(
      `/analytics/datasets/${datasetId}/select-sheet`,
      { method: "POST", organizationId, body: { sheet_name: sheetName } },
    );
    return mapDataset(raw);
  },

  async updateColumn(
    organizationId: string,
    datasetId: string,
    columnName: string,
    patch: { semanticOverride?: string | null; isIdentifier?: boolean; isSensitive?: boolean },
  ): Promise<Dataset> {
    const raw = await apiClient.request<RawDataset>(
      `/analytics/datasets/${datasetId}/columns/${encodeURIComponent(columnName)}`,
      {
        method: "PATCH",
        organizationId,
        body: {
          ...(patch.semanticOverride !== undefined ? { semantic_override: patch.semanticOverride } : {}),
          ...(patch.isIdentifier !== undefined ? { is_identifier: patch.isIdentifier } : {}),
          ...(patch.isSensitive !== undefined ? { is_sensitive: patch.isSensitive } : {}),
        },
      },
    );
    return mapDataset(raw);
  },

  async cleanDataset(
    organizationId: string,
    datasetId: string,
    input: {
      name?: string;
      dropDuplicates?: boolean;
      trimStrings?: boolean;
      fillNumericMedian?: boolean;
      fillCategoricalUnknown?: boolean;
      dropRowsMissingRequired?: string[];
    },
  ): Promise<Dataset> {
    const raw = await apiClient.request<RawDataset>(
      `/analytics/datasets/${datasetId}/clean`,
      {
        method: "POST",
        organizationId,
        body: {
          name: input.name,
          drop_duplicates: input.dropDuplicates ?? true,
          trim_strings: input.trimStrings ?? true,
          fill_numeric_median: input.fillNumericMedian ?? false,
          fill_categorical_unknown: input.fillCategoricalUnknown ?? false,
          drop_rows_missing_required: input.dropRowsMissingRequired ?? [],
        },
      },
    );
    return mapDataset(raw);
  },

  async compareOrMerge(
    organizationId: string,
    input: {
      leftDatasetId: string;
      rightDatasetId: string;
      mode: "compare" | "append" | "join";
      joinKey?: string;
      joinType?: "inner" | "left" | "outer";
      mergedName?: string;
    },
  ): Promise<{ compatibility: Record<string, unknown>; mergedDataset: Dataset | null }> {
    const raw = await apiClient.request<{
      compatibility: Record<string, unknown>;
      merged_dataset: RawDataset | null;
    }>("/analytics/datasets/compare-or-merge", {
      method: "POST",
      organizationId,
      body: {
        left_dataset_id: input.leftDatasetId,
        right_dataset_id: input.rightDatasetId,
        mode: input.mode,
        join_key: input.joinKey,
        join_type: input.joinType ?? "inner",
        merged_name: input.mergedName,
      },
      timeoutMs: 60_000,
    });
    return {
      compatibility: raw.compatibility,
      mergedDataset: raw.merged_dataset ? mapDataset(raw.merged_dataset) : null,
    };
  },

  async importFromDocument(
    organizationId: string,
    documentId: string,
    name?: string,
  ): Promise<Dataset> {
    const qs = name ? `?name=${encodeURIComponent(name)}` : "";
    const raw = await apiClient.request<RawDataset>(
      `/analytics/datasets/from-document/${documentId}${qs}`,
      { method: "POST", organizationId, timeoutMs: 60_000 },
    );
    return mapDataset(raw);
  },

  async download(
    organizationId: string,
    datasetId: string,
    filename: string,
    asCsv = false,
  ): Promise<void> {
    await apiClient.downloadFile(
      `/analytics/datasets/${datasetId}/download?as_csv=${String(asCsv)}`,
      asCsv ? `${filename.replace(/\.[^.]+$/, "")}.csv` : filename,
      { organizationId },
    );
  },

  async getPreview(
    organizationId: string,
    datasetId: string,
    params: {
      page?: number;
      pageSize?: number;
      search?: string;
      sortBy?: string;
      sortDir?: "asc" | "desc";
      filterCol?: string;
      filterVal?: string;
    } = {},
  ): Promise<DatasetPreviewDto> {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set("page", String(params.page));
    if (params.pageSize) searchParams.set("page_size", String(params.pageSize));
    if (params.search?.trim()) searchParams.set("search", params.search.trim());
    if (params.sortBy) {
      searchParams.set("sort_by", params.sortBy);
      searchParams.set("sort_dir", params.sortDir ?? "asc");
    }
    if (params.filterCol && params.filterVal?.trim()) {
      searchParams.set("filter_col", params.filterCol);
      searchParams.set("filter_val", params.filterVal.trim());
    }
    const qs = searchParams.toString();
    return apiClient.request<DatasetPreviewDto>(
      `/analytics/datasets/${datasetId}/preview${qs ? `?${qs}` : ""}`,
      { organizationId },
    );
  },

  async getStatistics(
    organizationId: string,
    datasetId: string,
  ): Promise<DatasetStatisticsDto> {
    return apiClient.request<DatasetStatisticsDto>(
      `/analytics/datasets/${datasetId}/statistics`,
      { organizationId },
    );
  },

  async getCharts(
    organizationId: string,
    datasetId: string,
    params: {
      chartType: string;
      xColumn: string;
      yColumn?: string;
      groupColumn?: string;
      agg?: string;
    },
  ): Promise<SmartChartSpec> {
    const searchParams = new URLSearchParams({
      chart_type: params.chartType,
      x_column: params.xColumn,
    });
    if (params.yColumn) searchParams.set("y_column", params.yColumn);
    if (params.groupColumn) searchParams.set("group_column", params.groupColumn);
    if (params.agg) searchParams.set("agg", params.agg);
    return apiClient.request<SmartChartSpec>(
      `/analytics/datasets/${datasetId}/charts?${searchParams.toString()}`,
      { organizationId },
    );
  },

  async exportChart(
    organizationId: string,
    datasetId: string,
    params: {
      chartType: string;
      xColumn: string;
      yColumn?: string;
      groupColumn?: string;
      agg?: string;
      format: "png" | "svg" | "csv";
      title?: string;
    },
  ): Promise<void> {
    const sp = new URLSearchParams({
      chart_type: params.chartType,
      x_column: params.xColumn,
      format: params.format,
    });
    if (params.yColumn) sp.set("y_column", params.yColumn);
    if (params.groupColumn) sp.set("group_column", params.groupColumn);
    if (params.agg) sp.set("agg", params.agg);
    if (params.title) sp.set("title", params.title);
    await apiClient.downloadFile(
      `/analytics/datasets/${datasetId}/charts/export?${sp.toString()}`,
      `chart_${params.chartType}.${params.format}`,
      { organizationId },
    );
  },

  async uploadFile(
    organizationId: string,
    input: { file: File; projectId: string; name?: string; description?: string },
  ): Promise<Dataset> {
    const formData = new FormData();
    formData.append("file", input.file);
    formData.append("project_id", input.projectId);
    if (input.name) formData.append("name", input.name);
    if (input.description) formData.append("description", input.description);
    const raw = await apiClient.request<RawDataset>("/analytics/datasets/upload", {
      method: "POST",
      organizationId,
      body: formData,
      timeoutMs: 90_000,
    });
    return mapDataset(raw);
  },

  async listThreads(organizationId: string, datasetId: string): Promise<DatasetQAThread[]> {
    const raw = await apiClient.request<RawQAThread[]>(
      `/analytics/datasets/${datasetId}/threads`,
      { organizationId },
    );
    return raw.map(mapThread);
  },

  async createThread(
    organizationId: string,
    datasetId: string,
    input: { title: string; secondaryDatasetIds?: string[] },
  ): Promise<DatasetQAThread> {
    const raw = await apiClient.request<RawQAThread>(
      `/analytics/datasets/${datasetId}/threads`,
      {
        method: "POST",
        organizationId,
        body: {
          title: input.title,
          secondary_dataset_ids: input.secondaryDatasetIds ?? [],
        },
      },
    );
    return mapThread(raw);
  },

  async listAnalyses(organizationId: string): Promise<DatasetAnalysis[]> {
    const raw = await apiClient.request<RawAnalysis[]>("/analytics/analyses", {
      organizationId,
    });
    return raw.map(mapAnalysis);
  },

  async updateAnalysis(
    organizationId: string,
    analysisId: string,
    patch: { name?: string; isSaved?: boolean },
  ): Promise<DatasetAnalysis> {
    const raw = await apiClient.request<RawAnalysis>(`/analytics/analyses/${analysisId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.isSaved !== undefined ? { is_saved: patch.isSaved } : {}),
      },
    });
    return mapAnalysis(raw);
  },

  async runAnalysis(
    organizationId: string,
    datasetId: string,
    input: {
      name?: string;
      operation: string;
      columns?: string[];
      groupBy?: string;
      secondaryGroup?: string;
      metric?: string;
      dateColumn?: string;
      granularity?: string;
      agg?: string;
      limit?: number;
      filters?: DatasetFilterRule[];
      isSaved?: boolean;
    },
  ): Promise<DatasetAnalysis> {
    const raw = await apiClient.request<RawAnalysis>(
      `/analytics/datasets/${datasetId}/analyses`,
      {
        method: "POST",
        organizationId,
        body: {
          ...(input.name ? { name: input.name } : {}),
          operation: input.operation,
          columns: input.columns ?? [],
          ...(input.groupBy ? { group_by: input.groupBy } : {}),
          ...(input.secondaryGroup ? { secondary_group: input.secondaryGroup } : {}),
          ...(input.metric ? { metric: input.metric } : {}),
          ...(input.dateColumn ? { date_column: input.dateColumn } : {}),
          ...(input.granularity ? { granularity: input.granularity } : {}),
          ...(input.agg ? { agg: input.agg } : {}),
          ...(input.limit ? { limit: input.limit } : {}),
          filters: input.filters ?? [],
          is_saved: Boolean(input.isSaved),
        },
      },
    );
    return mapAnalysis(raw);
  },

  async ask(
    organizationId: string,
    datasetId: string,
    question: string,
    opts?: {
      threadId?: string;
      secondaryDatasetIds?: string[];
      filters?: DatasetFilterRule[];
    },
  ): Promise<DatasetAnalysis> {
    const raw = await apiClient.request<RawAnalysis>(
      `/analytics/datasets/${datasetId}/query`,
      {
        method: "POST",
        organizationId,
        body: {
          question,
          include_ai_explanation: true,
          ...(opts?.threadId ? { thread_id: opts.threadId } : {}),
          ...(opts?.secondaryDatasetIds ? { secondary_dataset_ids: opts.secondaryDatasetIds } : {}),
          ...(opts?.filters ? { filters: opts.filters } : {}),
        },
        timeoutMs: 60_000,
      },
    );
    return mapAnalysis(raw);
  },
};
