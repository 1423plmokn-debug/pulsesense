"""Streaming PPG signal processing pipeline decoupling DSP from transport and storage."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass

import numpy as np

from app.dsp.config import DSPConfig
from app.dsp.filters import extract_ac_dc
from app.dsp.heart_rate import estimate_heart_rate
from app.dsp.hrv import compute_hrv
from app.dsp.signal_quality import assess_signal_quality
from app.dsp.spo2 import estimate_spo2
from app.hardware.protocol import PPGFrame


@dataclass(frozen=True, slots=True)
class MetricsSnapshot:
    """Computed physiological and signal-quality metrics for the current window."""

    timestamp_ms: int
    bpm: float | None
    spo2: float | None
    hrv_rmssd: float | None
    hrv_sdnn: float | None
    ibi_ms: float | None
    perfusion_index: float | None
    sqi: float
    finger_detected: bool
    is_valid: bool
    signal_state: str
    reasons: list[str]
    is_experimental_spo2: bool = True


@dataclass(frozen=True, slots=True)
class ProcessedSample:
    """Per-sample output containing real-time waveform value and latest metrics."""

    timestamp_ms: int
    raw_red: int
    raw_ir: int
    waveform_value: float
    metrics: MetricsSnapshot


class PPGSignalProcessor:
    """Stateful streaming processor transforming raw MAX30102 samples into PPG metrics."""

    def __init__(self, config: DSPConfig | None = None) -> None:
        self.config: DSPConfig = config or DSPConfig()
        max_samples = max(
            1, int(round(self.config.window_seconds * self.config.sample_rate_hz))
        )
        self._min_samples = max(
            1,
            int(
                round(
                    self.config.min_seconds_for_estimate * self.config.sample_rate_hz
                )
            ),
        )
        fast_dc_len = max(10, int(round(0.8 * self.config.sample_rate_hz)))

        self._ts_buf: deque[int] = deque(maxlen=max_samples)
        self._red_buf: deque[int] = deque(maxlen=max_samples)
        self._ir_buf: deque[int] = deque(maxlen=max_samples)

        self._fast_dc_buf: deque[int] = deque(maxlen=fast_dc_len)
        self._fast_smooth_buf: deque[int] = deque(maxlen=3)

        self._bpm_history: deque[float] = deque(maxlen=self.config.smoothing_window)
        self._spo2_history: deque[float] = deque(maxlen=self.config.smoothing_window)

        self._samples_since_update: int = 0
        self._latest_metrics: MetricsSnapshot | None = None

    def reset(self) -> None:
        """Wipe all rolling buffers, smoothers, and cached metrics cleanly."""
        self._ts_buf.clear()
        self._red_buf.clear()
        self._ir_buf.clear()
        self._fast_dc_buf.clear()
        self._fast_smooth_buf.clear()
        self._bpm_history.clear()
        self._spo2_history.clear()
        self._samples_since_update = 0
        self._latest_metrics = None

    def _compute_waveform_point(self, ir_sample: int) -> float:
        """Compute lightweight inverted AC-normalized waveform value for live plotting."""
        if ir_sample < self.config.finger_ir_threshold:
            self._fast_dc_buf.clear()
            self._fast_smooth_buf.clear()
            return 0.0

        self._fast_dc_buf.append(ir_sample)
        self._fast_smooth_buf.append(ir_sample)

        dc_est = sum(self._fast_dc_buf) / len(self._fast_dc_buf)
        ir_smooth = sum(self._fast_smooth_buf) / len(self._fast_smooth_buf)
        if dc_est <= 0.0:
            return 0.0

        return round(((dc_est - ir_smooth) / dc_est) * 100.0, 4)

    def push_sample(self, frame: PPGFrame) -> ProcessedSample:
        """Ingest one PPGFrame, update waveform value, and recompute metrics on schedule."""
        self._ts_buf.append(frame.timestamp_ms)
        self._red_buf.append(frame.red)
        self._ir_buf.append(frame.ir)
        self._samples_since_update += 1

        waveform_value = self._compute_waveform_point(frame.ir)

        buf_len = len(self._ir_buf)
        if buf_len < self._min_samples:
            self._latest_metrics = self._warmup_or_no_finger_snapshot(
                timestamp_ms=frame.timestamp_ms
            )
        else:
            should_recompute = (
                self._latest_metrics is None
                or "warming_up" in self._latest_metrics.reasons
                or self._samples_since_update >= self.config.metrics_update_interval_samples
            )
            if should_recompute:
                self._latest_metrics = self.compute_metrics()
                self._samples_since_update = 0

        return ProcessedSample(
            timestamp_ms=frame.timestamp_ms,
            raw_red=frame.red,
            raw_ir=frame.ir,
            waveform_value=waveform_value,
            metrics=self._latest_metrics,
        )

    def _warmup_or_no_finger_snapshot(self, timestamp_ms: int) -> MetricsSnapshot:
        """Build a safe snapshot during warm-up or when no finger is present."""
        ir_arr = np.asarray(self._ir_buf, dtype=np.float64)
        ir_dc = float(np.median(ir_arr)) if ir_arr.size > 0 else 0.0

        if ir_dc < self.config.finger_ir_threshold:
            self._bpm_history.clear()
            self._spo2_history.clear()
            return MetricsSnapshot(
                timestamp_ms=timestamp_ms,
                bpm=None,
                spo2=None,
                hrv_rmssd=None,
                hrv_sdnn=None,
                ibi_ms=None,
                perfusion_index=None,
                sqi=0.0,
                finger_detected=False,
                is_valid=False,
                signal_state="no_finger",
                reasons=["no_finger"],
                is_experimental_spo2=True,
            )

        return MetricsSnapshot(
            timestamp_ms=timestamp_ms,
            bpm=None,
            spo2=None,
            hrv_rmssd=None,
            hrv_sdnn=None,
            ibi_ms=None,
            perfusion_index=None,
            sqi=0.0,
            finger_detected=True,
            is_valid=False,
            signal_state="unstable",
            reasons=["warming_up"],
            is_experimental_spo2=True,
        )

    def compute_metrics(self) -> MetricsSnapshot:
        """Run full DSP analysis across the current ring buffer and enforce safety gates."""
        if not self._ts_buf:
            return MetricsSnapshot(
                timestamp_ms=0,
                bpm=None,
                spo2=None,
                hrv_rmssd=None,
                hrv_sdnn=None,
                ibi_ms=None,
                perfusion_index=None,
                sqi=0.0,
                finger_detected=False,
                is_valid=False,
                signal_state="sensor_error",
                reasons=["sensor_error"],
                is_experimental_spo2=True,
            )

        latest_ts = int(self._ts_buf[-1])
        if len(self._ir_buf) < self._min_samples:
            return self._warmup_or_no_finger_snapshot(timestamp_ms=latest_ts)

        ts_arr = np.asarray(self._ts_buf, dtype=np.int64)
        raw_red = np.asarray(self._red_buf, dtype=np.float64)
        raw_ir = np.asarray(self._ir_buf, dtype=np.float64)

        ir_ac_dc = extract_ac_dc(
            raw_ir,
            fs=self.config.sample_rate_hz,
            low_hz=self.config.bandpass_low_hz,
            high_hz=self.config.bandpass_high_hz,
            order=self.config.bandpass_order,
        )
        red_ac_dc = extract_ac_dc(
            raw_red,
            fs=self.config.sample_rate_hz,
            low_hz=self.config.bandpass_low_hz,
            high_hz=self.config.bandpass_high_hz,
            order=self.config.bandpass_order,
        )

        if ir_ac_dc.dc < self.config.finger_ir_threshold:
            self._bpm_history.clear()
            self._spo2_history.clear()
            return MetricsSnapshot(
                timestamp_ms=latest_ts,
                bpm=None,
                spo2=None,
                hrv_rmssd=None,
                hrv_sdnn=None,
                ibi_ms=None,
                perfusion_index=None,
                sqi=0.0,
                finger_detected=False,
                is_valid=False,
                signal_state="no_finger",
                reasons=["no_finger"],
                is_experimental_spo2=True,
            )

        hr_result = estimate_heart_rate(
            ir_ac_dc.ac_wave,
            ts_arr,
            fs=self.config.sample_rate_hz,
            min_bpm=self.config.min_bpm,
            max_bpm=self.config.max_bpm,
        )
        hrv_result = compute_hrv(hr_result.valid_ibis_ms)
        sqi_result = assess_signal_quality(
            raw_red=raw_red,
            raw_ir=raw_ir,
            ir_ac_dc=ir_ac_dc,
            hr_result=hr_result,
            config=self.config,
            is_warming_up=False,
        )
        spo2_result = estimate_spo2(
            red_ac_dc=red_ac_dc,
            ir_ac_dc=ir_ac_dc,
            sqi=sqi_result.sqi,
            min_sqi=self.config.min_sqi_for_valid_spo2,
        )

        # Strict physiological & safety suppression rules
        if (
            not sqi_result.finger_detected
            or sqi_result.sqi < self.config.min_sqi_for_valid_bpm
            or hr_result.bpm is None
        ):
            self._bpm_history.clear()
            self._spo2_history.clear()
            bpm: float | None = None
            spo2: float | None = None
            hrv_rmssd: float | None = None
            hrv_sdnn: float | None = None
            ibi_ms: float | None = None
            is_valid = False
        else:
            self._bpm_history.append(hr_result.bpm)
            bpm = round(float(np.median(self._bpm_history)), 1)
            ibi_ms = hr_result.latest_ibi_ms
            hrv_rmssd = hrv_result.rmssd_ms
            hrv_sdnn = hrv_result.sdnn_ms
            is_valid = True

            if (
                sqi_result.sqi >= self.config.min_sqi_for_valid_spo2
                and spo2_result.is_valid
                and spo2_result.spo2 is not None
            ):
                self._spo2_history.append(spo2_result.spo2)
                spo2 = round(float(np.median(self._spo2_history)), 1)
            else:
                self._spo2_history.clear()
                spo2 = None

        return MetricsSnapshot(
            timestamp_ms=latest_ts,
            bpm=bpm,
            spo2=spo2,
            hrv_rmssd=hrv_rmssd,
            hrv_sdnn=hrv_sdnn,
            ibi_ms=ibi_ms,
            perfusion_index=sqi_result.perfusion_index,
            sqi=sqi_result.sqi,
            finger_detected=sqi_result.finger_detected,
            is_valid=is_valid,
            signal_state=sqi_result.signal_state,
            reasons=sqi_result.reasons,
            is_experimental_spo2=True,
        )
