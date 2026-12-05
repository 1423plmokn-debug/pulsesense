"""Experimental Ratio-of-Ratios SpO2 estimation with strict SQI gating."""

from __future__ import annotations

from dataclasses import dataclass

from app.dsp.filters import ACDCComponents


@dataclass(frozen=True, slots=True)
class SpO2Result:
    """Experimental blood oxygen saturation estimate."""

    spo2: float | None
    ratio_r: float | None
    is_valid: bool
    is_experimental_estimate: bool = True


def estimate_spo2(
    red_ac_dc: ACDCComponents,
    ir_ac_dc: ACDCComponents,
    sqi: float,
    min_sqi: float = 65.0,
) -> SpO2Result:
    """Estimate experimental SpO2 using Maxim's empirical quadratic R-curve."""
    if (
        sqi < min_sqi
        or red_ac_dc.dc <= 0.0
        or ir_ac_dc.dc <= 0.0
        or ir_ac_dc.ac_rms <= 1e-6
        or red_ac_dc.ac_rms <= 1e-6
    ):
        return SpO2Result(
            spo2=None,
            ratio_r=None,
            is_valid=False,
            is_experimental_estimate=True,
        )

    ratio_r = (red_ac_dc.ac_rms / red_ac_dc.dc) / (ir_ac_dc.ac_rms / ir_ac_dc.dc)
    if not (0.2 <= ratio_r <= 2.2):
        return SpO2Result(
            spo2=None,
            ratio_r=round(float(ratio_r), 4),
            is_valid=False,
            is_experimental_estimate=True,
        )

    raw_spo2 = -45.060 * (ratio_r**2) + 30.354 * ratio_r + 94.845
    clamped_spo2 = round(min(100.0, max(70.0, float(raw_spo2))), 1)

    return SpO2Result(
        spo2=clamped_spo2,
        ratio_r=round(float(ratio_r), 4),
        is_valid=True,
        is_experimental_estimate=True,
    )
