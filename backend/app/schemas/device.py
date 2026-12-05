"""Pydantic v2 schemas for hardware device control, telemetry, and logs."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SerialPortInfo(BaseModel):
    """Discovered Windows COM / serial port descriptor."""

    port: str
    description: str
    hwid: str
    manufacturer: str | None = None
    is_ch340_likely: bool = False


class DeviceStatusResponse(BaseModel):
    """Current hardware/simulator connection state and rolling telemetry."""

    connected: bool
    mode: Literal["simulator", "serial"]
    port: str | None = None
    baud_rate: int
    scenario: str
    sensor_status: Literal["disconnected", "connected", "streaming", "no_finger", "error"]
    packets_per_sec: float
    parse_error_count: int
    last_packet_ts_ms: int | None = None
    last_error: str | None = None


class DeviceConnectRequest(BaseModel):
    """Request payload to connect simulator or Arduino serial stream."""

    mode: Literal["simulator", "serial"] = "simulator"
    port: str | None = None
    baud_rate: int = Field(default=115200, ge=1200, le=2000000)
    scenario: Literal["normal", "elevated", "motion_artifact", "no_finger"] = "normal"


class SimulatorScenarioRequest(BaseModel):
    """Request payload to switch the live simulator scenario."""

    scenario: Literal["normal", "elevated", "motion_artifact", "no_finger"]


class DeviceLogItem(BaseModel):
    """Persisted operational log entry from device_logs."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    level: str
    source: str
    message: str
    details_json: str | None = None
    created_at: datetime


class DeviceLogsResponse(BaseModel):
    """Paginated/limited device log response."""

    logs: list[DeviceLogItem]
    total: int
