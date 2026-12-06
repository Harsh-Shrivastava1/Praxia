"""Service layer for Praxia Data Intelligence: universal ingestion, profiling, DuckDB analytics, AI Q&A, cleaning, and multi-dataset workflows."""

from __future__ import annotations

import json
import re
import uuid
from contextlib import suppress
from typing import Any

import pandas as pd
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.guardrails import extract_json_object
from app.ai.prompts import (
    build_data_plan_messages,
    build_data_structured_answer_messages,
)
from app.ai.service import AIService
from app.core.config.settings import get_settings
from app.core.database.base import utc_now
from app.core.exceptions.errors import (
    NotFoundError,
    PayloadTooLargeError,
    PermissionDeniedError,
)
from app.core.security.dependencies import WorkspaceContext, verify_project_access
from app.integrations.storage import get_storage_provider
from app.modules.activity.service import ActivityService
from app.modules.analytics.models import (
    Dataset,
    DatasetAnalysis,
    DatasetAnalysisResult,
    DatasetColumn,
    DatasetQAMessage,
    DatasetQAThread,
)
from app.modules.analytics.repository import AnalyticsRepository
from app.modules.analytics.schemas import (
    DatasetAnalysisOut,
    DatasetAnalysisRequest,
    DatasetAnalysisUpdateRequest,
    DatasetCleanRequest,
    DatasetColumnOut,
    DatasetColumnUpdateRequest,
    DatasetCompareMergeRequest,
    DatasetNLQueryRequest,
    DatasetOut,
    DatasetQAMessageOut,
    DatasetQAThreadCreate,
    DatasetQAThreadOut,
)
from app.modules.documents.models import Document
from app.modules.usage.service import UsageService
from app.modules.users.repository import UserRepository
from app.processing.datasets.engine import (
    AnalysisOperationRegistry,
    build_chart_series,
    render_chart_png,
    render_chart_svg,
)
from app.processing.datasets.ingestion import (
    clean_dataframe_copy,
    load_universal_dataset,
    merge_or_compare_dataframes,
    validate_dataset_upload,
)
from app.processing.datasets.profiler import _json_cell, profile_dataframe
from app.shared.pagination import build_paginated_data
from app.shared.utilities import compute_sha256_hex


def _strip_markdown(text: str) -> str:
    cleaned = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    cleaned = re.sub(r"__(.+?)__", r"\1", cleaned)
    cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
    return cleaned.strip()


class AnalyticsService:
    """Handles universal dataset ingestion, semantic profiling, DuckDB/Pandas analytics, and Q&A."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repo = AnalyticsRepository(db)
        self.users = UserRepository(db)
        self.activity = ActivityService(db)
        self.usage = UsageService(db)
        self.ai = AIService(db)

    async def _serialize_dataset(self, ds: Dataset, *, include_rows: bool = True) -> DatasetOut:
        owner = await self.users.get_by_id(ds.uploaded_by)
        cols = [
            DatasetColumnOut(
                name=c.name,
                inferred_type=c.inferred_type,
                semantic_type=c.semantic_type,
                semantic_override=c.semantic_override,
                is_identifier=c.is_identifier,
                is_sensitive=c.is_sensitive,
                missing_count=c.missing_count,
                null_pct=c.null_pct,
                invalid_count=c.invalid_count,
                unique_count=c.unique_count,
                duplicate_count=c.duplicate_count,
                stats=dict(c.stats_json or {}),
                distribution=dict(c.distribution_json or {}),
            )
            for c in ds.columns
        ]
        return DatasetOut(
            id=ds.id,
            organization_id=ds.organization_id,
            project_id=ds.project_id,
            name=ds.name,
            description=ds.description,
            original_filename=ds.original_filename,
            file_type=ds.file_format,
            size_bytes=ds.size_bytes,
            selected_sheet=ds.selected_sheet,
            available_sheets=list(ds.available_sheets_json or []),
            row_count=ds.row_count,
            column_count=ds.column_count,
            duplicate_count=ds.duplicate_count,
            completeness_pct=ds.completeness_pct,
            owner_name=owner.full_name if owner else "Workspace Member",
            status=ds.processing_status,
            error_message=ds.error_message,
            parent_dataset_id=ds.parent_dataset_id,
            version_number=ds.version_number,
            columns=cols,
            rows=list(ds.preview_rows_json or []) if include_rows else [],
            summary_stats=dict(ds.summary_stats_json or {}),
            quality_report=dict(ds.quality_report_json or {}),
            source_metadata=dict(ds.source_metadata_json or {}),
            uploaded_at=ds.created_at,
            updated_at=ds.updated_at,
        )

    async def _persist_profiled_columns(
        self, ds: Dataset, organization_id: uuid.UUID, columns_meta: list[dict[str, Any]]
    ) -> None:
        await self.db.execute(
            delete(DatasetColumn).where(
                DatasetColumn.dataset_id == ds.id,
                DatasetColumn.organization_id == organization_id,
            )
        )
        for col in columns_meta:
            self.db.add(
                DatasetColumn(
                    organization_id=organization_id,
                    dataset_id=ds.id,
                    column_index=int(col["column_index"]),
                    name=str(col["name"]),
                    inferred_type=str(col["inferred_type"]),
                    semantic_type=str(col.get("semantic_type") or ""),
                    is_identifier=bool(col.get("is_identifier", False)),
                    is_sensitive=bool(col.get("is_sensitive", False)),
                    missing_count=int(col["missing_count"]),
                    null_pct=float(col.get("null_pct", 0.0)),
                    invalid_count=int(col["invalid_count"]),
                    unique_count=int(col["unique_count"]),
                    duplicate_count=int(col.get("duplicate_count", 0)),
                    stats_json=dict(col["stats"]),
                    distribution_json=dict(col.get("distribution") or {}),
                )
            )

    async def upload_dataset(
        self,
        ctx: WorkspaceContext,
        *,
        project_id: uuid.UUID,
        filename: str,
        raw_bytes: bytes,
        name: str | None = None,
        description: str | None = None,
        selected_sheet: str | None = None,
        parent_dataset_id: uuid.UUID | None = None,
        version_number: int = 1,
    ) -> DatasetOut:
        await verify_project_access(self.db, ctx, project_id, require_write=True)
        settings = get_settings()
        if len(raw_bytes) > settings.max_upload_size_bytes:
            raise PayloadTooLargeError(
                f"Dataset exceeds max upload size ({settings.max_upload_size_mb} MB)"
            )

        stages: list[dict[str, str]] = [
            {"stage": "uploaded", "at": utc_now().isoformat()},
            {"stage": "validating", "at": utc_now().isoformat()},
        ]
        validated = validate_dataset_upload(filename=filename, raw_bytes=raw_bytes)

        dataset_id = uuid.uuid4()
        storage_path = (
            f"orgs/{ctx.organization_id}/projects/{project_id}/datasets/{dataset_id}/"
            f"{validated.safe_filename}"
        )
        stored = await get_storage_provider().upload(
            raw_bytes, storage_path, validated.detected_mime_type
        )

        stages.append({"stage": "processing", "at": utc_now().isoformat()})
        try:
            loaded = load_universal_dataset(
                raw_bytes,
                validated.extension,
                selected_sheet=selected_sheet,
            )
            profiled = profile_dataframe(loaded.dataframe)
        except Exception as exc:
            # Record failed state explicitly without leaving orphaned storage untracked
            stages.append({"stage": "failed", "at": utc_now().isoformat()})
            failed_ds = Dataset(
                id=dataset_id,
                organization_id=ctx.organization_id,
                project_id=project_id,
                name=(name.strip() if name and name.strip() else validated.safe_filename),
                description=description.strip() if description and description.strip() else None,
                original_filename=validated.safe_filename,
                file_format=validated.extension,
                size_bytes=validated.size_bytes,
                checksum_sha256=compute_sha256_hex(raw_bytes),
                storage_bucket=stored.bucket,
                storage_path=stored.path,
                source_metadata_json={"stages": stages},
                parent_dataset_id=parent_dataset_id,
                version_number=version_number,
                processing_status="failed",
                error_message=str(exc),
                uploaded_by=ctx.user_id,
            )
            self.db.add(failed_ds)
            await self.db.flush()
            raise

        stages.append({"stage": "ready", "at": utc_now().isoformat()})
        merged_meta = {
            **profiled.source_metadata,
            **loaded.source_notes,
            "warnings": loaded.warnings,
            "stages": stages,
        }

        ds = Dataset(
            id=dataset_id,
            organization_id=ctx.organization_id,
            project_id=project_id,
            name=(name.strip() if name and name.strip() else validated.safe_filename),
            description=description.strip() if description and description.strip() else None,
            original_filename=validated.safe_filename,
            file_format=validated.extension,
            size_bytes=validated.size_bytes,
            checksum_sha256=compute_sha256_hex(raw_bytes),
            storage_bucket=stored.bucket,
            storage_path=stored.path,
            selected_sheet=loaded.selected_sheet,
            available_sheets_json=loaded.available_sheets,
            row_count=profiled.row_count,
            column_count=profiled.column_count,
            duplicate_count=profiled.duplicate_count,
            completeness_pct=profiled.completeness_pct,
            preview_rows_json=profiled.preview_rows,
            summary_stats_json=profiled.summary_stats,
            quality_report_json=profiled.quality_report,
            source_metadata_json=merged_meta,
            parent_dataset_id=parent_dataset_id,
            version_number=version_number,
            processing_status="ready",
            uploaded_by=ctx.user_id,
        )
        self.db.add(ds)
        await self.db.flush()
        await self._persist_profiled_columns(ds, ctx.organization_id, profiled.columns)
        await self.db.flush()

        await self.usage.record(
            organization_id=ctx.organization_id,
            project_id=project_id,
            user_id=ctx.user_id,
            module="data",
            usage_type="storage_bytes",
            request_type="dataset_upload",
            total_units=validated.size_bytes,
            reference_id=ds.id,
        )
        await self.activity.record_activity(
            organization_id=ctx.organization_id,
            project_id=project_id,
            actor_user_id=ctx.user_id,
            actor_name=ctx.user.full_name,
            action="dataset.uploaded",
            resource=ds.name,
            resource_type="dataset",
            resource_id=ds.id,
            module="data",
        )
        reloaded = await self.repo.get_dataset(
            organization_id=ctx.organization_id, dataset_id=ds.id
        )
        assert reloaded is not None
        return await self._serialize_dataset(reloaded, include_rows=True)

    async def import_from_document(
        self, ctx: WorkspaceContext, document_id: uuid.UUID, *, name: str | None = None
    ) -> DatasetOut:
        """Promote a structured document (CSV/XLSX/PDF table/DOCX table/TXT) into a Dataset."""
        doc = (
            await self.db.execute(
                select(Document).where(
                    Document.id == document_id,
                    Document.organization_id == ctx.organization_id,
                    Document.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if doc is None:
            raise NotFoundError("Document not found")
        await verify_project_access(self.db, ctx, doc.project_id, require_write=True)
        raw_bytes = await get_storage_provider().download(doc.storage_path)
        return await self.upload_dataset(
            ctx,
            project_id=doc.project_id,
            filename=doc.original_filename,
            raw_bytes=raw_bytes,
            name=name or doc.title,
            description=f"Imported from document '{doc.original_filename}'.",
        )

    async def list_datasets(
        self, ctx: WorkspaceContext, *, project_id: uuid.UUID | None = None
    ) -> list[DatasetOut]:
        if project_id is not None:
            await verify_project_access(self.db, ctx, project_id)
        items = await self.repo.list_datasets(
            organization_id=ctx.organization_id, project_id=project_id
        )
        visible: list[DatasetOut] = []
        for ds in items:
            with suppress(PermissionDeniedError, NotFoundError):
                await verify_project_access(self.db, ctx, ds.project_id)
                visible.append(await self._serialize_dataset(ds, include_rows=False))
        return visible

    async def get_dataset(self, ctx: WorkspaceContext, dataset_id: uuid.UUID) -> DatasetOut:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id)
        return await self._serialize_dataset(ds, include_rows=True)

    async def delete_dataset(self, ctx: WorkspaceContext, dataset_id: uuid.UUID) -> None:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id, require_write=True)
        ds.deleted_at = utc_now()
        await get_storage_provider().delete(ds.storage_path)
        await self.db.flush()

    async def _load_authorized_df(
        self, ctx: WorkspaceContext, dataset_id: uuid.UUID
    ) -> tuple[Dataset, pd.DataFrame]:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id)
        raw_bytes = await get_storage_provider().download(ds.storage_path)
        loaded = load_universal_dataset(raw_bytes, ds.file_format, selected_sheet=ds.selected_sheet)
        return ds, loaded.dataframe

    async def select_sheet_or_retry(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        *,
        selected_sheet: str | None = None,
    ) -> DatasetOut:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id, require_write=True)
        raw_bytes = await get_storage_provider().download(ds.storage_path)

        ds.processing_status = "processing"
        try:
            loaded = load_universal_dataset(
                raw_bytes, ds.file_format, selected_sheet=selected_sheet or ds.selected_sheet
            )
            profiled = profile_dataframe(loaded.dataframe)
        except Exception as exc:
            ds.processing_status = "failed"
            ds.error_message = str(exc)
            await self.db.flush()
            raise

        ds.selected_sheet = loaded.selected_sheet
        ds.available_sheets_json = loaded.available_sheets
        ds.row_count = profiled.row_count
        ds.column_count = profiled.column_count
        ds.duplicate_count = profiled.duplicate_count
        ds.completeness_pct = profiled.completeness_pct
        ds.preview_rows_json = profiled.preview_rows
        ds.summary_stats_json = profiled.summary_stats
        ds.quality_report_json = profiled.quality_report
        prev_stages = list((ds.source_metadata_json or {}).get("stages") or [])
        prev_stages.append({"stage": "reprocessed_ready", "at": utc_now().isoformat()})
        ds.source_metadata_json = {
            **profiled.source_metadata,
            **loaded.source_notes,
            "warnings": loaded.warnings,
            "stages": prev_stages,
        }
        ds.processing_status = "ready"
        ds.error_message = None
        await self._persist_profiled_columns(ds, ctx.organization_id, profiled.columns)
        await self.db.flush()
        reloaded = await self.repo.get_dataset(
            organization_id=ctx.organization_id, dataset_id=ds.id
        )
        assert reloaded is not None
        return await self._serialize_dataset(reloaded, include_rows=True)

    async def update_column_metadata(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        column_name: str,
        payload: DatasetColumnUpdateRequest,
    ) -> DatasetOut:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id, require_write=True)
        col = next((c for c in ds.columns if c.name == column_name), None)
        if col is None:
            raise NotFoundError(f"Column '{column_name}' not found")
        if payload.semantic_override is not None:
            col.semantic_override = payload.semantic_override.strip() or None
        if payload.is_identifier is not None:
            col.is_identifier = payload.is_identifier
        if payload.is_sensitive is not None:
            col.is_sensitive = payload.is_sensitive
        await self.db.flush()
        reloaded = await self.repo.get_dataset(
            organization_id=ctx.organization_id, dataset_id=ds.id
        )
        assert reloaded is not None
        return await self._serialize_dataset(reloaded, include_rows=True)

    async def create_cleaned_version(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        payload: DatasetCleanRequest,
    ) -> DatasetOut:
        ds, df = await self._load_authorized_df(ctx, dataset_id)
        await verify_project_access(self.db, ctx, ds.project_id, require_write=True)
        cleaned_df, clean_log = clean_dataframe_copy(
            df,
            drop_duplicates=payload.drop_duplicates,
            trim_strings=payload.trim_strings,
            fill_numeric_median=payload.fill_numeric_median,
            fill_categorical_unknown=payload.fill_categorical_unknown,
            drop_rows_missing_required=payload.drop_rows_missing_required,
        )
        csv_bytes = cleaned_df.to_csv(index=False).encode("utf-8")
        new_name = (
            payload.name.strip()
            if payload.name and payload.name.strip()
            else f"{ds.name} (Cleaned v{ds.version_number + 1})"
        )
        safe_stem = (
            "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in ds.name) or "dataset"
        )
        created = await self.upload_dataset(
            ctx,
            project_id=ds.project_id,
            filename=f"{safe_stem}_cleaned_v{ds.version_number + 1}.csv",
            raw_bytes=csv_bytes,
            name=new_name,
            description=f"Non-destructive cleaned copy of '{ds.name}'. {'; '.join(clean_log['actions'])}",
            parent_dataset_id=ds.id,
            version_number=ds.version_number + 1,
        )
        return created

    async def compare_or_merge_datasets(
        self, ctx: WorkspaceContext, payload: DatasetCompareMergeRequest
    ) -> dict[str, Any]:
        left_ds, left_df = await self._load_authorized_df(ctx, payload.left_dataset_id)
        right_ds, right_df = await self._load_authorized_df(ctx, payload.right_dataset_id)
        if payload.mode != "compare":
            await verify_project_access(self.db, ctx, left_ds.project_id, require_write=True)

        merged_df, compatibility = merge_or_compare_dataframes(
            left_df,
            right_df,
            left_name=left_ds.name,
            right_name=right_ds.name,
            mode=payload.mode,
            join_key=payload.join_key,
            join_type=payload.join_type,
        )
        created_out: dict[str, Any] | None = None
        if merged_df is not None:
            csv_bytes = merged_df.to_csv(index=False).encode("utf-8")
            m_name = (
                payload.merged_name.strip()
                if payload.merged_name and payload.merged_name.strip()
                else f"{left_ds.name} + {right_ds.name}"
            )
            created_ds = await self.upload_dataset(
                ctx,
                project_id=left_ds.project_id,
                filename=f"combined_{left_ds.id.hex[:6]}_{right_ds.id.hex[:6]}.csv",
                raw_bytes=csv_bytes,
                name=m_name,
                description=f"Combined from '{left_ds.name}' and '{right_ds.name}' ({compatibility.get('merge_mode')}).",
                parent_dataset_id=left_ds.id,
                version_number=1,
            )
            created_out = created_ds.model_dump(mode="json")

        return {"compatibility": compatibility, "merged_dataset": created_out}

    async def download_dataset_bytes(
        self, ctx: WorkspaceContext, dataset_id: uuid.UUID, *, as_csv: bool = False
    ) -> tuple[bytes, str, str]:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id)
        raw_bytes = await get_storage_provider().download(ds.storage_path)
        if as_csv and ds.file_format != "csv":
            loaded = load_universal_dataset(
                raw_bytes, ds.file_format, selected_sheet=ds.selected_sheet
            )
            csv_bytes = loaded.dataframe.to_csv(index=False).encode("utf-8")
            stem = ds.original_filename.rsplit(".", 1)[0]
            return csv_bytes, "text/csv", f"{stem}.csv"
        return raw_bytes, "application/octet-stream", ds.original_filename

    async def preview_rows(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        *,
        page: int = 1,
        page_size: int = 25,
        search: str | None = None,
        sort_by: str | None = None,
        sort_dir: str = "asc",
        filter_col: str | None = None,
        filter_val: str | None = None,
    ) -> dict[str, Any]:
        _, df = await self._load_authorized_df(ctx, dataset_id)
        if (
            filter_col
            and filter_col in df.columns
            and filter_val is not None
            and filter_val.strip()
        ):
            needle = filter_val.strip().lower()
            df = df[
                df[filter_col].astype(str).str.lower().str.contains(needle, regex=False, na=False)
            ]
        if search and search.strip():
            needle = search.strip().lower()
            str_df = df.astype(str)
            mask = str_df.apply(
                lambda col: col.str.lower().str.contains(needle, regex=False, na=False)
            ).any(axis=1)
            df = df[mask]
        if sort_by and sort_by in df.columns:
            df = df.sort_values(by=sort_by, ascending=(sort_dir != "desc"), na_position="last")

        total = int(len(df))
        start = (page - 1) * page_size
        slice_df = df.iloc[start : start + page_size]
        rows = [
            {str(k): _json_cell(v) for k, v in rec.items()}
            for rec in slice_df.to_dict(orient="records")
        ]
        return build_paginated_data(rows, page=page, page_size=page_size, total=total)

    async def get_schema(
        self, ctx: WorkspaceContext, dataset_id: uuid.UUID
    ) -> list[dict[str, Any]]:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id)
        return [
            {
                "column_index": c.column_index,
                "name": c.name,
                "inferred_type": c.inferred_type,
                "semantic_type": c.semantic_override or c.semantic_type,
                "is_identifier": c.is_identifier,
                "is_sensitive": c.is_sensitive,
                "unique_count": c.unique_count,
                "missing_count": c.missing_count,
            }
            for c in ds.columns
        ]

    async def get_quality(self, ctx: WorkspaceContext, dataset_id: uuid.UUID) -> dict[str, Any]:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id)
        return dict(ds.quality_report_json or {})

    async def get_statistics(self, ctx: WorkspaceContext, dataset_id: uuid.UUID) -> dict[str, Any]:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id)
        return {
            "columns": [
                {
                    "name": c.name,
                    "inferred_type": c.inferred_type,
                    "semantic_type": c.semantic_override or c.semantic_type,
                    "stats": dict(c.stats_json or {}),
                    "distribution": dict(c.distribution_json or {}),
                }
                for c in ds.columns
            ],
            "summary_stats": dict(ds.summary_stats_json or {}),
        }

    async def get_charts(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        *,
        chart_type: str,
        x_column: str,
        y_column: str | None = None,
        group_column: str | None = None,
        agg: str = "sum",
    ) -> dict[str, Any]:
        _, df = await self._load_authorized_df(ctx, dataset_id)
        return build_chart_series(
            df,
            chart_type=chart_type,
            x_column=x_column,
            y_column=y_column,
            group_column=group_column,
            agg=agg,
        )

    async def export_chart(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        *,
        chart_type: str,
        x_column: str,
        y_column: str | None = None,
        group_column: str | None = None,
        agg: str = "sum",
        fmt: str = "png",
        title: str | None = None,
    ) -> tuple[bytes, str, str]:
        ds, df = await self._load_authorized_df(ctx, dataset_id)
        chart_spec = build_chart_series(
            df,
            chart_type=chart_type,
            x_column=x_column,
            y_column=y_column,
            group_column=group_column,
            agg=agg,
            title=title,
        )
        safe_stem = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in ds.name) or "chart"
        low_fmt = fmt.lower().strip()
        if low_fmt == "svg":
            svg_text = render_chart_svg(chart_spec)
            return svg_text.encode("utf-8"), "image/svg+xml", f"{safe_stem}_chart.svg"
        if low_fmt == "csv":
            csv_bytes = (
                pd.DataFrame(chart_spec.get("series") or []).to_csv(index=False).encode("utf-8")
            )
            return csv_bytes, "text/csv", f"{safe_stem}_chart.csv"
        png_bytes = render_chart_png(chart_spec)
        return png_bytes, "image/png", f"{safe_stem}_chart.png"

    async def run_deterministic_analysis(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        payload: DatasetAnalysisRequest,
    ) -> DatasetAnalysisOut:
        ds, df = await self._load_authorized_df(ctx, dataset_id)
        plan: dict[str, Any] = {
            "operation": payload.operation,
            "columns": payload.columns,
            "group_by": payload.group_by,
            "secondary_group": payload.secondary_group,
            "metric": payload.metric,
            "date_column": payload.date_column,
            "granularity": payload.granularity or "month",
            "agg": payload.agg or "sum",
            "limit": payload.limit,
            "filters": [f.model_dump() for f in payload.filters],
        }
        metrics, summary, chart_spec, exec_ms = AnalysisOperationRegistry.execute_plan_with_chart(
            df, plan
        )
        analysis = DatasetAnalysis(
            organization_id=ctx.organization_id,
            project_id=ds.project_id,
            dataset_id=ds.id,
            name=payload.name or f"{payload.operation.replace('_', ' ').title()}",
            operation=payload.operation,
            question=None,
            plan_json=plan,
            filters_json={"items": [f.model_dump() for f in payload.filters]},
            is_saved=payload.is_saved,
            status="completed",
            created_by=ctx.user_id,
        )
        self.db.add(analysis)
        await self.db.flush()
        structured = {
            "direct_answer": summary,
            "calculated_values": metrics,
            "explanation": f"Computed deterministically via {payload.operation} on dataset '{ds.name}' ({ds.row_count:,} records).",
            "observations": [],
            "limitations": "Pure mathematical computation run without AI narrative.",
            "suggested_followups": list(
                (ds.source_metadata_json or {}).get("suggested_questions") or []
            )[:3],
            "source_dataset": ds.name,
        }
        result = DatasetAnalysisResult(
            organization_id=ctx.organization_id,
            analysis_id=analysis.id,
            metrics_json=metrics,
            chart_spec_json=chart_spec,
            structured_answer_json=structured,
            calculated_summary=summary,
            ai_explanation=None,
            execution_ms=exec_ms,
        )
        self.db.add(result)
        await self.db.flush()
        return self._serialize_analysis(analysis, result, ds)

    async def list_qa_threads(
        self, ctx: WorkspaceContext, dataset_id: uuid.UUID
    ) -> list[DatasetQAThreadOut]:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id)
        threads = await self.repo.list_qa_threads(
            organization_id=ctx.organization_id, dataset_id=dataset_id
        )
        return [self._serialize_thread(t) for t in threads]

    async def create_qa_thread(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        payload: DatasetQAThreadCreate,
    ) -> DatasetQAThreadOut:
        ds = await self.repo.get_dataset(organization_id=ctx.organization_id, dataset_id=dataset_id)
        if ds is None:
            raise NotFoundError("Dataset not found")
        await verify_project_access(self.db, ctx, ds.project_id, require_write=True)
        for sec_id in payload.secondary_dataset_ids:
            sec = await self.repo.get_dataset(
                organization_id=ctx.organization_id, dataset_id=sec_id
            )
            if sec is None:
                raise NotFoundError(f"Secondary dataset {sec_id} not found")
            await verify_project_access(self.db, ctx, sec.project_id)

        thread = DatasetQAThread(
            organization_id=ctx.organization_id,
            project_id=ds.project_id,
            dataset_id=ds.id,
            secondary_dataset_ids_json=[str(x) for x in payload.secondary_dataset_ids],
            title=payload.title.strip(),
            created_by=ctx.user_id,
        )
        self.db.add(thread)
        await self.db.flush()
        reloaded = await self.repo.get_qa_thread(
            organization_id=ctx.organization_id, thread_id=thread.id
        )
        assert reloaded is not None
        return self._serialize_thread(reloaded)

    def _serialize_thread(self, t: DatasetQAThread) -> DatasetQAThreadOut:
        return DatasetQAThreadOut(
            id=t.id,
            dataset_id=t.dataset_id,
            project_id=t.project_id,
            title=t.title,
            secondary_dataset_ids=list(t.secondary_dataset_ids_json or []),
            messages=[
                DatasetQAMessageOut(
                    id=m.id,
                    thread_id=m.thread_id,
                    role=m.role,
                    content=m.content,
                    structured_payload=m.structured_payload_json,
                    chart_spec=m.chart_spec_json,
                    analysis_id=m.analysis_id,
                    created_at=m.created_at,
                )
                for m in t.messages
            ],
            updated_at=t.updated_at,
        )

    async def _llm_choose_plan(
        self,
        *,
        ctx: WorkspaceContext,
        ds: Dataset,
        df: pd.DataFrame,
        question: str,
        conversation_context: str,
        model: str | None,
    ) -> tuple[dict[str, Any] | None, str | None]:
        """Use Groq to produce a structured query plan validated against real columns."""
        cols_desc = "\n".join(
            f"- {c.name} (type={c.inferred_type}, role={c.semantic_override or c.semantic_type}, unique={c.unique_count})"
            for c in ds.columns
        )
        try:
            resp = await self.ai.complete(
                messages=build_data_plan_messages(
                    dataset_name=ds.name,
                    columns_summary=cols_desc,
                    question=question,
                    conversation_context=conversation_context,
                ),
                organization_id=ctx.organization_id,
                user_id=ctx.user_id,
                project_id=ds.project_id,
                module="data",
                request_type="dataset_query_plan",
                model=model,
                json_mode=True,
                temperature=0.0,
                max_tokens=500,
                reference_id=ds.id,
            )
            parsed = extract_json_object(resp.content)
        except Exception:
            return None, None

        if parsed.get("answerable") is False and parsed.get("cannot_answer_reason"):
            return None, str(parsed["cannot_answer_reason"])

        op = str(parsed.get("operation") or "")
        if op not in AnalysisOperationRegistry.ALLOWED_OPERATIONS:
            return None, None

        valid_cols = set(df.columns)
        raw_limit = parsed.get("limit")
        limit_val = int(raw_limit) if isinstance(raw_limit, (int, float, str)) else 12
        validated_plan: dict[str, Any] = {
            "operation": op,
            "limit": min(25, max(3, limit_val)),
        }
        for key in ("metric", "group_by", "secondary_group", "date_column"):
            val = parsed.get(key)
            if isinstance(val, str) and val in valid_cols:
                validated_plan[key] = val
        if isinstance(parsed.get("granularity"), str) and parsed["granularity"] in {
            "day",
            "week",
            "month",
            "quarter",
            "year",
        }:
            validated_plan["granularity"] = parsed["granularity"]
        if isinstance(parsed.get("agg"), str) and parsed["agg"] in {"sum", "mean", "count"}:
            validated_plan["agg"] = parsed["agg"]
        raw_filters = parsed.get("filters")
        if isinstance(raw_filters, list):
            validated_plan["filters"] = [
                f for f in raw_filters if isinstance(f, dict) and f.get("column") in valid_cols
            ]
        if isinstance(parsed.get("preferred_chart"), str):
            validated_plan["preferred_chart"] = parsed["preferred_chart"]
        return validated_plan, None

    async def query_natural_language(
        self,
        ctx: WorkspaceContext,
        dataset_id: uuid.UUID,
        payload: DatasetNLQueryRequest,
    ) -> DatasetAnalysisOut:
        ds, df = await self._load_authorized_df(ctx, dataset_id)
        await verify_project_access(self.db, ctx, ds.project_id, require_write=True)

        # Load/verify optional thread & conversation memory
        thread: DatasetQAThread | None = None
        prior_context: dict[str, Any] = {}
        convo_text = ""
        if payload.thread_id is not None:
            thread = await self.repo.get_qa_thread(
                organization_id=ctx.organization_id, thread_id=payload.thread_id
            )
            if thread is None:
                raise NotFoundError("Dataset Q&A thread not found")
            recent_msgs = thread.messages[-6:]
            convo_lines = []
            for m in recent_msgs:
                convo_lines.append(f"{m.role}: {m.content[:220]}")
                if m.role == "assistant" and isinstance(m.structured_payload_json, dict):
                    plan_used = m.structured_payload_json.get("plan_used")
                    if isinstance(plan_used, dict):
                        prior_context = plan_used
            convo_text = "\n".join(convo_lines)
        else:
            thread = DatasetQAThread(
                organization_id=ctx.organization_id,
                project_id=ds.project_id,
                dataset_id=ds.id,
                secondary_dataset_ids_json=[str(x) for x in payload.secondary_dataset_ids],
                title=payload.question.strip()[:120] or "Dataset Q&A",
                created_by=ctx.user_id,
            )
            self.db.add(thread)
            await self.db.flush()

        # Verify optional secondary datasets for cross-dataset questions
        secondary_summaries: list[dict[str, Any]] = []
        for sec_id in payload.secondary_dataset_ids:
            if sec_id == ds.id:
                continue
            sec_ds, sec_df = await self._load_authorized_df(ctx, sec_id)
            sec_plan = AnalysisOperationRegistry.infer_plan_from_question(
                sec_df, payload.question, prior_context=prior_context
            )
            sec_metrics, sec_sum, _, _ = AnalysisOperationRegistry.execute_plan_with_chart(
                sec_df, sec_plan
            )
            secondary_summaries.append(
                {
                    "dataset_id": str(sec_ds.id),
                    "dataset_name": sec_ds.name,
                    "summary": sec_sum,
                    "metrics": sec_metrics,
                }
            )

        ready, reason = self.ai.is_provider_configured(model=payload.model)
        cannot_answer_reason: str | None = None
        plan: dict[str, Any] | None = None

        if payload.include_ai_explanation and ready and not payload.filters:
            plan, cannot_answer_reason = await self._llm_choose_plan(
                ctx=ctx,
                ds=ds,
                df=df,
                question=payload.question,
                conversation_context=convo_text,
                model=payload.model,
            )

        if plan is None:
            plan = AnalysisOperationRegistry.infer_plan_from_question(
                df, payload.question, prior_context=prior_context
            )
        if payload.filters:
            existing = list(plan.get("filters") or [])
            plan["filters"] = existing + [f.model_dump() for f in payload.filters]

        metrics, summary, chart_spec, exec_ms = AnalysisOperationRegistry.execute_plan_with_chart(
            df, plan
        )
        if secondary_summaries:
            metrics["secondary_datasets"] = secondary_summaries

        ai_explanation: str | None = None
        ai_provider: str | None = None
        ai_model: str | None = None
        explanation_status = "skipped"
        structured_answer: dict[str, Any] = {
            "direct_answer": cannot_answer_reason or summary,
            "calculated_values": metrics,
            "explanation": (
                cannot_answer_reason
                or f"Calculated directly using {plan.get('operation')} across {ds.row_count:,} record(s) in '{ds.name}'."
            ),
            "observations": [],
            "limitations": cannot_answer_reason
            or (
                f"Filtered to {metrics.get('record_count', ds.row_count):,} record(s)."
                if metrics.get("applied_filters")
                else "Reflects correlation and aggregations over uploaded values; causation is not implied."
            ),
            "suggested_followups": list(
                (ds.source_metadata_json or {}).get("suggested_questions") or []
            )[:3],
            "source_datasets": [ds.name] + [s["dataset_name"] for s in secondary_summaries],
            "applied_filters": metrics.get("applied_filters", []),
            "plan_used": plan,
        }

        if payload.include_ai_explanation:
            if ready:
                try:
                    resp = await self.ai.complete(
                        messages=build_data_structured_answer_messages(
                            dataset_name=ds.name,
                            question=payload.question,
                            calculated_summary=summary,
                            calculated_metrics_json=json.dumps(metrics, default=str)[:9000],
                            conversation_context=convo_text,
                        ),
                        organization_id=ctx.organization_id,
                        user_id=ctx.user_id,
                        project_id=ds.project_id,
                        module="data",
                        request_type="dataset_query_explain",
                        model=payload.model,
                        json_mode=True,
                        reference_id=ds.id,
                    )
                    parsed_exp = extract_json_object(resp.content)
                    direct = _strip_markdown(str(parsed_exp.get("direct_answer") or summary))
                    expl = _strip_markdown(str(parsed_exp.get("explanation") or direct))
                    raw_obs = parsed_exp.get("observations")
                    obs = [
                        _strip_markdown(str(x))
                        for x in (raw_obs if isinstance(raw_obs, list) else [])
                        if str(x).strip()
                    ]
                    lims = _strip_markdown(
                        str(parsed_exp.get("limitations") or structured_answer["limitations"])
                    )
                    raw_fups = parsed_exp.get("suggested_followups")
                    fups = [
                        _strip_markdown(str(x))
                        for x in (raw_fups if isinstance(raw_fups, list) else [])
                        if str(x).strip()
                    ] or structured_answer["suggested_followups"]

                    structured_answer.update(
                        {
                            "direct_answer": cannot_answer_reason or direct,
                            "explanation": expl,
                            "observations": obs[:5],
                            "limitations": lims,
                            "suggested_followups": fups[:4],
                        }
                    )
                    ai_explanation = f"{structured_answer['direct_answer']} — {expl}"
                    ai_provider = resp.provider
                    ai_model = resp.model
                    explanation_status = "ai_generated"
                except Exception:
                    explanation_status = "python_computed_only"
            else:
                explanation_status = f"ai_unavailable: {reason}"

        analysis = DatasetAnalysis(
            organization_id=ctx.organization_id,
            project_id=ds.project_id,
            dataset_id=ds.id,
            thread_id=thread.id if thread else None,
            name=payload.question[:120],
            operation=str(plan.get("operation", "overview_kpis")),
            question=payload.question,
            plan_json=plan,
            filters_json={"items": [f.model_dump() for f in payload.filters]},
            is_saved=False,
            status="completed",
            created_by=ctx.user_id,
        )
        self.db.add(analysis)
        await self.db.flush()

        result = DatasetAnalysisResult(
            organization_id=ctx.organization_id,
            analysis_id=analysis.id,
            metrics_json=metrics,
            chart_spec_json=chart_spec,
            structured_answer_json=structured_answer,
            calculated_summary=summary,
            ai_explanation=ai_explanation,
            ai_provider=ai_provider,
            ai_model=ai_model,
            execution_ms=exec_ms,
        )
        self.db.add(result)
        await self.db.flush()

        if thread is not None:
            self.db.add(
                DatasetQAMessage(
                    organization_id=ctx.organization_id,
                    thread_id=thread.id,
                    role="user",
                    content=payload.question,
                )
            )
            self.db.add(
                DatasetQAMessage(
                    organization_id=ctx.organization_id,
                    thread_id=thread.id,
                    role="assistant",
                    content=str(structured_answer["direct_answer"]),
                    structured_payload_json=structured_answer,
                    chart_spec_json=chart_spec,
                    analysis_id=analysis.id,
                )
            )
            thread.updated_at = utc_now()
            await self.db.flush()

        return self._serialize_analysis(analysis, result, ds, explanation_status=explanation_status)

    async def update_analysis(
        self,
        ctx: WorkspaceContext,
        analysis_id: uuid.UUID,
        payload: DatasetAnalysisUpdateRequest,
    ) -> DatasetAnalysisOut:
        found = await self.repo.get_analysis(
            organization_id=ctx.organization_id, analysis_id=analysis_id
        )
        if found is None:
            raise NotFoundError("Dataset analysis not found")
        a, res, ds = found
        await verify_project_access(self.db, ctx, ds.project_id, require_write=True)
        if payload.name is not None:
            a.name = payload.name.strip()
        if payload.is_saved is not None:
            a.is_saved = payload.is_saved
        await self.db.flush()
        return self._serialize_analysis(a, res, ds)

    async def list_analyses(
        self, ctx: WorkspaceContext, *, dataset_id: uuid.UUID | None = None
    ) -> list[DatasetAnalysisOut]:
        if dataset_id is not None:
            ds = await self.repo.get_dataset(
                organization_id=ctx.organization_id, dataset_id=dataset_id
            )
            if ds is None:
                raise NotFoundError("Dataset not found")
            await verify_project_access(self.db, ctx, ds.project_id)

        rows = await self.repo.list_analyses(
            organization_id=ctx.organization_id, dataset_id=dataset_id
        )
        visible: list[DatasetAnalysisOut] = []
        for a, res, d in rows:
            if dataset_id is None:
                allowed = False
                with suppress(PermissionDeniedError, NotFoundError):
                    await verify_project_access(self.db, ctx, d.project_id)
                    allowed = True
                if not allowed:
                    continue
            visible.append(self._serialize_analysis(a, res, d))
        return visible

    async def get_analysis(
        self, ctx: WorkspaceContext, analysis_id: uuid.UUID
    ) -> DatasetAnalysisOut:
        found = await self.repo.get_analysis(
            organization_id=ctx.organization_id, analysis_id=analysis_id
        )
        if found is None:
            raise NotFoundError("Dataset analysis not found")
        a, res, d = found
        await verify_project_access(self.db, ctx, d.project_id)
        return self._serialize_analysis(a, res, d)

    def _serialize_analysis(
        self,
        a: DatasetAnalysis,
        res: DatasetAnalysisResult | None,
        ds: Dataset,
        *,
        explanation_status: str | None = None,
    ) -> DatasetAnalysisOut:
        status_val = explanation_status or (
            "ai_generated" if (res and res.ai_explanation) else "python_computed_only"
        )
        raw_filters: list[dict[str, Any]] = (
            list(a.filters_json.get("items") or [])
            if isinstance(a.filters_json, dict)
            else []
        )
        return DatasetAnalysisOut(
            id=a.id,
            dataset_id=a.dataset_id,
            dataset_name=ds.name,
            thread_id=a.thread_id,
            name=a.name,
            operation=a.operation,
            question=a.question,
            is_saved=a.is_saved,
            filters=list(raw_filters),
            status=a.status,
            metrics=dict(res.metrics_json or {}) if res else {},
            chart_spec=dict(res.chart_spec_json or {}) if (res and res.chart_spec_json) else None,
            structured_answer=(
                dict(res.structured_answer_json or {})
                if (res and res.structured_answer_json)
                else None
            ),
            calculated_summary=res.calculated_summary if res else "",
            ai_explanation=res.ai_explanation if res else None,
            explanation_status=status_val,
            created_at=a.created_at,
        )
