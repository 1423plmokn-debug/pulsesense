"""Database package exposing engine, Base, session dependency, and models."""

from app.db.database import Base, SessionLocal, create_sqlite_engine, engine, get_db, init_db
from app.db.models import (
    AIAnalysis,
    AIChatMessage,
    AppSetting,
    DeviceLog,
    GeneratedReport,
    MetricPoint,
    MonitoringSession,
    RawPPGChunk,
)
from app.db.seed import DEFAULT_SETTINGS, seed_default_settings

__all__ = [
    "AIAnalysis",
    "AIChatMessage",
    "AppSetting",
    "Base",
    "DEFAULT_SETTINGS",
    "DeviceLog",
    "GeneratedReport",
    "MetricPoint",
    "MonitoringSession",
    "RawPPGChunk",
    "SessionLocal",
    "create_sqlite_engine",
    "engine",
    "get_db",
    "init_db",
    "seed_default_settings",
]
