"""Physiological & optical MAX30102 PPG hardware simulator."""

from __future__ import annotations

import math

import numpy as np

from app.hardware.protocol import MAX_ADC_VALUE, PPGFrame, encode_ppg_frame

SUPPORTED_SCENARIOS = frozenset({"normal", "elevated", "motion_artifact", "no_finger"})

_PULSE_BASELINE = math.exp(-0.5 * ((0.0 - 0.20) / 0.065) ** 2) + 0.28 * math.exp(
    -0.5 * ((0.0 - 0.44) / 0.095) ** 2
)


def _solve_ratio_r_for_spo2(target_spo2: float) -> float:
    """Invert Maxim's quadratic SpO2 calibration curve to obtain optical ratio R."""
    a = 45.060
    b = -30.354
    c = target_spo2 - 94.845
    discriminant = max(0.0, b * b - 4.0 * a * c)
    return (-b + math.sqrt(discriminant)) / (2.0 * a)


def _two_gaussian_ppg_pulse(phase: float) -> float:
    """Evaluate normalized systolic + dicrotic notch PPG pulse template in [0, 1]."""
    g_sys = math.exp(-0.5 * ((phase - 0.20) / 0.065) ** 2)
    g_dic = 0.28 * math.exp(-0.5 * ((phase - 0.44) / 0.095) ** 2)
    val = (g_sys + g_dic) - _PULSE_BASELINE
    return max(0.0, val)


class PPGSimulator:
    """Generates realistic MAX30102 Red/IR streams encoded in the serial protocol."""

    def __init__(
        self,
        sample_rate_hz: float = 100.0,
        scenario: str = "normal",
        seed: int = 42,
    ) -> None:
        if sample_rate_hz <= 0.0:
            raise ValueError(f"sample_rate_hz must be positive, got {sample_rate_hz}")

        self.sample_rate_hz = float(sample_rate_hz)
        self._dt_ms = 1000.0 / self.sample_rate_hz
        self._rng = np.random.default_rng(seed)

        self._sample_index = 0
        self._timestamp_ms = 0.0
        self._beat_start_ms = 0.0
        self._current_ibi_ms = 833.33

        # Motion artifact burst state
        self._motion_step_offset = 0.0
        self._next_step_toggle_ms = 700.0

        self.scenario = "normal"
        self.set_scenario(scenario)

    def set_scenario(self, scenario: str) -> None:
        """Switch active physiological/artifact simulation scenario."""
        if scenario not in SUPPORTED_SCENARIOS:
            raise ValueError(
                f"Unsupported scenario '{scenario}'. Expected one of {sorted(SUPPORTED_SCENARIOS)}."
            )
        self.scenario = scenario
        self._current_ibi_ms = self._sample_next_ibi_ms(self._timestamp_ms / 1000.0)
        self._beat_start_ms = self._timestamp_ms

    def _scenario_targets(self) -> tuple[float, float, float, float, float, float]:
        """Return (mean_bpm, hrv_jitter_ms, rsa_amp_ms, spo2_target, dc_ir, dc_red)."""
        if self.scenario == "normal":
            return (72.0, 26.0, 18.0, 98.0, 92000.0, 78000.0)
        if self.scenario == "elevated":
            return (112.0, 8.0, 7.0, 96.0, 90000.0, 76000.0)
        if self.scenario == "motion_artifact":
            return (85.0, 35.0, 15.0, 97.0, 85000.0, 72000.0)
        # no_finger
        return (72.0, 0.0, 0.0, 98.0, 2000.0, 1800.0)

    def _sample_next_ibi_ms(self, t_sec: float) -> float:
        """Sample next physiological inter-beat interval with RSA and beat-to-beat jitter."""
        mean_bpm, jitter_sigma, rsa_amp, _, _, _ = self._scenario_targets()
        base_ibi = 60000.0 / mean_bpm
        rsa = rsa_amp * math.sin(2.0 * math.pi * 0.25 * t_sec)
        jitter = float(self._rng.normal(0.0, jitter_sigma)) if jitter_sigma > 0.0 else 0.0
        ibi = base_ibi + rsa + jitter
        return max(0.75 * base_ibi, min(1.25 * base_ibi, ibi))

    def next_frame(self) -> PPGFrame:
        """Advance simulation by one sample period and return a raw PPGFrame."""
        ts_ms = int(round(self._timestamp_ms))
        t_sec = self._timestamp_ms / 1000.0

        if self.scenario == "no_finger":
            _, _, _, _, dc_ir, dc_red = self._scenario_targets()
            ir_val = dc_ir + float(self._rng.normal(0.0, 12.0))
            red_val = dc_red + float(self._rng.normal(0.0, 10.0))
        else:
            # Advance cardiac cycle when crossing current IBI boundary
            while (self._timestamp_ms - self._beat_start_ms) >= self._current_ibi_ms:
                self._beat_start_ms += self._current_ibi_ms
                self._current_ibi_ms = self._sample_next_ibi_ms(t_sec)

            phase = (self._timestamp_ms - self._beat_start_ms) / self._current_ibi_ms
            phase = max(0.0, min(0.9999, phase))
            pulse = _two_gaussian_ppg_pulse(phase)

            _, _, _, spo2_target, dc_ir, dc_red = self._scenario_targets()
            resp_wave = math.sin(2.0 * math.pi * 0.25 * t_sec)

            # Mild respiratory amplitude & baseline modulation
            ac_ir_amp = 2400.0 * (1.0 + 0.04 * resp_wave)
            ratio_r = _solve_ratio_r_for_spo2(spo2_target)
            ac_red_amp = ratio_r * (ac_ir_amp / dc_ir) * dc_red

            resp_drift_ir = 0.0012 * dc_ir * resp_wave
            resp_drift_red = 0.0012 * dc_red * resp_wave

            noise_ir = float(self._rng.normal(0.0, 14.0))
            noise_red = float(self._rng.normal(0.0, 12.0))

            ir_val = dc_ir - ac_ir_amp * pulse + resp_drift_ir + noise_ir
            red_val = dc_red - ac_red_amp * pulse + resp_drift_red + noise_red

            if self.scenario == "motion_artifact":
                # Abrupt ±15000 baseline shifts
                if self._timestamp_ms >= self._next_step_toggle_ms:
                    direction = -1.0 if self._motion_step_offset >= 0.0 else 1.0
                    self._motion_step_offset = direction * 15000.0
                    self._next_step_toggle_ms = self._timestamp_ms + float(
                        self._rng.uniform(550.0, 1050.0)
                    )

                # Irregular 6-15 Hz motion oscillations
                burst_env = 0.5 + 0.5 * math.sin(2.0 * math.pi * 0.7 * t_sec)
                hf_motion = burst_env * (
                    4800.0 * math.sin(2.0 * math.pi * 7.8 * t_sec)
                    + 3900.0 * math.sin(2.0 * math.pi * 12.4 * t_sec + 0.6)
                )

                # Occasional sharp impulsive motion spikes
                impulse = 0.0
                if float(self._rng.random()) < 0.035:
                    impulse = float(self._rng.choice([-1.0, 1.0]) * self._rng.uniform(12000.0, 18000.0))

                ir_val += self._motion_step_offset + hf_motion + impulse
                red_val += 0.85 * self._motion_step_offset + 1.15 * hf_motion + 0.9 * impulse

        clamped_red = int(max(0, min(MAX_ADC_VALUE, round(red_val))))
        clamped_ir = int(max(0, min(MAX_ADC_VALUE, round(ir_val))))

        self._sample_index += 1
        self._timestamp_ms = self._sample_index * self._dt_ms

        return PPGFrame(timestamp_ms=ts_ms, red=clamped_red, ir=clamped_ir)

    def next_encoded_line(self) -> str:
        """Advance simulation and return NMEA-encoded frame string."""
        frame = self.next_frame()
        return encode_ppg_frame(frame.timestamp_ms, frame.red, frame.ir)

    def generate_seconds(self, seconds: float) -> list[str]:
        """Generate encoded serial lines spanning the requested duration in seconds."""
        if seconds <= 0.0:
            return []
        num_samples = int(round(seconds * self.sample_rate_hz))
        return [self.next_encoded_line() for _ in range(num_samples)]
