import React, { useEffect, useRef } from "react";
import { Heart } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";
import type { LiveMetricsPayload } from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface LivePpgCanvasCardProps {
  metrics: LiveMetricsPayload;
  connected: boolean;
  waveformRef: React.MutableRefObject<number[]>;
  waveformTick: number;
}

export const LivePpgCanvasCard: React.FC<LivePpgCanvasCardProps> = ({
  metrics,
  connected,
  waveformRef,
  waveformTick,
}) => {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(200, Math.floor(rect.width));
    const height = Math.max(72, Math.floor(rect.height));

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const points = waveformRef.current;
    const midY = height * 0.54;

    if (!connected || !metrics.finger_detected || points.length < 4) {
      ctx.beginPath();
      ctx.moveTo(4, midY);
      ctx.lineTo(width - 4, midY);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      return;
    }

    let minVal = points[0];
    let maxVal = points[0];
    for (let i = 1; i < points.length; i += 1) {
      if (points[i] < minVal) minVal = points[i];
      if (points[i] > maxVal) maxVal = points[i];
    }
    const span = Math.max(0.25, maxVal - minVal);
    const padY = 10;
    const usableH = Math.max(20, height - padY * 2);

    // Horizontal gradient matching Reference Image 2 (soft muted edges, vibrant coral center)
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0.0, "rgba(203, 213, 225, 0.45)");
    grad.addColorStop(0.22, "#F26444");
    grad.addColorStop(0.78, "#F25036");
    grad.addColorStop(1.0, "rgba(203, 213, 225, 0.45)");

    ctx.beginPath();
    const n = points.length;
    for (let i = 0; i < n; i += 1) {
      const x = (i / (n - 1)) * width;
      const norm = (points[i] - minVal) / span;
      const y = height - padY - norm * usableH;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.1;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
  }, [connected, metrics.finger_detected, waveformRef, waveformTick]);

  const bpmDisplay =
    connected && metrics.finger_detected && metrics.bpm !== null
      ? `${Math.round(metrics.bpm)}`
      : "--";

  return (
    <div className="bento-card flex flex-col justify-between p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFF1ED] text-coral-500">
          <Heart className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <div>
          <p className="text-xs font-medium text-slate-400">
            {t.rightColumn.liveWaveTitle}
          </p>
          <p>
            <MetricValue className="text-lg font-extrabold tracking-tight text-slate-900">
              {bpmDisplay}{" "}
              <span className="text-xs font-semibold text-slate-500">BPM</span>
            </MetricValue>
          </p>
        </div>
      </div>

      <div className="mt-3 h-[84px] w-full">
        <canvas
          ref={canvasRef}
          className="h-full w-full"
          aria-label="Live PPG Waveform"
        />
      </div>
    </div>
  );
};
