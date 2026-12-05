import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Droplets,
  FlaskConical,
  Gauge,
  HeartPulse,
  Pause,
  Play,
  Square,
  Timer,
  Usb,
} from "lucide-react";
import { MetricValue } from "../components/common/MetricValue";
import type { LiveStreamState } from "../hooks/useLiveStream";
import { useI18n } from "../i18n/I18nContext";
import { api } from "../services/api";
import type { NavigateHandler, SessionSummary } from "../types/pulsesense";

interface LiveMonitorPageProps {
  liveStream: LiveStreamState;
  onNavigate: NavigateHandler;
}

function formatDurationMmSs(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const LiveMonitorPage: React.FC<LiveMonitorPageProps> = ({
  liveStream,
  onNavigate,
}) => {
  const { t, isRtl } = useI18n();
  const { metrics, device, session, waveformRef } = liveStream;

  const [titleInput, setTitleInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [needsHardwareNotice, setNeedsHardwareNotice] = useState(false);
  const [completedSession, setCompletedSession] = useState<SessionSummary | null>(
    null,
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .getActiveSession()
      .then((res) => {
        if (!active || !res.active_session) return;
        if (!titleInput) setTitleInput(res.active_session.title);
        if (!notesInput && res.active_session.notes) {
          setNotesInput(res.active_session.notes);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (device.connected) {
      setNeedsHardwareNotice(false);
    }
  }, [device.connected]);

  // High-FPS HTML5 Canvas oscilloscope loop
  useEffect(() => {
    let rafId = 0;

    const drawFrame = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const rect = canvas.getBoundingClientRect();
          const width = Math.max(300, Math.floor(rect.width));
          const height = Math.max(180, Math.floor(rect.height));

          if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
            canvas.width = width * dpr;
            canvas.height = height * dpr;
          }

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);

          ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
          ctx.lineWidth = 1;
          const minorStep = 24;
          for (let x = 0; x <= width; x += minorStep) {
            ctx.beginPath();
            ctx.moveTo(x + 0.5, 0);
            ctx.lineTo(x + 0.5, height);
            ctx.stroke();
          }
          for (let y = 0; y <= height; y += minorStep) {
            ctx.beginPath();
            ctx.moveTo(0, y + 0.5);
            ctx.lineTo(width, y + 0.5);
            ctx.stroke();
          }

          const midY = height * 0.52;
          ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, midY);
          ctx.lineTo(width, midY);
          ctx.stroke();
          ctx.setLineDash([]);

          const points = waveformRef.current;
          if (!device.connected || !metrics.finger_detected || points.length < 4) {
            ctx.beginPath();
            ctx.moveTo(0, midY);
            ctx.lineTo(width, midY);
            ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
            ctx.lineWidth = 2;
            ctx.stroke();
          } else {
            let minVal = points[0];
            let maxVal = points[0];
            for (let i = 1; i < points.length; i += 1) {
              if (points[i] < minVal) minVal = points[i];
              if (points[i] > maxVal) maxVal = points[i];
            }
            const span = Math.max(0.25, maxVal - minVal);
            const padY = 18;
            const usableH = Math.max(30, height - padY * 2);
            const n = points.length;

            ctx.beginPath();
            for (let i = 0; i < n; i += 1) {
              const x = (i / (n - 1)) * width;
              const norm = (points[i] - minVal) / span;
              const y = height - padY - norm * usableH;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.lineTo(width, height);
            ctx.lineTo(0, height);
            ctx.closePath();

            const fillGrad = ctx.createLinearGradient(0, 0, 0, height);
            fillGrad.addColorStop(0, "rgba(242, 100, 68, 0.22)");
            fillGrad.addColorStop(1, "rgba(242, 100, 68, 0.0)");
            ctx.fillStyle = fillGrad;
            ctx.fill();

            ctx.beginPath();
            for (let i = 0; i < n; i += 1) {
              const x = (i / (n - 1)) * width;
              const norm = (points[i] - minVal) / span;
              const y = height - padY - norm * usableH;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.strokeStyle =
              metrics.signal_state === "unstable" ? "#EF4444" : "#F26444";
            ctx.lineWidth = 2.4;
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            ctx.stroke();
          }
        }
      }
      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [device.connected, metrics.finger_detected, metrics.signal_state, waveformRef]);

  const handleStartSession = async () => {
    setActionError(null);
    setCompletedSession(null);

    if (!device.connected) {
      setNeedsHardwareNotice(true);
      return;
    }

    setNeedsHardwareNotice(false);
    setBusyAction("start");
    try {
      await api.startSession({
        title: titleInput.trim() || null,
        notes: notesInput.trim() || null,
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to start session",
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePauseSession = async () => {
    if (!session) return;
    setBusyAction("pause");
    setActionError(null);
    try {
      await api.pauseSession(session.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to pause session");
    } finally {
      setBusyAction(null);
    }
  };

  const handleResumeSession = async () => {
    if (!session) return;
    setBusyAction("resume");
    setActionError(null);
    try {
      await api.resumeSession(session.id);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to resume session",
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleStopSession = async () => {
    if (!session) return;
    setBusyAction("stop");
    setActionError(null);
    try {
      const saved = await api.stopSession(session.id);
      setCompletedSession(saved);
      setTitleInput("");
      setNotesInput("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to stop session");
    } finally {
      setBusyAction(null);
    }
  };

  const isSessionActive = session?.status === "active";
  const isSessionPaused = session?.status === "paused";
  const isRecordingOrPaused = isSessionActive || isSessionPaused;

  const sqiRounded = device.connected ? Math.round(metrics.sqi) : 0;

  let signalBadgeLabel = t.hero.disconnected;
  let signalBadgeClass = "bg-slate-100 text-slate-600";
  if (device.connected) {
    if (!metrics.finger_detected || metrics.signal_state === "no_finger") {
      signalBadgeLabel = t.hero.noFinger;
      signalBadgeClass = "bg-amber-100 text-amber-800";
    } else if (metrics.signal_state === "optimal") {
      signalBadgeLabel = t.hero.optimal;
      signalBadgeClass = "bg-emerald-500 text-white";
    } else if (metrics.signal_state === "acceptable") {
      signalBadgeLabel = t.hero.acceptable;
      signalBadgeClass = "bg-emerald-100 text-emerald-800";
    } else {
      signalBadgeLabel = t.hero.unstable;
      signalBadgeClass = "bg-coral-500 text-white";
    }
  }

  const hrZoneLabel =
    !device.connected || !metrics.finger_detected || metrics.bpm === null
      ? t.metrics.waitingSignal
      : metrics.bpm > 100
        ? t.metrics.elevatedRange
        : metrics.bpm < 55
          ? t.metrics.bradyRange
          : t.metrics.normalRange;

  const NavArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div className="flex flex-col gap-4">
      {/* A. Top Session Control Card */}
      <section className="bento-card p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              disabled={isRecordingOrPaused}
              maxLength={120}
              placeholder={t.livePage.sessionTitlePlaceholder}
              className="w-full rounded-2xl border border-slate-200/90 bg-[#F8FAFC] px-4 py-2.5 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:border-coral-400 focus:bg-white focus:outline-none disabled:opacity-70"
            />
            <input
              type="text"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              disabled={isRecordingOrPaused}
              placeholder={t.livePage.sessionNotesPlaceholder}
              className="w-full rounded-2xl border border-slate-200/90 bg-[#F8FAFC] px-4 py-2.5 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:border-coral-400 focus:bg-white focus:outline-none disabled:opacity-70"
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F8FAFC] px-4 py-2 lg:justify-center">
            <div className="flex items-center gap-2">
              <Timer className="h-4 w-4 text-coral-500" />
              <MetricValue className="font-mono text-xl font-extrabold tracking-tight text-slate-900">
                {formatDurationMmSs(session?.elapsed_sec ?? 0)}
              </MetricValue>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                isSessionActive
                  ? "bg-coral-50 text-coral-600"
                  : isSessionPaused
                    ? "bg-amber-100 text-amber-800"
                    : "bg-slate-200/70 text-slate-600"
              }`}
            >
              {isSessionActive && (
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-coral-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-coral-500" />
                </span>
              )}
              {isSessionActive
                ? t.livePage.statusRecording
                : isSessionPaused
                  ? t.livePage.statusPaused
                  : t.livePage.statusIdle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isRecordingOrPaused && (
              <button
                type="button"
                onClick={() => void handleStartSession()}
                disabled={busyAction !== null}
                className="coral-gradient inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5 fill-white" />
                <span>{t.livePage.startSession}</span>
              </button>
            )}

            {isSessionActive && (
              <button
                type="button"
                onClick={() => void handlePauseSession()}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:opacity-60"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>{t.livePage.pauseSession}</span>
              </button>
            )}

            {isSessionPaused && (
              <button
                type="button"
                onClick={() => void handleResumeSession()}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5 fill-emerald-600" />
                <span>{t.livePage.resumeSession}</span>
              </button>
            )}

            {isRecordingOrPaused && (
              <button
                type="button"
                onClick={() => void handleStopSession()}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
              >
                <Square className="h-3.5 w-3.5 fill-white" />
                <span>{t.livePage.stopAndSave}</span>
              </button>
            )}
          </div>
        </div>

        {needsHardwareNotice && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-900">
              <Usb className="h-4 w-4 text-amber-600" />
              <span>{t.livePage.connectDeviceFirst}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("settings", { subTab: "device" })}
              className="coral-gradient inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold text-white shadow-coral"
            >
              <span>{t.livePage.openDeviceCenterBtn}</span>
              <NavArrow className="h-3 w-3" />
            </button>
          </div>
        )}

        {actionError && (
          <div className="mt-3 rounded-2xl border border-coral-200 bg-coral-50 px-4 py-2 text-xs font-semibold text-coral-600">
            {actionError}
          </div>
        )}

        {completedSession && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                {t.livePage.completedBanner}: <strong>{completedSession.title}</strong>{" "}
                (<MetricValue>{formatDurationMmSs(completedSession.duration_sec)}</MetricValue>{" "}
                ·{" "}
                <MetricValue>
                  {completedSession.avg_bpm !== null
                    ? `${completedSession.avg_bpm.toFixed(1)} BPM`
                    : "-- BPM"}
                </MetricValue>
                {completedSession.avg_spo2 !== null && (
                  <>
                    {" · "}
                    <MetricValue>
                      {completedSession.avg_spo2.toFixed(1)}% SpO2
                    </MetricValue>
                  </>
                )}
                {" · SQI "}
                <MetricValue>
                  {completedSession.avg_sqi !== null
                    ? `${Math.round(completedSession.avg_sqi)}%`
                    : "--"}
                </MetricValue>
                )
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("history")}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-700"
            >
              <span>{t.livePage.viewInHistory}</span>
              <NavArrow className="h-3 w-3" />
            </button>
          </div>
        )}
      </section>

      {/* B. Wide High-FPS PPG Oscilloscope Card */}
      <section className="bento-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">
              {t.livePage.oscilloscopeTitle}
            </h2>
            <p className="text-xs font-medium text-slate-400">
              {t.livePage.oscilloscopeSub}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
              <Cpu className="h-3.5 w-3.5 text-coral-500" />
              {device.connected ? (
                <span>
                  {t.livePage.serialModeBadge}{" "}
                  <MetricValue>{device.port ?? "USB"}</MetricValue>
                </span>
              ) : (
                <span>{t.livePage.disconnectedBadge}</span>
              )}
            </span>
            <span className="rounded-full bg-[#FFF1ED] px-3 py-1 font-mono text-xs font-bold text-coral-600">
              <MetricValue>{Math.round(device.packets_per_sec)} Hz</MetricValue>
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${signalBadgeClass}`}
            >
              {signalBadgeLabel}
            </span>
          </div>
        </div>

        {!device.connected && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-600">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-slate-400" />
              <span>{t.livePage.disconnectedHint}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("settings", { subTab: "device" })}
              className="rounded-full bg-slate-900 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-slate-800"
            >
              {t.livePage.openDeviceCenterBtn}
            </button>
          </div>
        )}

        {device.connected && metrics.signal_state === "no_finger" && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{t.livePage.noFingerAlert}</span>
          </div>
        )}

        {device.connected && metrics.signal_state === "unstable" && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-coral-200 bg-coral-50 px-4 py-2 text-xs font-semibold text-coral-600">
            <AlertTriangle className="h-4 w-4 shrink-0 text-coral-500" />
            <span>{t.livePage.unstableAlert}</span>
          </div>
        )}

        <div className="mt-4 h-[230px] w-full overflow-hidden rounded-2xl border border-slate-100 bg-[#FAFCFF] p-2">
          <canvas
            ref={canvasRef}
            className="h-full w-full"
            aria-label={t.livePage.oscilloscopeTitle}
          />
        </div>
      </section>

      {/* C. Live Vitals Bento Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="bento-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              {t.livePage.hrCardTitle}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF3FF] text-[#3B82F6]">
              <HeartPulse className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <MetricValue className="text-3xl font-extrabold tracking-tight text-slate-900">
              {device.connected && metrics.finger_detected && metrics.bpm !== null
                ? `${metrics.bpm.toFixed(1)} `
                : "-- "}
              <span className="text-xs font-bold text-slate-400">BPM</span>
            </MetricValue>
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-500">{hrZoneLabel}</p>
        </div>

        <div className="bento-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              {t.livePage.spo2CardTitle}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#ECFDF5] text-[#10B981]">
              <Droplets className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <MetricValue className="text-3xl font-extrabold tracking-tight text-slate-900">
              {device.connected && metrics.finger_detected && metrics.spo2 !== null
                ? `${metrics.spo2.toFixed(1)}%`
                : "--"}
            </MetricValue>
          </div>
          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <FlaskConical className="h-3 w-3" />
            {t.livePage.spo2Disclaimer}
          </span>
        </div>

        <div className="bento-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              {t.livePage.hrvCardTitle}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FFF1ED] text-coral-500">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <MetricValue className="text-3xl font-extrabold tracking-tight text-slate-900">
              {device.connected &&
              metrics.finger_detected &&
              metrics.hrv_rmssd !== null
                ? `${metrics.hrv_rmssd.toFixed(1)} `
                : "-- "}
              <span className="text-xs font-bold text-slate-400">ms RMSSD</span>
            </MetricValue>
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-500">
            <MetricValue>
              SDNN:{" "}
              {device.connected &&
              metrics.finger_detected &&
              metrics.hrv_sdnn !== null
                ? `${metrics.hrv_sdnn.toFixed(1)} ms`
                : "--"}
            </MetricValue>
          </p>
        </div>

        <div className="bento-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              {t.livePage.ibiCardTitle}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <Timer className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <MetricValue className="text-3xl font-extrabold tracking-tight text-slate-900">
              {device.connected && metrics.finger_detected && metrics.ibi_ms !== null
                ? `${Math.round(metrics.ibi_ms)} `
                : "-- "}
              <span className="text-xs font-bold text-slate-400">ms</span>
            </MetricValue>
          </div>
          <p className="mt-2 text-xs font-medium text-slate-400">IBI</p>
        </div>

        <div className="bento-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              {t.livePage.piCardTitle}
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FFF1ED] text-coral-500">
              <Gauge className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3">
            <MetricValue className="text-3xl font-extrabold tracking-tight text-slate-900">
              {device.connected &&
              metrics.finger_detected &&
              metrics.perfusion_index !== null
                ? `${metrics.perfusion_index.toFixed(2)}%`
                : "--"}
            </MetricValue>
          </div>
          <p className="mt-2 text-xs font-medium text-slate-400">
            {t.hero.perfusionSub}
          </p>
        </div>

        <div className="bento-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">
              {t.livePage.sqiCardTitle}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${signalBadgeClass}`}>
              {signalBadgeLabel}
            </span>
          </div>
          <div className="mt-2">
            <MetricValue className="text-2xl font-extrabold tracking-tight text-slate-900">
              {device.connected ? `${sqiRounded}%` : "--%"}
            </MetricValue>
          </div>
          <div className="hatched-track mt-3 h-5 w-full overflow-hidden rounded-lg p-0.5">
            <div
              style={{ width: `${Math.max(0, Math.min(100, sqiRounded))}%` }}
              className="coral-gradient h-full rounded-md transition-all duration-300"
            />
          </div>
          {metrics.reasons.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {metrics.reasons.map((reason) => (
                <span
                  key={reason}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                >
                  {t.livePage.reasonMap[reason] ?? reason}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
