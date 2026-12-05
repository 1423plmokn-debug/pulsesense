"""Pydantic v2 schemas for session lifecycle, metrics history, and PPG replay."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class SessionStartRequest(BaseModel):
    """Request body to start a monitoring session."""

    title: str | None = Field(default=None, max_length=120)
    notes: str | None = None


class SessionUpdateRequest(BaseModel):
    """Request body to update session title and/or notes."""

    title: str | None = Field(default=None, min_length=1, max_length=120)
    notes: str | None = None


class MetricPointResponse(BaseModel):
    """Single 1-second physiological metric snapshot from metrics_timeseries."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    session_id: str
    timestamp_ms: int
    elapsed_sec: float
    bpm: float | None = None
    spo2: float | None = None
    hrv_rmssd: float | None = None
    ibi_ms: float | None = None
    perfusion_index: float | None = None
    sqi: float
    finger_detected: bool
    is_valid: bool
    signal_state: str


class SessionSummaryResponse(BaseModel):
    """Summary metadata and aggregated metrics for a monitoring session."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    source_mode: str
    started_at: datetime
    ended_at: datetime | None = None
    duration_sec: float
    status: str
    avg_bpm: float | None = None
    min_bpm: float | None = None
    max_bpm: float | None = None
    avg_spo2: float | None = None
    avg_hrv_rmssd: float | None = None
    avg_hrv_sdnn: float | None = None
    avg_perfusion_index: float | None = None
    avg_sqi: float | None = None
    valid_sample_ratio: float | None = None
    notes: str | None = None
    created_at: datetime
    elapsed_sec: float | None = None


class ActiveSessionResponse(BaseModel):
    """Wrapper returned by GET /api/sessions/active."""

    active_session: SessionSummaryResponse | None = None


class SessionDetailResponse(SessionSummaryResponse):
    """Full session summary accompanied by its recorded time-series metric points."""

    metrics: list[MetricPointResponse]


class SessionListResponse(BaseModel):
    """Filtered, paginated session listing."""

    sessions: list[SessionSummaryResponse]
    total: int
    limit: int
    offset: int


class PPGReplayPoint(BaseModel):
    """Single decompressed raw/filtered PPG point for session waveform replay."""

    ts_ms: int
    elapsed_sec: float
    red: int
    ir: int
    wave: float


class SessionPPGResponse(BaseModel):
    """Decompressed and optionally downsampled PPG waveform payload."""

    session_id: str
    sample_rate_hz: int
    total_samples: int
    returned_samples: int
    points: list[PPGReplayPoint]


class SessionDeleteResponse(BaseModel):
    """Confirmation payload returned when a session is deleted."""

    deleted: bool
    session_id: str
