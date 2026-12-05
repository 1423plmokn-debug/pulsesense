"""Health check endpoint verifying application and SQLite database status."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.database import get_db
from app.schemas.common import EDUCATIONAL_DISCLAIMER, DatabaseHealth, HealthResponse

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
def get_health(db: Session = Depends(get_db)) -> HealthResponse:
    """Return service health, SQLite PRAGMA configuration, and table count."""
    connected = False
    journal_mode = "unknown"
    foreign_keys = False
    tables_count = 0

    try:
        jm_result = db.execute(text("PRAGMA journal_mode;")).scalar()
        fk_result = db.execute(text("PRAGMA foreign_keys;")).scalar()
        tables_result = db.execute(
            text(
                "SELECT COUNT(*) FROM sqlite_master "
                "WHERE type = 'table' AND name NOT LIKE 'sqlite_%';"
            )
        ).scalar()

        connected = True
        journal_mode = str(jm_result).lower() if jm_result is not None else "unknown"
        foreign_keys = bool(int(fk_result) == 1) if fk_result is not None else False
        tables_count = int(tables_result or 0)
    except SQLAlchemyError:
        connected = False

    return HealthResponse(
        status="ok" if connected else "degraded",
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        database=DatabaseHealth(
            connected=connected,
            journal_mode=journal_mode,
            foreign_keys=foreign_keys,
            tables_count=tables_count,
        ),
        timestamp_utc=datetime.now(timezone.utc).isoformat(),
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )
