"""Pydantic v2 schemas for PDF and CSV session report generation and downloads."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class ReportGenerateRequest(BaseModel):
    """Request body to generate a PDF or CSV session report."""

    session_id: str
    report_format: Literal["pdf", "csv"] = "pdf"
    language: Literal["en", "ar"] = "en"
    include_ai_analysis: bool = True


class GeneratedReportResponse(BaseModel):
    """Metadata for a generated report stored on disk and in SQLite."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str
    report_format: str
    language: str
    file_path: str
    file_name: str
    file_size_bytes: int
    included_ai_analysis_id: str | None = None
    created_at: datetime


class ReportListResponse(BaseModel):
    """List of generated reports ordered newest first."""

    reports: list[GeneratedReportResponse]
    total: int


class ReportDeleteResponse(BaseModel):
    """Confirmation payload after deleting a report file and DB entry."""

    deleted: bool
    report_id: str
