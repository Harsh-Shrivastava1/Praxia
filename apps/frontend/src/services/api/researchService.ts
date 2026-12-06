import { apiClient } from "@/lib/apiClient";
import type {
  Research,
  ResearchFinding,
  ResearchPlanStep,
  ResearchSource,
} from "@/types/entities";

interface RawResearch {
  id: string;
  organization_id: string;
  project_id: string | null;
  title: string;
  topic: string;
  main_question: string;
  description: string;
  objective: string;
  scope: string;
  status: Research["status"] | "archived";
  plan?: Array<{
    id: string;
    subquestion: string;
    search_topics?: string[];
    status: ResearchPlanStep["status"];
  }>;
  sources?: Array<{
    id: string;
    research_id: string;
    title: string;
    domain: string;
    url: string;
    author?: string;
    published_at?: string;
    source_type?: ResearchSource["sourceType"];
    verification_status: string;
    notes?: string | null;
  }>;
  findings?: Array<{
    id: string;
    title: string;
    evidence: string;
    source_ids?: string[];
    verification_status: string;
  }>;
  notes?: Array<{ id: string; content: string }>;
  report?: {
    executive_summary?: string;
    introduction?: string;
    methodology?: string;
    findings?: string;
    analysis?: string;
    conclusion?: string;
    references?: string[];
  };
  updated_at: string;
}

function mapSourceVerification(
  status: string,
): ResearchSource["verificationStatus"] {
  if (status === "verified") return "verified";
  if (status === "partially_verified") return "partially_verified";
  if (status === "conflicting") return "conflicting";
  return "needs_review";
}

function mapFindingStatus(status: string): ResearchFinding["status"] {
  if (status === "verified" || status === "partially_verified") return "supported";
  if (status === "conflicting") return "conflicting";
  return "unverified";
}

function mapResearch(raw: RawResearch): Research {
  const rep = raw.report ?? {};
  return {
    id: raw.id,
    organizationId: raw.organization_id,
    projectId: raw.project_id,
    title: raw.title,
    question: raw.main_question,
    description: raw.description,
    objective: raw.objective,
    scope: raw.scope,
    status: raw.status === "archived" ? "completed" : raw.status,
    plan: (raw.plan ?? []).map((p) => ({
      id: p.id,
      subquestion: p.subquestion,
      searchTopics: p.search_topics ?? [],
      status: p.status,
    })),
    sources: (raw.sources ?? []).map((s) => ({
      id: s.id,
      researchId: s.research_id,
      title: s.title,
      domain: s.domain,
      url: s.url,
      author: s.author,
      publishedAt: s.published_at,
      sourceType: s.source_type ?? "industry_report",
      verificationStatus: mapSourceVerification(s.verification_status),
      notes: s.notes ?? "",
    })),
    findings: (raw.findings ?? []).map((f) => ({
      id: f.id,
      title: f.title,
      evidence: f.evidence,
      sourceIds: f.source_ids ?? [],
      status: mapFindingStatus(f.verification_status),
    })),
    notes: (raw.notes ?? []).map((n) => n.content).join("\n\n"),
    followUpQuestions: [],
    report: {
      executiveSummary: rep.executive_summary ?? "",
      introduction: rep.introduction ?? raw.description,
      methodology: rep.methodology ?? raw.scope,
      findings: rep.findings ?? "",
      analysis: rep.analysis ?? raw.objective,
      conclusion: rep.conclusion ?? "",
      references: rep.references ?? [],
    },
    updatedAt: raw.updated_at,
  };
}

export const researchService = {
  async list(organizationId: string): Promise<Research[]> {
    const raw = await apiClient.request<RawResearch[]>("/research", { organizationId });
    return raw.map(mapResearch);
  },

  async get(organizationId: string, researchId: string): Promise<Research> {
    const raw = await apiClient.request<RawResearch>(`/research/${researchId}`, {
      organizationId,
    });
    return mapResearch(raw);
  },

  async create(
    organizationId: string,
    input: {
      projectId: string | null;
      title: string;
      question: string;
      description: string;
      objective: string;
      scope: string;
    },
  ): Promise<Research> {
    const raw = await apiClient.request<RawResearch>("/research", {
      method: "POST",
      organizationId,
      body: {
        project_id: input.projectId,
        title: input.title,
        main_question: input.question,
        description: input.description,
        objective: input.objective,
        scope: input.scope,
      },
    });
    return mapResearch(raw);
  },

  async update(
    organizationId: string,
    researchId: string,
    patch: Partial<Research>,
  ): Promise<Research> {
    const raw = await apiClient.request<RawResearch>(`/research/${researchId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.question !== undefined ? { main_question: patch.question } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.objective !== undefined ? { objective: patch.objective } : {}),
        ...(patch.scope !== undefined ? { scope: patch.scope } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
      },
    });
    return mapResearch(raw);
  },

  async addSource(
    organizationId: string,
    researchId: string,
    input: {
      title: string;
      url?: string;
      documentId?: string;
      verificationStatus?: "verified" | "partially_verified" | "unverified" | "conflicting";
      excerpt?: string;
    },
  ): Promise<void> {
    await apiClient.request(`/research/${researchId}/sources`, {
      method: "POST",
      organizationId,
      body: {
        title: input.title,
        url: input.url ?? "",
        document_id: input.documentId ?? null,
        verification_status: input.verificationStatus ?? "unverified",
        excerpt: input.excerpt ?? "",
      },
    });
  },

  async addFinding(
    organizationId: string,
    researchId: string,
    input: {
      title: string;
      evidence: string;
      sourceIds?: string[];
      verificationStatus?: "verified" | "partially_verified" | "unverified" | "conflicting";
    },
  ): Promise<void> {
    await apiClient.request(`/research/${researchId}/findings`, {
      method: "POST",
      organizationId,
      body: {
        title: input.title,
        evidence: input.evidence,
        source_ids: input.sourceIds ?? [],
        verification_status: input.verificationStatus ?? "unverified",
      },
    });
  },

  async addPlanSubquestion(
    organizationId: string,
    researchId: string,
    subquestion: string,
    useAi = false,
  ): Promise<Research> {
    const raw = await apiClient.request<RawResearch>(`/research/${researchId}/plan`, {
      method: "POST",
      organizationId,
      body: {
        use_ai: useAi,
        subquestions: [{ question_text: subquestion, search_topics: [] }],
      },
      timeoutMs: 60_000,
    });
    return mapResearch(raw);
  },

  async generateAiPlan(
    organizationId: string,
    researchId: string,
  ): Promise<Research> {
    const raw = await apiClient.request<RawResearch>(`/research/${researchId}/plan`, {
      method: "POST",
      organizationId,
      body: { use_ai: true },
      timeoutMs: 60_000,
    });
    return mapResearch(raw);
  },

  async updateSource(
    organizationId: string,
    researchId: string,
    sourceId: string,
    patch: {
      title?: string;
      verificationStatus?: "verified" | "partially_verified" | "unverified" | "conflicting";
      excerpt?: string;
    },
  ): Promise<void> {
    await apiClient.request(`/research/${researchId}/sources/${sourceId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.verificationStatus !== undefined
          ? { verification_status: patch.verificationStatus }
          : {}),
        ...(patch.excerpt !== undefined ? { excerpt: patch.excerpt } : {}),
      },
    });
  },

  async deleteSource(
    organizationId: string,
    researchId: string,
    sourceId: string,
  ): Promise<void> {
    await apiClient.request(`/research/${researchId}/sources/${sourceId}`, {
      method: "DELETE",
      organizationId,
    });
  },

  async updateFinding(
    organizationId: string,
    researchId: string,
    findingId: string,
    patch: {
      title?: string;
      evidence?: string;
      sourceIds?: string[];
      verificationStatus?: "verified" | "partially_verified" | "unverified" | "conflicting";
      conflictNotes?: string;
    },
  ): Promise<void> {
    await apiClient.request(`/research/${researchId}/findings/${findingId}`, {
      method: "PATCH",
      organizationId,
      body: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.evidence !== undefined ? { evidence: patch.evidence } : {}),
        ...(patch.sourceIds !== undefined ? { source_ids: patch.sourceIds } : {}),
        ...(patch.verificationStatus !== undefined
          ? { verification_status: patch.verificationStatus }
          : {}),
        ...(patch.conflictNotes !== undefined ? { conflict_notes: patch.conflictNotes } : {}),
      },
    });
  },

  async addNote(
    organizationId: string,
    researchId: string,
    input: { title?: string; content: string },
  ): Promise<void> {
    await apiClient.request(`/research/${researchId}/notes`, {
      method: "POST",
      organizationId,
      body: {
        title: input.title ?? "Workspace Note",
        content: input.content,
      },
    });
  },

  async compileReport(
    organizationId: string,
    researchId: string,
    useAiSummary = false,
  ): Promise<void> {
    await apiClient.request(`/research/${researchId}/reports`, {
      method: "POST",
      organizationId,
      body: { use_ai_summary: useAiSummary },
      timeoutMs: 60_000,
    });
  },
};
