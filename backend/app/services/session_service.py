"""Thread-safe session lifecycle manager, hybrid SQLite persistence, and PPG replay."""

from __future__ import annotations

import json
import logging
import threading
import time
import zlib
from datetime import datetime, timezone
from typing import Any

import numpy as np
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import AppSetting, MetricPoint, MonitoringSession, RawPPGChunk
from app.dsp.pipeline import ProcessedSample
from app.hardware.device_manager import DeviceManager
from app.schemas.sessions import (
    MetricPointResponse,
    PPGReplayPoint,
    SessionDetailResponse,
    SessionListResponse,
    SessionPPGResponse,
    SessionSummaryResponse,
)

logger = logging.getLogger("pulsesense.sessions")


class SessionNotFoundError(LookupError):
    """Raised when a requested session ID does not exist."""


class SessionConflictError(RuntimeError):
    """Raised on invalid session state transitions or concurrent session start."""


def _utc_now() -> datetime:
    """Return timezone-aware current UTC datetime."""
    return datetime.now(timezone.utc)


def _mean_or_none(values: list[float], decimals: int = 2) -> float | None:
    """Return rounded arithmetic mean or None when empty."""
    if not values:
        return None
    return round(sum(values) / len(values), decimals)


class SessionService:
    """Coordinates monitoring session state transitions and hybrid SQLite recording."""

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        device_manager: DeviceManager,
        sample_rate_hz: int = 100,
    ) -> None:
        self._session_factory = session_factory
        self._device_manager = device_manager
        self._sample_rate_hz = sample_rate_hz

        self._lock = threading.RLock()
        self._active_session_id: str | None = None
        self._active_status: str | None = None
        self._active_title: str | None = None
        self._active_accumulated_sec: float = 0.0
        self._active_segment_start_perf: float | None = None
        self._last_metric_elapsed_sec: float = 0.0
        self._latest_sample: ProcessedSample | None = None
        self._ppg_chunk_buf: list[tuple[int, int, int, float]] = []
        self._chunk_index: int = 0
        self._store_raw_ppg: bool = True

    def _current_elapsed_locked(self) -> float:
        """Compute active elapsed seconds excluding paused intervals (requires _lock)."""
        if self._active_status == "active" and self._active_segment_start_perf is not None:
            return self._active_accumulated_sec + (
                time.perf_counter() - self._active_segment_start_perf
            )
        return self._active_accumulated_sec

    def _read_store_raw_ppg_flag(self) -> bool:
        """Read `store_raw_ppg` setting from SQLite."""
        with self._session_factory() as db:
            val = db.scalar(
                select(AppSetting.value).where(AppSetting.key == "store_raw_ppg")
            )
        if val is None:
            return True
        return val.strip().lower() == "true"

    def get_active_ws_snapshot(self) -> dict[str, Any] | None:
        """Return compact active/paused session dict for live WebSocket broadcasts."""
        with self._lock:
            if self._active_session_id is None or self._active_status is None:
                return None
            return {
                "id": self._active_session_id,
                "title": self._active_title or "",
                "status": self._active_status,
                "elapsed_sec": round(self._current_elapsed_locked(), 2),
            }

    def start_session(
        self,
        title: str | None = None,
        notes: str | None = None,
    ) -> SessionSummaryResponse:
        """Start a new monitoring session if none is currently active or paused."""
        with self._lock:
            if self._active_session_id is not None:
                raise SessionConflictError(
                    f"Session '{self._active_session_id}' is already {self._active_status}."
                )

            now_utc = _utc_now()
            clean_title = (
                title.strip()
                if title and title.strip()
                else now_utc.strftime("Monitoring Session %Y-%m-%d %H:%M")
            )
            source_mode = self._device_manager.mode
            self._store_raw_ppg = self._read_store_raw_ppg_flag()

            self._device_manager.reset_dsp()

            with self._session_factory() as db:
                session_obj = MonitoringSession(
                    title=clean_title,
                    source_mode=source_mode,
                    started_at=now_utc,
                    duration_sec=0.0,
                    status="active",
                    notes=notes,
                )
                db.add(session_obj)
                db.commit()
                db.refresh(session_obj)

            self._active_session_id = session_obj.id
            self._active_status = "active"
            self._active_title = session_obj.title
            self._active_accumulated_sec = 0.0
            self._active_segment_start_perf = time.perf_counter()
            self._last_metric_elapsed_sec = 0.0
            self._latest_sample = None
            self._ppg_chunk_buf = []
            self._chunk_index = 0

        summary = SessionSummaryResponse.model_validate(session_obj)
        summary.elapsed_sec = 0.0
        return summary

    def pause_session(self, session_id: str) -> SessionSummaryResponse:
        """Pause an active session, flush pending data, and freeze elapsed timer."""
        with self._lock:
            if self._active_session_id != session_id:
                self._raise_mismatch_error(session_id, expected_state="active")
            if self._active_status != "active":
                raise SessionConflictError("Only an active session can be paused.")

            elapsed_sec = self._current_elapsed_locked()
            self._active_accumulated_sec = elapsed_sec
            self._active_segment_start_perf = None
            self._active_status = "paused"

            metric_flush = None
            if (
                self._latest_sample is not None
                and (elapsed_sec - self._last_metric_elapsed_sec) >= 0.15
            ):
                self._last_metric_elapsed_sec = elapsed_sec
                metric_flush = (session_id, round(elapsed_sec, 3), self._latest_sample)
            self._latest_sample = None

            chunk_flush = self._pop_remaining_chunk_locked(session_id)

        self._persist_batch(metric_flush, chunk_flush)

        with self._session_factory() as db:
            session_obj = db.get(MonitoringSession, session_id)
            if session_obj is None:
                raise SessionNotFoundError(f"Session '{session_id}' not found.")
            session_obj.status = "paused"
            session_obj.duration_sec = round(elapsed_sec, 3)
            db.commit()
            db.refresh(session_obj)

        summary = SessionSummaryResponse.model_validate(session_obj)
        summary.elapsed_sec = round(elapsed_sec, 3)
        return summary

    def resume_session(self, session_id: str) -> SessionSummaryResponse:
        """Resume a paused session and reset DSP buffers across the pause gap."""
        with self._lock:
            if self._active_session_id != session_id:
                self._raise_mismatch_error(session_id, expected_state="paused")
            if self._active_status != "paused":
                raise SessionConflictError("Only a paused session can be resumed.")

            self._store_raw_ppg = self._read_store_raw_ppg_flag()
            self._device_manager.reset_dsp()

            self._active_status = "active"
            self._active_segment_start_perf = time.perf_counter()
            self._latest_sample = None
            elapsed_sec = self._active_accumulated_sec

        with self._session_factory() as db:
            session_obj = db.get(MonitoringSession, session_id)
            if session_obj is None:
                raise SessionNotFoundError(f"Session '{session_id}' not found.")
            session_obj.status = "active"
            db.commit()
            db.refresh(session_obj)

        summary = SessionSummaryResponse.model_validate(session_obj)
        summary.elapsed_sec = round(elapsed_sec, 3)
        return summary

    def stop_session(self, session_id: str) -> SessionSummaryResponse:
        """Stop an active/paused session, flush buffers, and compute final aggregates."""
        with self._lock:
            if self._active_session_id != session_id:
                self._raise_mismatch_error(session_id, expected_state="active or paused")

            elapsed_sec = round(self._current_elapsed_locked(), 3)

            metric_flush = None
            if (
                self._latest_sample is not None
                and (elapsed_sec - self._last_metric_elapsed_sec) >= 0.15
            ):
                metric_flush = (session_id, elapsed_sec, self._latest_sample)

            chunk_flush = self._pop_remaining_chunk_locked(session_id)

            self._active_session_id = None
            self._active_status = None
            self._active_title = None
            self._active_accumulated_sec = 0.0
            self._active_segment_start_perf = None
            self._last_metric_elapsed_sec = 0.0
            self._latest_sample = None

        self._persist_batch(metric_flush, chunk_flush)

        with self._session_factory() as db:
            session_obj = db.get(MonitoringSession, session_id)
            if session_obj is None:
                raise SessionNotFoundError(f"Session '{session_id}' not found.")

            rows = db.scalars(
                select(MetricPoint)
                .where(MetricPoint.session_id == session_id)
                .order_by(MetricPoint.timestamp_ms.asc())
            ).all()

            valid_bpms = [r.bpm for r in rows if r.is_valid and r.bpm is not None]
            valid_spo2s = [r.spo2 for r in rows if r.is_valid and r.spo2 is not None]
            valid_hrvs = [r.hrv_rmssd for r in rows if r.is_valid and r.hrv_rmssd is not None]
            pi_values = [r.perfusion_index for r in rows if r.perfusion_index is not None]
            sqi_values = [r.sqi for r in rows]
            valid_count = sum(1 for r in rows if r.is_valid)

            session_obj.ended_at = _utc_now()
            session_obj.duration_sec = elapsed_sec
            session_obj.status = "completed"
            session_obj.avg_bpm = _mean_or_none(valid_bpms, 1)
            session_obj.min_bpm = round(min(valid_bpms), 1) if valid_bpms else None
            session_obj.max_bpm = round(max(valid_bpms), 1) if valid_bpms else None
            session_obj.avg_spo2 = _mean_or_none(valid_spo2s, 1)
            session_obj.avg_hrv_rmssd = _mean_or_none(valid_hrvs, 2)
            session_obj.avg_perfusion_index = _mean_or_none(pi_values, 3)
            session_obj.avg_sqi = _mean_or_none(sqi_values, 1)
            session_obj.valid_sample_ratio = (
                round(valid_count / len(rows), 4) if rows else 0.0
            )

            db.commit()
            db.refresh(session_obj)

        summary = SessionSummaryResponse.model_validate(session_obj)
        summary.elapsed_sec = elapsed_sec
        return summary

    def on_sample(self, sample: ProcessedSample) -> None:
        """DeviceManager callback writing 1s MetricPoints and 2s compressed RawPPGChunks."""
        metric_to_write = None
        chunk_to_write = None

        with self._lock:
            if self._active_session_id is None or self._active_status != "active":
                return

            sid = self._active_session_id
            elapsed_sec = self._current_elapsed_locked()
            self._latest_sample = sample

            if (elapsed_sec - self._last_metric_elapsed_sec) >= 1.0:
                self._last_metric_elapsed_sec = elapsed_sec
                metric_to_write = (sid, round(elapsed_sec, 3), sample)

            if self._store_raw_ppg:
                self._ppg_chunk_buf.append(
                    (
                        sample.timestamp_ms,
                        sample.raw_red,
                        sample.raw_ir,
                        sample.waveform_value,
                    )
                )
                if len(self._ppg_chunk_buf) >= 200:
                    chunk_items = self._ppg_chunk_buf[:200]
                    del self._ppg_chunk_buf[:200]
                    chunk_idx = self._chunk_index
                    self._chunk_index += 1
                    chunk_to_write = (sid, chunk_idx, chunk_items)

        if metric_to_write is not None or chunk_to_write is not None:
            self._persist_batch(metric_to_write, chunk_to_write)

    def _pop_remaining_chunk_locked(
        self, session_id: str
    ) -> tuple[str, int, list[tuple[int, int, int, float]]] | None:
        """Drain remaining buffered PPG samples as a final partial chunk (requires _lock)."""
        if not self._store_raw_ppg or not self._ppg_chunk_buf:
            self._ppg_chunk_buf.clear()
            return None
        items = list(self._ppg_chunk_buf)
        self._ppg_chunk_buf.clear()
        idx = self._chunk_index
        self._chunk_index += 1
        return (session_id, idx, items)

    def _persist_batch(
        self,
        metric_item: tuple[str, float, ProcessedSample] | None,
        chunk_item: tuple[str, int, list[tuple[int, int, int, float]]] | None,
    ) -> None:
        """Persist metric point and/or zlib-compressed raw PPG chunk outside locks."""
        if metric_item is None and chunk_item is None:
            return
        try:
            with self._session_factory() as db:
                if metric_item is not None:
                    sid, elapsed_sec, sample = metric_item
                    m = sample.metrics
                    db.add(
                        MetricPoint(
                            session_id=sid,
                            timestamp_ms=sample.timestamp_ms,
                            elapsed_sec=elapsed_sec,
                            bpm=m.bpm,
                            spo2=m.spo2,
                            hrv_rmssd=m.hrv_rmssd,
                            ibi_ms=m.ibi_ms,
                            perfusion_index=m.perfusion_index,
                            sqi=m.sqi,
                            finger_detected=m.finger_detected,
                            is_valid=m.is_valid,
                            signal_state=m.signal_state,
                        )
                    )

                if chunk_item is not None:
                    sid, chunk_idx, samples = chunk_item
                    payload_dict = {
                        "ts": [item[0] for item in samples],
                        "red": [item[1] for item in samples],
                        "ir": [item[2] for item in samples],
                        "wave": [item[3] for item in samples],
                    }
                    compressed = zlib.compress(
                        json.dumps(payload_dict, separators=(",", ":")).encode("utf-8"),
                        level=6,
                    )
                    db.add(
                        RawPPGChunk(
                            session_id=sid,
                            chunk_index=chunk_idx,
                            start_ts_ms=samples[0][0],
                            end_ts_ms=samples[-1][0],
                            sample_rate_hz=self._sample_rate_hz,
                            sample_count=len(samples),
                            payload_zlib=compressed,
                        )
                    )
                db.commit()
        except Exception as exc:
            logger.warning("Failed to persist session telemetry batch: %s", exc)

    def _raise_mismatch_error(self, session_id: str, expected_state: str) -> None:
        """Distinguish missing session (404) from invalid transition (409)."""
        with self._session_factory() as db:
            existing = db.get(MonitoringSession, session_id)
        if existing is None:
            raise SessionNotFoundError(f"Session '{session_id}' not found.")
        raise SessionConflictError(
            f"Session '{session_id}' is '{existing.status}', expected {expected_state}."
        )

    def get_active_session(self, db: Session) -> SessionSummaryResponse | None:
        """Return currently active or paused session summary with live elapsed_sec."""
        with self._lock:
            sid = self._active_session_id
            elapsed = round(self._current_elapsed_locked(), 3) if sid else None

        if sid is None:
            return None

        session_obj = db.get(MonitoringSession, sid)
        if session_obj is None:
            return None

        summary = SessionSummaryResponse.model_validate(session_obj)
        summary.elapsed_sec = elapsed
        return summary

    def list_sessions(
        self,
        db: Session,
        limit: int = 20,
        offset: int = 0,
        date: str | None = None,
        status: str | None = None,
        search: str | None = None,
    ) -> SessionListResponse:
        """Query sessions ordered newest first with optional date, status, and search filters."""
        filters = []
        if status:
            filters.append(MonitoringSession.status == status)
        if search and search.strip():
            term = f"%{search.strip()}%"
            filters.append(MonitoringSession.title.ilike(term))
        if date:
            filters.append(func.date(MonitoringSession.started_at) == date)

        count_stmt = select(func.count(MonitoringSession.id)).where(*filters)
        total = int(db.scalar(count_stmt) or 0)

        rows = db.scalars(
            select(MonitoringSession)
            .where(*filters)
            .order_by(MonitoringSession.started_at.desc())
            .limit(limit)
            .offset(offset)
        ).all()

        return SessionListResponse(
            sessions=[SessionSummaryResponse.model_validate(r) for r in rows],
            total=total,
            limit=limit,
            offset=offset,
        )

    def get_session_detail(self, db: Session, session_id: str) -> SessionDetailResponse:
        """Return session summary and full time-series metric points."""
        session_obj = db.get(MonitoringSession, session_id)
        if session_obj is None:
            raise SessionNotFoundError(f"Session '{session_id}' not found.")

        metrics = db.scalars(
            select(MetricPoint)
            .where(MetricPoint.session_id == session_id)
            .order_by(MetricPoint.timestamp_ms.asc())
        ).all()

        summary = SessionSummaryResponse.model_validate(session_obj)
        return SessionDetailResponse(
            **summary.model_dump(),
            metrics=[MetricPointResponse.model_validate(m) for m in metrics],
        )

    def update_session(
        self,
        db: Session,
        session_id: str,
        title: str | None = None,
        notes: str | None = None,
    ) -> SessionSummaryResponse:
        """Update session title and/or notes."""
        session_obj = db.get(MonitoringSession, session_id)
        if session_obj is None:
            raise SessionNotFoundError(f"Session '{session_id}' not found.")

        if title is not None:
            clean = title.strip()
            if not clean:
                raise ValueError("Session title cannot be empty.")
            session_obj.title = clean
            with self._lock:
                if self._active_session_id == session_id:
                    self._active_title = clean

        if notes is not None:
            session_obj.notes = notes

        db.commit()
        db.refresh(session_obj)
        return SessionSummaryResponse.model_validate(session_obj)

    def delete_session(self, db: Session, session_id: str) -> None:
        """Delete a session (cascading child rows); reject deleting an active/paused session."""
        with self._lock:
            if self._active_session_id == session_id:
                raise SessionConflictError(
                    "Cannot delete an active or paused session. Stop it first."
                )

        session_obj = db.get(MonitoringSession, session_id)
        if session_obj is None:
            raise SessionNotFoundError(f"Session '{session_id}' not found.")

        db.delete(session_obj)
        db.commit()

    def get_session_ppg_waveform(
        self,
        db: Session,
        session_id: str,
        max_points: int = 2000,
    ) -> SessionPPGResponse:
        """Decompress RawPPGChunk rows in order and downsample cleanly if > max_points."""
        session_obj = db.get(MonitoringSession, session_id)
        if session_obj is None:
            raise SessionNotFoundError(f"Session '{session_id}' not found.")

        chunks = db.scalars(
            select(RawPPGChunk)
            .where(RawPPGChunk.session_id == session_id)
            .order_by(RawPPGChunk.chunk_index.asc())
        ).all()

        if not chunks:
            return SessionPPGResponse(
                session_id=session_id,
                sample_rate_hz=self._sample_rate_hz,
                total_samples=0,
                returned_samples=0,
                points=[],
            )

        all_ts: list[int] = []
        all_red: list[int] = []
        all_ir: list[int] = []
        all_wave: list[float] = []
        sample_rate_hz = chunks[0].sample_rate_hz

        for chunk in chunks:
            raw_json = zlib.decompress(chunk.payload_zlib).decode("utf-8")
            parsed = json.loads(raw_json)
            all_ts.extend(parsed.get("ts", []))
            all_red.extend(parsed.get("red", []))
            all_ir.extend(parsed.get("ir", []))
            all_wave.extend(parsed.get("wave", []))

        total_samples = len(all_ts)
        if total_samples == 0:
            return SessionPPGResponse(
                session_id=session_id,
                sample_rate_hz=sample_rate_hz,
                total_samples=0,
                returned_samples=0,
                points=[],
            )

        first_ts = all_ts[0]
        if total_samples > max_points:
            indices = np.linspace(0, total_samples - 1, max_points, dtype=int).tolist()
        else:
            indices = list(range(total_samples))

        points = [
            PPGReplayPoint(
                ts_ms=int(all_ts[i]),
                elapsed_sec=round((int(all_ts[i]) - first_ts) / 1000.0, 3),
                red=int(all_red[i]),
                ir=int(all_ir[i]),
                wave=float(all_wave[i]),
            )
            for i in indices
        ]

        return SessionPPGResponse(
            session_id=session_id,
            sample_rate_hz=sample_rate_hz,
            total_samples=total_samples,
            returned_samples=len(points),
            points=points,
        )
