import { API_BASE_URL, ApiClientError, apiClient, getAccessToken } from "@/lib/apiClient";
import type {
  Document,
  DocumentComparison,
  DocumentFolder,
  DocumentFormat,
  DocumentSearchHit,
  DocumentStructuredPreview,
} from "@/types/entities";

interface RawFolder {
  id: string;
  organization_id: string;
  project_id: string;
  parent_folder_id: string | null;
  name: string;
  created_at: string;
}

interface RawDocument {
  id: string;
  organization_id: string;
  project_id: string;
  folder_id: string | null;
  title: string;
  filename: string;
  format: DocumentFormat;
  size_bytes: number;
  owner_name: string;
  category: string;
  tags: string[];
  status: Document["status"];
  embedding_status?: string;
  error_message?: string | null;
  mime_type?: string;
  page_count: number;
  ocr_applied: boolean;
  summary: string;
  key_points: string[];
  entities: Array<{ label: string; value: string; type: string }>;
  outline: Array<{ title: string; page: number }>;
  preview_pages: Array<{ page: number; content: string }>;
  uploaded_at: string;
  updated_at: string;
}

function mapFolder(raw: RawFolder): DocumentFolder {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    parentId: raw.parent_folder_id,
    name: raw.name,
    createdAt: raw.created_at,
  };
}

function mapDocument(raw: RawDocument): Document {
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    folderId: raw.folder_id,
    title: raw.title,
    filename: raw.filename,
    mimeType: raw.mime_type,
    format: raw.format,
    sizeBytes: raw.size_bytes,
    ownerName: raw.owner_name,
    category: raw.category,
    tags: raw.tags,
    status: raw.status,
    embeddingStatus: raw.embedding_status,
    errorMessage: raw.error_message ?? null,
    pageCount: raw.page_count,
    ocrApplied: raw.ocr_applied,
    summary: raw.summary,
    keyPoints: raw.key_points,
    entities: raw.entities,
    outline: raw.outline,
    previewPages: raw.preview_pages,
    uploadedAt: raw.uploaded_at,
    updatedAt: raw.updated_at,
  };
}

export const documentService = {
  async listFolders(organizationId: string): Promise<DocumentFolder[]> {
    const raw = await apiClient.request<RawFolder[]>("/documents/folders", { organizationId });
    return raw.map(mapFolder);
  },

  async createFolder(
    organizationId: string,
    input: { projectId: string; name: string; parentId?: string | null },
  ): Promise<DocumentFolder> {
    const raw = await apiClient.request<RawFolder>("/documents/folders", {
      method: "POST",
      organizationId,
      body: {
        project_id: input.projectId,
        parent_folder_id: input.parentId ?? null,
        name: input.name,
      },
    });
    return mapFolder(raw);
  },

  async renameFolder(
    organizationId: string,
    folderId: string,
    name: string,
  ): Promise<DocumentFolder> {
    const raw = await apiClient.request<RawFolder>(`/documents/folders/${folderId}`, {
      method: "PATCH",
      organizationId,
      body: { name },
    });
    return mapFolder(raw);
  },

  async deleteFolder(organizationId: string, folderId: string): Promise<void> {
    await apiClient.request(`/documents/folders/${folderId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async list(organizationId: string): Promise<Document[]> {
    const res = await apiClient.request<{ items: RawDocument[] }>(
      "/documents?page=1&page_size=100",
      { organizationId },
    );
    return res.items.map(mapDocument);
  },

  async get(organizationId: string, documentId: string): Promise<Document> {
    const raw = await apiClient.request<RawDocument>(`/documents/${documentId}`, {
      organizationId,
    });
    return mapDocument(raw);
  },

  async uploadFile(
    organizationId: string,
    input: {
      file: File;
      projectId: string;
      folderId: string | null;
      category?: string;
    },
  ): Promise<Document> {
    const formData = new FormData();
    formData.append("file", input.file);
    formData.append("project_id", input.projectId);
    if (input.folderId) {
      formData.append("folder_id", input.folderId);
    }
    if (input.category) {
      formData.append("category", input.category);
    }
    const raw = await apiClient.request<RawDocument>("/documents/upload", {
      method: "POST",
      organizationId,
      body: formData,
      timeoutMs: 60_000,
    });
    return mapDocument(raw);
  },

  async move(
    organizationId: string,
    documentId: string,
    folderId: string | null,
  ): Promise<Document> {
    const raw = await apiClient.request<RawDocument>(`/documents/${documentId}/move`, {
      method: "POST",
      organizationId,
      body: { folder_id: folderId },
    });
    return mapDocument(raw);
  },

  async remove(organizationId: string, documentId: string): Promise<void> {
    await apiClient.request(`/documents/${documentId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async getDownloadUrl(
    organizationId: string,
    documentId: string,
  ): Promise<{ filename: string; download_url: string; mime_type: string }> {
    return apiClient.request(`/documents/${documentId}/download`, {
      organizationId,
    });
  },

  async downloadFile(organizationId: string, documentId: string): Promise<void> {
    const info = await documentService.getDownloadUrl(organizationId, documentId);
    const baseOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/, "");
    const resolvedUrl = info.download_url.startsWith("http")
      ? info.download_url
      : `${baseOrigin}${info.download_url}`;
    const isSameOrigin = !info.download_url.startsWith("http") || resolvedUrl.startsWith(baseOrigin);
    if (isSameOrigin) {
      const relativePath = resolvedUrl.startsWith(API_BASE_URL)
        ? resolvedUrl.slice(API_BASE_URL.length)
        : info.download_url.replace(/^\/api\/v1/, "");
      await apiClient.downloadFile(relativePath, info.filename || "document", {
        organizationId,
      });
      return;
    }
    const response = await fetch(resolvedUrl);
    if (!response.ok) {
      throw new ApiClientError({
        code: "DOWNLOAD_FAILED",
        message: `Failed to download document (${String(response.status)})`,
        status: response.status,
      });
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = info.filename || "document";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async summarize(organizationId: string, documentId: string): Promise<Document> {
    const raw = await apiClient.request<RawDocument>(
      `/documents/${documentId}/summarize`,
      {
        method: "POST",
        organizationId,
        timeoutMs: 60_000,
      },
    );
    return mapDocument(raw);
  },

  async extract(
    organizationId: string,
    documentId: string,
    fields: string[] = ["dates", "obligations", "parties", "amounts", "risks"],
  ): Promise<{ entities: Array<{ label: string; value: string; type: string }> }> {
    return apiClient.request(`/documents/${documentId}/extract`, {
      method: "POST",
      organizationId,
      body: { fields },
      timeoutMs: 60_000,
    });
  },

  async ask(
    organizationId: string,
    documentId: string,
    question: string,
    conversationId?: string,
  ): Promise<{
    answer: string;
    citations: Array<{ page: number; excerpt: string }>;
    conversationId?: string;
    isDemoResponse: boolean;
  }> {
    const res = await apiClient.request<{
      answer: string;
      citations: Array<{ page: number; excerpt: string }>;
      conversation_id?: string;
    }>(`/documents/${documentId}/chat`, {
      method: "POST",
      organizationId,
      body: {
        question,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      },
      timeoutMs: 60_000,
    });
    return {
      answer: res.answer,
      citations: res.citations,
      conversationId: res.conversation_id,
      isDemoResponse: false,
    };
  },

  async compare(
    organizationId: string,
    leftId: string,
    rightId: string,
  ): Promise<DocumentComparison> {
    const res = await apiClient.request<{
      left_document_id: string;
      right_document_id: string;
      summary_of_changes: string;
      differences: Array<{ topic: string; left_text: string; right_text: string }>;
      similarities: string[];
    }>("/documents/compare", {
      method: "POST",
      organizationId,
      body: { left_document_id: leftId, right_document_id: rightId },
      timeoutMs: 60_000,
    });
    return {
      leftDocumentId: res.left_document_id,
      rightDocumentId: res.right_document_id,
      summaryOfChanges: res.summary_of_changes,
      differences: res.differences.map((d) => ({
        topic: d.topic,
        leftText: d.left_text,
        rightText: d.right_text,
      })),
      similarities: res.similarities,
      isDemoResponse: false,
    };
  },

  async searchKnowledge(
    organizationId: string,
    query: string,
  ): Promise<DocumentSearchHit[]> {
    const res = await apiClient.request<
      Array<{
        document_id: string;
        filename: string;
        page_number: number;
        excerpt: string;
        relevance_score: number;
      }>
    >(`/documents/search?q=${encodeURIComponent(query)}`, { organizationId });
    return res.map((h) => ({
      documentId: h.document_id,
      filename: h.filename,
      pageNumber: h.page_number,
      excerpt: h.excerpt,
      relevanceScore: h.relevance_score,
      isSampleCitation: false,
    }));
  },

  async getStructuredPreview(
    organizationId: string,
    documentId: string,
    opts?: {
      page?: number;
      pageSize?: number;
      search?: string;
      sortBy?: string;
      sortDir?: "asc" | "desc";
      filterCol?: string;
      filterVal?: string;
      sheetName?: string;
    },
  ): Promise<DocumentStructuredPreview> {
    const params = new URLSearchParams();
    if (opts?.page) params.set("page", String(opts.page));
    if (opts?.pageSize) params.set("page_size", String(opts.pageSize));
    if (opts?.search?.trim()) params.set("search", opts.search.trim());
    if (opts?.sortBy) params.set("sort_by", opts.sortBy);
    if (opts?.sortDir) params.set("sort_dir", opts.sortDir);
    if (opts?.filterCol && opts.filterCol !== "none") params.set("filter_col", opts.filterCol);
    if (opts?.filterVal?.trim()) params.set("filter_val", opts.filterVal.trim());
    if (opts?.sheetName) params.set("sheet_name", opts.sheetName);

    const raw = await apiClient.request<{
      viewer_type: DocumentStructuredPreview["viewerType"];
      file_format: string;
      filename: string;
      mime_type: string;
      linked_dataset_id?: string | null;
      selected_sheet?: string | null;
      available_sheets?: DocumentStructuredPreview["availableSheets"];
      summary: {
        row_count: number | null;
        column_count: number | null;
        missing_count: number | null;
        duplicate_count: number | null;
        completeness_pct: number | null;
        quality_score: number | null;
        processing_status: string;
        file_format: string;
        size_bytes: number;
        description: string;
      };
      columns?: Array<{
        name: string;
        inferred_type: "string" | "number" | "date" | "boolean";
        semantic_type?: string | null;
        is_identifier?: boolean;
        is_sensitive?: boolean;
        missing_count: number;
        null_pct?: number;
        unique_count: number;
        duplicate_count?: number;
      }>;
      rows?: DocumentStructuredPreview["rows"];
      pagination?: {
        page: number;
        page_size: number;
        total: number;
        total_pages: number;
      };
      json_data?: unknown;
      total_items?: number;
      xml_tree?: DocumentStructuredPreview["xmlTree"];
      docx_blocks?: DocumentStructuredPreview["docxBlocks"];
      text_content?: string;
      text_truncated?: boolean;
      page_count?: number;
      pages?: Array<{ page: number; content: string }>;
      outline?: Array<{ title: string; page: number }>;
      image_meta?: { width?: number; height?: number };
    }>(`/documents/${documentId}/structured-preview?${params.toString()}`, {
      organizationId,
    });

    return {
      viewerType: raw.viewer_type,
      fileFormat: raw.file_format,
      filename: raw.filename,
      mimeType: raw.mime_type,
      linkedDatasetId: raw.linked_dataset_id ?? null,
      selectedSheet: raw.selected_sheet ?? null,
      availableSheets: raw.available_sheets ?? [],
      summary: {
        rowCount: raw.summary.row_count,
        columnCount: raw.summary.column_count,
        missingCount: raw.summary.missing_count,
        duplicateCount: raw.summary.duplicate_count,
        completenessPct: raw.summary.completeness_pct,
        qualityScore: raw.summary.quality_score,
        processingStatus: raw.summary.processing_status,
        fileFormat: raw.summary.file_format,
        sizeBytes: raw.summary.size_bytes,
        description: raw.summary.description,
      },
      columns: raw.columns?.map((c) => ({
        name: c.name,
        inferredType: c.inferred_type,
        semanticType: c.semantic_type ?? null,
        isIdentifier: c.is_identifier ?? false,
        isSensitive: c.is_sensitive ?? false,
        missingCount: c.missing_count,
        nullPct: c.null_pct,
        uniqueCount: c.unique_count,
        duplicateCount: c.duplicate_count,
      })),
      rows: raw.rows,
      pagination: raw.pagination
        ? {
            page: raw.pagination.page,
            pageSize: raw.pagination.page_size,
            total: raw.pagination.total,
            totalPages: raw.pagination.total_pages,
          }
        : undefined,
      jsonData: raw.json_data,
      totalItems: raw.total_items,
      xmlTree: raw.xml_tree,
      docxBlocks: raw.docx_blocks,
      textContent: raw.text_content,
      textTruncated: raw.text_truncated,
      pageCount: raw.page_count,
      pages: raw.pages,
      outline: raw.outline,
      imageMeta: raw.image_meta,
    };
  },

  async fetchRawBlobUrl(organizationId: string, documentId: string): Promise<string> {
    const token = getAccessToken();
    const res = await fetch(`${API_BASE_URL}/documents/${documentId}/raw`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "X-Organization-Id": organizationId,
      },
    });
    if (!res.ok) {
      throw new ApiClientError({
        code: "RAW_PREVIEW_FAILED",
        message: `Unable to load inline file content (${String(res.status)})`,
        status: res.status,
      });
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
};
