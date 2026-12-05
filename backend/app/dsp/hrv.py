"""Time-domain Heart Rate Variability (HRV) metrics from validated IBIs."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

MAX_PLAUSIBLE_HRV_MS = 300.0


@dataclass(frozen=True, slots=True)
class HRVResult:
    """Time-domain HRV metrics (RMSSD and SDNN in milliseconds)."""

    rmssd_ms: float | None
    sdnn_ms: float | None
    is_valid: bool


def compute_hrv(valid_ibis_ms: np.ndarray) -> HRVResult:
    """Compute RMSSD and SDNN from >= 4 validated inter-beat intervals."""
    ibis = np.asarray(valid_ibis_ms, dtype=np.float64)
    if ibis.size < 4:
        return HRVResult(rmssd_ms=None, sdnn_ms=None, is_valid=False)

    diff_ibis = np.diff(ibis)
    rmssd = float(np.sqrt(np.mean(diff_ibis**2)))
    sdnn = float(np.std(ibis, ddof=1))

    if (
        not np.isfinite(rmssd)
        or not np.isfinite(sdnn)
        or rmssd > MAX_PLAUSIBLE_HRV_MS
        or sdnn > MAX_PLAUSIBLE_HRV_MS
    ):
        return HRVResult(rmssd_ms=None, sdnn_ms=None, is_valid=False)

    return HRVResult(
        rmssd_ms=round(rmssd, 2),
        sdnn_ms=round(sdnn, 2),
        is_valid=True,
    )
