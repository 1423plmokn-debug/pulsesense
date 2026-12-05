import React, { useState } from "react";
import { MetricValue } from "./components/common/MetricValue";
import { DashboardPage } from "./components/dashboard/DashboardPage";
import { TopNav } from "./components/TopNav";
import { useLiveStream } from "./hooks/useLiveStream";
import { I18nProvider, useI18n } from "./i18n/I18nContext";
import { AIAssistantPage } from "./pages/AIAssistantPage";
import { AICenterPage } from "./pages/AICenterPage";
import { DeviceSettingsPage } from "./pages/DeviceSettingsPage";
import { HistoryAnalyticsPage } from "./pages/HistoryAnalyticsPage";
import { LiveMonitorPage } from "./pages/LiveMonitorPage";
import { ReportsPage } from "./pages/ReportsPage";
import { api } from "./services/api";
import type { NavigateOptions, NavTabId } from "./types/pulsesense";

const PulseSenseShell: React.FC = () => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<NavTabId>("dashboard");
  const [preselectedSessionId, setPreselectedSessionId] = useState<string | null>(
    null,
  );
  const [settingsSubTab, setSettingsSubTab] = useState<"device" | "settings">(
    "device",
  );
  const [disconnectingDevice, setDisconnectingDevice] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const liveStream = useLiveStream();

  const handleNavigate = (tab: NavTabId, options?: NavigateOptions) => {
    if (options?.sessionId !== undefined) {
      setPreselectedSessionId(options.sessionId);
    }
    if (tab === "settings") {
      setSettingsSubTab(options?.subTab ?? "device");
    }
    setActiveTab(tab);
  };

  const handleDisconnectDevice = async () => {
    setDisconnectingDevice(true);
    setDeviceError(null);
    try {
      await api.disconnectDevice();
    } catch (err) {
      setDeviceError(
        err instanceof Error ? err.message : "Failed to disconnect device",
      );
    } finally {
      setDisconnectingDevice(false);
    }
  };

  return (
    <div className="pulsesense-ambient-bg min-h-screen px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-[1440px] rounded-[32px] border border-white/90 bg-[#F7F9FC]/85 p-4 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:p-6">
        <TopNav
          activeTab={activeTab}
          onSelectTab={(tab) => handleNavigate(tab)}
          device={liveStream.device}
          disconnectingDevice={disconnectingDevice}
          onDisconnectDevice={() => void handleDisconnectDevice()}
          onOpenDeviceCenter={() => handleNavigate("settings", { subTab: "device" })}
        />

        {deviceError && (
          <div className="mb-3 rounded-2xl border border-coral-200 bg-coral-50 px-4 py-2 text-xs font-medium text-coral-600">
            {deviceError}
          </div>
        )}

        <main>
          {activeTab === "dashboard" && (
            <DashboardPage
              liveStream={liveStream}
              onNavigate={handleNavigate}
            />
          )}
          {activeTab === "live" && (
            <LiveMonitorPage
              liveStream={liveStream}
              onNavigate={handleNavigate}
            />
          )}
          {activeTab === "history" && (
            <HistoryAnalyticsPage onNavigate={handleNavigate} />
          )}
          {activeTab === "ai-center" && (
            <AICenterPage
              initialSessionId={preselectedSessionId}
              onNavigate={handleNavigate}
            />
          )}
          {activeTab === "ai-assistant" && (
            <AIAssistantPage
              initialSessionId={preselectedSessionId}
              onNavigate={handleNavigate}
            />
          )}
          {activeTab === "reports" && (
            <ReportsPage
              initialSessionId={preselectedSessionId}
              onNavigate={handleNavigate}
            />
          )}
          {activeTab === "settings" && (
            <DeviceSettingsPage
              liveStream={liveStream}
              initialSubTab={settingsSubTab}
              onNavigate={handleNavigate}
            />
          )}
        </main>

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 px-1 pt-2 text-[11px] font-medium text-slate-400">
          <span>{t.footerDisclaimer}</span>
          <span>
            {liveStream.wsConnected ? (
              <MetricValue>
                WS Live · {Math.round(liveStream.device.packets_per_sec)} Hz
              </MetricValue>
            ) : (
              "WS Reconnecting..."
            )}
          </span>
        </footer>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <I18nProvider>
      <PulseSenseShell />
    </I18nProvider>
  );
};

export default App;
