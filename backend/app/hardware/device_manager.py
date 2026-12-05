"""Thread-safe Windows Serial & Simulator Device Manager for PulseSense AI."""

from __future__ import annotations

import json
import logging
import threading
import time
from collections import deque
from collections.abc import Callable
from typing import Any

import serial
from serial.tools import list_ports
from sqlalchemy.orm import Session, sessionmaker

from app.db.models import DeviceLog
from app.dsp.config import DSPConfig
from app.dsp.pipeline import MetricsSnapshot, PPGSignalProcessor, ProcessedSample
from app.hardware.protocol import ParseStatus, parse_ppg_frame
from app.hardware.simulator import PPGSimulator, SUPPORTED_SCENARIOS

logger = logging.getLogger("pulsesense.device")

SampleListener = Callable[[ProcessedSample], None]


class DeviceConnectionError(RuntimeError):
    """Raised when connecting to a serial port or device fails."""


class DeviceManager:
    """Manages 100 Hz PPG acquisition from either PPGSimulator or Windows COM serial."""

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        dsp_config: DSPConfig | None = None,
        default_baud_rate: int = 115200,
    ) -> None:
        self._session_factory = session_factory
        self._dsp_config = dsp_config or DSPConfig()
        self._dsp = PPGSignalProcessor(self._dsp_config)

        self._lock = threading.RLock()
        self._dsp_lock = threading.RLock()
        self._stop_event = threading.Event()

        self._worker_thread: threading.Thread | None = None
        self._serial_conn: serial.Serial | None = None
        self._simulator: PPGSimulator | None = None

        self._connected: bool = False
        self._mode: str = "simulator"
        self._port: str | None = None
        self._baud_rate: int = default_baud_rate
        self._scenario: str = "normal"
        self._sensor_status: str = "disconnected"
        self._parse_error_count: int = 0
        self._last_packet_ts_ms: int | None = None
        self._last_error: str | None = None
        self._latest_metrics: MetricsSnapshot | None = None

        self._packet_times: deque[float] = deque(maxlen=500)
        self._listeners: list[SampleListener] = []

    @staticmethod
    def list_serial_ports() -> list[dict[str, Any]]:
        """Discover available serial COM ports and flag likely CH340 USB-serial chips."""
        ports_out: list[dict[str, Any]] = []
        for port_info in list_ports.comports():
            desc = port_info.description or ""
            hwid = port_info.hwid or ""
            manufacturer = port_info.manufacturer
            searchable = f"{desc} {hwid} {manufacturer or ''}".lower()
            is_ch340 = any(
                token in searchable for token in ("ch340", "1a86", "usb-serial")
            )
            ports_out.append(
                {
                    "port": port_info.device,
                    "description": desc,
                    "hwid": hwid,
                    "manufacturer": manufacturer,
                    "is_ch340_likely": is_ch340,
                }
            )
        return ports_out

    def add_listener(self, listener: SampleListener) -> None:
        """Register a callback invoked for every valid processed sample."""
        with self._lock:
            if listener not in self._listeners:
                self._listeners.append(listener)

    def remove_listener(self, listener: SampleListener) -> None:
        """Unregister a sample callback."""
        with self._lock:
            if listener in self._listeners:
                self._listeners.remove(listener)

    def reset_dsp(self) -> None:
        """Reset streaming DSP ring buffers and smoothers safely."""
        with self._dsp_lock:
            self._dsp.reset()
            self._latest_metrics = None

    def get_latest_metrics(self) -> MetricsSnapshot | None:
        """Return the most recent computed DSP MetricsSnapshot, if available."""
        with self._dsp_lock:
            return self._latest_metrics

    @property
    def mode(self) -> str:
        """Current configured acquisition mode ('simulator' or 'serial')."""
        with self._lock:
            return self._mode

    def get_status(self) -> dict[str, Any]:
        """Return thread-safe device connection status and rolling packet rate."""
        now = time.perf_counter()
        with self._lock:
            while self._packet_times and (now - self._packet_times[0]) > 1.0:
                self._packet_times.popleft()
            pps = float(len(self._packet_times)) if self._connected else 0.0
            return {
                "connected": self._connected,
                "mode": self._mode,
                "port": self._port,
                "baud_rate": self._baud_rate,
                "scenario": self._scenario,
                "sensor_status": self._sensor_status,
                "packets_per_sec": pps,
                "parse_error_count": self._parse_error_count,
                "last_packet_ts_ms": self._last_packet_ts_ms,
                "last_error": self._last_error,
            }

    def connect(
        self,
        mode: str = "simulator",
        port: str | None = None,
        baud_rate: int = 115200,
        scenario: str = "normal",
    ) -> dict[str, Any]:
        """Connect in simulator or serial mode and launch background acquisition."""
        if mode not in ("simulator", "serial"):
            raise ValueError(f"Invalid device mode '{mode}'. Expected 'simulator' or 'serial'.")
        if scenario not in SUPPORTED_SCENARIOS:
            raise ValueError(
                f"Invalid simulator scenario '{scenario}'. Expected one of {sorted(SUPPORTED_SCENARIOS)}."
            )
        if mode == "serial" and not (port and port.strip()):
            raise ValueError("A COM port must be provided when connecting in serial mode.")

        # Ensure any previous worker is cleanly stopped before reconnecting
        self.disconnect()

        serial_handle: serial.Serial | None = None
        simulator_handle: PPGSimulator | None = None
        clean_port = port.strip() if port else None

        if mode == "serial":
            try:
                serial_handle = serial.Serial(
                    port=clean_port,
                    baudrate=baud_rate,
                    timeout=0.2,
                )
            except (serial.SerialException, OSError) as exc:
                err_msg = f"Failed to open serial port '{clean_port}': {exc}"
                with self._lock:
                    self._connected = False
                    self._mode = "serial"
                    self._port = clean_port
                    self._baud_rate = baud_rate
                    self._sensor_status = "error"
                    self._last_error = err_msg
                self._write_log(
                    level="ERROR",
                    source="serial",
                    message=err_msg,
                    details={"port": clean_port, "baud_rate": baud_rate},
                )
                raise DeviceConnectionError(err_msg) from exc
        else:
            simulator_handle = PPGSimulator(
                sample_rate_hz=self._dsp_config.sample_rate_hz,
                scenario=scenario,
            )

        self.reset_dsp()

        with self._lock:
            self._stop_event.clear()
            self._serial_conn = serial_handle
            self._simulator = simulator_handle
            self._connected = True
            self._mode = mode
            self._port = clean_port if mode == "serial" else None
            self._baud_rate = baud_rate
            self._scenario = scenario
            self._sensor_status = "connected"
            self._parse_error_count = 0
            self._last_packet_ts_ms = None
            self._last_error = None
            self._packet_times.clear()

            target = self._serial_loop if mode == "serial" else self._simulator_loop
            worker = threading.Thread(
                target=target,
                name=f"pulsesense-{mode}-worker",
                daemon=True,
            )
            self._worker_thread = worker
            worker.start()

        self._write_log(
            level="INFO",
            source=mode,
            message=(
                f"Connected in simulator mode (scenario={scenario})"
                if mode == "simulator"
                else f"Connected to serial port {clean_port} @ {baud_rate} baud"
            ),
            details={"mode": mode, "port": clean_port, "baud_rate": baud_rate, "scenario": scenario},
        )
        return self.get_status()

    def disconnect(self) -> dict[str, Any]:
        """Stop background acquisition thread and close serial resources cleanly."""
        with self._lock:
            was_connected = self._connected or self._worker_thread is not None
            prev_mode = self._mode
            prev_port = self._port

            self._stop_event.set()
            worker = self._worker_thread
            ser = self._serial_conn

            self._worker_thread = None
            self._serial_conn = None
            self._simulator = None
            self._connected = False
            self._sensor_status = "disconnected"
            self._packet_times.clear()

        if ser is not None:
            try:
                if ser.is_open:
                    ser.close()
            except Exception:
                pass

        if worker is not None and worker.is_alive():
            worker.join(timeout=2.0)

        if was_connected:
            self._write_log(
                level="INFO",
                source=prev_mode if prev_mode in ("serial", "simulator") else "system",
                message=f"Disconnected ({prev_mode})",
                details={"mode": prev_mode, "port": prev_port},
            )

        return self.get_status()

    def set_simulator_scenario(self, scenario: str) -> dict[str, Any]:
        """Switch the active PPGSimulator scenario live without disconnecting."""
        if scenario not in SUPPORTED_SCENARIOS:
            raise ValueError(
                f"Unsupported simulator scenario '{scenario}'. Expected one of {sorted(SUPPORTED_SCENARIOS)}."
            )

        with self._lock:
            self._scenario = scenario
            if self._simulator is not None:
                self._simulator.set_scenario(scenario)

        self._write_log(
            level="INFO",
            source="simulator",
            message=f"Switched simulator scenario to '{scenario}'",
            details={"scenario": scenario},
        )
        return self.get_status()

    def shutdown(self) -> None:
        """Gracefully terminate worker thread and close hardware handles on app exit."""
        self.disconnect()

    def _simulator_loop(self) -> None:
        """Pace synthetic PPG generation at 100 Hz using high-resolution perf_counter."""
        dt = 1.0 / self._dsp_config.sample_rate_hz
        next_tick = time.perf_counter()

        while not self._stop_event.is_set():
            with self._lock:
                sim = self._simulator
            if sim is None:
                break

            raw_line = sim.next_encoded_line()
            self._process_raw_line(raw_line)

            next_tick += dt
            sleep_for = next_tick - time.perf_counter()
            if sleep_for > 0.0:
                self._stop_event.wait(timeout=sleep_for)
            elif sleep_for < -0.5:
                next_tick = time.perf_counter()

    def _serial_loop(self) -> None:
        """Continuously read ASCII frames from Windows COM serial port."""
        while not self._stop_event.is_set():
            with self._lock:
                ser = self._serial_conn
            if ser is None:
                break

            try:
                raw_bytes = ser.readline()
            except (serial.SerialException, OSError) as exc:
                if self._stop_event.is_set():
                    break
                err_msg = f"Serial communication error: {exc}"
                with self._lock:
                    self._connected = False
                    self._sensor_status = "error"
                    self._last_error = err_msg
                    self._serial_conn = None
                    self._packet_times.clear()
                try:
                    ser.close()
                except Exception:
                    pass
                self._write_log(
                    level="ERROR",
                    source="serial",
                    message=err_msg,
                    details={"port": self._port},
                )
                break

            if not raw_bytes:
                continue

            line = raw_bytes.decode("utf-8", errors="ignore")
            self._process_raw_line(line)

    def _process_raw_line(self, raw_line: str) -> None:
        """Parse an incoming frame, update DSP state, and notify listeners."""
        parsed = parse_ppg_frame(raw_line)
        if parsed.status == ParseStatus.EMPTY:
            return

        if parsed.status != ParseStatus.OK or parsed.frame is None:
            with self._lock:
                self._parse_error_count += 1
                self._last_error = parsed.error
            return

        with self._dsp_lock:
            processed = self._dsp.push_sample(parsed.frame)
            self._latest_metrics = processed.metrics

        now = time.perf_counter()
        with self._lock:
            self._packet_times.append(now)
            self._last_packet_ts_ms = parsed.frame.timestamp_ms
            self._sensor_status = (
                "streaming" if processed.metrics.finger_detected else "no_finger"
            )
            listeners_snapshot = list(self._listeners)

        for listener in listeners_snapshot:
            try:
                listener(processed)
            except Exception as exc:
                logger.warning("Sample listener error: %s", exc)

    def _write_log(
        self,
        level: str,
        source: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        """Persist a device log entry using a short-lived SQLite session outside locks."""
        try:
            with self._session_factory() as db:
                db.add(
                    DeviceLog(
                        level=level,
                        source=source,
                        message=message,
                        details_json=json.dumps(details) if details is not None else None,
                    )
                )
                db.commit()
        except Exception as exc:
            logger.warning("Failed to write device_logs entry: %s", exc)
