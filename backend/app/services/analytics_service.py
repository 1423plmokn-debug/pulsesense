"""Longitudinal analytics, calendar aggregation, and session comparison service."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import MetricPoint, MonitoringSession
from app.schemas.analytics import (
    AnalyticsCalendarResponse,
    AnalyticsCompareResponse,
    AnalyticsOverviewResponse,
    AnalyticsTrendsResponse,
    CalendarDaySummary,
    ComparedSessionItem,
    ComparisonDelta,
    OverviewAverages,
    TrendPoint,
)
from app.schemas.sessions import SessionSummaryResponse
from app.services.session_service import SessionNotFoundError


def _as_utc(dt: datetime) -> datetime:
    """Normalize SQLite naive/aware datetimes to UTC aware."""
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _avg(values: list[float | None], decimals: int = 1) -> float | None:
    """Compute rounded average ignoring None entries."""
    clean = [v for v in values if v is not None]
    if not clean:
        return None
    return round(sum(clean) / len(clean), decimals)


def _delta(val: float | None, base: float | None, decimals: int = 2) -> float | None:
    """Compute (val - base) when both values are present."""
    if val is None or base is None:
        return None
    return round(val - base, decimals)


class AnalyticsService:
    """Read-only analytics queries over completed MonitoringSessions."""

    def get_overview(self, db: Session) -> AnalyticsOverviewResponse:
        """Build overview dashboard stats, 7-day averages, last 3 sessions, and 56 SQI points."""
        completed = db.scalars(
            select(MonitoringSession)
            .where(MonitoringSession.status == "completed")
            .order_by(MonitoringSession.started_at.desc())
        ).all()

        total_completed = len(completed)
        latest_session = (
            SessionSummaryResponse.model_validate(completed[0]) if completed else None
        )
        recent_sessions = [
            SessionSummaryResponse.model_validate(s) for s in completed[:3]
        ]

        cutoff_7d = datetime.now(timezone.utc) - timedelta(days=7)
        last_7d = [s for s in completed if _as_utc(s.started_at) >= cutoff_7d]
        seven_day_averages = OverviewAverages(
            avg_bpm=_avg([s.avg_bpm for s in last_7d], 1),
            avg_spo2=_avg([s.avg_spo2 for s in last_7d], 1),
            avg_hrv_rmssd=_avg([s.avg_hrv_rmssd for s in last_7d], 2),
            avg_sqi=_avg([s.avg_sqi for s in last_7d], 1),
        )

        # Fetch last 56 SQI points chronologically for the UI dot-matrix visualization
        sqi_desc = db.scalars(
            select(MetricPoint.sqi)
            .join(MonitoringSession, MetricPoint.session_id == MonitoringSession.id)
            .where(MonitoringSession.status == "completed")
            .order_by(MetricPoint.id.desc())
            .limit(56)
        ).all()
        recent_sqi_points = [round(float(val), 1) for val in reversed(sqi_desc)]

        return AnalyticsOverviewResponse(
            total_completed_sessions=total_completed,
            latest_session=latest_session,
            seven_day_averages=seven_day_averages,
            recent_sessions=recent_sessions,
            recent_sqi_points=recent_sqi_points,
        )

    def get_trends(self, db: Session, days: int = 30) -> AnalyticsTrendsResponse:
        """Return chronological completed-session trend points within the last `days`."""
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        completed = db.scalars(
            select(MonitoringSession)
            .where(MonitoringSession.status == "completed")
            .order_by(MonitoringSession.started_at.asc())
        ).all()

        points = [
            TrendPoint(
                session_id=s.id,
                title=s.title,
                started_at=s.started_at,
                duration_sec=s.duration_sec,
                avg_bpm=s.avg_bpm,
                avg_spo2=s.avg_spo2,
                avg_hrv_rmssd=s.avg_hrv_rmssd,
                avg_sqi=s.avg_sqi,
                avg_perfusion_index=s.avg_perfusion_index,
            )
            for s in completed
            if _as_utc(s.started_at) >= cutoff
        ]
        return AnalyticsTrendsResponse(days=days, points=points)

    def get_calendar(self, db: Session, days: int = 14) -> AnalyticsCalendarResponse:
        """Return continuous daily session counts and BPM/SpO2 averages for `days`."""
        today = datetime.now(timezone.utc).date()
        start_date = today - timedelta(days=days - 1)

        completed = db.scalars(
            select(MonitoringSession).where(MonitoringSession.status == "completed")
        ).all()

        grouped: dict[str, list[MonitoringSession]] = defaultdict(list)
        for s in completed:
            s_date = _as_utc(s.started_at).date()
            if start_date <= s_date <= today:
                grouped[s_date.isoformat()].append(s)

        calendar_items: list[CalendarDaySummary] = []
        for offset in range(days):
            day_str = (start_date + timedelta(days=offset)).isoformat()
            day_sessions = grouped.get(day_str, [])
            calendar_items.append(
                CalendarDaySummary(
                    date=day_str,
                    session_count=len(day_sessions),
                    avg_bpm=_avg([s.avg_bpm for s in day_sessions], 1),
                    avg_spo2=_avg([s.avg_spo2 for s in day_sessions], 1),
                )
            )

        return AnalyticsCalendarResponse(days=days, calendar=calendar_items)

    def compare_sessions(
        self,
        db: Session,
        session_ids: list[str],
    ) -> AnalyticsCompareResponse:
        """Compare 2-5 sessions side by side with pairwise deltas vs the baseline."""
        unique_ids = list(dict.fromkeys(session_ids))
        if len(unique_ids) < 2:
            raise ValueError("At least 2 distinct session_ids are required for comparison.")

        rows = db.scalars(
            select(MonitoringSession).where(MonitoringSession.id.in_(unique_ids))
        ).all()
        by_id = {row.id: row for row in rows}

        missing = [sid for sid in unique_ids if sid not in by_id]
        if missing:
            raise SessionNotFoundError(f"Sessions not found: {', '.join(missing)}")

        ordered_sessions = [by_id[sid] for sid in unique_ids]
        baseline = ordered_sessions[0]

        items: list[ComparedSessionItem] = []
        for s in ordered_sessions:
            deltas = ComparisonDelta(
                bpm_delta=_delta(s.avg_bpm, baseline.avg_bpm, 1),
                spo2_delta=_delta(s.avg_spo2, baseline.avg_spo2, 1),
                hrv_rmssd_delta=_delta(s.avg_hrv_rmssd, baseline.avg_hrv_rmssd, 2),
                sqi_delta=_delta(s.avg_sqi, baseline.avg_sqi, 1),
                perfusion_index_delta=_delta(
                    s.avg_perfusion_index, baseline.avg_perfusion_index, 3
                ),
                duration_delta_sec=_delta(s.duration_sec, baseline.duration_sec, 2),
            )
            items.append(
                ComparedSessionItem(
                    session=SessionSummaryResponse.model_validate(s),
                    deltas_vs_baseline=deltas,
                )
            )

        return AnalyticsCompareResponse(
            baseline_session_id=baseline.id,
            items=items,
        )
