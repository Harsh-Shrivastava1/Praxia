"""HTTP routes for Praxia Data Intelligence endpoints under /api/v1/analytics."""

from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database.dependencies import get_db_session
from app.core.middleware.rate_limit import enforce_ai_rate_limit
from app.core.security.dependencies import WorkspaceContext, require_permission
from app.modules.analytics.schemas import (
    DatasetAnalysisRequest,
    DatasetAnalysisUpdateRequest,
    DatasetCleanRequest,
    DatasetColumnUpdateRequest,
    DatasetCompareMergeRequest,
    DatasetNLQueryRequest,
    DatasetQAThreadCreate,
    DatasetSheetSelectRequest,
)
from app.modules.analytics.service import AnalyticsService
from app.shared.responses import ok

router = APIRouter(prefix="/analytics", tags=["Analytics"])

@router.post("/datasets/upload", status_code=201)
async def upload_dataset(
    file: UploadFile = File(...),
    project_id: uuid.UUID = Form(...),
    name: str | None = Form(default=None),
    description: str | None = Form(default=None),
    selected_sheet: str | None = Form(default=None),
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    raw_bytes = await file.read()
    service = AnalyticsService(db)
    ds = await service.upload_dataset(
        ctx,
        project_id=project_id,
        filename=file.filename or "dataset.csv",
        raw_bytes=raw_bytes,
        name=name,
        description=description,
        selected_sheet=selected_sheet,
    )
    return ok(ds.model_dump(mode="json"), message="Dataset uploaded and profiled")


@router.post("/datasets/from-document/{document_id}", status_code=201)
async def import_dataset_from_document(
    document_id: uuid.UUID,
    name: str | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    ds = await service.import_from_document(ctx, document_id, name=name)
    return ok(ds.model_dump(mode="json"), message="Dataset imported from document")


@router.post("/datasets/compare-or-merge")
async def compare_or_merge_datasets(
    payload: DatasetCompareMergeRequest,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    res = await service.compare_or_merge_datasets(ctx, payload)
    return ok(res, message="Dataset comparison/merge evaluated")


@router.get("/datasets")
async def list_datasets(
    project_id: uuid.UUID | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    datasets = await service.list_datasets(ctx, project_id=project_id)
    return ok([d.model_dump(mode="json") for d in datasets], message="Datasets retrieved")


@router.get("/datasets/{dataset_id}")
async def get_dataset(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    ds = await service.get_dataset(ctx, dataset_id)
    return ok(ds.model_dump(mode="json"), message="Dataset retrieved")


@router.post("/datasets/{dataset_id}/retry")
async def retry_dataset_processing(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    ds = await service.select_sheet_or_retry(ctx, dataset_id)
    return ok(ds.model_dump(mode="json"), message="Dataset reprocessed")


@router.post("/datasets/{dataset_id}/select-sheet")
async def select_dataset_sheet(
    dataset_id: uuid.UUID,
    payload: DatasetSheetSelectRequest,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    ds = await service.select_sheet_or_retry(ctx, dataset_id, selected_sheet=payload.sheet_name)
    return ok(ds.model_dump(mode="json"), message="Worksheet/table selected and profiled")


@router.patch("/datasets/{dataset_id}/columns/{column_name}")
async def update_dataset_column(
    dataset_id: uuid.UUID,
    column_name: str,
    payload: DatasetColumnUpdateRequest,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    ds = await service.update_column_metadata(ctx, dataset_id, column_name, payload)
    return ok(ds.model_dump(mode="json"), message="Column semantic meaning updated")


@router.post("/datasets/{dataset_id}/clean", status_code=201)
async def create_cleaned_dataset_version(
    dataset_id: uuid.UUID,
    payload: DatasetCleanRequest,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    ds = await service.create_cleaned_version(ctx, dataset_id, payload)
    return ok(ds.model_dump(mode="json"), message="Cleaned dataset version created")


@router.get("/datasets/{dataset_id}/download")
async def download_dataset(
    dataset_id: uuid.UUID,
    as_csv: bool = Query(default=False),
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    service = AnalyticsService(db)
    blob, media_type, filename = await service.download_dataset_bytes(
        ctx, dataset_id, as_csv=as_csv
    )
    return Response(
        content=blob,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete("/datasets/{dataset_id}")
async def delete_dataset(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:delete")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    await service.delete_dataset(ctx, dataset_id)
    return ok({"deleted": True, "id": str(dataset_id)}, message="Dataset deleted")


@router.get("/datasets/{dataset_id}/preview")
async def preview_dataset(
    dataset_id: uuid.UUID,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=250),
    search: str | None = Query(default=None),
    sort_by: str | None = Query(default=None),
    sort_dir: str = Query(default="asc", pattern="^(asc|desc)$"),
    filter_col: str | None = Query(default=None),
    filter_val: str | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    data = await service.preview_rows(
        ctx,
        dataset_id,
        page=page,
        page_size=page_size,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
        filter_col=filter_col,
        filter_val=filter_val,
    )
    return ok(data, message="Dataset preview retrieved")


@router.get("/datasets/{dataset_id}/schema")
async def get_dataset_schema(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    schema = await service.get_schema(ctx, dataset_id)
    return ok(schema, message="Dataset schema retrieved")


@router.get("/datasets/{dataset_id}/quality")
async def get_dataset_quality(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    quality = await service.get_quality(ctx, dataset_id)
    return ok(quality, message="Dataset quality report retrieved")


@router.get("/datasets/{dataset_id}/statistics")
async def get_dataset_statistics(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    stats = await service.get_statistics(ctx, dataset_id)
    return ok(stats, message="Dataset statistics retrieved")


@router.get("/datasets/{dataset_id}/charts")
async def get_dataset_charts(
    dataset_id: uuid.UUID,
    chart_type: str = Query(default="bar"),
    x_column: str = Query(...),
    y_column: str | None = Query(default=None),
    group_column: str | None = Query(default=None),
    agg: str = Query(default="sum"),
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    chart = await service.get_charts(
        ctx,
        dataset_id,
        chart_type=chart_type,
        x_column=x_column,
        y_column=y_column,
        group_column=group_column,
        agg=agg,
    )
    return ok(chart, message="Chart series generated")


@router.get("/datasets/{dataset_id}/charts/export")
async def export_dataset_chart(
    dataset_id: uuid.UUID,
    chart_type: str = Query(default="bar"),
    x_column: str = Query(...),
    y_column: str | None = Query(default=None),
    group_column: str | None = Query(default=None),
    agg: str = Query(default="sum"),
    format: str = Query(default="png"),
    title: str | None = Query(default=None),
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> Response:
    service = AnalyticsService(db)
    blob, media_type, filename = await service.export_chart(
        ctx,
        dataset_id,
        chart_type=chart_type,
        x_column=x_column,
        y_column=y_column,
        group_column=group_column,
        agg=agg,
        fmt=format,
        title=title,
    )
    return Response(
        content=blob,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/datasets/{dataset_id}/threads")
async def list_dataset_qa_threads(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    threads = await service.list_qa_threads(ctx, dataset_id)
    return ok([t.model_dump(mode="json") for t in threads], message="Q&A threads retrieved")


@router.post("/datasets/{dataset_id}/threads", status_code=201)
async def create_dataset_qa_thread(
    dataset_id: uuid.UUID,
    payload: DatasetQAThreadCreate,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    thread = await service.create_qa_thread(ctx, dataset_id, payload)
    return ok(thread.model_dump(mode="json"), message="Q&A thread created")


@router.post("/datasets/{dataset_id}/query", dependencies=[Depends(enforce_ai_rate_limit)])
async def query_dataset_natural_language(
    dataset_id: uuid.UUID,
    payload: DatasetNLQueryRequest,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    result = await service.query_natural_language(ctx, dataset_id, payload)
    return ok(result.model_dump(mode="json"), message="Dataset query executed")


@router.post("/datasets/{dataset_id}/analyses", status_code=201)
async def create_dataset_analysis(
    dataset_id: uuid.UUID,
    payload: DatasetAnalysisRequest,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    result = await service.run_deterministic_analysis(ctx, dataset_id, payload)
    return ok(result.model_dump(mode="json"), message="Analysis completed")


@router.get("/datasets/{dataset_id}/analyses")
async def list_dataset_analyses(
    dataset_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    analyses = await service.list_analyses(ctx, dataset_id=dataset_id)
    return ok([a.model_dump(mode="json") for a in analyses], message="Analyses retrieved")


@router.get("/analyses")
async def list_all_analyses(
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    analyses = await service.list_analyses(ctx)
    return ok([a.model_dump(mode="json") for a in analyses], message="Analyses retrieved")


@router.get("/analyses/{analysis_id}")
async def get_analysis_detail(
    analysis_id: uuid.UUID,
    ctx: WorkspaceContext = Depends(require_permission("datasets:read")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    result = await service.get_analysis(ctx, analysis_id)
    return ok(result.model_dump(mode="json"), message="Analysis retrieved")


@router.patch("/analyses/{analysis_id}")
async def update_analysis(
    analysis_id: uuid.UUID,
    payload: DatasetAnalysisUpdateRequest,
    ctx: WorkspaceContext = Depends(require_permission("datasets:write")),
    db: AsyncSession = Depends(get_db_session),
) -> dict[str, Any]:
    service = AnalyticsService(db)
    result = await service.update_analysis(ctx, analysis_id, payload)
    return ok(result.model_dump(mode="json"), message="Analysis updated")
