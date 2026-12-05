"""Multi-factor Signal Quality Index (SQI) assessment for MAX30102 PPG signals."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from app.dsp.config import DSPConfig
from app.dsp.filters import ACDCComponents, compute_high_freq_noise_ratio
from app.dsp.heart_rate import HeartRateResult


@dataclass(frozen=True, slots=True)
class SignalQualityResult:
    """Deterministic signal quality score, finger presence, PI, and diagnostic flags."""

    sqi: float
    finger_detected: bool
    perfusion_index: float | None
    signal_state: str
    reasons: list[str]


def assess_signal_quality(
    raw_red: np.ndarray,
    raw_ir: np.ndarray,
    ir_ac_dc: ACDCComponents,
    hr_result: HeartRateResult | None,
    config: DSPConfig,
    is_warming_up: bool = False,
) -> SignalQualityResult:
    """Score PPG signal quality (0-100) and classify operational signal state."""
    red_arr = np.asarray(raw_red, dtype=np.float64)
    ir_arr = np.asarray(raw_ir, dtype=np.float64)

    if red_arr.size == 0 or ir_arr.size == 0:
        return SignalQualityResult(
            sqi=0.0,
            finger_detected=False,
            perfusion_index=None,
            signal_state="sensor_error",
            reasons=["sensor_error"],
        )

    if ir_ac_dc.dc < config.finger_ir_threshold:
        return SignalQualityResult(
            sqi=0.0,
            finger_detected=False,
            perfusion_index=None,
            signal_state="no_finger",
            reasons=["no_finger"],
        )

    reasons: list[str] = []
    score = 100.0

    # 1. ADC saturation / rail check
    ir_invalid = np.mean(
        (ir_arr >= config.adc_saturation_threshold) | (ir_arr <= config.adc_min_valid)
    )
    red_invalid = np.mean(
        (red_arr >= config.adc_saturation_threshold) | (red_arr <= config.adc_min_valid)
    )
    bad_fraction = max(float(ir_invalid), float(red_invalid))
    if bad_fraction > 0.02:
        score -= min(50.0, 20.0 + bad_fraction * 100.0)
        reasons.append("saturation")

    # 2. Perfusion Index check
    perfusion_index = (
        round((ir_ac_dc.ac_ptp / ir_ac_dc.dc) * 100.0, 3)
        if ir_ac_dc.dc > 0.0
        else 0.0
    )
    if perfusion_index < 0.15:
        score -= 35.0
        reasons.append("low_perfusion")
    elif perfusion_index > 15.0:
        score -= 45.0
        reasons.append("motion_artifact")

    # 3. High-frequency motion noise and crest factor check
    hf_ratio = compute_high_freq_noise_ratio(ir_arr, fs=config.sample_rate_hz)
    ac_wave = ir_ac_dc.ac_wave
    if ac_wave.size >= 10:
        start = int(ac_wave.size * 0.1)
        end = int(ac_wave.size * 0.9)
        central = ac_wave[start:end] if end > start else ac_wave
    else:
        central = ac_wave

    peak_abs = float(np.max(np.abs(central))) if central.size > 0 else 0.0
    crest_factor = peak_abs / (ir_ac_dc.ac_rms + 1e-6)

    if hf_ratio > 0.35 or crest_factor > 4.2:
        hf_penalty = (
            min(55.0, 25.0 + (hf_ratio - 0.35) * 60.0) if hf_ratio > 0.35 else 0.0
        )
        crest_penalty = (
            min(55.0, 25.0 + (crest_factor - 4.2) * 15.0)
            if crest_factor > 4.2
            else 0.0
        )
        score -= max(hf_penalty, crest_penalty)
        if "motion_artifact" not in reasons:
            reasons.append("motion_artifact")

    # 4. Rhythm consistency check
    if is_warming_up:
        reasons.append("warming_up")
        score = min(score, 60.0)
    elif hr_result is not None:
        if hr_result.bpm is None:
            score -= 30.0
            reasons.append("irregular_rhythm")
        elif hr_result.total_intervals > 0:
            cv_val = hr_result.ibi_cv if hr_result.ibi_cv is not None else 0.0
            if hr_result.valid_ratio < 0.7 or cv_val > 0.25:
                rhythm_penalty = min(
                    30.0,
                    15.0
                    + max(0.0, 0.7 - hr_result.valid_ratio) * 35.0
                    + max(0.0, cv_val - 0.25) * 40.0,
                )
                score -= rhythm_penalty
                reasons.append("irregular_rhythm")

    sqi = round(max(0.0, min(100.0, score)), 1)

    if bad_fraction > 0.90:
        signal_state = "sensor_error"
    elif sqi >= 80.0:
        signal_state = "optimal"
    elif sqi >= 50.0:
        signal_state = "acceptable"
    else:
        signal_state = "unstable"

    return SignalQualityResult(
        sqi=sqi,
        finger_detected=True,
        perfusion_index=perfusion_index,
        signal_state=signal_state,
        reasons=reasons,
    )
