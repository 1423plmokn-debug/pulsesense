"""Deterministic feature summarization and anomaly detection for grounded AI prompts."""

from __future__ import annotations

import statistics
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import MetricPoint, MonitoringSession
from app.services.session_service import SessionNotFoundError


def _mean_or_none(values: list[float | None], decimals: int = 2) -> float | None:
    """Return rounded arithmetic mean ignoring None entries."""
    clean = [v for v in values if v is not None]
    if not clean:
        return None
    return round(sum(clean) / len(clean), decimals)


def _delta_or_none(
    current: float | None,
    baseline: float | None,
    decimals: int = 2,
) -> float | None:
    """Compute numeric delta (current - baseline) when both values exist."""
    if current is None or baseline is None:
        return None
    return round(current - baseline, decimals)


def build_session_feature_summary(db: Session, session_id: str) -> dict[str, Any]:
    """Build a compact, strictly factual JSON summary from SQLite for LLM grounding."""
    session_obj = db.get(MonitoringSession, session_id)
    if session_obj is None:
        raise SessionNotFoundError(f"Session '{session_id}' not found.")

    rows = db.scalars(
        select(MetricPoint)
        .where(MetricPoint.session_id == session_id)
        .order_by(MetricPoint.timestamp_ms.asc())
    ).all()

    total_points = len(rows)
    valid_points = sum(1 for r in rows if r.is_valid)

    def _pct(count: int) -> float:
        return round((count / total_points) * 100.0, 1) if total_points > 0 else 0.0

    optimal_count = sum(1 for r in rows if r.signal_state == "optimal")
    acceptable_count = sum(1 for r in rows if r.signal_state == "acceptable")
    unstable_count = sum(1 for r in rows if r.signal_state == "unstable")
    no_finger_count = sum(1 for r in rows if r.signal_state == "no_finger")

    # Deterministic anomaly & motion-artifact detection on 1-second metrics
    bpm_samples = [float(r.bpm) for r in rows if r.bpm is not None]
    median_bpm = statistics.median(bpm_samples) if bpm_samples else None

    candidate_events: list[tuple[float, dict[str, Any]]] = []
    for r in rows:
        deviates_from_median = (
            r.bpm is not None
            and median_bpm is not None
            and median_bpm > 0.0
            and abs(r.bpm - median_bpm) / median_bpm > 0.20
        )
        extreme_bpm = r.bpm is not None and (r.bpm > 110.0 or r.bpm < 50.0)
        sqi_drop = bool(r.finger_detected) and r.sqi < 50.0

        if not (deviates_from_median or extreme_bpm or sqi_drop):
            continue

        classification = (
            "likely_motion_artifact"
            if r.sqi < 55.0
            else "verified_physiological_shift"
        )
        # Rank severity so the top 10 most notable anomalies are retained
        bpm_dev = (
            abs(r.bpm - median_bpm) / median_bpm
            if (r.bpm is not None and median_bpm and median_bpm > 0.0)
            else 0.0
        )
        severity = max(0.0, 100.0 - r.sqi) + bpm_dev * 100.0 + (20.0 if extreme_bpm else 0.0)

        candidate_events.append(
            (
                severity,
                {
                    "elapsed_sec": round(float(r.elapsed_sec), 2),
                    "bpm": r.bpm,
                    "spo2": r.spo2,
                    "sqi": round(float(r.sqi), 1),
                    "signal_state": r.signal_state,
                    "classification": classification,
                },
            )
        )

    top_events = [
        item[1]
        for item in sorted(candidate_events, key=lambda pair: pair[0], reverse=True)[:10]
    ]
    top_events.sort(key=lambda ev: ev["elapsed_sec"])

    # Personal baseline from up to 7 most recent OTHER completed sessions
    other_completed = db.scalars(
        select(MonitoringSession)
        .where(
            MonitoringSession.id != session_id,
            MonitoringSession.status == "completed",
        )
        .order_by(MonitoringSession.started_at.desc())
        .limit(7)
    ).all()

    baseline_avg_bpm = _mean_or_none([s.avg_bpm for s in other_completed], 1)
    baseline_avg_spo2 = _mean_or_none([s.avg_spo2 for s in other_completed], 1)
    baseline_avg_hrv_rmssd = _mean_or_none([s.avg_hrv_rmssd for s in other_completed], 2)
    baseline_avg_sqi = _mean_or_none([s.avg_sqi for s in other_completed], 1)

    return {
        "session_metadata": {
            "id": session_obj.id,
            "title": session_obj.title,
            "started_at": session_obj.started_at.isoformat(),
            "ended_at": session_obj.ended_at.isoformat() if session_obj.ended_at else None,
            "duration_sec": session_obj.duration_sec,
            "source_mode": session_obj.source_mode,
            "status": session_obj.status,
            "notes": session_obj.notes,
        },
        "recorded_metrics": {
            "avg_bpm": session_obj.avg_bpm,
            "min_bpm": session_obj.min_bpm,
            "max_bpm": session_obj.max_bpm,
            "avg_spo2": session_obj.avg_spo2,
            "avg_hrv_rmssd": session_obj.avg_hrv_rmssd,
            "avg_hrv_sdnn": session_obj.avg_hrv_sdnn,
            "avg_perfusion_index": session_obj.avg_perfusion_index,
            "avg_sqi": session_obj.avg_sqi,
            "valid_sample_ratio": session_obj.valid_sample_ratio,
        },
        "signal_quality_breakdown": {
            "total_points": total_points,
            "valid_points": valid_points,
            "optimal_pct": _pct(optimal_count),
            "acceptable_pct": _pct(acceptable_count),
            "unstable_pct": _pct(unstable_count),
            "no_finger_pct": _pct(no_finger_count),
        },
        "anomalies_and_artifacts": top_events,
        "baseline_comparison": {
            "baseline_session_count": len(other_completed),
            "baseline_avg_bpm": baseline_avg_bpm,
            "baseline_avg_spo2": baseline_avg_spo2,
            "baseline_avg_hrv_rmssd": baseline_avg_hrv_rmssd,
            "baseline_avg_sqi": baseline_avg_sqi,
            "delta_bpm": _delta_or_none(session_obj.avg_bpm, baseline_avg_bpm, 1),
            "delta_spo2": _delta_or_none(session_obj.avg_spo2, baseline_avg_spo2, 1),
            "delta_hrv_rmssd": _delta_or_none(
                session_obj.avg_hrv_rmssd, baseline_avg_hrv_rmssd, 2
            ),
        },
    }


def build_multi_session_context(
    db: Session,
    session_ids: list[str],
) -> dict[str, Any]:
    """Build compact feature summaries for up to 5 requested (or 3 recent) sessions."""
    if session_ids:
        target_ids = list(dict.fromkeys(session_ids))[:5]
    else:
        recent_rows = db.scalars(
            select(MonitoringSession.id)
            .where(MonitoringSession.status == "completed")
            .order_by(MonitoringSession.started_at.desc())
            .limit(3)
        ).all()
        target_ids = list(recent_rows)

    summaries = [build_session_feature_summary(db, sid) for sid in target_ids]
    return {
        "referenced_session_ids": target_ids,
        "sessions": summaries,
    }
