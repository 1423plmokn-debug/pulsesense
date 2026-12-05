"""REST API routes for hardware port discovery, connection, simulator, and logs."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.runtime import AppRuntime, get_runtime
from app.db.database import get_db
from app.db.models import DeviceLog
from app.hardware.device_manager import DeviceConnectionError
from app.schemas.device import (
    DeviceConnectRequest,
    DeviceLogItem,
    DeviceLogsResponse,
    DeviceStatusResponse,
    SerialPortInfo,
    SimulatorScenarioRequest,
)

router = APIRouter(prefix="/api/device", tags=["device"])


@router.get("/ports", response_model=list[SerialPortInfo])
def list_ports(runtime: AppRuntime = Depends(get_runtime)) -> list[SerialPortInfo]:
    """List available Windows COM/serial ports."""
    ports = runtime.device_manager.list_serial_ports()
    return [SerialPortInfo(**p) for p in ports]


@router.get("/status", response_model=DeviceStatusResponse)
def get_device_status(
    runtime: AppRuntime = Depends(get_runtime),
) -> DeviceStatusResponse:
    """Return current device connection state and rolling telemetry."""
    return DeviceStatusResponse(**runtime.device_manager.get_status())


@router.post("/connect", response_model=DeviceStatusResponse)
def connect_device(
    payload: DeviceConnectRequest,
    runtime: AppRuntime = Depends(get_runtime),
) -> DeviceStatusResponse:
    """Connect in simulator or Arduino serial mode."""
    try:
        status_dict = runtime.device_manager.connect(
            mode=payload.mode,
            port=payload.port,
            baud_rate=payload.baud_rate,
            scenario=payload.scenario,
        )
        return DeviceStatusResponse(**status_dict)
    except (ValueError, DeviceConnectionError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.post("/disconnect", response_model=DeviceStatusResponse)
def disconnect_device(
    runtime: AppRuntime = Depends(get_runtime),
) -> DeviceStatusResponse:
    """Disconnect active simulator or serial stream cleanly."""
    return DeviceStatusResponse(**runtime.device_manager.disconnect())


@router.post("/simulator/scenario", response_model=DeviceStatusResponse)
def switch_simulator_scenario(
    payload: SimulatorScenarioRequest,
    runtime: AppRuntime = Depends(get_runtime),
) -> DeviceStatusResponse:
    """Switch live simulator scenario without disconnecting."""
    try:
        status_dict = runtime.device_manager.set_simulator_scenario(payload.scenario)
        return DeviceStatusResponse(**status_dict)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.get("/logs", response_model=DeviceLogsResponse)
def get_device_logs(
    limit: int = Query(default=50, ge=1, le=500),
    level: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> DeviceLogsResponse:
    """Return recent device_logs entries ordered newest first."""
    filters = []
    if level and level.strip():
        filters.append(DeviceLog.level == level.strip().upper())

    total = int(db.scalar(select(func.count(DeviceLog.id)).where(*filters)) or 0)
    rows = db.scalars(
        select(DeviceLog)
        .where(*filters)
        .order_by(DeviceLog.id.desc())
        .limit(limit)
    ).all()

    return DeviceLogsResponse(
        logs=[DeviceLogItem.model_validate(r) for r in rows],
        total=total,
    )
