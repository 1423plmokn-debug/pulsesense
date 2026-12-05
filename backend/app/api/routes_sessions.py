"""REST API routes for session lifecycle, history queries, and PPG replay."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.runtime import AppRuntime, get_runtime
from app.db.database import get_db
from app.schemas.sessions import (
    ActiveSessionResponse,
    SessionDeleteResponse,
    SessionDetailResponse,
    SessionListResponse,
    SessionPPGResponse,
    SessionStartRequest,
    SessionSummaryResponse,
    SessionUpdateRequest,
)
from app.services.session_service import SessionConflictError, SessionNotFoundError

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


@router.post(
    "/start",
    response_model=SessionSummaryResponse,
    status_code=status.HTTP_201_CREATED,
)
def start_session(
    payload: SessionStartRequest | None = None,
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionSummaryResponse:
    """Start a new monitoring session."""
    req = payload or SessionStartRequest()
    try:
        return runtime.session_service.start_session(
            title=req.title,
            notes=req.notes,
        )
    except SessionConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc


@router.get("/active", response_model=ActiveSessionResponse)
def get_active_session(
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> ActiveSessionResponse:
    """Return the current active or paused session, or null."""
    active = runtime.session_service.get_active_session(db)
    return ActiveSessionResponse(active_session=active)


@router.get("", response_model=SessionListResponse)
@router.get("/", response_model=SessionListResponse, include_in_schema=False)
def list_sessions(
    limit: int = Query(default=20, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    date: str | None = Query(default=None),
    session_status: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionListResponse:
    """List monitoring sessions ordered newest first with optional filters."""
    return runtime.session_service.list_sessions(
        db=db,
        limit=limit,
        offset=offset,
        date=date,
        status=session_status,
        search=search,
    )


@router.post("/{session_id}/pause", response_model=SessionSummaryResponse)
def pause_session(
    session_id: str,
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionSummaryResponse:
    """Pause an active monitoring session."""
    try:
        return runtime.session_service.pause_session(session_id)
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SessionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/{session_id}/resume", response_model=SessionSummaryResponse)
def resume_session(
    session_id: str,
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionSummaryResponse:
    """Resume a paused monitoring session."""
    try:
        return runtime.session_service.resume_session(session_id)
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SessionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/{session_id}/stop", response_model=SessionSummaryResponse)
def stop_session(
    session_id: str,
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionSummaryResponse:
    """Stop an active or paused session and compute final summary metrics."""
    try:
        return runtime.session_service.stop_session(session_id)
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SessionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get("/{session_id}", response_model=SessionDetailResponse)
def get_session_detail(
    session_id: str,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionDetailResponse:
    """Return full session summary and time-series metric points."""
    try:
        return runtime.session_service.get_session_detail(db=db, session_id=session_id)
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/{session_id}/ppg", response_model=SessionPPGResponse)
def get_session_ppg(
    session_id: str,
    max_points: int = Query(default=2000, ge=10, le=20000),
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionPPGResponse:
    """Return decompressed and optionally downsampled PPG waveform points for replay."""
    try:
        return runtime.session_service.get_session_ppg_waveform(
            db=db,
            session_id=session_id,
            max_points=max_points,
        )
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.patch("/{session_id}", response_model=SessionSummaryResponse)
def update_session(
    session_id: str,
    payload: SessionUpdateRequest,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionSummaryResponse:
    """Update session title and/or notes."""
    try:
        return runtime.session_service.update_session(
            db=db,
            session_id=session_id,
            title=payload.title,
            notes=payload.notes,
        )
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.delete("/{session_id}", response_model=SessionDeleteResponse)
def delete_session(
    session_id: str,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> SessionDeleteResponse:
    """Delete a completed/inactive session and cascade-delete its child rows."""
    try:
        runtime.session_service.delete_session(db=db, session_id=session_id)
        return SessionDeleteResponse(deleted=True, session_id=session_id)
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except SessionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
