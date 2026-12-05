"""Application runtime container wiring hardware, services, AI, reports, and WS."""

from __future__ import annotations

from fastapi import Request
from sqlalchemy.orm import Session, sessionmaker

from app.api.ws_live import LiveBroadcaster
from app.core.config import settings
from app.dsp.config import DSPConfig
from app.hardware.device_manager import DeviceManager
from app.services.ai_provider import BaseAIProvider, GeminiAIProvider
from app.services.ai_service import AIService
from app.services.analytics_service import AnalyticsService
from app.services.report_service import ReportService
from app.services.session_service import SessionService
from app.services.settings_service import SettingsService


class AppRuntime:
    """Encapsulates stateful runtime services attached to `app.state.runtime`."""

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        dsp_config: DSPConfig | None = None,
        ai_provider: BaseAIProvider | None = None,
    ) -> None:
        self.session_factory = session_factory
        self.dsp_config = dsp_config or DSPConfig()

        self.device_manager = DeviceManager(
            session_factory=self.session_factory,
            dsp_config=self.dsp_config,
            default_baud_rate=settings.SERIAL_BAUD_RATE,
        )
        self.session_service = SessionService(
            session_factory=self.session_factory,
            device_manager=self.device_manager,
            sample_rate_hz=int(round(self.dsp_config.sample_rate_hz)),
        )
        self.analytics_service = AnalyticsService()
        self.settings_service = SettingsService()
        self.ai_service = AIService(provider=ai_provider or GeminiAIProvider())
        self.report_service = ReportService()
        self.live_broadcaster = LiveBroadcaster()

    async def start(self) -> None:
        """Connect sample listeners and start live WebSocket broadcaster."""
        self.device_manager.add_listener(self.session_service.on_sample)
        self.device_manager.add_listener(self.live_broadcaster.enqueue_sample)
        await self.live_broadcaster.start(self)

    async def shutdown(self) -> None:
        """Stop WebSocket broadcaster and cleanly shut down DeviceManager threads."""
        await self.live_broadcaster.stop()
        self.device_manager.remove_listener(self.live_broadcaster.enqueue_sample)
        self.device_manager.remove_listener(self.session_service.on_sample)
        self.device_manager.shutdown()


def get_runtime(request: Request) -> AppRuntime:
    """FastAPI dependency returning the active AppRuntime instance."""
    return request.app.state.runtime
