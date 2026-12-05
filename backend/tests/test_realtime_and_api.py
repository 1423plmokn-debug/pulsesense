"""Phase 3 automated tests for DeviceManager, SessionService, WebSocket, and REST APIs."""

from __future__ import annotations

import time
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.db import database as db_module
from app.db.database import create_sqlite_engine, get_db, init_db
from app.main import create_app


@pytest.fixture()
def api_client(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[TestClient, None, None]:
    """Yield a FastAPI TestClient wired to an isolated temporary SQLite database."""
    db_file = tmp_path / "test_phase3.db"
    test_engine = create_sqlite_engine(f"sqlite:///{db_file.as_posix()}")
    test_session_local = sessionmaker(
        bind=test_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
        class_=Session,
    )

    monkeypatch.setattr(db_module, "engine", test_engine)
    monkeypatch.setattr(db_module, "SessionLocal", test_session_local)
    monkeypatch.setattr(
        "app.main.init_db",
        lambda: init_db(db_engine=test_engine, session_factory=test_session_local),
    )

    app = create_app()
    app.state.session_factory_override = test_session_local

    def override_get_db() -> Generator[Session, None, None]:
        db = test_session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as client:
            yield client
            runtime = app.state.runtime
        # After lifespan exit, verify worker thread is cleanly stopped
        assert runtime.device_manager._worker_thread is None
        assert runtime.device_manager.get_status()["connected"] is False
    finally:
        test_engine.dispose()


def test_device_ports_connect_scenario_and_logs(api_client: TestClient) -> None:
    """Verify port discovery, simulator connect, status telemetry, scenario switch, and logs."""
    ports_res = api_client.get("/api/device/ports")
    assert ports_res.status_code == 200
    assert isinstance(ports_res.json(), list)

    connect_res = api_client.post(
        "/api/device/connect",
        json={"mode": "simulator", "scenario": "normal"},
    )
    assert connect_res.status_code == 200
    conn_data = connect_res.json()
    assert conn_data["connected"] is True
    assert conn_data["mode"] == "simulator"
    assert conn_data["scenario"] == "normal"

    time.sleep(0.3)
    status_res = api_client.get("/api/device/status")
    assert status_res.status_code == 200
    status_data = status_res.json()
    assert status_data["connected"] is True
    assert status_data["packets_per_sec"] > 0

    scenario_res = api_client.post(
        "/api/device/simulator/scenario",
        json={"scenario": "elevated"},
    )
    assert scenario_res.status_code == 200
    assert scenario_res.json()["scenario"] == "elevated"

    logs_res = api_client.get("/api/device/logs?limit=20")
    assert logs_res.status_code == 200
    logs_data = logs_res.json()
    assert logs_data["total"] >= 2
    assert any("elevated" in log["message"] for log in logs_data["logs"])
    # Ordered newest first
    ids = [log["id"] for log in logs_data["logs"]]
    assert ids == sorted(ids, reverse=True)

    disc_res = api_client.post("/api/device/disconnect")
    assert disc_res.status_code == 200
    assert disc_res.json()["connected"] is False
    assert disc_res.json()["sensor_status"] == "disconnected"


def test_full_session_lifecycle_pause_resume_stop_and_ppg_replay(
    api_client: TestClient,
) -> None:
    """Verify full session lifecycle, metrics persistence, aggregates, and PPG replay."""
    assert (
        api_client.post(
            "/api/device/connect",
            json={"mode": "simulator", "scenario": "normal"},
        ).status_code
        == 200
    )

    active_empty = api_client.get("/api/sessions/active")
    assert active_empty.status_code == 200
    assert active_empty.json() == {"active_session": None}

    start_res = api_client.post(
        "/api/sessions/start",
        json={"title": "Phase 3 Lifecycle Test", "notes": "Resting baseline"},
    )
    assert start_res.status_code == 201
    session_data = start_res.json()
    session_id = session_data["id"]
    assert session_data["status"] == "active"
    assert session_data["source_mode"] == "simulator"

    active_res = api_client.get("/api/sessions/active")
    assert active_res.status_code == 200
    assert active_res.json()["active_session"]["id"] == session_id

    # Collect ~3.5s so DSP passes 3.0s warmup and persists valid BPM/SpO2 points
    time.sleep(3.5)

    pause_res = api_client.post(f"/api/sessions/{session_id}/pause")
    assert pause_res.status_code == 200
    assert pause_res.json()["status"] == "paused"

    # Wait briefly while paused to ensure paused gap does not break DSP on resume
    time.sleep(0.3)

    resume_res = api_client.post(f"/api/sessions/{session_id}/resume")
    assert resume_res.status_code == 200
    assert resume_res.json()["status"] == "active"

    time.sleep(1.5)

    stop_res = api_client.post(f"/api/sessions/{session_id}/stop")
    assert stop_res.status_code == 200
    stopped = stop_res.json()
    assert stopped["status"] == "completed"
    assert stopped["duration_sec"] >= 4.0
    assert stopped["avg_bpm"] is not None
    assert 60.0 <= stopped["avg_bpm"] <= 85.0
    assert stopped["avg_spo2"] is not None
    assert stopped["avg_sqi"] is not None

    assert api_client.get("/api/sessions/active").json() == {"active_session": None}

    detail_res = api_client.get(f"/api/sessions/{session_id}")
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert len(detail["metrics"]) >= 3

    ppg_res = api_client.get(f"/api/sessions/{session_id}/ppg?max_points=250")
    assert ppg_res.status_code == 200
    ppg = ppg_res.json()
    assert ppg["session_id"] == session_id
    assert ppg["total_samples"] >= 400
    assert ppg["returned_samples"] == 250
    assert len(ppg["points"]) == 250

    patch_res = api_client.patch(
        f"/api/sessions/{session_id}",
        json={"title": "Updated Lifecycle Title", "notes": "Verified"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Updated Lifecycle Title"

    list_res = api_client.get("/api/sessions?status=completed&search=Updated")
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1


def test_start_session_conflict_returns_409(api_client: TestClient) -> None:
    """Verify starting a second session while one is active returns HTTP 409."""
    api_client.post("/api/device/connect", json={"mode": "simulator", "scenario": "normal"})

    first = api_client.post("/api/sessions/start", json={"title": "First Session"})
    assert first.status_code == 201
    sid = first.json()["id"]

    second = api_client.post("/api/sessions/start", json={"title": "Conflict Session"})
    assert second.status_code == 409

    stop = api_client.post(f"/api/sessions/{sid}/stop")
    assert stop.status_code == 200


def test_websocket_live_stream_broadcasts_payload(api_client: TestClient) -> None:
    """Verify WS /ws/live delivers initial and streaming live_update payloads."""
    api_client.post("/api/device/connect", json={"mode": "simulator", "scenario": "normal"})
    start_res = api_client.post("/api/sessions/start", json={"title": "WS Live Session"})
    assert start_res.status_code == 201
    sid = start_res.json()["id"]

    with api_client.websocket_connect("/ws/live") as ws:
        initial = ws.receive_json()
        assert initial["type"] == "live_update"
        assert "waveform_points" in initial
        assert "metrics" in initial
        assert initial["metrics"]["spo2_is_experimental"] is True
        assert initial["device"]["connected"] is True
        assert initial["session"]["id"] == sid

        # Receive periodic broadcast containing newly buffered waveform points
        time.sleep(0.1)
        update = ws.receive_json()
        assert update["type"] == "live_update"
        assert isinstance(update["waveform_points"], list)
        assert len(update["waveform_points"]) > 0
        assert update["session"]["status"] == "active"

    api_client.post(f"/api/sessions/{sid}/stop")
    api_client.post("/api/device/disconnect")


def test_analytics_overview_trends_calendar_compare_and_delete(
    api_client: TestClient,
) -> None:
    """Verify analytics endpoints across 2 completed sessions and cascade delete."""
    api_client.post("/api/device/connect", json={"mode": "simulator", "scenario": "normal"})

    s1_id = api_client.post("/api/sessions/start", json={"title": "Session One"}).json()["id"]
    time.sleep(1.2)
    api_client.post(f"/api/sessions/{s1_id}/stop")

    api_client.post("/api/device/simulator/scenario", json={"scenario": "elevated"})
    s2_id = api_client.post("/api/sessions/start", json={"title": "Session Two"}).json()["id"]
    time.sleep(1.2)
    api_client.post(f"/api/sessions/{s2_id}/stop")

    overview = api_client.get("/api/analytics/overview")
    assert overview.status_code == 200
    ov = overview.json()
    assert ov["total_completed_sessions"] == 2
    assert ov["latest_session"]["id"] == s2_id
    assert len(ov["recent_sessions"]) == 2
    assert len(ov["recent_sqi_points"]) >= 2

    trends = api_client.get("/api/analytics/trends?days=30")
    assert trends.status_code == 200
    tr = trends.json()
    assert tr["days"] == 30
    assert [p["session_id"] for p in tr["points"]] == [s1_id, s2_id]

    calendar = api_client.get("/api/analytics/calendar?days=14")
    assert calendar.status_code == 200
    cal = calendar.json()
    assert len(cal["calendar"]) == 14
    assert cal["calendar"][-1]["session_count"] == 2

    compare = api_client.post(
        "/api/analytics/compare",
        json={"session_ids": [s1_id, s2_id]},
    )
    assert compare.status_code == 200
    cmp_data = compare.json()
    assert cmp_data["baseline_session_id"] == s1_id
    assert len(cmp_data["items"]) == 2
    assert cmp_data["items"][0]["deltas_vs_baseline"]["duration_delta_sec"] == 0.0

    del_res = api_client.delete(f"/api/sessions/{s1_id}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True
    assert api_client.get(f"/api/sessions/{s1_id}").status_code == 404


def test_settings_get_put_and_secret_protection(
    api_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify settings persistence, validation, and that GEMINI_API_KEY is never leaked."""
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "secret-test-key-do-not-expose")

    get_res = api_client.get("/api/settings")
    assert get_res.status_code == 200
    data = get_res.json()
    assert data["gemini_api_key_configured"] is True
    assert "GEMINI_API_KEY" not in data["settings"]
    assert "secret-test-key-do-not-expose" not in get_res.text

    put_res = api_client.put(
        "/api/settings",
        json={"settings": {"ui_language": "ar", "store_raw_ppg": False}},
    )
    assert put_res.status_code == 200
    updated = put_res.json()
    assert updated["settings"]["ui_language"] == "ar"
    assert updated["settings"]["store_raw_ppg"] == "false"

    bad_res = api_client.put(
        "/api/settings",
        json={"settings": {"unknown_setting": "123"}},
    )
    assert bad_res.status_code == 400
