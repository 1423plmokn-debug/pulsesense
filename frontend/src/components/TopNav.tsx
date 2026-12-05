import React from "react";
import { Activity, Cpu, FlaskConical, Languages, Power } from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import type { LiveDevicePayload, NavTabId } from "../types/pulsesense";
import { MetricValue } from "./common/MetricValue";

interface TopNavProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  device: LiveDevicePayload;
  disconnectingDevice: boolean;
  onDisconnectDevice: () => void;
  onOpenDeviceCenter: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  device,
  disconnectingDevice,
  onDisconnectDevice,
  onOpenDeviceCenter,
}) => {
  const { t, toggleLanguage } = useI18n();

  const navItems: { id: NavTabId; label: string }[] = [
    { id: "dashboard", label: t.nav.dashboard },
    { id: "live", label: t.nav.live },
    { id: "history", label: t.nav.history },
    { id: "ai-center", label: t.nav.aiCenter },
    { id: "ai-assistant", label: t.nav.aiAssistant },
    { id: "reports", label: t.nav.reports },
    { id: "settings", label: t.nav.settings },
  ];

  const deviceTooltip = device.connected
    ? t.header.clickToDisconnect
    : t.header.clickToOpenDeviceCenter;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 px-1 pb-4 pt-1">
      {/* Brand mark */}
      <button
        type="button"
        onClick={() => onSelectTab("dashboard")}
        className="flex items-center gap-2.5 rounded-full focus:outline-none"
      >
        <span className="coral-gradient flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-coral">
          <Activity className="h-5 w-5" strokeWidth={2.3} />
        </span>
        <span className="text-lg font-extrabold tracking-tight text-slate-900">
          {t.appName}
        </span>
      </button>

      {/* Center Floating Pill Nav */}
      <nav
        aria-label="Primary Navigation"
        className="order-3 flex w-full items-center gap-1 overflow-x-auto rounded-full border border-white/80 bg-white/85 p-1.5 shadow-bento backdrop-blur-md xl:order-2 xl:w-auto"
      >
        {navItems.map((item) => {
          const isActive = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 sm:text-[13px] ${
                isActive
                  ? "coral-gradient text-white shadow-coral"
                  : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* End Actions: Hardware Status Pill, Language Toggle, Educational Badge */}
      <div className="order-2 flex items-center gap-2 xl:order-3">
        <button
          type="button"
          onClick={device.connected ? onDisconnectDevice : onOpenDeviceCenter}
          disabled={disconnectingDevice}
          title={deviceTooltip}
          aria-label={deviceTooltip}
          className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-all disabled:opacity-60 ${
            device.connected
              ? "border-emerald-200/90 bg-emerald-50/95 text-emerald-700 hover:border-coral-200 hover:bg-coral-50/80 hover:text-coral-600"
              : "border-slate-200 bg-slate-100/90 text-slate-600 hover:border-coral-200 hover:bg-white hover:text-coral-600"
          }`}
        >
          {device.connected ? (
            <>
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <Cpu className="h-3.5 w-3.5" />
              {disconnectingDevice ? (
                <span>{t.header.disconnecting}</span>
              ) : (
                <span>
                  {t.header.arduinoConnectedPrefix}{" "}
                  <MetricValue>
                    {device.port ?? "USB"} • {Math.round(device.packets_per_sec)} Hz
                  </MetricValue>
                </span>
              )}
            </>
          ) : (
            <>
              <Power className="h-3.5 w-3.5 text-slate-500" />
              <span>{t.header.arduinoDisconnected}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={toggleLanguage}
          aria-label="Toggle Language"
          className="flex items-center gap-1.5 rounded-full border border-white/90 bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-white"
        >
          <Languages className="h-3.5 w-3.5 text-coral-500" />
          <span>{t.header.toggleLang}</span>
        </button>

        <span className="hidden items-center gap-1 rounded-full border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-500 sm:inline-flex">
          <FlaskConical className="h-3 w-3 text-coral-500" />
          {t.header.educationalBadge}
        </span>
      </div>
    </header>
  );
};
