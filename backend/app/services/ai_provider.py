"""Cloud AI provider abstraction and real Google Gemini implementation."""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types

from app.core.config import settings


class AIProviderError(Exception):
    """Structured upstream AI failure raised instead of fabricating fallback text."""

    def __init__(
        self,
        error_code: str,
        message: str,
        http_status: int,
        retryable: bool,
        provider: str = "gemini",
    ) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.http_status = http_status
        self.retryable = retryable
        self.provider = provider


@dataclass(frozen=True, slots=True)
class AIProviderResponse:
    """Successful response payload from a Cloud AI provider."""

    text: str
    provider: str
    model: str
    latency_ms: float


class BaseAIProvider(ABC):
    """Abstract interface for Cloud AI text generation and connectivity verification."""

    @abstractmethod
    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AIProviderResponse:
        """Generate grounded text or raise AIProviderError on failure."""

    @abstractmethod
    def test_connection(self, model: str | None = None) -> dict[str, Any]:
        """Verify live connectivity to the upstream AI provider."""


class GeminiAIProvider(BaseAIProvider):
    """Google Gemini Cloud AI provider backed by the official `google-genai` SDK."""

    def __init__(
        self,
        api_key_getter: Callable[[], str] | None = None,
        default_model_getter: Callable[[], str] | None = None,
    ) -> None:
        self._api_key_getter = api_key_getter or (lambda: settings.GEMINI_API_KEY)
        self._default_model_getter = default_model_getter or (lambda: settings.GEMINI_MODEL)

    def _resolve_api_key(self) -> str:
        key = (self._api_key_getter() or "").strip()
        if not key:
            raise AIProviderError(
                error_code="AI_NOT_CONFIGURED",
                message="Gemini API key is not configured. Configure GEMINI_API_KEY in Settings or .env.",
                http_status=503,
                retryable=False,
                provider="gemini",
            )
        return key

    def _resolve_model(self, model: str | None) -> str:
        chosen = (model or self._default_model_getter() or "gemini-3.5-flash").strip()
        return chosen or "gemini-3.5-flash"

    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AIProviderResponse:
        api_key = self._resolve_api_key()
        target_model = self._resolve_model(model)
        started = time.perf_counter()

        try:
            client = genai.Client(api_key=api_key)
            response = client.models.generate_content(
                model=target_model,
                contents=user_prompt,
                config=genai_types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=temperature,
                ),
            )
        except AIProviderError:
            raise
        except genai_errors.APIError as exc:
            code = getattr(exc, "code", None)
            msg = str(exc)
            lower_msg = msg.lower()

            if (
                code in (401, 403)
                or "api key" in lower_msg
                or "api_key" in lower_msg
                or "unauthorized" in lower_msg
                or "permission_denied" in lower_msg
            ):
                raise AIProviderError(
                    error_code="AI_AUTH_ERROR",
                    message=f"Gemini authentication failed: {msg}",
                    http_status=401,
                    retryable=False,
                    provider="gemini",
                ) from exc

            if code == 429 or "quota" in lower_msg or "rate" in lower_msg or "resource_exhausted" in lower_msg:
                raise AIProviderError(
                    error_code="AI_RATE_LIMITED",
                    message=f"Gemini rate limit or quota exceeded: {msg}",
                    http_status=429,
                    retryable=True,
                    provider="gemini",
                ) from exc

            raise AIProviderError(
                error_code="AI_UPSTREAM_ERROR",
                message=f"Gemini upstream API error: {msg}",
                http_status=502,
                retryable=True,
                provider="gemini",
            ) from exc
        except (httpx.HTTPError, OSError, TimeoutError, ConnectionError) as exc:
            raise AIProviderError(
                error_code="AI_NETWORK_ERROR",
                message=f"Network error contacting Gemini API: {exc}",
                http_status=503,
                retryable=True,
                provider="gemini",
            ) from exc
        except Exception as exc:
            raise AIProviderError(
                error_code="AI_UPSTREAM_ERROR",
                message=f"Unexpected Gemini client error: {exc}",
                http_status=502,
                retryable=True,
                provider="gemini",
            ) from exc

        text = (getattr(response, "text", None) or "").strip()
        if not text:
            raise AIProviderError(
                error_code="AI_UPSTREAM_ERROR",
                message="Gemini returned an empty response.",
                http_status=502,
                retryable=True,
                provider="gemini",
            )

        latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
        return AIProviderResponse(
            text=text,
            provider="gemini",
            model=target_model,
            latency_ms=latency_ms,
        )

    def test_connection(self, model: str | None = None) -> dict[str, Any]:
        """Send a minimal live connectivity check to Gemini and return latency."""
        res = self.generate_text(
            system_prompt="Connectivity check. Reply briefly.",
            user_prompt="Reply with OK",
            model=model,
            temperature=0.0,
        )
        return {
            "connected": True,
            "provider": res.provider,
            "model": res.model,
            "latency_ms": res.latency_ms,
        }
