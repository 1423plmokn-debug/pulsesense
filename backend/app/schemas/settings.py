"""Pydantic v2 schemas for application settings API."""

from __future__ import annotations

from pydantic import BaseModel


class SettingsResponse(BaseModel):
    """Current persisted app settings plus Gemini configuration flag (never raw key)."""

    settings: dict[str, str]
    gemini_api_key_configured: bool


class SettingsUpdateRequest(BaseModel):
    """Payload to update one or more allowed settings keys."""

    settings: dict[str, str | int | float | bool]
