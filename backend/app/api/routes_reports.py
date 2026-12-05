"""REST API routes for generating, listing, downloading, and deleting reports."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.runtime import AppRuntime, get_runtime
from app.db.database import get_db
from app.schemas.reports import (
    GeneratedReportResponse,
    ReportDeleteResponse,
    ReportGenerateRequest,
    ReportListResponse,
)
from app.services.report_service import ReportNotFoundError
from app.services.session_service import SessionNotFoundError

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.post(
    "/generate",
    response_model=GeneratedReportResponse,
    status_code=status.HTTP_201_CREATED,
)
def generate_report(
    payload: ReportGenerateRequest,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> GeneratedReportResponse:
    """Generate a PDF or CSV report for a monitoring session."""
    try:
        return runtime.report_service.generate_report(
            db=db,
            session_id=payload.session_id,
            report_format=payload.report_format,
            language=payload.language,
            include_ai_analysis=payload.include_ai_analysis,
        )
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("", response_model=ReportListResponse)
@router.get("/", response_model=ReportListResponse, include_in_schema=False)
def list_reports(
    session_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> ReportListResponse:
    """List generated reports newest first, optionally filtered by session_id."""
    return runtime.report_service.list_reports(db=db, session_id=session_id, limit=limit)


@router.get("/{report_id}/download")
def download_report(
    report_id: str,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> FileResponse:
    """Download a generated PDF or CSV report file."""
    try:
        row, file_path = runtime.report_service.get_report_for_download(
            db=db, report_id=report_id
        )
    except ReportNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    media_type = (
        "application/pdf"
        if row.report_format == "pdf"
        else "text/csv; charset=utf-8"
    )
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        filename=file_path.name,
    )


@router.delete("/{report_id}", response_model=ReportDeleteResponse)
def delete_report(
    report_id: str,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> ReportDeleteResponse:
    """Delete a generated report file from disk and remove its DB record."""
    try:
        runtime.report_service.delete_report(db=db, report_id=report_id)
        return ReportDeleteResponse(deleted=True, report_id=report_id)
    except ReportNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
