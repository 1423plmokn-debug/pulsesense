import React from "react";
import { Gauge } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";
import type { LiveMetricsPayload } from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface RhythmStabilityCardProps {
  metrics: LiveMetricsPayload;
  connected: boolean;
}

const BAR_HEIGHTS = [30, 44, 34, 52, 36, 46, 70, 46, 36, 52, 34, 44, 30];

export const RhythmStabilityCard: React.FC<RhythmStabilityCardProps> = ({
  metrics,
  connected,
}) => {
  const { t } = useI18n();

  const ibiText =
    connected && metrics.finger_detected && metrics.ibi_ms !== null
      ? `${Math.round(metrics.ibi_ms)} ms`
      : "-- ms";

  const bpmCompact =
    connected && metrics.finger_detected && metrics.bpm !== null
      ? Math.round(metrics.bpm)
      : "--";

  const hrvCompact =
    connected && metrics.finger_detected && metrics.hrv_rmssd !== null
      ? Math.round(metrics.hrv_rmssd)
      : "--";

  // Subtle bar index shift driven by SQI / IBI so the meter responds to live signal stability
  const centerIndex =
    connected && metrics.finger_detected && metrics.sqi >= 80
      ? 6
      : connected && metrics.finger_detected && metrics.sqi >= 50
        ? 5
        : 3;

  return (
    <div className="bento-card flex flex-col justify-between p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFF1ED] text-coral-500">
          <Gauge className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <div>
          <p className="text-xs font-medium text-slate-400">
            {t.rightColumn.rhythmStabilityTitle}
          </p>
          <p>
            <MetricValue className="text-lg font-extrabold tracking-tight text-slate-900">
              {ibiText}
            </MetricValue>
          </p>
        </div>
      </div>

      {/* Vertical Tick Meter + Readout Box matching Reference Image 2 */}
      <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-[#F8FAFC] px-3 py-2.5">
        <div className="flex flex-1 items-center justify-between gap-1.5 px-1">
          {BAR_HEIGHTS.map((heightPct, idx) => {
            const isActiveCenter = connected && metrics.finger_detected && idx === centerIndex;
            return (
              <span
                key={idx}
                style={{ height: `${Math.round((heightPct / 100) * 52)}px` }}
                className={`w-[2.5px] rounded-full transition-all duration-300 ${
                  isActiveCenter
                    ? "w-[3.5px] bg-coral-500 shadow-[0_0_8px_rgba(242,100,68,0.55)]"
                    : "bg-slate-200"
                }`}
              />
            );
          })}
        </div>

        <div className="flex min-w-[54px] flex-col items-end rounded-xl bg-white px-2.5 py-2 shadow-sm">
          <MetricValue className="text-sm font-extrabold leading-none text-slate-900">
            {bpmCompact}
          </MetricValue>
          <MetricValue className="mt-1 text-[10px] font-semibold text-slate-400">
            /{hrvCompact}
          </MetricValue>
        </div>
      </div>
    </div>
  );
};
