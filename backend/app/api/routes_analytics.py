"""REST API routes for dashboard overview, trends, calendar, and comparison."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.runtime import AppRuntime, get_runtime
from app.db.database import get_db
from app.schemas.analytics import (
    AnalyticsCalendarResponse,
    AnalyticsCompareResponse,
    AnalyticsOverviewResponse,
    AnalyticsTrendsResponse,
    CompareSessionsRequest,
)
from app.services.session_service import SessionNotFoundError

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/overview", response_model=AnalyticsOverviewResponse)
def get_overview(
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AnalyticsOverviewResponse:
    """Return dashboard overview statistics across completed sessions."""
    return runtime.analytics_service.get_overview(db=db)


@router.get("/trends", response_model=AnalyticsTrendsResponse)
def get_trends(
    days: int = Query(default=30, ge=1, le=365),
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AnalyticsTrendsResponse:
    """Return chronological completed-session trend points."""
    return runtime.analytics_service.get_trends(db=db, days=days)


@router.get("/calendar", response_model=AnalyticsCalendarResponse)
def get_calendar(
    days: int = Query(default=14, ge=1, le=90),
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AnalyticsCalendarResponse:
    """Return daily session counts and average BPM/SpO2 for the calendar strip."""
    return runtime.analytics_service.get_calendar(db=db, days=days)


@router.post("/compare", response_model=AnalyticsCompareResponse)
def compare_sessions(
    payload: CompareSessionsRequest,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AnalyticsCompareResponse:
    """Compare 2 to 5 sessions side-by-side with deltas against the first session."""
    try:
        return runtime.analytics_service.compare_sessions(
            db=db,
            session_ids=payload.session_ids,
        )
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
