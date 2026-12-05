"""FastAPI application entrypoint for PulseSense AI."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes_ai import router as ai_router
from app.api.routes_analytics import router as analytics_router
from app.api.routes_device import router as device_router
from app.api.routes_health import router as health_router
from app.api.routes_reports import router as reports_router
from app.api.routes_sessions import router as sessions_router
from app.api.routes_settings import router as settings_router
from app.api.ws_live import router as ws_live_router
from app.core.config import settings
from app.core.logging_config import setup_logging
from app.core.runtime import AppRuntime
from app.db import database as db_module
from app.db.database import init_db
from app.services.ai_provider import AIProviderError

logger = setup_logging(settings.APP_ENV)


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Initialize SQLite schema, start runtime services, and shut down cleanly."""
    logger.info(
        "Starting %s v%s (env=%s)",
        settings.APP_NAME,
        settings.APP_VERSION,
        settings.APP_ENV,
    )
    init_db()
    logger.info("SQLite database initialized at %s", settings.DATABASE_URL)

    session_factory = getattr(application.state, "session_factory_override", None)
    ai_provider_override = getattr(application.state, "ai_provider_override", None)

    runtime = AppRuntime(
        session_factory=session_factory or db_module.SessionLocal,
        ai_provider=ai_provider_override,
    )
    application.state.runtime = runtime
    await runtime.start()

    try:
        yield
    finally:
        logger.info("Shutting down %s", settings.APP_NAME)
        await runtime.shutdown()


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "Educational and experimental biomedical monitoring platform. "
            "Not a certified medical device."
        ),
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(AIProviderError)
    async def ai_provider_error_handler(
        _request: Request,
        exc: AIProviderError,
    ) -> JSONResponse:
        """Return structured JSON error details when upstream AI fails."""
        return JSONResponse(
            status_code=exc.http_status,
            content={
                "error_code": exc.error_code,
                "detail": exc.message,
                "provider": exc.provider,
                "retryable": exc.retryable,
            },
        )

    application.include_router(health_router)
    application.include_router(device_router)
    application.include_router(sessions_router)
    application.include_router(analytics_router)
    application.include_router(settings_router)
    application.include_router(ai_router)
    application.include_router(reports_router)
    application.include_router(ws_live_router)
    return application


app = create_app()
