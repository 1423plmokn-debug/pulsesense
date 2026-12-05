import React from "react";
import { useI18n } from "../../i18n/I18nContext";
import type { LiveMetricsPayload } from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface HeroHeartCardProps {
  metrics: LiveMetricsPayload;
  connected: boolean;
}

export const HeroHeartCard: React.FC<HeroHeartCardProps> = ({
  metrics,
  connected,
}) => {
  const { t } = useI18n();

  const sqiRounded = connected ? Math.round(metrics.sqi) : 0;
  const shouldPulse =
    connected &&
    metrics.finger_detected &&
    metrics.bpm !== null &&
    metrics.bpm >= 35 &&
    metrics.bpm <= 220;

  const beatDurationSec = shouldPulse && metrics.bpm ? 60 / metrics.bpm : 0.85;

  let statusText = t.hero.disconnected;
  let statusPillClass = "bg-slate-100 text-slate-600";

  if (connected) {
    if (!metrics.finger_detected || metrics.signal_state === "no_finger") {
      statusText = t.hero.noFinger;
      statusPillClass = "bg-amber-100 text-amber-800";
    } else if (metrics.signal_state === "optimal") {
      statusText = t.hero.active;
      statusPillClass = "bg-[#65C431] text-white";
    } else if (metrics.signal_state === "acceptable") {
      statusText = t.hero.acceptable;
      statusPillClass = "bg-emerald-500 text-white";
    } else {
      statusText = t.hero.unstable;
      statusPillClass = "bg-coral-500 text-white";
    }
  }

  const spo2Display =
    connected && metrics.finger_detected && metrics.spo2 !== null
      ? `${metrics.spo2.toFixed(0)}%`
      : "--";
  const ibiDisplay =
    connected && metrics.finger_detected && metrics.ibi_ms !== null
      ? `${Math.round(metrics.ibi_ms)} ms`
      : "--";
  const piDisplay =
    connected && metrics.finger_detected && metrics.perfusion_index !== null
      ? `${metrics.perfusion_index.toFixed(1)}%`
      : "--";

  return (
    <section className="bento-card relative flex flex-1 flex-col justify-between overflow-hidden bg-white p-6">
      {/* Header Row */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-400">{t.hero.subtitle}</p>
          <h2 className="mt-0.5 text-xl font-extrabold tracking-tight text-slate-900">
            {t.hero.title}
          </h2>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <span
            className={`inline-flex items-center rounded-full px-3.5 py-0.5 text-xs font-bold shadow-sm ${statusPillClass}`}
          >
            {statusText}
          </span>
          <MetricValue className="text-3xl font-extrabold tracking-tight text-slate-900">
            {connected ? `${sqiRounded}%` : "--%"}
          </MetricValue>
        </div>
      </div>

      {/* Photorealistic 3D Heart + 3 Floating 2.5D Glass Cards */}
      <div className="relative mx-auto my-3 flex min-h-[340px] w-full max-w-[430px] flex-1 items-center justify-center sm:min-h-[390px]">
        {/* Subtle radial warm ambient glow behind the heart */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-64 w-64 rounded-full bg-coral-200/35 blur-3xl"
        />

        {/* Exact photorealistic heart transparent RGBA asset */}
        <div
          style={
            {
              "--beat-duration": `${beatDurationSec.toFixed(3)}s`,
            } as React.CSSProperties
          }
          className={`relative z-0 flex items-center justify-center ${
            shouldPulse ? "heart-pulse-active" : "heart-pulse-paused"
          }`}
        >
          <img
            src="/assets/heart-3d.png"
            alt="PulseSense 3D Anatomical Heart"
            style={{ filter: "drop-shadow(0 18px 28px rgba(242, 100, 68, 0.18))" }}
            className="h-[260px] w-[260px] select-none object-contain sm:h-[320px] sm:w-[320px]"
            draggable={false}
          />
        </div>

        {/* Floating Glass Card 1: Top-End — SpO2 Estimate */}
        <div className="heart-glass-card absolute end-2 top-[11%] z-10 min-w-[146px] px-4 py-3 text-center sm:end-3">
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 -start-1.5 h-3 w-3 rounded-full border-2 border-coral-300 bg-white shadow"
          />
          <p className="text-[11px] font-semibold text-slate-600">
            {t.hero.spo2CardTitle}
          </p>
          <p className="mt-1">
            <MetricValue className="text-xl font-extrabold tracking-tight text-slate-900">
              {spo2Display}
            </MetricValue>
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">
            {t.hero.spo2CardSub}
          </p>
        </div>

        {/* Floating Glass Card 2: Middle-Start — Beat Interval */}
        <div className="heart-glass-card absolute start-1 top-[44%] z-10 min-w-[138px] px-4 py-3 text-center sm:start-2">
          <span
            aria-hidden="true"
            className="absolute -end-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-coral-300 bg-white shadow"
          />
          <p className="text-[11px] font-semibold text-slate-600">
            {t.hero.beatIntervalTitle}
          </p>
          <p className="mt-1">
            <MetricValue className="text-xl font-extrabold tracking-tight text-slate-900">
              {ibiDisplay}
            </MetricValue>
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">
            {t.hero.beatIntervalSub}
          </p>
        </div>

        {/* Floating Glass Card 3: Bottom-End — Perfusion Index */}
        <div className="heart-glass-card absolute bottom-[7%] end-3 z-10 min-w-[144px] px-4 py-3 text-center sm:end-5">
          <span
            aria-hidden="true"
            className="absolute -start-1.5 -top-1.5 h-3 w-3 rounded-full border-2 border-coral-300 bg-white shadow"
          />
          <p className="text-[11px] font-semibold text-slate-600">
            {t.hero.perfusionTitle}
          </p>
          <p className="mt-1">
            <MetricValue className="text-xl font-extrabold tracking-tight text-slate-900">
              {piDisplay}
            </MetricValue>
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-slate-500">
            {t.hero.perfusionSub}
          </p>
        </div>
      </div>
    </section>
  );
};
