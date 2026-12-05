"""REST API routes for Gemini Cloud AI status, analysis, and grounded chat."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.runtime import AppRuntime, get_runtime
from app.db.database import get_db
from app.schemas.ai import (
    AIAnalysisListResponse,
    AIAnalysisResponse,
    AIAnalyzeRequest,
    AIChatRequest,
    AIChatResponse,
    AIConversationDeleteResponse,
    AIConversationDetailResponse,
    AIConversationListResponse,
    AIStatusResponse,
    AITestConnectionResponse,
)
from app.services.ai_service import AIResourceNotFoundError
from app.services.session_service import SessionNotFoundError

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.get("/status", response_model=AIStatusResponse)
def get_ai_status(
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIStatusResponse:
    """Return AI provider configuration availability without exposing secrets."""
    return runtime.ai_service.get_status(db=db)


@router.post("/test-connection", response_model=AITestConnectionResponse)
def test_ai_connection(
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AITestConnectionResponse:
    """Run a live Gemini API connectivity check; fails explicitly on error."""
    result = runtime.ai_service.test_connection(db=db)
    return AITestConnectionResponse(**result)


@router.post("/analyze", response_model=AIAnalysisResponse)
def analyze_session(
    payload: AIAnalyzeRequest,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIAnalysisResponse:
    """Analyze a monitoring session via Gemini Cloud AI using strictly grounded SQLite facts."""
    try:
        return runtime.ai_service.analyze_session(
            db=db,
            session_id=payload.session_id,
            analysis_type=payload.analysis_type,
            language=payload.language,
            force_refresh=payload.force_refresh,
        )
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/analyses", response_model=AIAnalysisListResponse)
def list_analyses(
    session_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIAnalysisListResponse:
    """List saved AI analyses, optionally filtered by session_id."""
    return runtime.ai_service.list_analyses(db=db, session_id=session_id, limit=limit)


@router.get("/analyses/{analysis_id}", response_model=AIAnalysisResponse)
def get_analysis(
    analysis_id: str,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIAnalysisResponse:
    """Return full AI analysis record including exact input_summary_json."""
    try:
        return runtime.ai_service.get_analysis(db=db, analysis_id=analysis_id)
    except AIResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/chat", response_model=AIChatResponse)
def chat_with_ai(
    payload: AIChatRequest,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIChatResponse:
    """Send a grounded conversational query to Gemini Cloud AI."""
    try:
        return runtime.ai_service.chat(
            db=db,
            message=payload.message,
            session_ids=payload.session_ids,
            conversation_id=payload.conversation_id,
            language=payload.language,
        )
    except SessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/conversations", response_model=AIConversationListResponse)
def list_conversations(
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIConversationListResponse:
    """List persisted AI chat conversations with latest message previews."""
    return runtime.ai_service.list_conversations(db=db)


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetailResponse)
def get_conversation(
    conversation_id: str,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIConversationDetailResponse:
    """Return full chronological message history for a conversation."""
    try:
        return runtime.ai_service.get_conversation(db=db, conversation_id=conversation_id)
    except AIResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.delete("/conversations/{conversation_id}", response_model=AIConversationDeleteResponse)
def delete_conversation(
    conversation_id: str,
    db: Session = Depends(get_db),
    runtime: AppRuntime = Depends(get_runtime),
) -> AIConversationDeleteResponse:
    """Delete all messages in a conversation."""
    try:
        runtime.ai_service.delete_conversation(db=db, conversation_id=conversation_id)
        return AIConversationDeleteResponse(deleted=True, conversation_id=conversation_id)
    except AIResourceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
