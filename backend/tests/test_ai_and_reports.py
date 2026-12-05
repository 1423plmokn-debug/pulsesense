"""Phase 4 automated tests for Gemini AI grounding, zero-fallback errors, and reports."""

from __future__ import annotations

import csv
import io
import json
from collections.abc import Generator
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.db import database as db_module
from app.db.database import create_sqlite_engine, get_db, init_db
from app.db.models import AIAnalysis, AIChatMessage, MetricPoint, MonitoringSession
from app.main import create_app
from app.services.ai_feature_builder import build_session_feature_summary
from app.services.ai_provider import AIProviderError, AIProviderResponse, BaseAIProvider


class FakeTestAIProvider(BaseAIProvider):
    """Test-only stub provider (strictly isolated inside tests/)."""

    def __init__(self, reply_text: str = "Grounded summary based on provided JSON.") -> None:
        self.reply_text = reply_text
        self.call_count = 0
        self.calls: list[dict[str, Any]] = []

    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AIProviderResponse:
        self.call_count += 1
        self.calls.append(
            {
                "system_prompt": system_prompt,
                "user_prompt": user_prompt,
                "model": model or "gemini-2.5-flash",
                "temperature": temperature,
            }
        )
        return AIProviderResponse(
            text=f"{self.reply_text} (call #{self.call_count})",
            provider="gemini",
            model=model or "gemini-2.5-flash",
            latency_ms=12.5,
        )

    def test_connection(self, model: str | None = None) -> dict[str, Any]:
        return {
            "connected": True,
            "provider": "gemini",
            "model": model or "gemini-2.5-flash",
            "latency_ms": 10.0,
        }


class FailingTestAIProvider(BaseAIProvider):
    """Test-only stub raising deterministic AIProviderError variants."""

    def __init__(self, error: AIProviderError) -> None:
        self.error = error

    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AIProviderResponse:
        raise self.error

    def test_connection(self, model: str | None = None) -> dict[str, Any]:
        raise self.error


def _seed_completed_sessions(
    session_factory: sessionmaker[Session],
) -> tuple[str, str]:
    """Insert a baseline session and a target session with an anomaly spike."""
    now = datetime.now(timezone.utc)
    with session_factory() as db:
        baseline = MonitoringSession(
            title="Baseline Resting Session",
            source_mode="simulator",
            started_at=now - timedelta(hours=2),
            ended_at=now - timedelta(hours=2) + timedelta(seconds=60),
            duration_sec=60.0,
            status="completed",
            avg_bpm=70.0,
            min_bpm=66.0,
            max_bpm=74.0,
            avg_spo2=98.0,
            avg_hrv_rmssd=42.0,
            avg_hrv_sdnn=38.0,
            avg_perfusion_index=2.2,
            avg_sqi=95.0,
            valid_sample_ratio=1.0,
        )
        db.add(baseline)
        db.flush()

        target = MonitoringSession(
            title="Afternoon Check With Artifact",
            source_mode="simulator",
            started_at=now - timedelta(minutes=10),
            ended_at=now - timedelta(minutes=9),
            duration_sec=10.0,
            status="completed",
            avg_bpm=74.0,
            min_bpm=71.0,
            max_bpm=77.0,
            avg_spo2=97.8,
            avg_hrv_rmssd=36.0,
            avg_hrv_sdnn=31.0,
            avg_perfusion_index=2.0,
            avg_sqi=88.0,
            valid_sample_ratio=0.9,
        )
        db.add(target)
        db.flush()

        base_ts = 1_700_000_000_000
        points: list[MetricPoint] = []
        for idx in range(10):
            if idx == 5:
                # Low-SQI motion artifact BPM spike
                points.append(
                    MetricPoint(
                        session_id=target.id,
                        timestamp_ms=base_ts + idx * 1000,
                        elapsed_sec=float(idx + 1),
                        bpm=165.0,
                        spo2=None,
                        hrv_rmssd=None,
                        ibi_ms=None,
                        perfusion_index=18.5,
                        sqi=28.0,
                        finger_detected=True,
                        is_valid=False,
                        signal_state="unstable",
                    )
                )
            else:
                points.append(
                    MetricPoint(
                        session_id=target.id,
                        timestamp_ms=base_ts + idx * 1000,
                        elapsed_sec=float(idx + 1),
                        bpm=73.0 + (idx % 3),
                        spo2=97.8,
                        hrv_rmssd=36.0,
                        ibi_ms=815.0,
                        perfusion_index=2.1,
                        sqi=94.0,
                        finger_detected=True,
                        is_valid=True,
                        signal_state="optimal",
                    )
                )
        db.add_all(points)
        db.commit()
        return baseline.id, target.id


@pytest.fixture()
def isolated_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[dict[str, Any], None, None]:
    """Create isolated SQLite DB, exports directory, and .env path."""
    db_file = tmp_path / "test_phase4.db"
    exports_dir = tmp_path / "exports"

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
    monkeypatch.setattr(settings, "EXPORTS_DIR", exports_dir)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(
        "app.main.init_db",
        lambda: init_db(db_engine=test_engine, session_factory=test_session_local),
    )

    init_db(db_engine=test_engine, session_factory=test_session_local)

    def _make_client(provider_override: BaseAIProvider | None = None) -> TestClient:
        app = create_app()
        app.state.session_factory_override = test_session_local
        if provider_override is not None:
            app.state.ai_provider_override = provider_override

        def override_get_db() -> Generator[Session, None, None]:
            db = test_session_local()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        return TestClient(app)

    try:
        yield {
            "engine": test_engine,
            "session_factory": test_session_local,
            "exports_dir": exports_dir,
            "make_client": _make_client,
        }
    finally:
        test_engine.dispose()


def test_zero_fallback_when_gemini_key_missing(isolated_env: dict[str, Any]) -> None:
    """With empty GEMINI_API_KEY, all AI endpoints fail with 503 AI_NOT_CONFIGURED and save nothing."""
    session_factory = isolated_env["session_factory"]
    _, target_id = _seed_completed_sessions(session_factory)

    with isolated_env["make_client"]() as client:
        status_res = client.get("/api/ai/status")
        assert status_res.status_code == 200
        assert status_res.json()["configured"] is False

        test_res = client.post("/api/ai/test-connection")
        assert test_res.status_code == 503
        assert test_res.json() == {
            "error_code": "AI_NOT_CONFIGURED",
            "detail": test_res.json()["detail"],
            "provider": "gemini",
            "retryable": False,
        }

        analyze_res = client.post(
            "/api/ai/analyze",
            json={"session_id": target_id, "analysis_type": "session_summary", "language": "en"},
        )
        assert analyze_res.status_code == 503
        assert analyze_res.json()["error_code"] == "AI_NOT_CONFIGURED"
        assert analyze_res.json()["retryable"] is False

        chat_res = client.post(
            "/api/ai/chat",
            json={"message": "Summarize my latest session", "session_ids": [target_id]},
        )
        assert chat_res.status_code == 503
        assert chat_res.json()["error_code"] == "AI_NOT_CONFIGURED"

    with session_factory() as db:
        assert db.scalars(select(AIAnalysis)).all() == []
        assert db.scalars(select(AIChatMessage)).all() == []


@pytest.mark.parametrize(
    ("error_code", "http_status", "retryable"),
    [
        ("AI_AUTH_ERROR", 401, False),
        ("AI_RATE_LIMITED", 429, True),
        ("AI_NETWORK_ERROR", 503, True),
    ],
)
def test_provider_error_mapping_and_no_db_pollution(
    isolated_env: dict[str, Any],
    error_code: str,
    http_status: int,
    retryable: bool,
) -> None:
    """Verify upstream error codes map cleanly to HTTP responses without saving fake records."""
    session_factory = isolated_env["session_factory"]
    _, target_id = _seed_completed_sessions(session_factory)

    failing_provider = FailingTestAIProvider(
        AIProviderError(
            error_code=error_code,
            message=f"Simulated {error_code}",
            http_status=http_status,
            retryable=retryable,
            provider="gemini",
        )
    )

    with isolated_env["make_client"](provider_override=failing_provider) as client:
        res = client.post(
            "/api/ai/analyze",
            json={"session_id": target_id, "analysis_type": "session_summary"},
        )
        assert res.status_code == http_status
        body = res.json()
        assert body["error_code"] == error_code
        assert body["provider"] == "gemini"
        assert body["retryable"] is retryable

        chat_res = client.post(
            "/api/ai/chat",
            json={"message": "Check status", "session_ids": [target_id]},
        )
        assert chat_res.status_code == http_status
        assert chat_res.json()["error_code"] == error_code

    with session_factory() as db:
        assert db.scalars(select(AIAnalysis)).all() == []
        assert db.scalars(select(AIChatMessage)).all() == []


def test_feature_summarizer_detects_motion_artifact_and_baseline(
    isolated_env: dict[str, Any],
) -> None:
    """Verify build_session_feature_summary flags motion artifacts, computes baseline, and omits raw PPG."""
    session_factory = isolated_env["session_factory"]
    _, target_id = _seed_completed_sessions(session_factory)

    with session_factory() as db:
        summary = build_session_feature_summary(db, target_id)

    assert summary["session_metadata"]["id"] == target_id
    assert summary["recorded_metrics"]["avg_bpm"] == 74.0
    assert summary["signal_quality_breakdown"]["total_points"] == 10
    assert summary["signal_quality_breakdown"]["unstable_pct"] == 10.0

    anomalies = summary["anomalies_and_artifacts"]
    assert len(anomalies) == 1
    assert anomalies[0]["elapsed_sec"] == 6.0
    assert anomalies[0]["bpm"] == 165.0
    assert anomalies[0]["classification"] == "likely_motion_artifact"

    baseline = summary["baseline_comparison"]
    assert baseline["baseline_session_count"] == 1
    assert baseline["baseline_avg_bpm"] == 70.0
    assert baseline["delta_bpm"] == 4.0

    serialized = json.dumps(summary)
    assert "raw_ppg" not in serialized
    assert "payload_zlib" not in serialized


def test_ai_analyze_cache_force_refresh_and_chat_persistence(
    isolated_env: dict[str, Any],
) -> None:
    """Verify analyze caching, force_refresh, and grounded chat conversation persistence."""
    session_factory = isolated_env["session_factory"]
    _, target_id = _seed_completed_sessions(session_factory)
    fake_provider = FakeTestAIProvider(reply_text="Verified grounded response")

    with isolated_env["make_client"](provider_override=fake_provider) as client:
        # 1. First analyze call invokes provider
        res1 = client.post(
            "/api/ai/analyze",
            json={"session_id": target_id, "analysis_type": "session_summary", "language": "en"},
        )
        assert res1.status_code == 200
        a1 = res1.json()
        assert a1["cached"] is False
        assert fake_provider.call_count == 1
        assert json.loads(a1["input_summary_json"])["session_metadata"]["id"] == target_id

        # 2. Second identical analyze call hits SQLite cache
        res2 = client.post(
            "/api/ai/analyze",
            json={"session_id": target_id, "analysis_type": "session_summary", "language": "en"},
        )
        assert res2.status_code == 200
        a2 = res2.json()
        assert a2["cached"] is True
        assert a2["id"] == a1["id"]
        assert fake_provider.call_count == 1

        # 3. force_refresh=True calls provider again
        res3 = client.post(
            "/api/ai/analyze",
            json={
                "session_id": target_id,
                "analysis_type": "session_summary",
                "language": "en",
                "force_refresh": True,
            },
        )
        assert res3.status_code == 200
        a3 = res3.json()
        assert a3["cached"] is False
        assert a3["id"] != a1["id"]
        assert fake_provider.call_count == 2

        list_res = client.get(f"/api/ai/analyses?session_id={target_id}")
        assert list_res.status_code == 200
        assert list_res.json()["total"] == 2

        detail_res = client.get(f"/api/ai/analyses/{a3['id']}")
        assert detail_res.status_code == 200
        assert detail_res.json()["id"] == a3["id"]

        # 4. Grounded chat creates conversation and persists history
        c1 = client.post(
            "/api/ai/chat",
            json={"message": "What happened at second 6?", "session_ids": [target_id]},
        )
        assert c1.status_code == 200
        chat1 = c1.json()
        conv_id = chat1["conversation_id"]
        assert chat1["referenced_session_ids"] == [target_id]

        c2 = client.post(
            "/api/ai/chat",
            json={
                "message": "How did BPM compare to baseline?",
                "session_ids": [target_id],
                "conversation_id": conv_id,
            },
        )
        assert c2.status_code == 200
        assert c2.json()["conversation_id"] == conv_id

        convs = client.get("/api/ai/conversations")
        assert convs.status_code == 200
        assert len(convs.json()["conversations"]) == 1
        assert convs.json()["conversations"][0]["message_count"] == 4

        conv_detail = client.get(f"/api/ai/conversations/{conv_id}")
        assert conv_detail.status_code == 200
        assert len(conv_detail.json()["messages"]) == 4

        del_conv = client.delete(f"/api/ai/conversations/{conv_id}")
        assert del_conv.status_code == 200
        assert del_conv.json()["deleted"] is True
        assert client.get(f"/api/ai/conversations/{conv_id}").status_code == 404


def test_pdf_and_csv_report_generation_download_delete_and_env_only_key(
    isolated_env: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify PDF/CSV generation, download, deletion, and .env-only GEMINI_API_KEY policy."""
    session_factory = isolated_env["session_factory"]
    _, target_id = _seed_completed_sessions(session_factory)
    fake_provider = FakeTestAIProvider(reply_text="Session had stable resting BPM.")

    with isolated_env["make_client"](provider_override=fake_provider) as client:
        # Verify PUT /api/settings rejects browser-submitted GEMINI_API_KEY
        put_key = client.put(
            "/api/settings",
            json={"settings": {"GEMINI_API_KEY": "temp-secret-key-xyz"}},
        )
        assert put_key.status_code == 400
        assert "backend/.env" in put_key.json()["detail"]

        # Verify GET /api/settings reflects backend/.env key state without leaking the raw key
        monkeypatch.setattr(settings, "GEMINI_API_KEY", "temp-secret-key-xyz")
        get_settings = client.get("/api/settings")
        assert get_settings.status_code == 200
        assert get_settings.json()["gemini_api_key_configured"] is True
        assert "temp-secret-key-xyz" not in get_settings.text

        # Generate PDF BEFORE AI analysis exists -> still succeeds with explicit notice
        pdf_no_ai = client.post(
            "/api/reports/generate",
            json={
                "session_id": target_id,
                "report_format": "pdf",
                "language": "en",
                "include_ai_analysis": True,
            },
        )
        assert pdf_no_ai.status_code == 201
        assert pdf_no_ai.json()["included_ai_analysis_id"] is None

        # Run AI analysis, then generate PDF including real saved AI analysis
        ai_res = client.post(
            "/api/ai/analyze",
            json={"session_id": target_id, "analysis_type": "session_summary"},
        )
        assert ai_res.status_code == 200
        analysis_id = ai_res.json()["id"]

        pdf_res = client.post(
            "/api/reports/generate",
            json={
                "session_id": target_id,
                "report_format": "pdf",
                "language": "en",
                "include_ai_analysis": True,
            },
        )
        assert pdf_res.status_code == 201
        pdf_meta = pdf_res.json()
        assert pdf_meta["included_ai_analysis_id"] == analysis_id
        assert pdf_meta["file_size_bytes"] > 5000

        pdf_dl = client.get(f"/api/reports/{pdf_meta['id']}/download")
        assert pdf_dl.status_code == 200
        assert pdf_dl.content.startswith(b"%PDF-")
        assert len(pdf_dl.content) > 5000

        # Generate and validate CSV
        csv_res = client.post(
            "/api/reports/generate",
            json={"session_id": target_id, "report_format": "csv", "language": "en"},
        )
        assert csv_res.status_code == 201
        csv_meta = csv_res.json()

        csv_dl = client.get(f"/api/reports/{csv_meta['id']}/download")
        assert csv_dl.status_code == 200
        csv_text = csv_dl.content.decode("utf-8-sig")
        rows = list(csv.reader(io.StringIO(csv_text)))
        assert rows[0] == [
            "elapsed_sec",
            "timestamp_ms",
            "bpm",
            "spo2_estimate",
            "hrv_rmssd",
            "ibi_ms",
            "perfusion_index",
            "sqi",
            "finger_detected",
            "is_valid",
            "signal_state",
        ]
        assert len(rows) == 11  # header + 10 metric points

        list_res = client.get(f"/api/reports?session_id={target_id}")
        assert list_res.status_code == 200
        assert list_res.json()["total"] == 3

        # Delete PDF and verify file and DB row are removed
        pdf_path = Path(pdf_meta["file_path"])
        assert pdf_path.exists()
        del_res = client.delete(f"/api/reports/{pdf_meta['id']}")
        assert del_res.status_code == 200
        assert del_res.json()["deleted"] is True
        assert not pdf_path.exists()
        assert client.get(f"/api/reports/{pdf_meta['id']}/download").status_code == 404
