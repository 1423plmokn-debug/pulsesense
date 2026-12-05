"""Idempotent seeding and migration of default application settings."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import AppSetting

DEFAULT_SETTINGS: dict[str, str] = {
    "device_mode": "serial",
    "serial_port": "",
    "serial_baud_rate": "115200",
    "store_raw_ppg": "true",
    "raw_ppg_retention_days": "30",
    "ui_language": "en",
    "ai_provider": "gemini",
    "ai_model": "gemini-3.5-flash",
}

_DEPRECATED_GEMINI_MODELS = frozenset({"gemini-2.5-flash"})


def seed_default_settings(db: Session) -> int:
    """Insert missing defaults and migrate deprecated ai_model values idempotently."""
    existing_rows = {
        row.key: row for row in db.scalars(select(AppSetting)).all()
    }
    changed = 0

    # Migrate legacy gemini-2.5-flash default to gemini-3.5-flash
    ai_model_row = existing_rows.get("ai_model")
    if ai_model_row is not None and ai_model_row.value in _DEPRECATED_GEMINI_MODELS:
        ai_model_row.value = DEFAULT_SETTINGS["ai_model"]
        changed += 1

    missing = [
        AppSetting(key=key, value=value)
        for key, value in DEFAULT_SETTINGS.items()
        if key not in existing_rows
    ]
    if missing:
        db.add_all(missing)
        changed += len(missing)

    if changed > 0:
        db.commit()

    return len(missing)
