import React from "react";
import { ArrowUpLeft, ArrowUpRight, Grid3X3 } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";
import type { LiveMetricsPayload } from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface QualityMatrixAndConfidenceRowProps {
  metrics: LiveMetricsPayload;
  connected: boolean;
  sqiHistory: number[];
  onNavigateLive: () => void;
}

const MATRIX_TOTAL_CELLS = 56; // 4 rows x 14 columns matching Reference Image 2

export const QualityMatrixAndConfidenceRow: React.FC<
  QualityMatrixAndConfidenceRowProps
> = ({ metrics, connected, sqiHistory, onNavigateLive }) => {
  const { t, isRtl } = useI18n();

  const sqiPct = connected ? Math.round(metrics.sqi) : 0;

  let confidenceLabel = t.hero.disconnected;
  if (connected) {
    if (!metrics.finger_detected || metrics.signal_state === "no_finger") {
      confidenceLabel = t.hero.noFinger;
    } else if (metrics.signal_state === "optimal") {
      confidenceLabel = t.hero.optimal;
    } else if (metrics.signal_state === "acceptable") {
      confidenceLabel = t.hero.acceptable;
    } else {
      confidenceLabel = t.hero.unstable;
    }
  }

  // Pad or slice 56 SQI values chronologically
  const paddedCells = Array.from({ length: MATRIX_TOTAL_CELLS }, (_, idx) => {
    const offset = sqiHistory.length - MATRIX_TOTAL_CELLS + idx;
    return offset >= 0 ? sqiHistory[offset] : null;
  });

  const ArrowIcon = isRtl ? ArrowUpLeft : ArrowUpRight;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {/* Card C: Signal Quality Matrix (4x14 = 56 coral dots) */}
      <div className="bento-card flex flex-col justify-between p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFF1ED] text-coral-500">
            <Grid3X3 className="h-4 w-4" strokeWidth={2.2} />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-400">
              {t.rightColumn.sqiMatrixTitle}
            </p>
            <p>
              <MetricValue className="text-lg font-extrabold tracking-tight text-slate-900">
                {connected ? `${sqiPct}%` : "--%"}{" "}
                <span className="text-xs font-semibold text-slate-500">SQI</span>
              </MetricValue>
            </p>
          </div>
        </div>

        <div
          className="mt-4 grid gap-1.5"
          style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}
          aria-label="56-point Signal Quality Matrix"
        >
          {paddedCells.map((val, idx) => {
            let dotClass = "bg-[#FCE6DF]";
            if (val !== null) {
              if (val >= 80) {
                dotClass = "bg-[#F26444]";
              } else if (val >= 50) {
                dotClass = "bg-[#F9977E]";
              } else {
                dotClass = "bg-[#FBD1C6]";
              }
            }
            return (
              <span
                key={idx}
                title={val !== null ? `SQI: ${val}%` : undefined}
                className={`aspect-square w-full rounded-full transition-colors duration-300 ${dotClass}`}
              />
            );
          })}
        </div>
      </div>

      {/* Card D: Signal Confidence Bar */}
      <div className="bento-card flex flex-col justify-between p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-800">
            {t.rightColumn.signalConfidenceTitle}
          </p>
          <button
            type="button"
            onClick={onNavigateLive}
            aria-label={t.nav.live}
            className="rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <ArrowIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2 flex items-baseline gap-2.5">
          <MetricValue className="text-2xl font-extrabold tracking-tight text-slate-900">
            {connected ? `${sqiPct}%` : "--%"}
          </MetricValue>
          <span className="text-xs font-semibold text-slate-500">
            {confidenceLabel}
          </span>
        </div>

        <div className="mt-4">
          <div className="hatched-track h-8 w-full overflow-hidden rounded-xl p-0.5" dir="ltr">
            <div
              style={{ width: `${Math.max(0, Math.min(100, sqiPct))}%` }}
              className="coral-gradient h-full rounded-[10px] transition-all duration-500 ease-out"
            />
          </div>
          <div
            dir="ltr"
            className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500"
          >
            <span>0</span>
            <span>100%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
