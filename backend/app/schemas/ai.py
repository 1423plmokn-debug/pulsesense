"""Pydantic v2 schemas for Gemini Cloud AI analysis, grounded chat, and errors."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class AIStatusResponse(BaseModel):
    """Availability status of the configured Cloud AI provider."""

    configured: bool
    provider: str = "gemini"
    model: str
    disclaimer: str


class AITestConnectionResponse(BaseModel):
    """Live connectivity verification response from Gemini Cloud AI."""

    connected: bool
    provider: str
    model: str
    latency_ms: float


class AIAnalyzeRequest(BaseModel):
    """Request payload to analyze a monitoring session."""

    session_id: str
    analysis_type: Literal[
        "session_summary",
        "anomaly_review",
        "baseline_comparison",
    ] = "session_summary"
    language: Literal["en", "ar"] = "en"
    force_refresh: bool = False


class AIAnalysisResponse(BaseModel):
    """Persisted or cached AI analysis record."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str | None = None
    analysis_type: str
    provider: str
    model: str
    language: str
    input_summary_json: str
    response_json: str | None = None
    response_markdown: str
    created_at: datetime
    cached: bool = False


class AIAnalysisListResponse(BaseModel):
    """List of saved AI analyses."""

    analyses: list[AIAnalysisResponse]
    total: int


class AIChatRequest(BaseModel):
    """Grounded conversational AI request."""

    message: str = Field(min_length=1, max_length=4000)
    session_ids: list[str] = Field(default_factory=list, max_length=5)
    conversation_id: str | None = None
    language: Literal["en", "ar"] = "en"


class AIChatResponse(BaseModel):
    """Grounded assistant reply returned only after successful upstream generation."""

    conversation_id: str
    reply: str
    referenced_session_ids: list[str]
    provider: str
    model: str
    created_at: datetime


class AIChatMessageItem(BaseModel):
    """Single persisted chat message."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    conversation_id: str
    role: str
    content: str
    context_session_ids_json: str | None = None
    provider: str | None = None
    model: str | None = None
    created_at: datetime


class AIConversationSummary(BaseModel):
    """Conversation list entry showing latest message preview."""

    conversation_id: str
    message_count: int
    latest_message_preview: str
    latest_role: str
    updated_at: datetime


class AIConversationListResponse(BaseModel):
    """List of saved AI chat conversations."""

    conversations: list[AIConversationSummary]


class AIConversationDetailResponse(BaseModel):
    """Full chronological message history for a conversation."""

    conversation_id: str
    messages: list[AIChatMessageItem]


class AIConversationDeleteResponse(BaseModel):
    """Confirmation payload after deleting a conversation."""

    deleted: bool
    conversation_id: str


class AIErrorResponse(BaseModel):
    """Structured error body returned when AI provider calls fail."""

    error_code: str
    detail: str
    provider: str
    retryable: bool
