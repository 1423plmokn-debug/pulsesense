"""Live WebSocket broadcaster (/ws/live) bridging DeviceManager thread to asyncio."""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from collections import deque
from typing import TYPE_CHECKING, Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.dsp.pipeline import ProcessedSample

if TYPE_CHECKING:
    from app.core.runtime import AppRuntime

logger = logging.getLogger("pulsesense.ws")

router = APIRouter(tags=["live"])


class LiveBroadcaster:
    """Thread-safe ~30 FPS WebSocket broadcaster for live PPG waveform and metrics."""

    def __init__(self, interval_sec: float = 0.033) -> None:
        self._interval_sec = interval_sec
        self._buffer_lock = threading.Lock()
        self._wave_buffer: deque[float] = deque(maxlen=500)
        self._latest_ts_ms: int = 0

        self._clients: set[WebSocket] = set()
        self._clients_lock = asyncio.Lock()
        self._task: asyncio.Task[None] | None = None
        self._stop_event: asyncio.Event | None = None

    def enqueue_sample(self, sample: ProcessedSample) -> None:
        """Called from DeviceManager worker thread to queue filtered PPG points."""
        with self._buffer_lock:
            self._wave_buffer.append(sample.waveform_value)
            self._latest_ts_ms = sample.timestamp_ms

    def _drain_buffer(self) -> tuple[list[float], int]:
        """Atomically drain queued waveform points and latest timestamp."""
        with self._buffer_lock:
            points = list(self._wave_buffer)
            self._wave_buffer.clear()
            ts_ms = self._latest_ts_ms or int(time.time() * 1000)
        return points, ts_ms

    def build_payload(
        self,
        runtime: AppRuntime,
        waveform_points: list[float],
        timestamp_ms: int,
    ) -> dict[str, Any]:
        """Construct compact JSON live_update message for WebSocket clients."""
        status = runtime.device_manager.get_status()
        latest_metrics = runtime.device_manager.get_latest_metrics()
        active_session = runtime.session_service.get_active_ws_snapshot()

        if latest_metrics is not None:
            metrics_dict: dict[str, Any] = {
                "bpm": latest_metrics.bpm,
                "spo2": latest_metrics.spo2,
                "spo2_is_experimental": True,
                "hrv_rmssd": latest_metrics.hrv_rmssd,
                "hrv_sdnn": latest_metrics.hrv_sdnn,
                "ibi_ms": latest_metrics.ibi_ms,
                "perfusion_index": latest_metrics.perfusion_index,
                "sqi": latest_metrics.sqi,
                "finger_detected": latest_metrics.finger_detected,
                "is_valid": latest_metrics.is_valid,
                "signal_state": latest_metrics.signal_state,
                "reasons": list(latest_metrics.reasons),
            }
        else:
            metrics_dict = {
                "bpm": None,
                "spo2": None,
                "spo2_is_experimental": True,
                "hrv_rmssd": None,
                "hrv_sdnn": None,
                "ibi_ms": None,
                "perfusion_index": None,
                "sqi": 0.0,
                "finger_detected": False,
                "is_valid": False,
                "signal_state": status["sensor_status"],
                "reasons": [],
            }

        return {
            "type": "live_update",
            "timestamp_ms": timestamp_ms,
            "waveform_points": waveform_points,
            "metrics": metrics_dict,
            "device": {
                "connected": status["connected"],
                "mode": status["mode"],
                "port": status["port"],
                "scenario": status["scenario"],
                "packets_per_sec": status["packets_per_sec"],
                "sensor_status": status["sensor_status"],
            },
            "session": active_session,
        }

    async def start(self, runtime: AppRuntime) -> None:
        """Start background asyncio broadcaster task."""
        if self._task is not None and not self._task.done():
            return
        self._stop_event = asyncio.Event()
        self._task = asyncio.create_task(
            self._broadcast_loop(runtime),
            name="pulsesense-ws-broadcaster",
        )

    async def stop(self) -> None:
        """Stop background broadcaster task and close connected WebSockets cleanly."""
        if self._stop_event is not None:
            self._stop_event.set()
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

        async with self._clients_lock:
            clients_snapshot = list(self._clients)
            self._clients.clear()

        for ws in clients_snapshot:
            try:
                await ws.close()
            except Exception:
                pass

    async def add_client(self, websocket: WebSocket) -> None:
        """Register an accepted WebSocket client."""
        async with self._clients_lock:
            self._clients.add(websocket)

    async def remove_client(self, websocket: WebSocket) -> None:
        """Unregister a disconnected WebSocket client."""
        async with self._clients_lock:
            self._clients.discard(websocket)

    async def _broadcast_loop(self, runtime: AppRuntime) -> None:
        """Periodically drain waveform points and broadcast to all active clients."""
        try:
            while self._stop_event is None or not self._stop_event.is_set():
                await asyncio.sleep(self._interval_sec)

                points, ts_ms = self._drain_buffer()

                async with self._clients_lock:
                    clients_snapshot = list(self._clients)

                if not clients_snapshot:
                    continue

                payload = self.build_payload(
                    runtime=runtime,
                    waveform_points=points,
                    timestamp_ms=ts_ms,
                )

                dead_clients: list[WebSocket] = []
                for ws in clients_snapshot:
                    try:
                        await ws.send_json(payload)
                    except Exception:
                        dead_clients.append(ws)

                if dead_clients:
                    async with self._clients_lock:
                        for ws in dead_clients:
                            self._clients.discard(ws)
        except asyncio.CancelledError:
            return


@router.websocket("/ws/live")
async def live_stream_endpoint(websocket: WebSocket) -> None:
    """WebSocket endpoint streaming real-time PPG waveform, metrics, and session state."""
    await websocket.accept()
    runtime: AppRuntime = websocket.app.state.runtime
    broadcaster = runtime.live_broadcaster

    await broadcaster.add_client(websocket)
    try:
        points, ts_ms = broadcaster._drain_buffer()
        initial_payload = broadcaster.build_payload(
            runtime=runtime,
            waveform_points=points,
            timestamp_ms=ts_ms,
        )
        await websocket.send_json(initial_payload)

        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("WebSocket connection closed: %s", exc)
    finally:
        await broadcaster.remove_client(websocket)
