import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Loader2,
  Plug,
  Power,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Usb,
} from "lucide-react";
import { AIErrorAlert } from "../components/common/AIErrorAlert";
import { MetricValue } from "../components/common/MetricValue";
import type { LiveStreamState } from "../hooks/useLiveStream";
import { useI18n } from "../i18n/I18nContext";
import { api, extractAIError } from "../services/api";
import type {
  AIErrorPayload,
  AITestConnectionResponse,
  DeviceLogItem,
  DeviceStatusResponse,
  NavigateHandler,
  SerialPortInfo,
} from "../types/pulsesense";

interface DeviceSettingsPageProps {
  liveStream: LiveStreamState;
  initialSubTab?: "device" | "settings";
  onNavigate: NavigateHandler;
}

const BAUD_OPTIONS = [9600, 57600, 115200, 230400];
const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash",
  "gemini-2.5-pro",
];

export const DeviceSettingsPage: React.FC<DeviceSettingsPageProps> = ({
  liveStream,
  initialSubTab = "device",
  onNavigate,
}) => {
  const { t, language, setLanguage } = useI18n();
  const [subTab, setSubTab] = useState<"device" | "settings">(initialSubTab);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Device Center state (Hardware-Only USB Serial)
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [scanningPorts, setScanningPorts] = useState(false);
  const [selectedPort, setSelectedPort] = useState<string>(
    liveStream.device.port ?? "",
  );
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [connecting, setConnecting] = useState(false);
  const [deviceErr, setDeviceErr] = useState<string | null>(null);

  const [logs, setLogs] = useState<DeviceLogItem[]>([]);
  const [logLevelFilter, setLogLevelFilter] = useState<string>("ALL");
  const [polledDeviceStatus, setPolledDeviceStatus] =
    useState<DeviceStatusResponse | null>(null);

  // Settings state (.env-only Gemini API key)
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [aiModel, setAiModel] = useState("gemini-3.5-flash");
  const [savingApi, setSavingApi] = useState(false);
  const [apiToast, setApiToast] = useState<string | null>(null);

  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiTestResult, setGeminiTestResult] =
    useState<AITestConnectionResponse | null>(null);
  const [geminiTestError, setGeminiTestError] = useState<AIErrorPayload | null>(
    null,
  );

  const [storeRawPpg, setStoreRawPpg] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);
  const [defaultBaud, setDefaultBaud] = useState(115200);
  const [uiLangPref, setUiLangPref] = useState<"en" | "ar">(language);
  const [savingSystem, setSavingSystem] = useState(false);
  const [systemToast, setSystemToast] = useState<string | null>(null);
  const [settingsErr, setSettingsErr] = useState<string | null>(null);

  const scanPorts = useCallback(async () => {
    setScanningPorts(true);
    try {
      const found = await api.listSerialPorts();
      setPorts(found);
      if (found.length > 0) {
        const ch340 = found.find((p) => p.is_ch340_likely);
        setSelectedPort((prev) =>
          prev && found.some((p) => p.port === prev)
            ? prev
            : (ch340?.port ?? found[0].port),
        );
      }
    } catch {
      setPorts([]);
    } finally {
      setScanningPorts(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    try {
      const res = await api.getDeviceLogs(50, logLevelFilter);
      setLogs(res.logs);
    } catch {
      // ignore transient error
    }
  }, [logLevelFilter]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await api.getSettings();
      setApiKeyConfigured(res.gemini_api_key_configured);
      setAiModel(res.settings.ai_model || "gemini-3.5-flash");
      setStoreRawPpg((res.settings.store_raw_ppg ?? "true") === "true");
      setRetentionDays(Number(res.settings.raw_ppg_retention_days || "30"));
      const savedBaud = Number(res.settings.serial_baud_rate || "115200");
      setDefaultBaud(savedBaud);
      setBaudRate(savedBaud);
      if (res.settings.ui_language === "ar" || res.settings.ui_language === "en") {
        setUiLangPref(res.settings.ui_language);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void scanPorts();
    void loadSettings();
  }, [scanPorts, loadSettings]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    if (subTab !== "device") return;
    let active = true;
    const fetchStatus = () => {
      void api
        .getDeviceStatus()
        .then((res) => {
          if (active) setPolledDeviceStatus(res);
        })
        .catch(() => {});
    };
    fetchStatus();
    const timer = window.setInterval(fetchStatus, 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [subTab]);

  const handleConnectSerial = async () => {
    setConnecting(true);
    setDeviceErr(null);
    try {
      await api.connectDevice({
        mode: "serial",
        port: selectedPort,
        baud_rate: baudRate,
      });
      await loadLogs();
    } catch (err) {
      setDeviceErr(
        err instanceof Error ? err.message : "Failed to connect Arduino serial port",
      );
      await loadLogs();
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setConnecting(true);
    setDeviceErr(null);
    try {
      await api.disconnectDevice();
      await loadLogs();
    } catch (err) {
      setDeviceErr(err instanceof Error ? err.message : "Failed to disconnect");
    } finally {
      setConnecting(false);
    }
  };

  const handleSaveModelPreference = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingApi(true);
    setApiToast(null);
    setSettingsErr(null);
    setGeminiTestError(null);
    try {
      const res = await api.updateSettings({ ai_model: aiModel });
      setApiKeyConfigured(res.gemini_api_key_configured);
      setApiToast(t.deviceSettings.apiSavedToast);
    } catch (err) {
      setSettingsErr(
        err instanceof Error ? err.message : "Failed to save model preference",
      );
    } finally {
      setSavingApi(false);
    }
  };

  const handleTestGemini = async () => {
    setTestingGemini(true);
    setGeminiTestResult(null);
    setGeminiTestError(null);
    try {
      const res = await api.testAIConnection();
      setGeminiTestResult(res);
    } catch (err) {
      setGeminiTestError(extractAIError(err));
    } finally {
      setTestingGemini(false);
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSystem(true);
    setSystemToast(null);
    setSettingsErr(null);
    try {
      await api.updateSettings({
        store_raw_ppg: storeRawPpg,
        raw_ppg_retention_days: retentionDays,
        serial_baud_rate: defaultBaud,
        ui_language: uiLangPref,
      });
      setLanguage(uiLangPref);
      setSystemToast(t.deviceSettings.systemSavedToast);
    } catch (err) {
      setSettingsErr(
        err instanceof Error ? err.message : "Failed to save system settings",
      );
    } finally {
      setSavingSystem(false);
    }
  };

  const selectedPortInfo = ports.find((p) => p.port === selectedPort);
  const { device } = liveStream;

  return (
    <div className="flex flex-col gap-4">
      {/* Top Segmented Pill Switcher */}
      <div className="flex items-center justify-between">
        <div className="inline-flex rounded-full border border-white/80 bg-white/90 p-1 shadow-bento">
          <button
            type="button"
            onClick={() => setSubTab("device")}
            className={`rounded-full px-5 py-2 text-xs font-bold transition ${
              subTab === "device"
                ? "coral-gradient text-white shadow-coral"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.deviceSettings.tabDevice}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("settings")}
            className={`rounded-full px-5 py-2 text-xs font-bold transition ${
              subTab === "settings"
                ? "coral-gradient text-white shadow-coral"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.deviceSettings.tabSettings}
          </button>
        </div>
      </div>

      {subTab === "device" ? (
        <>
          {/* Arduino Nano (USB Serial) Connection Control Card */}
          <section className="bento-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1ED] text-coral-500">
                  <Usb className="h-5 w-5" />
                </span>
                <div>
                  <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                    {t.deviceSettings.connectionCardTitle}
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t.deviceSettings.connectionCardSub}
                  </p>
                </div>
              </div>

              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                {t.deviceSettings.modeSerialLabel}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-6">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-500">
                    {t.deviceSettings.comPortLabel}
                  </label>
                  {selectedPortInfo?.is_ch340_likely && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                      {t.deviceSettings.ch340Badge}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    dir="ltr"
                    value={selectedPort}
                    onChange={(e) => setSelectedPort(e.target.value)}
                    className="flex-1 rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:border-coral-400 focus:bg-white focus:outline-none"
                  >
                    {ports.length === 0 ? (
                      <option value="">--</option>
                    ) : (
                      ports.map((p) => (
                        <option key={p.port} value={p.port}>
                          {p.port} — {p.description}
                          {p.is_ch340_likely ? " [CH340]" : ""}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => void scanPorts()}
                    disabled={scanningPorts}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${scanningPorts ? "animate-spin text-coral-500" : ""}`}
                    />
                    <span>
                      {scanningPorts
                        ? t.deviceSettings.scanningPorts
                        : t.deviceSettings.scanPortsBtn}
                    </span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-3">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.deviceSettings.baudRateLabel}
                </label>
                <select
                  dir="ltr"
                  value={baudRate}
                  onChange={(e) => setBaudRate(Number(e.target.value))}
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none"
                >
                  {BAUD_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 lg:col-span-3">
                {device.connected ? (
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => void handleDisconnect()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{t.deviceSettings.disconnectBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={connecting || !selectedPort}
                    onClick={() => void handleConnectSerial()}
                    className="coral-gradient inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95 disabled:opacity-50"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    <span>
                      {connecting
                        ? t.deviceSettings.connectingBtn
                        : t.deviceSettings.connectBtn}
                    </span>
                  </button>
                )}
              </div>

              {ports.length === 0 && (
                <p className="text-xs font-medium text-amber-700 lg:col-span-12">
                  {t.deviceSettings.noPortsHint}
                </p>
              )}
            </div>

            {deviceErr && (
              <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
                {deviceErr}
              </div>
            )}
          </section>

          {/* Live Telemetry Strip */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="bento-card p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">
                {t.deviceSettings.statusLabel}
              </p>
              <p className="mt-1 truncate text-sm font-extrabold text-slate-900">
                {device.connected ? "Connected" : "Disconnected"}
              </p>
            </div>
            <div className="bento-card p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">
                {t.deviceSettings.sensorStatusLabel}
              </p>
              <p className="mt-1 truncate text-sm font-extrabold text-slate-900">
                {device.sensor_status}
              </p>
            </div>
            <div className="bento-card p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">
                {t.deviceSettings.packetRateLabel}
              </p>
              <p className="mt-1 truncate text-sm font-extrabold text-slate-900">
                <MetricValue>{Math.round(device.packets_per_sec)} Hz</MetricValue>
              </p>
            </div>
            <div className="bento-card p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">
                {t.deviceSettings.parseErrorsLabel}
              </p>
              <p className="mt-1 truncate text-sm font-extrabold text-slate-900">
                <MetricValue>
                  {polledDeviceStatus?.parse_error_count ?? 0}
                </MetricValue>
              </p>
            </div>
            <div className="bento-card p-3.5">
              <p className="text-[11px] font-semibold text-slate-400">
                {t.deviceSettings.activeSourceLabel}
              </p>
              <p className="mt-1 truncate text-sm font-extrabold text-slate-900">
                <MetricValue>{device.port || "--"}</MetricValue>
              </p>
            </div>
          </section>

          {/* Device Logs Console */}
          <section className="bento-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-extrabold text-slate-900">
                {t.deviceSettings.logsTitle}
              </h2>

              <div className="flex flex-wrap items-center gap-1.5">
                {(["ALL", "INFO", "WARNING", "ERROR"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLogLevelFilter(lvl)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      logLevelFilter === lvl
                        ? "coral-gradient text-white shadow-coral"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {lvl === "ALL" ? t.deviceSettings.logsAll : lvl}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void loadLogs()}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{t.deviceSettings.refreshLogs}</span>
                </button>
              </div>
            </div>

            <div className="mt-3 max-h-72 overflow-y-auto rounded-2xl border border-slate-100 bg-[#FAFCFF]">
              {logs.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">
                  {t.deviceSettings.logsEmpty}
                </p>
              ) : (
                <table className="w-full text-start text-xs">
                  <tbody className="divide-y divide-slate-100">
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-white">
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-400">
                          <MetricValue>
                            {new Date(log.created_at).toLocaleTimeString(
                              language === "ar" ? "ar-EG" : "en-US",
                            )}
                          </MetricValue>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              log.level === "ERROR"
                                ? "bg-red-100 text-red-700"
                                : log.level === "WARNING"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {log.level}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 font-mono text-[11px] font-semibold text-slate-500">
                          {log.source}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{log.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      ) : (
        <div className="flex flex-col gap-4">
          {settingsErr && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
              {settingsErr}
            </div>
          )}

          {/* Backend-Only Gemini Cloud AI Configuration Card */}
          <section className="bento-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1ED] text-coral-500">
                  <KeyRound className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {t.deviceSettings.geminiCardTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t.deviceSettings.geminiCardSub}
                  </p>
                </div>
              </div>

              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  apiKeyConfigured
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {apiKeyConfigured
                  ? t.deviceSettings.apiKeyConfiguredBadge
                  : t.deviceSettings.apiKeyMissingBadge}
              </span>
            </div>

            <div className="mt-4 rounded-2xl border border-slate-100 bg-[#F8FAFC] px-4 py-3 text-xs font-medium text-slate-600">
              {t.deviceSettings.envManagedNote}
            </div>

            <form
              onSubmit={(e) => void handleSaveModelPreference(e)}
              className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end"
            >
              <div className="lg:col-span-6">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.deviceSettings.modelLabel}
                </label>
                <select
                  dir="ltr"
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:border-coral-400 focus:bg-white focus:outline-none"
                >
                  {GEMINI_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-3 lg:col-span-6">
                <button
                  type="submit"
                  disabled={savingApi}
                  className="coral-gradient inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95 disabled:opacity-60"
                >
                  {savingApi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {savingApi
                      ? t.deviceSettings.savingBtn
                      : t.deviceSettings.saveApiBtn}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={testingGemini}
                  onClick={() => void handleTestGemini()}
                  className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {testingGemini ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-coral-500" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-coral-500" />
                  )}
                  <span>
                    {testingGemini
                      ? t.deviceSettings.testingGeminiBtn
                      : t.deviceSettings.testGeminiBtn}
                  </span>
                </button>

                {apiToast && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>{apiToast}</span>
                  </span>
                )}
              </div>
            </form>

            {geminiTestResult && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>
                  {t.deviceSettings.testSuccessPrefix}{" "}
                  <MetricValue>
                    {geminiTestResult.model} ({Math.round(geminiTestResult.latency_ms)} ms)
                  </MetricValue>
                </span>
              </div>
            )}

            {geminiTestError && (
              <div className="mt-4">
                <AIErrorAlert error={geminiTestError} onNavigate={onNavigate} />
              </div>
            )}
          </section>

          {/* Storage & Recording Settings Card */}
          <section className="bento-card p-5">
            <h2 className="text-base font-extrabold text-slate-900">
              {t.deviceSettings.storageCardTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t.deviceSettings.storageCardSub}
            </p>

            <form
              onSubmit={(e) => void handleSaveSystemSettings(e)}
              className="mt-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-[#F8FAFC] p-4">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {t.deviceSettings.storeRawPpgLabel}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {t.deviceSettings.storeRawPpgDesc}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={storeRawPpg}
                  onClick={() => setStoreRawPpg((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                    storeRawPpg ? "coral-gradient" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block transform rounded-full bg-white shadow transition ${
                      storeRawPpg
                        ? "translate-x-5 rtl:-translate-x-5"
                        : "translate-x-1 rtl:-translate-x-1"
                    }`}
                    style={{ width: "18px", height: "18px" }}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                    {t.deviceSettings.retentionDaysLabel}
                  </label>
                  <input
                    dir="ltr"
                    type="number"
                    min={1}
                    max={3650}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:border-coral-400 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                    {t.deviceSettings.defaultBaudLabel}
                  </label>
                  <select
                    dir="ltr"
                    value={defaultBaud}
                    onChange={(e) => setDefaultBaud(Number(e.target.value))}
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none"
                  >
                    {BAUD_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                    {t.deviceSettings.uiLanguageLabel}
                  </label>
                  <select
                    value={uiLangPref}
                    onChange={(e) =>
                      setUiLangPref(e.target.value === "ar" ? "ar" : "en")
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none"
                  >
                    <option value="en">English (LTR)</option>
                    <option value="ar">العربية (RTL)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={savingSystem}
                  className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingSystem ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{t.deviceSettings.saveSystemBtn}</span>
                </button>

                {systemToast && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>{systemToast}</span>
                  </span>
                )}
              </div>
            </form>
          </section>

          {/* About & Safety Notice Card */}
          <section className="bento-card border-coral-100 bg-[#FFF9F7] p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-coral-100 text-coral-600">
                <ShieldAlert className="h-5 w-5" />
              </span>
              <div className="space-y-1.5 text-xs">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {t.deviceSettings.aboutCardTitle}
                </h3>
                <p className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <FlaskConical className="h-3.5 w-3.5 shrink-0 text-coral-500" />
                  <span>{t.deviceSettings.aboutHardwareSummary}</span>
                </p>
                <p className="leading-relaxed text-slate-600">
                  {t.deviceSettings.aboutDisclaimer}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
