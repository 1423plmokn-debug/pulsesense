"""Heart rate and inter-beat interval (IBI) extraction from filtered PPG waves."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.signal import find_peaks


@dataclass(frozen=True, slots=True)
class HeartRateResult:
    """Extracted BPM, validated IBIs, and beat detection consistency metrics."""

    bpm: float | None
    latest_ibi_ms: float | None
    valid_ibis_ms: np.ndarray
    peak_indices: np.ndarray
    total_intervals: int
    valid_ratio: float
    ibi_cv: float | None = None


def estimate_heart_rate(
    ppg_wave: np.ndarray,
    timestamps_ms: np.ndarray,
    fs: float,
    min_bpm: float = 35.0,
    max_bpm: float = 220.0,
) -> HeartRateResult:
    """Detect systolic PPG peaks and compute median-filtered BPM and IBI series."""
    wave = np.asarray(ppg_wave, dtype=np.float64)
    ts = np.asarray(timestamps_ms, dtype=np.float64)
    empty_float = np.array([], dtype=np.float64)
    empty_int = np.array([], dtype=np.int64)

    n = wave.size
    if n == 0 or ts.size != n or fs <= 0.0 or n < int(round(fs * 2.0)):
        return HeartRateResult(
            bpm=None,
            latest_ibi_ms=None,
            valid_ibis_ms=empty_float,
            peak_indices=empty_int,
            total_intervals=0,
            valid_ratio=0.0,
            ibi_cv=None,
        )

    edge = int(round(0.25 * fs))
    if n > 2 * edge + 10:
        wave_slice = wave[edge : n - edge]
        ts_slice = ts[edge : n - edge]
        offset = edge
    else:
        wave_slice = wave
        ts_slice = ts
        offset = 0

    prominence = max(0.35 * float(np.std(wave_slice)), 1e-6)
    min_distance = max(1, int(fs * 60.0 / max_bpm))
    peaks, _ = find_peaks(wave_slice, distance=min_distance, prominence=prominence)

    if peaks.size < 3:
        return HeartRateResult(
            bpm=None,
            latest_ibi_ms=None,
            valid_ibis_ms=empty_float,
            peak_indices=(peaks + offset).astype(np.int64),
            total_intervals=0,
            valid_ratio=0.0,
            ibi_cv=None,
        )

    raw_ibis = np.diff(ts_slice[peaks]).astype(np.float64)
    total_intervals = int(raw_ibis.size)
    min_ibi_ms = 60000.0 / max_bpm
    max_ibi_ms = 60000.0 / min_bpm

    phys_ibis = raw_ibis[(raw_ibis >= min_ibi_ms) & (raw_ibis <= max_ibi_ms)]
    if phys_ibis.size == 0:
        return HeartRateResult(
            bpm=None,
            latest_ibi_ms=None,
            valid_ibis_ms=empty_float,
            peak_indices=(peaks + offset).astype(np.int64),
            total_intervals=total_intervals,
            valid_ratio=0.0,
            ibi_cv=None,
        )

    median_ibi = float(np.median(phys_ibis))
    valid_ibis = phys_ibis[np.abs(phys_ibis - median_ibi) <= 0.25 * median_ibi]
    if valid_ibis.size == 0:
        return HeartRateResult(
            bpm=None,
            latest_ibi_ms=None,
            valid_ibis_ms=empty_float,
            peak_indices=(peaks + offset).astype(np.int64),
            total_intervals=total_intervals,
            valid_ratio=0.0,
            ibi_cv=None,
        )

    valid_ratio = float(valid_ibis.size / total_intervals) if total_intervals > 0 else 0.0
    final_median_ibi = float(np.median(valid_ibis))
    bpm = round(60000.0 / final_median_ibi, 1)
    latest_ibi_ms = round(float(valid_ibis[-1]), 1)

    ibi_mean = float(np.mean(valid_ibis))
    ibi_cv = (
        float(np.std(valid_ibis) / ibi_mean)
        if valid_ibis.size >= 2 and ibi_mean > 0.0
        else 0.0
    )

    return HeartRateResult(
        bpm=bpm,
        latest_ibi_ms=latest_ibi_ms,
        valid_ibis_ms=valid_ibis,
        peak_indices=(peaks + offset).astype(np.int64),
        total_intervals=total_intervals,
        valid_ratio=valid_ratio,
        ibi_cv=ibi_cv,
    )
