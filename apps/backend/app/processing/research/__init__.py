"""Deterministic research synthesis templates (non-fabricated evidence formatting)."""

from __future__ import annotations

from typing import Any

from app.modules.research.models import (
    ResearchFinding,
    ResearchProject,
    ResearchQuestion,
    ResearchSource,
)


def build_deterministic_research_report(
    *,
    research: ResearchProject,
    questions: list[ResearchQuestion],
    sources: list[ResearchSource],
    findings: list[ResearchFinding],
) -> dict[str, Any]:
    """Assemble structured research report sections strictly from saved sources & findings."""
    verified = [f for f in findings if f.verification_status == "verified"]
    conflicting = [f for f in findings if f.verification_status == "conflicting"]

    findings_lines = [
        f"- **{f.title}** [{f.verification_status}]: {f.evidence}"
        + (f" (Conflict note: {f.conflict_notes})" if f.conflict_notes else "")
        for f in findings
    ]
    subq_lines = [f"- [{q.status}] {q.question_text}" for q in questions]
    references = [f"{s.title} ({s.domain})" + (f" — {s.url}" if s.url else "") for s in sources]

    return {
        "executive_summary": (
            f"Research '{research.title}' evaluated {len(sources)} source(s) across "
            f"{len(questions)} subquestion(s), recording {len(findings)} finding(s) "
            f"({len(verified)} verified, {len(conflicting)} conflicting)."
        ),
        "introduction": research.description or research.main_question,
        "methodology": (
            f"Scope: {research.scope or 'Workspace research scope'}. "
            f"Subquestions tracked:\n" + ("\n".join(subq_lines) or "No subquestions added yet.")
        ),
        "findings": "\n".join(findings_lines) if findings_lines else "No findings recorded yet.",
        "analysis": (
            f"Objective: {research.objective or research.main_question}. "
            f"Conflicting evidence items: {len(conflicting)}."
        ),
        "conclusion": (
            "All statements in this report are traced strictly to recorded sources "
            "and verification labels."
        ),
        "references": references,
    }
