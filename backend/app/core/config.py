"""Application settings loaded from environment variables and `.env`."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve backend root directory cleanly on Windows and POSIX
BACKEND_DIR: Path = Path(__file__).resolve().parents[2]
DEFAULT_DATA_DIR: Path = BACKEND_DIR / "data"
DEFAULT_EXPORTS_DIR: Path = BACKEND_DIR / "exports"
DEFAULT_DB_PATH: Path = DEFAULT_DATA_DIR / "pulsesense.db"


class Settings(BaseSettings):
    """Centralized configuration for PulseSense AI backend."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    APP_NAME: str = "PulseSense AI"
    APP_VERSION: str = "1.0.0"
    APP_ENV: str = "development"
    HOST: str = "127.0.0.1"
    PORT: int = 8000

    DATABASE_URL: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    EXPORTS_DIR: Path = DEFAULT_EXPORTS_DIR

    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash"

    DEFAULT_DEVICE_MODE: str = "serial"
    SERIAL_BAUD_RATE: int = 115200

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def resolve_relative_sqlite_url(cls, value: Any) -> str:
        """Resolve relative SQLite URLs (e.g. sqlite:///./data/pulsesense.db) relative to backend/."""
        if not isinstance(value, str):
            return str(value)
        prefix = "sqlite:///./"
        if value.startswith(prefix):
            rel_part = value[len(prefix) :]
            resolved = (BACKEND_DIR / rel_part).resolve()
            return f"sqlite:///{resolved.as_posix()}"
        return value

    @field_validator("EXPORTS_DIR", mode="before")
    @classmethod
    def resolve_exports_dir(cls, value: Any) -> Path:
        """Ensure EXPORTS_DIR is a resolved Path relative to backend/ when relative."""
        path = Path(value)
        if not path.is_absolute():
            path = (BACKEND_DIR / path).resolve()
        return path

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: Any) -> list[str]:
        """Support either a list of origins or a comma-separated string."""
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                import json

                parsed = json.loads(stripped)
                return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip() for item in stripped.split(",") if item.strip()]
        return list(value)

    @property
    def data_dir(self) -> Path:
        """Return the directory containing the SQLite database file, or default data dir."""
        if self.DATABASE_URL.startswith("sqlite:///"):
            raw_path = self.DATABASE_URL[len("sqlite:///") :]
            if raw_path and raw_path != ":memory:":
                return Path(raw_path).resolve().parent
        return DEFAULT_DATA_DIR


settings = Settings()
