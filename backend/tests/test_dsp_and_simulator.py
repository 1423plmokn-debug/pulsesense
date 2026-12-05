"""Phase 2 automated tests for serial protocol, PPG simulator, and DSP pipeline."""

from __future__ import annotations

import pytest

from app.dsp.pipeline import MetricsSnapshot, PPGSignalProcessor
from app.hardware.protocol import (
    MAX_ADC_VALUE,
    ParseStatus,
    compute_xor_checksum,
    encode_ppg_frame,
    parse_ppg_frame,
)
from app.hardware.simulator import PPGSimulator


def _run_simulator_through_processor(
    scenario: str,
    seconds: float,
    seed: int = 42,
    processor: PPGSignalProcessor | None = None,
) -> tuple[PPGSignalProcessor, MetricsSnapshot]:
    """Drive encoded simulator lines through protocol parser and DSP processor."""
    proc = processor or PPGSignalProcessor()
    sim = PPGSimulator(sample_rate_hz=100.0, scenario=scenario, seed=seed)
    lines = sim.generate_seconds(seconds)

    latest_metrics: MetricsSnapshot | None = None
    for line in lines:
        parsed = parse_ppg_frame(line)
        assert parsed.status == ParseStatus.OK
        assert parsed.frame is not None
        processed = proc.push_sample(parsed.frame)
        latest_metrics = processed.metrics

    assert latest_metrics is not None
    return proc, latest_metrics


def test_protocol_round_trip_and_rejection_cases() -> None:
    """Verify valid frame round-trip and non-throwing rejection of invalid inputs."""
    encoded = encode_ppg_frame(timestamp_ms=12340, red=85432, ir=96123)
    assert encoded.startswith("$PPG,12340,85432,96123*")
    assert encoded.endswith("\n")

    ok_res = parse_ppg_frame(encoded)
    assert ok_res.status == ParseStatus.OK
    assert ok_res.frame is not None
    assert ok_res.frame.timestamp_ms == 12340
    assert ok_res.frame.red == 85432
    assert ok_res.frame.ir == 96123

    # Empty lines
    assert parse_ppg_frame("").status == ParseStatus.EMPTY
    assert parse_ppg_frame("   \r\n").status == ParseStatus.EMPTY

    # Corrupted checksum
    payload_part, orig_cs = encoded.strip()[1:].split("*")
    wrong_cs = f"{(int(orig_cs, 16) ^ 0xFF):02X}"
    corrupted_line = f"${payload_part}*{wrong_cs}\n"
    assert parse_ppg_frame(corrupted_line).status == ParseStatus.CHECKSUM_MISMATCH

    # Truncated / garbage / non-PPG lines
    for bad_line in (
        "$PPG,100,200",
        "GARBAGE_NO_DELIMITERS",
        "$PPG,100,200,300*ZZ",
        "$BAD,100,200,300*" + compute_xor_checksum("BAD,100,200,300"),
        "$PPG,100,abc,300*" + compute_xor_checksum("PPG,100,abc,300"),
        "\x00\xff\xfe$PPG",
    ):
        res = parse_ppg_frame(bad_line)
        assert res.status in (ParseStatus.MALFORMED, ParseStatus.CHECKSUM_MISMATCH)
        assert res.frame is None

    # Out-of-range 18-bit ADC and negative timestamp
    over_adc = encode_ppg_frame(1000, MAX_ADC_VALUE + 1, 50000)
    assert parse_ppg_frame(over_adc).status == ParseStatus.OUT_OF_RANGE

    neg_ts = encode_ppg_frame(-10, 50000, 50000)
    assert parse_ppg_frame(neg_ts).status == ParseStatus.OUT_OF_RANGE


def test_normal_scenario_metrics_accuracy() -> None:
    """Verify normal 72 BPM / 98% SpO2 simulation yields accurate BPM, SpO2, HRV, and PI."""
    _, metrics = _run_simulator_through_processor(scenario="normal", seconds=12.0, seed=42)

    assert metrics.finger_detected is True
    assert metrics.is_valid is True
    assert metrics.sqi >= 75.0
    assert metrics.signal_state in ("optimal", "acceptable")
    assert metrics.bpm is not None and abs(metrics.bpm - 72.0) <= 3.0
    assert metrics.spo2 is not None and 95.0 <= metrics.spo2 <= 100.0
    assert metrics.is_experimental_spo2 is True
    assert metrics.hrv_rmssd is not None and 5.0 <= metrics.hrv_rmssd <= 120.0
    assert metrics.perfusion_index is not None and metrics.perfusion_index > 0.2


def test_elevated_scenario_metrics_accuracy() -> None:
    """Verify elevated 112 BPM / 96% SpO2 simulation yields accurate BPM and SpO2."""
    _, metrics = _run_simulator_through_processor(scenario="elevated", seconds=12.0, seed=42)

    assert metrics.finger_detected is True
    assert metrics.is_valid is True
    assert metrics.bpm is not None and abs(metrics.bpm - 112.0) <= 4.0
    assert metrics.spo2 is not None and 92.0 <= metrics.spo2 <= 99.0


def test_motion_artifact_suppresses_spo2_and_flags_unstable() -> None:
    """Verify motion artifact drops SQI, flags motion_artifact, and suppresses SpO2."""
    _, metrics = _run_simulator_through_processor(
        scenario="motion_artifact", seconds=12.0, seed=42
    )

    assert metrics.finger_detected is True
    assert metrics.sqi < 55.0
    assert metrics.signal_state == "unstable"
    assert "motion_artifact" in metrics.reasons
    assert metrics.spo2 is None


def test_no_finger_detection_suppresses_all_vitals() -> None:
    """Verify no-finger scenario sets no_finger state and suppresses BPM and SpO2."""
    _, metrics = _run_simulator_through_processor(scenario="no_finger", seconds=6.0, seed=42)

    assert metrics.finger_detected is False
    assert metrics.signal_state == "no_finger"
    assert metrics.bpm is None
    assert metrics.spo2 is None
    assert metrics.is_valid is False


def test_processor_reset_and_recovery_after_motion_artifact() -> None:
    """Verify processor.reset() wipes corrupted state and recovers cleanly on normal signal."""
    proc, noisy_metrics = _run_simulator_through_processor(
        scenario="motion_artifact", seconds=12.0, seed=42
    )
    assert noisy_metrics.signal_state == "unstable"
    assert noisy_metrics.spo2 is None

    proc.reset()
    _, recovered_metrics = _run_simulator_through_processor(
        scenario="normal", seconds=10.0, seed=99, processor=proc
    )

    assert recovered_metrics.finger_detected is True
    assert recovered_metrics.is_valid is True
    assert recovered_metrics.signal_state in ("optimal", "acceptable")
    assert recovered_metrics.sqi >= 75.0
    assert recovered_metrics.bpm is not None and abs(recovered_metrics.bpm - 72.0) <= 3.0
    assert recovered_metrics.spo2 is not None and 95.0 <= recovered_metrics.spo2 <= 100.0
