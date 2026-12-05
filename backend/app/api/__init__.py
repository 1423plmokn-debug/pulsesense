"""API routers for PulseSense AI."""

from app.api.routes_ai import router as ai_router
from app.api.routes_analytics import router as analytics_router
from app.api.routes_device import router as device_router
from app.api.routes_health import router as health_router
from app.api.routes_reports import router as reports_router
from app.api.routes_sessions import router as sessions_router
from app.api.routes_settings import router as settings_router
from app.api.ws_live import router as ws_live_router

__all__ = [
    "ai_router",
    "analytics_router",
    "device_router",
    "health_router",
    "reports_router",
    "sessions_router",
    "settings_router",
    "ws_live_router",
]
