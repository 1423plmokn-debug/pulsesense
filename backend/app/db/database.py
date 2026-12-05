"""SQLAlchemy 2.0 synchronous SQLite engine, session factory, and initialization."""

from __future__ import annotations

import logging
from collections.abc import Generator
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

logger = logging.getLogger("pulsesense.db")

SQLITE_PRAGMAS: tuple[str, ...] = (
    "PRAGMA journal_mode=WAL;",
    "PRAGMA foreign_keys=ON;",
    "PRAGMA synchronous=NORMAL;",
    "PRAGMA busy_timeout=5000;",
)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


def _apply_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
    """Execute required SQLite PRAGMA statements on every new DB-API connection."""
    cursor = dbapi_connection.cursor()
    try:
        for pragma in SQLITE_PRAGMAS:
            cursor.execute(pragma)
    finally:
        cursor.close()


def create_sqlite_engine(database_url: str) -> Engine:
    """Create a SQLAlchemy engine configured for concurrent local SQLite access."""
    connect_args: dict[str, Any] = {}
    if database_url.startswith("sqlite"):
        connect_args = {"check_same_thread": False, "timeout": 15}

    db_engine = create_engine(
        database_url,
        connect_args=connect_args,
        future=True,
        pool_pre_ping=True,
    )

    if database_url.startswith("sqlite"):
        event.listen(db_engine, "connect", _apply_sqlite_pragmas)

    return db_engine


engine: Engine = create_sqlite_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    class_=Session,
)


def get_db() -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy session for FastAPI route dependencies."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_sqlite_parent_dir(db_engine: Engine) -> None:
    """Ensure parent directory exists when engine points to a file-backed SQLite DB."""
    db_path = db_engine.url.database
    if db_path and db_path != ":memory:":
        Path(db_path).resolve().parent.mkdir(parents=True, exist_ok=True)


def init_db(
    db_engine: Engine | None = None,
    session_factory: sessionmaker[Session] | None = None,
) -> None:
    """Ensure local storage directories exist, create tables, and seed default settings."""
    # Import models to guarantee all metadata tables are registered on Base
    import app.db.models  # noqa: F401
    from app.db.seed import seed_default_settings

    target_engine = db_engine or engine
    target_session_factory = session_factory or (
        sessionmaker(
            bind=target_engine,
            autocommit=False,
            autoflush=False,
            expire_on_commit=False,
            class_=Session,
        )
        if db_engine is not None
        else SessionLocal
    )

    settings.data_dir.mkdir(parents=True, exist_ok=True)
    settings.EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
    _ensure_sqlite_parent_dir(target_engine)

    Base.metadata.create_all(bind=target_engine)

    with target_session_factory() as db:
        inserted = seed_default_settings(db)
        if inserted:
            logger.info("Seeded %d default app_settings entries.", inserted)
