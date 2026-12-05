import React from "react";
import { Activity, Droplets, HeartPulse } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";
import type { LiveMetricsPayload } from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface MiniMetricCardsProps {
  metrics: LiveMetricsPayload;
  connected: boolean;
}

export const MiniMetricCards: React.FC<MiniMetricCardsProps> = ({
  metrics,
  connected,
}) => {
  const { t } = useI18n();

  const hrValue =
    connected && metrics.finger_detected && metrics.bpm !== null
      ? Math.round(metrics.bpm)
      : "--";
  const hrSub = !connected || !metrics.finger_detected
    ? t.metrics.waitingSignal
    : metrics.bpm === null
      ? t.metrics.waitingSignal
      : metrics.bpm > 100
        ? t.metrics.elevatedRange
        : t.metrics.normalRange;

  const hrvValue =
    connected && metrics.finger_detected && metrics.hrv_rmssd !== null
      ? metrics.hrv_rmssd.toFixed(1)
      : "--";
  const hrvSub = !connected || !metrics.finger_detected || metrics.hrv_rmssd === null
    ? t.metrics.waitingSignal
    : metrics.hrv_rmssd >= 20
      ? t.metrics.stableVariability
      : t.metrics.lowVariability;

  const spo2Value =
    connected && metrics.finger_detected && metrics.spo2 !== null
      ? `${metrics.spo2.toFixed(1)}%`
      : "--";
  const spo2Sub =
    connected && metrics.finger_detected && metrics.spo2 === null && metrics.sqi < 65
      ? t.metrics.suppressedLabel
      : t.metrics.experimentalTag;

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
      {/* Card 1: Heart Rate (Sky Blue) */}
      <div className="bento-card relative overflow-hidden p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-sky-100/55 to-transparent"
        />
        <div className="relative flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EBF3FF] text-[#3B82F6]">
            <HeartPulse className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold text-slate-800">
              {t.metrics.heartRate}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-400">{hrSub}</p>
          </div>
        </div>
        <div className="relative mt-5 flex items-baseline justify-between gap-2">
          <MetricValue className="text-xl font-extrabold tracking-tight text-slate-900">
            {hrValue}{" "}
            <span className="text-[11px] font-semibold text-slate-500">BPM</span>
          </MetricValue>
          <span className="text-[11px] font-medium text-slate-400">
            {connected && metrics.finger_detected ? t.metrics.liveTag : "--"}
          </span>
        </div>
      </div>

      {/* Card 2: HRV RMSSD (Warm Coral) */}
      <div className="bento-card relative overflow-hidden p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-coral-50/85 to-transparent"
        />
        <div className="relative flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFF1ED] text-[#F26444]">
            <Activity className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold text-slate-800">
              {t.metrics.hrvRmssd}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-400">{hrvSub}</p>
          </div>
        </div>
        <div className="relative mt-5 flex items-baseline justify-between gap-2">
          <MetricValue className="text-xl font-extrabold tracking-tight text-slate-900">
            {hrvValue}{" "}
            <span className="text-[11px] font-semibold text-slate-500">ms</span>
          </MetricValue>
          <span className="text-[11px] font-medium text-slate-400">RMSSD</span>
        </div>
      </div>

      {/* Card 3: SpO2 Estimate (Emerald Green) */}
      <div className="bento-card relative overflow-hidden p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-emerald-100/55 to-transparent"
        />
        <div className="relative flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ECFDF5] text-[#10B981]">
            <Droplets className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold text-slate-800">
              {t.metrics.spo2Estimate}
            </p>
            <p className="truncate text-[11px] font-medium text-slate-400">{spo2Sub}</p>
          </div>
        </div>
        <div className="relative mt-5 flex items-baseline justify-between gap-2">
          <MetricValue className="text-xl font-extrabold tracking-tight text-slate-900">
            {spo2Value}
          </MetricValue>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            {t.metrics.experimentalTag}
          </span>
        </div>
      </div>
    </div>
  );
};
