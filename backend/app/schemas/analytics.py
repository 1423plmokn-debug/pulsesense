"""Pydantic v2 schemas for longitudinal analytics, calendar, and comparison APIs."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.sessions import SessionSummaryResponse


class OverviewAverages(BaseModel):
    """Aggregated multi-session physiological averages."""

    avg_bpm: float | None = None
    avg_spo2: float | None = None
    avg_hrv_rmssd: float | None = None
    avg_sqi: float | None = None


class AnalyticsOverviewResponse(BaseModel):
    """Dashboard overview payload summarizing completed sessions and recent SQI."""

    total_completed_sessions: int
    latest_session: SessionSummaryResponse | None = None
    seven_day_averages: OverviewAverages
    recent_sessions: list[SessionSummaryResponse]
    recent_sqi_points: list[float]


class TrendPoint(BaseModel):
    """Chronological completed-session summary point for trend charts."""

    session_id: str
    title: str
    started_at: datetime
    duration_sec: float
    avg_bpm: float | None = None
    avg_spo2: float | None = None
    avg_hrv_rmssd: float | None = None
    avg_sqi: float | None = None
    avg_perfusion_index: float | None = None


class AnalyticsTrendsResponse(BaseModel):
    """Chronological trend response over a requested day window."""

    days: int
    points: list[TrendPoint]


class CalendarDaySummary(BaseModel):
    """Daily aggregated count and averages for the calendar strip."""

    date: str
    session_count: int
    avg_bpm: float | None = None
    avg_spo2: float | None = None


class AnalyticsCalendarResponse(BaseModel):
    """Multi-day calendar summary response."""

    days: int
    calendar: list[CalendarDaySummary]


class CompareSessionsRequest(BaseModel):
    """Request payload specifying 2 to 5 session IDs to compare."""

    session_ids: list[str] = Field(min_length=2, max_length=5)


class ComparisonDelta(BaseModel):
    """Metric deltas relative to the baseline (first) session."""

    bpm_delta: float | None = None
    spo2_delta: float | None = None
    hrv_rmssd_delta: float | None = None
    sqi_delta: float | None = None
    perfusion_index_delta: float | None = None
    duration_delta_sec: float | None = None


class ComparedSessionItem(BaseModel):
    """Single session entry paired with its deltas against the baseline session."""

    session: SessionSummaryResponse
    deltas_vs_baseline: ComparisonDelta


class AnalyticsCompareResponse(BaseModel):
    """Side-by-side comparison payload across 2-5 sessions."""

    baseline_session_id: str
    items: list[ComparedSessionItem]
