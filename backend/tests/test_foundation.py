"""Phase 1 foundation tests for SQLite engine, ORM schema, seeding, and health endpoint."""

from __future__ import annotations

import json
import zlib
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, inspect, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.db import database as db_module
from app.db.database import create_sqlite_engine, get_db, init_db
from app.db.models import AppSetting, MetricPoint, MonitoringSession, RawPPGChunk
from app.db.seed import DEFAULT_SETTINGS, seed_default_settings
from app.main import create_app

EXPECTED_TABLES = {
    "sessions",
    "metrics_timeseries",
    "raw_ppg_chunks",
    "ai_analyses",
    "ai_chat_messages",
    "reports",
    "device_logs",
    "app_settings",
}


@pytest.fixture()
def isolated_db(tmp_path: Path) -> Generator[tuple[Engine, sessionmaker[Session]], None, None]:
    """Create an isolated temporary SQLite file engine and session factory."""
    db_file = tmp_path / "test_pulsesense.db"
    test_engine = create_sqlite_engine(f"sqlite:///{db_file.as_posix()}")
    test_session_local = sessionmaker(
        bind=test_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
        class_=Session,
    )
    init_db(db_engine=test_engine, session_factory=test_session_local)
    try:
        yield test_engine, test_session_local
    finally:
        test_engine.dispose()


def test_all_eight_tables_created(
    isolated_db: tuple[Engine, sessionmaker[Session]],
) -> None:
    """Verify all 8 expected tables exist after database initialization."""
    test_engine, _ = isolated_db
    inspector = inspect(test_engine)
    table_names = set(inspector.get_table_names())
    assert EXPECTED_TABLES.issubset(table_names)
    assert len(table_names) == 8


def test_sqlite_pragmas_wal_and_foreign_keys(
    isolated_db: tuple[Engine, sessionmaker[Session]],
) -> None:
    """Verify SQLite WAL journal mode and foreign_keys=ON are active on connections."""
    _, test_session_local = isolated_db
    with test_session_local() as db:
        journal_mode = db.execute(text("PRAGMA journal_mode;")).scalar()
        foreign_keys = db.execute(text("PRAGMA foreign_keys;")).scalar()

    assert str(journal_mode).lower() == "wal"
    assert foreign_keys == 1


def test_default_settings_seeded_idempotently(
    isolated_db: tuple[Engine, sessionmaker[Session]],
) -> None:
    """Verify seed_default_settings populates defaults once and is safe to re-run."""
    _, test_session_local = isolated_db
    with test_session_local() as db:
        first_rows = db.scalars(select(AppSetting)).all()
        assert len(first_rows) == len(DEFAULT_SETTINGS)
        settings_map = {row.key: row.value for row in first_rows}
        assert settings_map == DEFAULT_SETTINGS

        # Calling seed_default_settings a second time should insert 0 rows and not fail
        inserted_second = seed_default_settings(db)
        assert inserted_second == 0

        second_rows = db.scalars(select(AppSetting)).all()
        assert len(second_rows) == len(DEFAULT_SETTINGS)


def test_session_cascade_delete_removes_children(
    isolated_db: tuple[Engine, sessionmaker[Session]],
) -> None:
    """Verify inserting a session with child metrics/raw chunks and cascading delete."""
    _, test_session_local = isolated_db
    compressed_payload = zlib.compress(json.dumps({"red": [100, 101], "ir": [200, 201]}).encode())

    with test_session_local() as db:
        session_obj = MonitoringSession(
            title="Baseline Check",
            source_mode="simulator",
            status="active",
        )
        db.add(session_obj)
        db.flush()

        metric = MetricPoint(
            session_id=session_obj.id,
            timestamp_ms=1_700_000_000_000,
            elapsed_sec=1.0,
            bpm=72.5,
            spo2=98.2,
            hrv_rmssd=42.0,
            ibi_ms=827.5,
            perfusion_index=2.4,
            sqi=95.0,
            finger_detected=True,
            is_valid=True,
            signal_state="optimal",
        )
        raw_chunk = RawPPGChunk(
            session_id=session_obj.id,
            chunk_index=0,
            start_ts_ms=1_700_000_000_000,
            end_ts_ms=1_700_000_001_000,
            sample_rate_hz=100,
            sample_count=2,
            payload_zlib=compressed_payload,
        )
        db.add_all([metric, raw_chunk])
        db.commit()
        session_id = session_obj.id

        assert len(db.scalars(select(MetricPoint)).all()) == 1
        assert len(db.scalars(select(RawPPGChunk)).all()) == 1

        # Delete via SQL so SQLite ON DELETE CASCADE is exercised directly
        db.execute(text("DELETE FROM sessions WHERE id = :sid"), {"sid": session_id})
        db.commit()

        assert db.scalars(select(MonitoringSession)).all() == []
        assert db.scalars(select(MetricPoint)).all() == []
        assert db.scalars(select(RawPPGChunk)).all() == []


def test_health_endpoint_returns_ok_and_db_metadata(
    isolated_db: tuple[Engine, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify GET /api/health returns 200 with status 'ok' and 8 tables."""
    test_engine, test_session_local = isolated_db

    # Ensure FastAPI lifespan and get_db use the isolated temporary SQLite database
    monkeypatch.setattr(db_module, "engine", test_engine)
    monkeypatch.setattr(db_module, "SessionLocal", test_session_local)
    monkeypatch.setattr(
        "app.main.init_db",
        lambda: init_db(db_engine=test_engine, session_factory=test_session_local),
    )

    test_app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        db = test_session_local()
        try:
            yield db
        finally:
            db.close()

    test_app.dependency_overrides[get_db] = override_get_db

    with TestClient(test_app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["app_name"] == "PulseSense AI"
    assert payload["version"] == "1.0.0"
    assert payload["database"]["connected"] is True
    assert payload["database"]["journal_mode"] == "wal"
    assert payload["database"]["foreign_keys"] is True
    assert payload["database"]["tables_count"] == 8
    assert payload["disclaimer"] == (
        "Educational and experimental monitoring platform. Not a certified medical device."
    )
    assert isinstance(payload["timestamp_utc"], str)
    assert len(payload["timestamp_utc"]) > 0
