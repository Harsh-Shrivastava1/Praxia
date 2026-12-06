"""Service layer for Praxia Research planning, sources, findings, and synthesis."""

from __future__ import annotations

import uuid
from contextlib import suppress
from typing import Any
from urllib.parse import urlparse

from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.guardrails import SYSTEM_INJECTION_GUARD, extract_json_object, wrap_untrusted_text
from app.ai.prompts import build_research_plan_messages
from app.ai.providers.base import AIChatMessage
from app.ai.service import AIService
from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    BadRequestError,
    NotFoundError,
    PermissionDeniedError,
    ValidationFailedError,
)
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.modules.activity.service import ActivityService
from app.modules.documents.interfaces import DocumentsInterface
from app.modules.research.models import (
    ResearchFinding,
    ResearchNote,
    ResearchProject,
    ResearchQuestion,
    ResearchSource,
)
from app.modules.research.repository import ResearchRepository
from app.modules.research.schemas import (
    ResearchCreate,
    ResearchFindingCreate,
    ResearchFindingUpdate,
    ResearchNoteCreate,
    ResearchOut,
    ResearchPlanRequest,
    ResearchReportRequest,
    ResearchSourceCreate,
    ResearchSourceUpdate,
    ResearchUpdate,
)
from app.processing.research import build_deterministic_research_report


class ResearchService:
    """Manages structured research investigations, cross-module document sources, and findings."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = ResearchRepository(db)
        self.activity = ActivityService(db)
        self.docs_interface = DocumentsInterface(db)
        self.ai = AIService(db)

    def _serialize(self, rp: ResearchProject) -> ResearchOut:
        return ResearchOut(
            id=rp.id,
            organization_id=rp.organization_id,
            project_id=rp.project_id,
            title=rp.title,
            topic=rp.topic,
            main_question=rp.main_question,
            description=rp.description,
            objective=rp.objective,
            scope=rp.scope,
            status=rp.status,
            plan=[
                {
                    "id": str(q.id),
                    "subquestion": q.question_text,
                    "search_topics": list(q.search_topics_json or []),
                    "status": q.status,
                    "answer_summary": q.answer_summary,
                }
                for q in rp.questions
            ],
            sources=[
                {
                    "id": str(s.id),
                    "research_id": str(s.research_project_id),
                    "title": s.title,
                    "url": s.url,
                    "domain": s.domain,
                    "author": s.author,
                    "published_at": s.published_at,
                    "source_type": s.source_type,
                    "verification_status": s.verification_status,
                    "notes": s.excerpt,
                    "document_id": str(s.document_id) if s.document_id else None,
                    "retrieved_at": s.retrieved_at.isoformat(),
                }
                for s in rp.sources
            ],
            findings=[
                {
                    "id": str(f.id),
                    "title": f.title,
                    "evidence": f.evidence,
                    "source_ids": list(f.source_ids_json or []),
                    "verification_status": f.verification_status,
                    "conflict_notes": f.conflict_notes,
                }
                for f in rp.findings
            ],
            notes=[
                {
                    "id": str(n.id),
                    "title": n.title,
                    "content": n.content,
                    "updated_at": n.updated_at.isoformat(),
                }
                for n in rp.notes
            ],
            report=dict(rp.report_json or {}),
            updated_at=rp.updated_at,
        )

    async def _require_research(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, *, require_write: bool = False
    ) -> ResearchProject:
        rp = await self.repo.get_project(
            organization_id=ctx.organization_id, research_id=research_id
        )
        if rp is None:
            raise NotFoundError("Research project not found")
        if rp.project_id is not None:
            await verify_project_access(self.db, ctx, rp.project_id, require_write=require_write)
        return rp

    async def list_research(
        self, ctx: WorkspaceContext, *, project_id: uuid.UUID | None = None
    ) -> list[ResearchOut]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        items = await self.repo.list_projects(
            organization_id=ctx.organization_id, project_id=project_id
        )
        visible: list[ResearchOut] = []
        for rp in items:
            if rp.project_id is not None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, rp.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(self._serialize(rp))
        return visible

    async def create_research(self, ctx: WorkspaceContext, payload: ResearchCreate) -> ResearchOut:
        if payload.project_id is not None:
            await verify_project_access(self.db, ctx, payload.project_id, require_write=True)

        rp = ResearchProject(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            title=payload.title.strip(),
            topic=payload.topic.strip(),
            main_question=payload.main_question.strip(),
            description=payload.description.strip(),
            objective=payload.objective.strip(),
            scope=payload.scope.strip(),
            status="planning",
            created_by=ctx.user_id,
        )
        self.db.add(rp)
        await self.db.flush()

        for idx, sub in enumerate(payload.subquestions):
            q_text = str(sub.get("subquestion") or sub.get("question_text") or "").strip()
            if q_text:
                self.db.add(
                    ResearchQuestion(
                        organization_id=ctx.organization_id,
                        research_project_id=rp.id,
                        order_index=idx,
                        question_text=q_text,
                        search_topics_json=[str(x) for x in sub.get("search_topics", [])],
                    )
                )
        await self.db.flush()

        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=payload.project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="research.created",
            resource=rp.title,
            resource_type="research_project",
            resource_id=rp.id,
            module="research",
        )
        reloaded = await self.repo.get_project(
            organization_id=ctx.organization_id, research_id=rp.id
        )
        assert reloaded is not None
        return self._serialize(reloaded)

    async def get_research(self, ctx: WorkspaceContext, research_id: uuid.UUID) -> ResearchOut:
        rp = await self._require_research(ctx, research_id)
        return self._serialize(rp)

    async def update_research(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, payload: ResearchUpdate
    ) -> ResearchOut:
        rp = await self._require_research(ctx, research_id, require_write=True)
        for field in (
            "title",
            "topic",
            "main_question",
            "description",
            "objective",
            "scope",
            "status",
        ):
            val = getattr(payload, field)
            if val is not None:
                setattr(rp, field, val.strip() if isinstance(val, str) else val)
        await self.db.flush()
        reloaded = await self.repo.get_project(
            organization_id=ctx.organization_id, research_id=rp.id
        )
        assert reloaded is not None
        return self._serialize(reloaded)

    async def delete_research(self, ctx: WorkspaceContext, research_id: uuid.UUID) -> None:
        rp = await self._require_research(ctx, research_id, require_write=True)
        rp.deleted_at = utc_now()
        await self.db.flush()

    async def plan_research(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, payload: ResearchPlanRequest
    ) -> ResearchOut:
        rp = await self._require_research(ctx, research_id, require_write=True)
        generated_items: list[dict[str, Any]] = []

        if payload.subquestions is not None:
            generated_items = payload.subquestions
        elif payload.use_ai:
            resp = await self.ai.complete(
                messages=build_research_plan_messages(
                    title=rp.title,
                    main_question=rp.main_question,
                    objective=rp.objective,
                    scope=rp.scope,
                ),
                organization_id=ctx.organization_id,
                user_id=ctx.user_id,
                project_id=rp.project_id,
                module="research",
                request_type="research_plan",
                model=payload.model,
                json_mode=True,
                reference_id=rp.id,
            )
            try:
                parsed = extract_json_object(resp.content)
                raw_subs = parsed.get("subquestions", [])
                if isinstance(raw_subs, list):
                    generated_items = [s for s in raw_subs if isinstance(s, dict)]
            except ValueError as exc:
                raise BadRequestError("AI plan output was not valid JSON") from exc

        start_idx = len(rp.questions)
        for offset, item in enumerate(generated_items):
            q_text = str(item.get("question_text") or item.get("subquestion") or "").strip()
            if not q_text:
                continue
            self.db.add(
                ResearchQuestion(
                    organization_id=ctx.organization_id,
                    research_project_id=rp.id,
                    order_index=start_idx + offset,
                    question_text=q_text,
                    search_topics_json=[str(t) for t in item.get("search_topics", [])],
                    status="pending",
                )
            )
        if rp.status == "planning":
            rp.status = "active"
        await self.db.flush()
        reloaded = await self.repo.get_project(
            organization_id=ctx.organization_id, research_id=rp.id
        )
        assert reloaded is not None
        return self._serialize(reloaded)

    async def list_sources(
        self, ctx: WorkspaceContext, research_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        rp = await self._require_research(ctx, research_id)
        return self._serialize(rp).sources

    async def add_source(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, payload: ResearchSourceCreate
    ) -> dict[str, Any]:
        rp = await self._require_research(ctx, research_id, require_write=True)
        excerpt = payload.excerpt.strip()
        title = payload.title.strip()
        domain = payload.domain.strip()
        source_type = payload.source_type

        if payload.document_id is not None:
            # Cross-module Document-to-Research attachment with strict permission check
            doc = await self.docs_interface.get_authorized_document(ctx, payload.document_id)
            title = title or doc.title
            domain = "praxia-docs"
            source_type = "document"
            if not excerpt:
                hits = await self.docs_interface.search_authorized_chunks(
                    ctx,
                    query=rp.main_question,
                    document_ids=[doc.id],
                    limit=3,
                )
                excerpt = "\n\n".join(
                    f"[Page {ch.page_number or 1}] {ch.content}" for ch, _, _ in hits
                ) or (doc.summary or f"Attached Praxia Docs document: {doc.original_filename}")
        elif payload.url.strip():
            parsed_url = urlparse(payload.url.strip())
            if parsed_url.scheme.lower() not in {"http", "https"} or not parsed_url.netloc:
                raise ValidationFailedError(
                    "Research source URL must use a valid http:// or https:// address",
                    code="INVALID_SOURCE_URL",
                )
            domain = parsed_url.netloc

        src = ResearchSource(
            organization_id=ctx.organization_id,
            research_project_id=rp.id,
            title=title,
            url=payload.url.strip(),
            domain=domain or "internal",
            author=payload.author,
            published_at=payload.published_at,
            source_type=source_type,
            verification_status=payload.verification_status,
            excerpt=excerpt,
            document_id=payload.document_id,
        )
        self.db.add(src)
        await self.db.flush()
        return {
            "id": str(src.id),
            "research_id": str(src.research_project_id),
            "title": src.title,
            "url": src.url,
            "domain": src.domain,
            "author": src.author,
            "published_at": src.published_at,
            "source_type": src.source_type,
            "verification_status": src.verification_status,
            "notes": src.excerpt,
            "document_id": str(src.document_id) if src.document_id else None,
            "retrieved_at": src.retrieved_at.isoformat(),
        }

    async def update_source(
        self,
        ctx: WorkspaceContext,
        research_id: uuid.UUID,
        source_id: uuid.UUID,
        payload: ResearchSourceUpdate,
    ) -> dict[str, Any]:
        await self._require_research(ctx, research_id, require_write=True)
        src = await self.repo.get_source(
            organization_id=ctx.organization_id, research_id=research_id, source_id=source_id
        )
        if src is None:
            raise NotFoundError("Research source not found")
        if payload.title is not None:
            src.title = payload.title.strip()
        if payload.verification_status is not None:
            src.verification_status = payload.verification_status
        if payload.excerpt is not None:
            src.excerpt = payload.excerpt.strip()
        await self.db.flush()
        return {
            "id": str(src.id),
            "title": src.title,
            "verification_status": src.verification_status,
            "notes": src.excerpt,
        }

    async def delete_source(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, source_id: uuid.UUID
    ) -> None:
        await self._require_research(ctx, research_id, require_write=True)
        src = await self.repo.get_source(
            organization_id=ctx.organization_id, research_id=research_id, source_id=source_id
        )
        if src is None:
            raise NotFoundError("Research source not found")
        await self.db.delete(src)
        await self.db.flush()

    async def list_findings(
        self, ctx: WorkspaceContext, research_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        rp = await self._require_research(ctx, research_id)
        return self._serialize(rp).findings

    async def create_finding(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, payload: ResearchFindingCreate
    ) -> dict[str, Any]:
        rp = await self._require_research(ctx, research_id, require_write=True)
        valid_source_ids = {s.id for s in rp.sources}
        for sid in payload.source_ids:
            if sid not in valid_source_ids:
                raise ValidationFailedError(
                    f"Referenced source '{sid}' does not belong to this research project",
                    code="INVALID_SOURCE_REFERENCE",
                )
        finding = ResearchFinding(
            organization_id=ctx.organization_id,
            research_project_id=rp.id,
            title=payload.title.strip(),
            evidence=payload.evidence.strip(),
            source_ids_json=[str(sid) for sid in payload.source_ids],
            verification_status=payload.verification_status,
            conflict_notes=payload.conflict_notes,
            created_by=ctx.user_id,
        )
        self.db.add(finding)
        await self.db.flush()
        return {
            "id": str(finding.id),
            "title": finding.title,
            "evidence": finding.evidence,
            "source_ids": list(finding.source_ids_json),
            "verification_status": finding.verification_status,
            "conflict_notes": finding.conflict_notes,
        }

    async def update_finding(
        self,
        ctx: WorkspaceContext,
        research_id: uuid.UUID,
        finding_id: uuid.UUID,
        payload: ResearchFindingUpdate,
    ) -> dict[str, Any]:
        rp = await self._require_research(ctx, research_id, require_write=True)
        finding = await self.repo.get_finding(
            organization_id=ctx.organization_id, research_id=research_id, finding_id=finding_id
        )
        if finding is None:
            raise NotFoundError("Research finding not found")
        if payload.source_ids is not None:
            valid_source_ids = {s.id for s in rp.sources}
            for sid in payload.source_ids:
                if sid not in valid_source_ids:
                    raise ValidationFailedError(
                        f"Referenced source '{sid}' does not belong to this research project",
                        code="INVALID_SOURCE_REFERENCE",
                    )
        if payload.title is not None:
            finding.title = payload.title.strip()
        if payload.evidence is not None:
            finding.evidence = payload.evidence.strip()
        if payload.source_ids is not None:
            finding.source_ids_json = [str(sid) for sid in payload.source_ids]
        if payload.verification_status is not None:
            finding.verification_status = payload.verification_status
        if payload.conflict_notes is not None:
            finding.conflict_notes = payload.conflict_notes
        await self.db.flush()
        return {
            "id": str(finding.id),
            "title": finding.title,
            "evidence": finding.evidence,
            "source_ids": list(finding.source_ids_json),
            "verification_status": finding.verification_status,
            "conflict_notes": finding.conflict_notes,
        }

    async def add_note(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, payload: ResearchNoteCreate
    ) -> dict[str, Any]:
        rp = await self._require_research(ctx, research_id, require_write=True)
        note = ResearchNote(
            organization_id=ctx.organization_id,
            research_project_id=rp.id,
            author_id=ctx.user_id,
            title=payload.title.strip(),
            content=payload.content.strip(),
        )
        self.db.add(note)
        await self.db.flush()
        return {
            "id": str(note.id),
            "title": note.title,
            "content": note.content,
            "updated_at": note.updated_at.isoformat(),
        }

    async def generate_report(
        self, ctx: WorkspaceContext, research_id: uuid.UUID, payload: ResearchReportRequest
    ) -> dict[str, Any]:
        rp = await self._require_research(ctx, research_id, require_write=True)
        report_data = build_deterministic_research_report(
            research=rp,
            questions=list(rp.questions),
            sources=list(rp.sources),
            findings=list(rp.findings),
        )
        if payload.use_ai_summary:
            evidence_blob = "\n".join(
                f"- {f.title} ({f.verification_status}): {f.evidence}" for f in rp.findings
            )
            resp = await self.ai.complete(
                messages=[
                    AIChatMessage(
                        role="system",
                        content=(
                            f"{SYSTEM_INJECTION_GUARD}\n"
                            "Draft a concise research executive summary using only the "
                            "provided verified/recorded findings."
                        ),
                    ),
                    AIChatMessage(
                        role="user",
                        content=(
                            f"Topic: {rp.title}\nQuestion: {rp.main_question}\n"
                            f"{wrap_untrusted_text('research_findings', evidence_blob)}"
                        ),
                    ),
                ],
                organization_id=ctx.organization_id,
                user_id=ctx.user_id,
                project_id=rp.project_id,
                module="research",
                request_type="research_report_synthesis",
                model=payload.model,
                reference_id=rp.id,
            )
            report_data["executive_summary"] = resp.content
            report_data["ai_assisted"] = True
        else:
            report_data["ai_assisted"] = False

        rp.report_json = report_data
        await self.db.flush()
        return report_data
