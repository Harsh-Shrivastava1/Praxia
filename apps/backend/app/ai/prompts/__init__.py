"""Versioned structured prompts isolating untrusted document/source text."""

from __future__ import annotations

from app.ai.guardrails import SYSTEM_INJECTION_GUARD, wrap_untrusted_text
from app.ai.providers.base import AIChatMessage


def build_document_qa_messages(
    *,
    filename: str,
    question: str,
    chunks: list[tuple[int | None, str]],
) -> list[AIChatMessage]:
    context_blocks = "\n\n".join(
        f"[Page {page or 1}]\n{wrap_untrusted_text(f'chunk_{idx}', text, max_chars=3000)}"
        for idx, (page, text) in enumerate(chunks, start=1)
    )
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "You are Praxia Docs Intelligence. Answer strictly using the provided document "
                "excerpts and cite page numbers like [Page X]. If the document excerpts do not "
                "contain enough evidence, state clearly what is missing."
            ),
        ),
        AIChatMessage(
            role="user",
            content=(f"Document: {filename}\nQuestion: {question}\n\nExcerpts:\n{context_blocks}"),
        ),
    ]


def build_document_summary_messages(*, filename: str, excerpt: str) -> list[AIChatMessage]:
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "Return valid JSON only with keys: "
                '{"summary": string, "key_points": string[], '
                '"entities": [{"label": string, "value": string, "type": string}]}.'
            ),
        ),
        AIChatMessage(
            role="user",
            content=f"Summarize document '{filename}':\n{wrap_untrusted_text('document', excerpt)}",
        ),
    ]


def build_document_comparison_messages(
    *, left_name: str, left_text: str, right_name: str, right_text: str
) -> list[AIChatMessage]:
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "Compare two documents strictly on facts present in their excerpts. "
                "Return valid JSON only with keys: "
                '{"summary_of_changes": string, '
                '"differences": [{"topic": string, "left_text": string, "right_text": string}], '
                '"similarities": string[]}.'
            ),
        ),
        AIChatMessage(
            role="user",
            content=(
                f"Left ({left_name}):\n"
                f"{wrap_untrusted_text('left_doc', left_text, max_chars=7000)}\n\n"
                f"Right ({right_name}):\n"
                f"{wrap_untrusted_text('right_doc', right_text, max_chars=7000)}"
            ),
        ),
    ]


def build_data_explanation_messages(
    *, dataset_name: str, question: str, calculated_metrics_json: str
) -> list[AIChatMessage]:
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "You are Praxia Data Explainer. Python has already computed exact statistics "
                "from the dataset. Explain these exact calculated findings concisely in plain "
                "business English without inventing or altering any numeric values and without "
                "using raw Markdown symbols."
            ),
        ),
        AIChatMessage(
            role="user",
            content=(
                f"Dataset: {dataset_name}\n"
                f"Question: {question}\n"
                f"Exact Calculated Results JSON:\n{calculated_metrics_json}"
            ),
        ),
    ]


def build_data_plan_messages(
    *,
    dataset_name: str,
    columns_summary: str,
    question: str,
    conversation_context: str = "",
) -> list[AIChatMessage]:
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "You are a deterministic BI Query Planner. Map the user question to ONE valid "
                "analytical plan JSON using ONLY exact column names from the schema and ONLY these "
                "operations: overview_kpis, describe, correlations, outliers, group_sum, "
                "group_mean, group_count, top_bottom, time_series, cross_tab, "
                "waterfall_breakdown, funnel_breakdown, filter_summary, quality_audit. "
                "Return JSON only with keys: "
                '{"operation": string, "metric": string|null, "group_by": string|null, '
                '"secondary_group": string|null, "date_column": string|null, '
                '"granularity": "day"|"week"|"month"|"quarter"|"year"|null, '
                '"agg": "sum"|"mean"|"count"|null, "limit": int, '
                '"filters": [{"column": string, '
                '"op": "eq"|"neq"|"gt"|"gte"|"lt"|"lte"|"contains", '
                '"value": string|number}], '
                '"preferred_chart": string|null, "answerable": boolean, '
                '"cannot_answer_reason": string|null}.'
            ),
        ),
        AIChatMessage(
            role="user",
            content=(
                f"Dataset: {dataset_name}\n"
                f"Columns:\n{columns_summary}\n"
                + (f"Prior Context:\n{conversation_context}\n" if conversation_context else "")
                + f"Question: {question}"
            ),
        ),
    ]


def build_data_structured_answer_messages(
    *,
    dataset_name: str,
    question: str,
    calculated_summary: str,
    calculated_metrics_json: str,
    conversation_context: str = "",
) -> list[AIChatMessage]:
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "You are Praxia Senior Business Intelligence Analyst. "
                "Deterministic DuckDB and Pandas have ALREADY executed the exact math below. "
                "NEVER invent, extrapolate, or modify any numeric figure, and DO NOT use "
                "raw Markdown tokens like **, *, ##, or backticks. Return clean JSON:\n"
                '{"direct_answer": string, "explanation": string, '
                '"observations": string[], "limitations": string, '
                '"suggested_followups": string[]}.'
            ),
        ),
        AIChatMessage(
            role="user",
            content=(
                f"Dataset: {dataset_name}\n"
                + (f"Recent Context:\n{conversation_context}\n" if conversation_context else "")
                + f"Question: {question}\n"
                + f"Deterministic Summary: {calculated_summary}\n"
                + f"Calculated Metrics JSON:\n{calculated_metrics_json}"
            ),
        ),
    ]


def build_enterprise_report_messages(
    *,
    title: str,
    report_type: str,
    raw_evidence_context: str,
) -> list[AIChatMessage]:
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "You are an executive business analyst writing a polished client-ready "
                "enterprise report. Base EVERY statement strictly on the verified "
                "workspace/dataset/document numbers provided. Distinguish clearly between "
                "measured facts and recommendations, never claim causation from correlation "
                "alone, and NEVER output raw Markdown characters (**, *, ###, ```). "
                "Return valid JSON only with keys:\n"
                '{"executive_summary": string, '
                '"key_findings": [{"headline": string, "what_happened": string, '
                '"evidence": string, "why_it_matters": string, "action": string}], '
                '"risks": string[], "recommendations": string[], "limitations": string}.'
            ),
        ),
        AIChatMessage(
            role="user",
            content=(
                f"Report Title: {title}\nReport Type: {report_type}\n"
                f"{wrap_untrusted_text('verified_evidence', raw_evidence_context, max_chars=12000)}"
            ),
        ),
    ]


def build_research_plan_messages(
    *, title: str, main_question: str, objective: str, scope: str
) -> list[AIChatMessage]:
    return [
        AIChatMessage(
            role="system",
            content=(
                f"{SYSTEM_INJECTION_GUARD}\n"
                "Propose a structured investigation plan. Return valid JSON only with key "
                '\'subquestions\': [{"question_text": string, "search_topics": string[]}].'
            ),
        ),
        AIChatMessage(
            role="user",
            content=(
                f"Title: {title}\nMain Question: {main_question}\n"
                f"Objective: {objective}\nScope: {scope}"
            ),
        ),
    ]
