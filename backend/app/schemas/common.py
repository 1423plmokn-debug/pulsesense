"""Core Pydantic v2 schemas shared across endpoints."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

EDUCATIONAL_DISCLAIMER = (
    "Educational and experimental monitoring platform. Not a certified medical device."
)


class DatabaseHealth(BaseModel):
    """Database connectivity and SQLite PRAGMA verification payload."""

    model_config = ConfigDict(from_attributes=True)

    connected: bool
    journal_mode: str
    foreign_keys: bool
    tables_count: int = Field(ge=0)


class HealthResponse(BaseModel):
    """Typed health check response for GET /api/health."""

    model_config = ConfigDict(from_attributes=True)

    status: str
    app_name: str
    version: str
    database: DatabaseHealth
    timestamp_utc: str
    disclaimer: str = EDUCATIONAL_DISCLAIMER
