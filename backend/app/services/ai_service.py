"""Grounded Gemini Cloud AI orchestration service for analysis and chat."""

from __future__ import annotations

import json
import uuid
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import AIAnalysis, AIChatMessage, AppSetting, MonitoringSession
from app.schemas.ai import (
    AIAnalysisListResponse,
    AIAnalysisResponse,
    AIChatMessageItem,
    AIChatResponse,
    AIConversationDetailResponse,
    AIConversationListResponse,
    AIConversationSummary,
    AIStatusResponse,
)
from app.schemas.common import EDUCATIONAL_DISCLAIMER
from app.services.ai_feature_builder import (
    build_multi_session_context,
    build_session_feature_summary,
)
from app.services.ai_provider import BaseAIProvider
from app.services.session_service import SessionNotFoundError

SUPPORTED_ANALYSIS_TYPES = frozenset(
    {"session_summary", "anomaly_review", "baseline_comparison"}
)


class AIResourceNotFoundError(LookupError):
    """Raised when an AI analysis or conversation ID does not exist."""


def _build_grounded_system_prompt(language: str) -> str:
    """Build strict anti-hallucination and educational system instructions."""
    lang_directive = (
        "Respond strictly in clear, natural Arabic (العربية)."
        if language == "ar"
        else "Respond strictly in clear, natural English."
    )
    return (
        "You are PulseSense AI Analyst for an educational and experimental biomedical "
        "PPG monitoring system (MAX30102 + Arduino Nano).\n"
        "STRICT RULES:\n"
        "1. Base EVERY statement strictly on the exact JSON numbers provided. "
        "NEVER invent, extrapolate, or guess any metric or timestamp.\n"
        "2. If a metric is null (such as SpO2 suppressed due to low SQI), explicitly explain "
        "that it was unavailable or suppressed due to signal quality rather than inventing a value.\n"
        "3. Always treat SpO2 as an experimental estimate, never a certified medical reading.\n"
        "4. NEVER provide a medical diagnosis, prescribe treatment, or claim clinical certainty.\n"
        f"5. {lang_directive}"
    )


class AIService:
    """Coordinates grounded feature summarization, Gemini calls, caching, and chat history."""

    def __init__(self, provider: BaseAIProvider) -> None:
        self._provider = provider

    @property
    def provider(self) -> BaseAIProvider:
        """Return active AI provider (supports test injection)."""
        return self._provider

    def _get_configured_model(self, db: Session) -> str:
        """Read ai_model from app_settings or fall back to settings.GEMINI_MODEL."""
        val = db.scalar(select(AppSetting.value).where(AppSetting.key == "ai_model"))
        if val and val.strip():
            return val.strip()
        return settings.GEMINI_MODEL

    def _get_configured_provider_name(self, db: Session) -> str:
        """Read ai_provider from app_settings or default to 'gemini'."""
        val = db.scalar(select(AppSetting.value).where(AppSetting.key == "ai_provider"))
        if val and val.strip():
            return val.strip()
        return "gemini"

    def get_status(self, db: Session) -> AIStatusResponse:
        """Return current AI availability and active model without exposing raw API keys."""
        return AIStatusResponse(
            configured=bool(settings.GEMINI_API_KEY.strip()),
            provider=self._get_configured_provider_name(db),
            model=self._get_configured_model(db),
            disclaimer=EDUCATIONAL_DISCLAIMER,
        )

    def test_connection(self, db: Session) -> dict[str, Any]:
        """Verify live Gemini connectivity using the configured model."""
        model = self._get_configured_model(db)
        return self._provider.test_connection(model=model)

    def analyze_session(
        self,
        db: Session,
        session_id: str,
        analysis_type: str = "session_summary",
        language: str = "en",
        force_refresh: bool = False,
    ) -> AIAnalysisResponse:
        """Generate or return a cached grounded analysis for a monitoring session."""
        if analysis_type not in SUPPORTED_ANALYSIS_TYPES:
            raise ValueError(
                f"Unsupported analysis_type '{analysis_type}'. "
                f"Expected one of {sorted(SUPPORTED_ANALYSIS_TYPES)}."
            )

        session_obj = db.get(MonitoringSession, session_id)
        if session_obj is None:
            raise SessionNotFoundError(f"Session '{session_id}' not found.")

        if not force_refresh:
            cached_row = db.scalar(
                select(AIAnalysis)
                .where(
                    AIAnalysis.session_id == session_id,
                    AIAnalysis.analysis_type == analysis_type,
                    AIAnalysis.language == language,
                )
                .order_by(AIAnalysis.created_at.desc())
                .limit(1)
            )
            if cached_row is not None:
                resp = AIAnalysisResponse.model_validate(cached_row)
                resp.cached = True
                return resp

        feature_summary = build_session_feature_summary(db, session_id)
        input_summary_json = json.dumps(feature_summary, indent=2)

        task_focus = {
            "session_summary": (
                "Provide a concise structured session summary covering heart rate, "
                "experimental SpO2 estimate, HRV, signal quality breakdown, and educational takeaways."
            ),
            "anomaly_review": (
                "Review the detected anomalies_and_artifacts list, distinguishing likely motion "
                "artifacts (low SQI) from verified physiological shifts without fabricating unrecorded events."
            ),
            "baseline_comparison": (
                "Compare this session's recorded_metrics against the personal baseline_comparison "
                "values and deltas, noting if no prior baseline sessions exist."
            ),
        }[analysis_type]

        system_prompt = _build_grounded_system_prompt(language)
        user_prompt = (
            f"Analysis Type: {analysis_type}\n"
            f"Task: {task_focus}\n\n"
            f"Session Feature Summary JSON:\n{input_summary_json}"
        )

        model = self._get_configured_model(db)
        provider_resp = self._provider.generate_text(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            model=model,
            temperature=0.2,
        )

        record = AIAnalysis(
            session_id=session_id,
            analysis_type=analysis_type,
            provider=provider_resp.provider,
            model=provider_resp.model,
            language=language,
            input_summary_json=input_summary_json,
            response_json=None,
            response_markdown=provider_resp.text,
        )
        db.add(record)
        db.commit()
        db.refresh(record)

        resp = AIAnalysisResponse.model_validate(record)
        resp.cached = False
        return resp

    def list_analyses(
        self,
        db: Session,
        session_id: str | None = None,
        limit: int = 50,
    ) -> AIAnalysisListResponse:
        """List saved AI analyses ordered newest first."""
        filters = []
        if session_id:
            filters.append(AIAnalysis.session_id == session_id)

        rows = db.scalars(
            select(AIAnalysis)
            .where(*filters)
            .order_by(AIAnalysis.created_at.desc())
            .limit(limit)
        ).all()

        items = [AIAnalysisResponse.model_validate(r) for r in rows]
        return AIAnalysisListResponse(analyses=items, total=len(items))

    def get_analysis(self, db: Session, analysis_id: str) -> AIAnalysisResponse:
        """Retrieve a single saved AI analysis including its input_summary_json."""
        row = db.get(AIAnalysis, analysis_id)
        if row is None:
            raise AIResourceNotFoundError(f"AI analysis '{analysis_id}' not found.")
        return AIAnalysisResponse.model_validate(row)

    def chat(
        self,
        db: Session,
        message: str,
        session_ids: list[str],
        conversation_id: str | None = None,
        language: str = "en",
    ) -> AIChatResponse:
        """Send a grounded chat turn to Gemini and persist only on success."""
        clean_message = message.strip()
        if not clean_message:
            raise ValueError("Chat message cannot be empty.")

        conv_id = (
            conversation_id.strip()
            if conversation_id and conversation_id.strip()
            else str(uuid.uuid4())
        )

        context_payload = build_multi_session_context(db, session_ids)
        referenced_ids = context_payload["referenced_session_ids"]

        recent_desc = db.scalars(
            select(AIChatMessage)
            .where(AIChatMessage.conversation_id == conv_id)
            .order_by(AIChatMessage.id.desc())
            .limit(8)
        ).all()
        history_items = list(reversed(recent_desc))

        history_text = "\n".join(
            f"{msg.role.upper()}: {msg.content}" for msg in history_items
        )
        context_json = json.dumps(context_payload, indent=2)

        system_prompt = _build_grounded_system_prompt(language)
        user_prompt = (
            f"Referenced Session Context JSON:\n{context_json}\n\n"
            + (f"Recent Conversation History:\n{history_text}\n\n" if history_text else "")
            + f"User Question: {clean_message}"
        )

        model = self._get_configured_model(db)
        provider_resp = self._provider.generate_text(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            model=model,
            temperature=0.2,
        )

        ctx_json_str = json.dumps(referenced_ids)
        user_msg = AIChatMessage(
            conversation_id=conv_id,
            role="user",
            content=clean_message,
            context_session_ids_json=ctx_json_str,
            provider=None,
            model=None,
        )
        assistant_msg = AIChatMessage(
            conversation_id=conv_id,
            role="assistant",
            content=provider_resp.text,
            context_session_ids_json=ctx_json_str,
            provider=provider_resp.provider,
            model=provider_resp.model,
        )
        db.add_all([user_msg, assistant_msg])
        db.commit()
        db.refresh(assistant_msg)

        return AIChatResponse(
            conversation_id=conv_id,
            reply=provider_resp.text,
            referenced_session_ids=referenced_ids,
            provider=provider_resp.provider,
            model=provider_resp.model,
            created_at=assistant_msg.created_at,
        )

    def list_conversations(self, db: Session) -> AIConversationListResponse:
        """List saved chat conversations ordered by most recent activity."""
        all_msgs = db.scalars(
            select(AIChatMessage).order_by(AIChatMessage.id.asc())
        ).all()

        grouped: dict[str, list[AIChatMessage]] = {}
        for msg in all_msgs:
            grouped.setdefault(msg.conversation_id, []).append(msg)

        summaries: list[AIConversationSummary] = []
        for conv_id, msgs in grouped.items():
            latest = msgs[-1]
            preview = latest.content[:120] + ("..." if len(latest.content) > 120 else "")
            summaries.append(
                AIConversationSummary(
                    conversation_id=conv_id,
                    message_count=len(msgs),
                    latest_message_preview=preview,
                    latest_role=latest.role,
                    updated_at=latest.created_at,
                )
            )

        summaries.sort(key=lambda item: item.updated_at, reverse=True)
        return AIConversationListResponse(conversations=summaries)

    def get_conversation(
        self,
        db: Session,
        conversation_id: str,
    ) -> AIConversationDetailResponse:
        """Return full message history for a conversation."""
        msgs = db.scalars(
            select(AIChatMessage)
            .where(AIChatMessage.conversation_id == conversation_id)
            .order_by(AIChatMessage.id.asc())
        ).all()
        if not msgs:
            raise AIResourceNotFoundError(f"Conversation '{conversation_id}' not found.")

        return AIConversationDetailResponse(
            conversation_id=conversation_id,
            messages=[AIChatMessageItem.model_validate(m) for m in msgs],
        )

    def delete_conversation(self, db: Session, conversation_id: str) -> None:
        """Delete all messages belonging to a conversation."""
        result = db.execute(
            delete(AIChatMessage).where(AIChatMessage.conversation_id == conversation_id)
        )
        db.commit()
        if (result.rowcount or 0) == 0:
            raise AIResourceNotFoundError(f"Conversation '{conversation_id}' not found.")
