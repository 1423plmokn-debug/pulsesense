"""Normalized SQLAlchemy 2.0 ORM schema for PulseSense AI."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


def utc_now() -> datetime:
    """Return timezone-aware current UTC datetime."""
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    """Generate a string UUID4 identifier."""
    return str(uuid.uuid4())


class MonitoringSession(Base):
    """Represents a single physiological monitoring session."""

    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    source_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="simulator")
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_sec: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="active", index=True
    )

    avg_bpm: Mapped[float | None] = mapped_column(Float, nullable=True)
    min_bpm: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_bpm: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_spo2: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_hrv_rmssd: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_hrv_sdnn: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_perfusion_index: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_sqi: Mapped[float | None] = mapped_column(Float, nullable=True)
    valid_sample_ratio: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    metrics: Mapped[list[MetricPoint]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    raw_ppg_chunks: Mapped[list[RawPPGChunk]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    ai_analyses: Mapped[list[AIAnalysis]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    reports: Mapped[list[GeneratedReport]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class MetricPoint(Base):
    """Time-series processed physiological metrics for a session."""

    __tablename__ = "metrics_timeseries"
    __table_args__ = (Index("idx_metrics_session_ts", "session_id", "timestamp_ms"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    timestamp_ms: Mapped[int] = mapped_column(BigInteger, nullable=False)
    elapsed_sec: Mapped[float] = mapped_column(Float, nullable=False)
    bpm: Mapped[float | None] = mapped_column(Float, nullable=True)
    spo2: Mapped[float | None] = mapped_column(Float, nullable=True)
    hrv_rmssd: Mapped[float | None] = mapped_column(Float, nullable=True)
    ibi_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    perfusion_index: Mapped[float | None] = mapped_column(Float, nullable=True)
    sqi: Mapped[float] = mapped_column(Float, nullable=False)
    finger_detected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_valid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    signal_state: Mapped[str] = mapped_column(String(24), nullable=False, default="no_finger")

    session: Mapped[MonitoringSession] = relationship(back_populates="metrics")


class RawPPGChunk(Base):
    """Zlib-compressed chunk of raw Red/IR PPG sample arrays."""

    __tablename__ = "raw_ppg_chunks"
    __table_args__ = (Index("idx_raw_ppg_session_chunk", "session_id", "chunk_index"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    start_ts_ms: Mapped[int] = mapped_column(BigInteger, nullable=False)
    end_ts_ms: Mapped[int] = mapped_column(BigInteger, nullable=False)
    sample_rate_hz: Mapped[int] = mapped_column(Integer, nullable=False)
    sample_count: Mapped[int] = mapped_column(Integer, nullable=False)
    payload_zlib: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)

    session: Mapped[MonitoringSession] = relationship(back_populates="raw_ppg_chunks")


class AIAnalysis(Base):
    """Stored AI-generated session or trend analysis record."""

    __tablename__ = "ai_analyses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    session_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    analysis_type: Mapped[str] = mapped_column(String(32), nullable=False)
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    model: Mapped[str] = mapped_column(String(64), nullable=False)
    language: Mapped[str] = mapped_column(String(8), nullable=False, default="en")
    input_summary_json: Mapped[str] = mapped_column(Text, nullable=False)
    response_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    response_markdown: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    session: Mapped[MonitoringSession | None] = relationship(back_populates="ai_analyses")


class AIChatMessage(Base):
    """Persisted conversational AI message history."""

    __tablename__ = "ai_chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    conversation_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    context_session_ids_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class GeneratedReport(Base):
    """Metadata for exported PDF or CSV session reports."""

    __tablename__ = "reports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    session_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    report_format: Mapped[str] = mapped_column(String(10), nullable=False)
    language: Mapped[str] = mapped_column(String(8), nullable=False, default="en")
    file_path: Mapped[str] = mapped_column(String(512), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    included_ai_analysis_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )

    session: Mapped[MonitoringSession] = relationship(back_populates="reports")


class DeviceLog(Base):
    """Operational diagnostic logs from serial, simulator, DSP, or system layers."""

    __tablename__ = "device_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    level: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    details_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now
    )


class AppSetting(Base):
    """Key-value application settings stored in SQLite."""

    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now
    )
