"""Application settings service with strict validation and .env-only API key policy."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import AppSetting
from app.schemas.settings import SettingsResponse

ALLOWED_SETTINGS_KEYS = frozenset(
    {
        "device_mode",
        "serial_port",
        "serial_baud_rate",
        "store_raw_ppg",
        "raw_ppg_retention_days",
        "ui_language",
        "ai_provider",
        "ai_model",
    }
)

API_KEY_ALIASES = frozenset({"GEMINI_API_KEY", "gemini_api_key"})


class SettingsValidationError(ValueError):
    """Raised when an invalid or restricted settings key/value is supplied."""


def _validate_and_normalize(key: str, raw_value: Any) -> str:
    """Validate allowed key and normalize value into canonical string storage form."""
    if key in API_KEY_ALIASES:
        raise SettingsValidationError(
            "GEMINI_API_KEY cannot be modified via the web API; configure it locally in backend/.env."
        )

    if key not in ALLOWED_SETTINGS_KEYS:
        raise SettingsValidationError(f"Unsupported setting key '{key}'.")

    if key == "device_mode":
        val = str(raw_value).strip().lower()
        if val not in ("simulator", "serial"):
            raise SettingsValidationError("device_mode must be 'simulator' or 'serial'.")
        return val

    if key == "serial_port":
        return str(raw_value).strip()

    if key == "serial_baud_rate":
        try:
            baud = int(raw_value)
        except (TypeError, ValueError) as exc:
            raise SettingsValidationError("serial_baud_rate must be an integer.") from exc
        if not (1200 <= baud <= 2_000_000):
            raise SettingsValidationError("serial_baud_rate must be between 1200 and 2000000.")
        return str(baud)

    if key == "store_raw_ppg":
        if isinstance(raw_value, bool):
            return "true" if raw_value else "false"
        val = str(raw_value).strip().lower()
        if val not in ("true", "false"):
            raise SettingsValidationError("store_raw_ppg must be 'true' or 'false'.")
        return val

    if key == "raw_ppg_retention_days":
        try:
            days = int(raw_value)
        except (TypeError, ValueError) as exc:
            raise SettingsValidationError("raw_ppg_retention_days must be an integer.") from exc
        if not (1 <= days <= 3650):
            raise SettingsValidationError("raw_ppg_retention_days must be between 1 and 3650.")
        return str(days)

    if key == "ui_language":
        val = str(raw_value).strip().lower()
        if not val or len(val) > 8:
            raise SettingsValidationError(
                "ui_language must be a non-empty language code (<= 8 chars)."
            )
        return val

    if key == "ai_provider":
        val = str(raw_value).strip().lower()
        if val not in ("gemini",):
            raise SettingsValidationError("ai_provider must be 'gemini'.")
        return val

    if key == "ai_model":
        val = str(raw_value).strip()
        if not val or len(val) > 64:
            raise SettingsValidationError("ai_model must be a non-empty model name.")
        return val

    raise SettingsValidationError(f"Unsupported setting key '{key}'.")


class SettingsService:
    """Manages persisted app_settings without exposing or writing API keys via HTTP."""

    def get_settings(self, db: Session) -> SettingsResponse:
        """Return all persisted key-value settings and Gemini key availability flag."""
        rows = db.scalars(select(AppSetting).order_by(AppSetting.key.asc())).all()
        settings_map = {
            row.key: row.value
            for row in rows
            if row.key not in API_KEY_ALIASES
        }
        return SettingsResponse(
            settings=settings_map,
            gemini_api_key_configured=bool(settings.GEMINI_API_KEY.strip()),
        )

    def update_settings(
        self,
        db: Session,
        updates: dict[str, Any],
    ) -> SettingsResponse:
        """Validate and persist allowed non-secret settings keys."""
        if not updates:
            return self.get_settings(db)

        db_updates: dict[str, str] = {
            key: _validate_and_normalize(key, value)
            for key, value in updates.items()
        }

        existing = {
            row.key: row
            for row in db.scalars(
                select(AppSetting).where(AppSetting.key.in_(list(db_updates.keys())))
            ).all()
        }
        for key, value in db_updates.items():
            if key in existing:
                existing[key].value = value
            else:
                db.add(AppSetting(key=key, value=value))
        db.commit()

        return self.get_settings(db)
