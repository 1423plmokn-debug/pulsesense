"""REST API routes for reading and updating persisted application settings."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.runtime import AppRuntime, get_runtime
from app.db.database import get_db
from app.schemas.settings import SettingsResponse, SettingsUpdateRequest
from app.services.settings_service import SettingsValidationError

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("", response_model=SettingsResponse)
@router.get("/", response_model=SettingsResponse, include_in_schema=False)
def get_settings(
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> SettingsResponse:
    """Return all app_settings and whether Gemini API key is configured (never the key)."""
    return runtime.settings_service.get_settings(db=db)


@router.put("", response_model=SettingsResponse)
@router.put("/", response_model=SettingsResponse, include_in_schema=False)
def update_settings(
    payload: SettingsUpdateRequest,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> SettingsResponse:
    """Validate and persist updates to allowed app_settings keys."""
    try:
        return runtime.settings_service.update_settings(db=db, updates=payload.settings)
    except SettingsValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
