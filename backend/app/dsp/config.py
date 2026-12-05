"""Typed DSP configuration parameters for PulseSense AI."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class DSPConfig:
    """Configuration governing PPG filtering, quality scoring, and metric extraction."""

    sample_rate_hz: float = 100.0
    window_seconds: float = 8.0
    min_seconds_for_estimate: float = 3.0
    metrics_update_interval_samples: int = 10
    finger_ir_threshold: float = 25000.0
    adc_min_valid: float = 100.0
    adc_saturation_threshold: float = 258000.0
    bandpass_low_hz: float = 0.5
    bandpass_high_hz: float = 4.0
    bandpass_order: int = 3
    min_bpm: float = 35.0
    max_bpm: float = 220.0
    min_sqi_for_valid_bpm: float = 50.0
    min_sqi_for_valid_spo2: float = 65.0
    smoothing_window: int = 5
