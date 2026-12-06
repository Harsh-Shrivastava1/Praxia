import { apiClient } from "@/lib/apiClient";
import type { DashboardWidget, InsightsDashboard, Report } from "@/types/entities";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RawDashboard {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  date_range: "7d" | "30d" | "90d";
  widgets: Array<{
    id: string;
    title: string;
    type: DashboardWidget["type"];
    span: 1 | 2 | 3;
    data_source?: string;
    config?: Record<string, unknown>;
    metric_value?: string | null;
    metric_delta?: string | null;
    description: string;
    data_source_label: string;
  }>;
  updated_at: string;
}

interface RawReport {
  id: string;
  organization_id: string;
  project_id: string | null;
  title: string;
  report_type: Report["reportType"];
  source_module: Report["sourceModule"];
  source_references?: Array<{ module: string; resource_id: string }>;
  owner_name: string;
  status: Report["status"];
  sections: Report["sections"];
  references: string[];
  created_at: string;
}

function mapDashboard(raw: RawDashboard): InsightsDashboard {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    name: raw.name,
    description: raw.description,
    dateRange: raw.date_range,
    widgets: raw.widgets.map((w) => ({
      id: w.id,
      title: w.title,
      type: w.type,
      span: w.span,
      dataSource: w.data_source,
      config: w.config,
      metricValue: w.metric_value ?? undefined,
      metricDelta: w.metric_delta ?? undefined,
      description: w.description,
      dataSourceLabel: w.data_source_label,
    })),
    updatedAt: raw.updated_at,
  };
}

function mapReport(raw: RawReport): Report {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    title: raw.title,
    reportType: raw.report_type,
    sourceModule: raw.source_module,
    sourceReferences: (raw.source_references ?? []).map((ref) => ({
      module: ref.module,
      resourceId: ref.resource_id,
    })),
    ownerName: raw.owner_name,
    status: raw.status,
    sections: raw.sections,
    references: raw.references,
    createdAt: raw.created_at,
  };
}

export const reportService = {
  async getWorkspaceMetrics(organizationId: string): Promise<{
    projects: number;
    documents: number;
    datasets: number;
    research: number;
    agents: number;
    workflows: number;
    reports: number;
    workflow_executions: number;
    agent_executions: number;
    module_mix: Array<{ name: string; value: number }>;
  }> {
    return apiClient.request("/dashboards/workspace-metrics", { organizationId });
  },

  async listDashboards(organizationId: string): Promise<InsightsDashboard[]> {
    const raw = await apiClient.request<RawDashboard[]>("/dashboards", { organizationId });
    return raw.map(mapDashboard);
  },

  async createDashboard(
    organizationId: string,
    input: { name: string; description: string; dateRange: "7d" | "30d" | "90d" },
  ): Promise<InsightsDashboard> {
    const raw = await apiClient.request<RawDashboard>("/dashboards", {
      method: "POST",
      organizationId,
      body: {
        name: input.name,
        description: input.description,
        date_range: input.dateRange,
        widgets: [],
      },
    });
    return mapDashboard(raw);
  },

  async updateDashboard(
    organizationId: string,
    dashboardId: string,
    patch: Partial<InsightsDashboard>,
  ): Promise<InsightsDashboard> {
    const raw = await apiClient.request<RawDashboard>(`/dashboards/${dashboardId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.dateRange !== undefined ? { date_range: patch.dateRange } : {}),
        ...(patch.widgets !== undefined
          ? {
              widgets: patch.widgets.map((w, idx) => ({
                ...(UUID_REGEX.test(w.id) ? { id: w.id } : {}),
                title: w.title,
                type: w.type,
                span: w.span,
                position_x: idx,
                position_y: 0,
                data_source: w.dataSource ?? "workspace",
                config: w.config ?? {},
                metric_value: w.metricValue,
                metric_delta: w.metricDelta,
                description: w.description,
                data_source_label: w.dataSourceLabel,
              })),
            }
          : {}),
      },
    });
    return mapDashboard(raw);
  },

  async deleteDashboard(organizationId: string, dashboardId: string): Promise<void> {
    await apiClient.request(`/dashboards/${dashboardId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async listReports(organizationId: string): Promise<Report[]> {
    const raw = await apiClient.request<RawReport[]>("/reports", { organizationId });
    return raw.map(mapReport);
  },

  async createReport(
    organizationId: string,
    input: {
      title: string;
      reportType: Report["reportType"];
      sourceModule: Report["sourceModule"];
      projectId: string | null;
      sections: Report["sections"];
      selectedSections?: Report["sections"][number]["kind"][];
      sourceReferences?: Array<{ module: string; resourceId: string }>;
      useAiNarrative?: boolean;
    },
  ): Promise<Report> {
    const raw = await apiClient.request<RawReport>("/reports", {
      method: "POST",
      organizationId,
      body: {
        title: input.title,
        report_type: input.reportType,
        source_module: input.sourceModule,
        project_id: input.projectId,
        source_references: (input.sourceReferences ?? []).map((ref) => ({
          module: ref.module,
          resource_id: ref.resourceId,
        })),
        sections: input.sections.map((s) => ({
          kind: s.kind,
          title: s.title,
          content: s.content,
        })),
        selected_sections: input.selectedSections ?? [],
        generate_immediately: input.sections.length === 0,
        use_ai_narrative: Boolean(input.useAiNarrative),
      },
      timeoutMs: 60_000,
    });
    return mapReport(raw);
  },

  async exportReport(
    organizationId: string,
    reportId: string,
    title: string,
    format: "pdf" | "docx" | "csv" | "xlsx" | "zip",
  ): Promise<void> {
    const safeName = title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "report";
    await apiClient.downloadFile(
      `/reports/${reportId}/export?format=${format}`,
      `${safeName}.${format}`,
      { organizationId },
    );
  },

  async listExports(
    organizationId: string,
    reportId: string,
  ): Promise<
    Array<{
      id: string;
      reportId: string;
      exportFormat: string;
      filename: string;
      sizeBytes: number;
      createdAt: string;
    }>
  > {
    const raw = await apiClient.request<
      Array<{
        id: string;
        report_id: string;
        export_format: string;
        filename: string;
        size_bytes: number;
        created_at: string;
      }>
    >(`/reports/${reportId}/exports`, { organizationId });
    return raw.map((r) => ({
      id: r.id,
      reportId: r.report_id,
      exportFormat: r.export_format,
      filename: r.filename,
      sizeBytes: r.size_bytes,
      createdAt: r.created_at,
    }));
  },
};
