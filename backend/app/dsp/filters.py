"""Zero-phase SOS filtering, noise band analysis, and AC/DC decomposition."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.signal import butter, sosfiltfilt


@dataclass(frozen=True, slots=True)
class ACDCComponents:
    """Extracted DC baseline and bandpass-filtered AC waveform metrics."""

    dc: float
    ac_wave: np.ndarray
    ac_rms: float
    ac_ptp: float


def design_bandpass_sos(
    low_hz: float,
    high_hz: float,
    fs: float,
    order: int = 3,
) -> np.ndarray:
    """Design a Butterworth bandpass filter in second-order sections (SOS) form."""
    if fs <= 0:
        raise ValueError(f"Sample rate fs must be positive, got {fs}")
    nyquist = 0.5 * fs
    if not (0.0 < low_hz < high_hz < nyquist):
        raise ValueError(
            f"Invalid bandpass cutoff frequencies [{low_hz}, {high_hz}] for fs={fs} Hz"
        )
    return butter(
        N=order,
        Wn=[low_hz, high_hz],
        btype="bandpass",
        fs=fs,
        output="sos",
    )


def apply_zero_phase_bandpass(
    signal: np.ndarray,
    fs: float,
    low_hz: float = 0.5,
    high_hz: float = 4.0,
    order: int = 3,
) -> np.ndarray:
    """Subtract median baseline and apply zero-phase SOS bandpass filtering safely."""
    arr = np.asarray(signal, dtype=np.float64)
    if arr.ndim != 1 or arr.size == 0:
        return np.zeros_like(arr, dtype=np.float64)

    sos = design_bandpass_sos(low_hz=low_hz, high_hz=high_hz, fs=fs, order=order)
    required_padlen = 3 * (2 * sos.shape[0] + 1)
    if arr.size <= required_padlen:
        return np.zeros_like(arr, dtype=np.float64)

    centered = arr - float(np.median(arr))
    if np.allclose(centered, 0.0):
        return np.zeros_like(arr, dtype=np.float64)

    return np.asarray(sosfiltfilt(sos, centered), dtype=np.float64)


def _central_slice(arr: np.ndarray, trim_fraction: float = 0.1) -> np.ndarray:
    """Return central segment excluding edge transients at both boundaries."""
    n = arr.size
    if n < 10:
        return arr
    start = int(n * trim_fraction)
    end = int(n * (1.0 - trim_fraction))
    if end <= start:
        return arr
    return arr[start:end]


def compute_high_freq_noise_ratio(raw_signal: np.ndarray, fs: float) -> float:
    """Compute energy ratio of motion-noise band (5-20 Hz) to cardiac band (0.5-4 Hz)."""
    arr = np.asarray(raw_signal, dtype=np.float64)
    if arr.size < 32 or fs <= 10.5:
        return 0.0

    cardiac_high = min(4.0, 0.44 * fs)
    noise_low = 5.0
    noise_high = min(20.0, 0.48 * fs)
    if noise_high <= noise_low:
        return 0.0

    cardiac_wave = apply_zero_phase_bandpass(
        arr, fs=fs, low_hz=0.5, high_hz=cardiac_high, order=3
    )
    noise_wave = apply_zero_phase_bandpass(
        arr, fs=fs, low_hz=noise_low, high_hz=noise_high, order=3
    )

    cardiac_central = _central_slice(cardiac_wave)
    noise_central = _central_slice(noise_wave)

    cardiac_energy = float(np.mean(cardiac_central**2))
    noise_energy = float(np.mean(noise_central**2))

    if cardiac_energy <= 1e-12:
        return 0.0 if noise_energy <= 1e-12 else 10.0

    return float(max(0.0, noise_energy / cardiac_energy))


def extract_ac_dc(
    raw_signal: np.ndarray,
    fs: float,
    low_hz: float = 0.5,
    high_hz: float = 4.0,
    order: int = 3,
) -> ACDCComponents:
    """Extract median DC baseline and inverted zero-phase AC PPG metrics."""
    arr = np.asarray(raw_signal, dtype=np.float64)
    if arr.size == 0:
        return ACDCComponents(
            dc=0.0,
            ac_wave=np.array([], dtype=np.float64),
            ac_rms=0.0,
            ac_ptp=0.0,
        )

    dc = float(np.median(arr))
    filtered = apply_zero_phase_bandpass(
        arr, fs=fs, low_hz=low_hz, high_hz=high_hz, order=order
    )
    # Invert optical signal so Beer-Lambert absorption yields upward systolic peaks
    ac_wave = -filtered
    central = _central_slice(ac_wave)

    ac_rms = float(np.sqrt(np.mean(central**2))) if central.size > 0 else 0.0
    ac_ptp = (
        float(np.percentile(central, 95) - np.percentile(central, 5))
        if central.size > 0
        else 0.0
    )

    return ACDCComponents(dc=dc, ac_wave=ac_wave, ac_rms=ac_rms, ac_ptp=ac_ptp)
