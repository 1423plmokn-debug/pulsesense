import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileDown,
  Save,
  Sparkles,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useI18n } from "../../i18n/I18nContext";
import { api } from "../../services/api";
import type {
  NavigateHandler,
  SessionDetailResponse,
  SessionPPGResponse,
} from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface SessionDetailViewProps {
  sessionId: string;
  onBack: () => void;
  onNavigate: NavigateHandler;
  onSessionUpdated: () => void;
}

function formatDurationMmSs(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const SessionDetailView: React.FC<SessionDetailViewProps> = ({
  sessionId,
  onBack,
  onNavigate,
  onSessionUpdated,
}) => {
  const { t, language, isRtl } = useI18n();
  const [detail, setDetail] = useState<SessionDetailResponse | null>(null);
  const [ppgData, setPpgData] = useState<SessionPPGResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void Promise.all([
      api.getSessionDetail(sessionId),
      api.getSessionPpg(sessionId, 1200),
    ])
      .then(([det, ppg]) => {
        if (!active) return;
        setDetail(det);
        setPpgData(ppg);
        setEditTitle(det.title);
        setEditNotes(det.notes ?? "");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load session details");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !editTitle.trim()) return;
    setSaving(true);
    setSavedBanner(false);
    try {
      const updated = await api.updateSession(detail.id, {
        title: editTitle.trim(),
        notes: editNotes.trim(),
      });
      setDetail((prev) => (prev ? { ...prev, ...updated } : prev));
      setSavedBanner(true);
      onSessionUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save session changes");
    } finally {
      setSaving(false);
    }
  };

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  if (loading) {
    return (
      <div className="bento-card p-10 text-center text-sm font-semibold text-slate-400">
        Loading...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="bento-card p-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-700"
        >
          <BackIcon className="h-3.5 w-3.5" />
          <span>{t.historyPage.backToList}</span>
        </button>
        <p className="mt-4 text-sm font-semibold text-coral-600">
          {error ?? "Session not found"}
        </p>
      </div>
    );
  }

  const vitalsChartData = detail.metrics.map((m) => ({
    sec: Number(m.elapsed_sec.toFixed(1)),
    bpm: m.is_valid ? m.bpm : null,
    spo2: m.is_valid ? m.spo2 : null,
    sqi: Number(m.sqi.toFixed(1)),
  }));

  const replayChartData =
    ppgData?.points.map((pt) => ({
      sec: Number(pt.elapsed_sec.toFixed(2)),
      wave: pt.wave,
    })) ?? [];

  const startedLabel = new Date(detail.started_at).toLocaleString(
    language === "ar" ? "ar-EG" : "en-US",
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Header & Editable Title/Notes */}
      <section className="bento-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#F8FAFC] px-4 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-white"
          >
            <BackIcon className="h-3.5 w-3.5" />
            <span>{t.historyPage.backToList}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("ai-center", { sessionId: detail.id })}
              className="inline-flex items-center gap-1.5 rounded-full border border-coral-200 bg-coral-50 px-4 py-1.5 text-xs font-bold text-coral-600 transition hover:bg-coral-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t.historyPage.openAiCenter}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("reports", { sessionId: detail.id })}
              className="coral-gradient inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>{t.historyPage.generateReport}</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleSaveMeta(e)}
          className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end"
        >
          <div className="md:col-span-5">
            <label className="mb-1 block text-[11px] font-bold text-slate-500">
              {t.historyPage.editTitleLabel} · {startedLabel}
            </label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              maxLength={120}
              required
              className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-coral-400 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="md:col-span-5">
            <label className="mb-1 block text-[11px] font-bold text-slate-500">
              {t.historyPage.editNotesLabel}
            </label>
            <input
              type="text"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-sm text-slate-800 focus:border-coral-400 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {savedBanner ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>
                {savedBanner ? t.historyPage.savedNotice : t.historyPage.saveChanges}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {[
          {
            label: t.historyPage.colDuration,
            value: formatDurationMmSs(detail.duration_sec),
          },
          {
            label: t.historyPage.colBpm,
            value:
              detail.avg_bpm !== null ? `${detail.avg_bpm.toFixed(1)} BPM` : "--",
          },
          {
            label: t.historyPage.minMaxLabel,
            value:
              detail.min_bpm !== null && detail.max_bpm !== null
                ? `${Math.round(detail.min_bpm)}–${Math.round(detail.max_bpm)}`
                : "--",
          },
          {
            label: t.historyPage.colSpo2,
            value:
              detail.avg_spo2 !== null ? `${detail.avg_spo2.toFixed(1)}%` : "--",
          },
          {
            label: t.historyPage.colHrv,
            value:
              detail.avg_hrv_rmssd !== null
                ? `${detail.avg_hrv_rmssd.toFixed(1)} ms`
                : "--",
          },
          {
            label: t.hero.perfusionTitle,
            value:
              detail.avg_perfusion_index !== null
                ? `${detail.avg_perfusion_index.toFixed(2)}%`
                : "--",
          },
          {
            label: `${t.historyPage.colSqi} / ${t.historyPage.validRatioLabel}`,
            value:
              detail.avg_sqi !== null
                ? `${Math.round(detail.avg_sqi)}% (${Math.round((detail.valid_sample_ratio ?? 0) * 100)}%)`
                : "--",
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bento-card p-3.5">
            <p className="truncate text-[11px] font-semibold text-slate-400">
              {kpi.label}
            </p>
            <p className="mt-1.5 text-base font-extrabold text-slate-900">
              <MetricValue>{kpi.value}</MetricValue>
            </p>
          </div>
        ))}
      </section>

      {/* Vitals & SQI Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="bento-card p-5">
          <h3 className="text-sm font-extrabold text-slate-900">
            {t.historyPage.vitalsChartTitle}
          </h3>
          <div className="mt-3 h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={vitalsChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="sec"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  unit="s"
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: "#F26444" }}
                  domain={["auto", "auto"]}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fontSize: 11, fill: "#10B981" }}
                  domain={[85, 100]}
                />
                <Tooltip />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="bpm"
                  name="BPM"
                  stroke="#F26444"
                  strokeWidth={2.2}
                  dot={false}
                  connectNulls={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="spo2"
                  name="SpO2 (Exp %)"
                  stroke="#10B981"
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bento-card p-5">
          <h3 className="text-sm font-extrabold text-slate-900">
            {t.historyPage.sqiChartTitle}
          </h3>
          <div className="mt-3 h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={vitalsChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="sec"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  unit="s"
                />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} domain={[0, 100]} />
                <Tooltip />
                <ReferenceLine y={80} stroke="#10B981" strokeDasharray="4 4" />
                <ReferenceLine y={50} stroke="#F59E0B" strokeDasharray="4 4" />
                <Area
                  type="monotone"
                  dataKey="sqi"
                  name="SQI %"
                  stroke="#3B82F6"
                  fill="#EBF3FF"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Recorded PPG Waveform Replay */}
      <section className="bento-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              {t.historyPage.ppgReplayTitle}
            </h3>
            <p className="text-xs text-slate-400">{t.historyPage.ppgReplaySub}</p>
          </div>
          {ppgData && ppgData.total_samples > 0 && (
            <span className="rounded-full bg-[#FFF1ED] px-3 py-1 text-xs font-bold text-coral-600">
              <MetricValue>
                {ppgData.returned_samples} / {ppgData.total_samples} pts ({ppgData.sample_rate_hz} Hz)
              </MetricValue>
            </span>
          )}
        </div>

        {replayChartData.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs font-medium text-slate-500">
            {t.historyPage.ppgDisabledNotice}
          </div>
        ) : (
          <div className="mt-4 h-56 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={replayChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="sec"
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  unit="s"
                />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="wave"
                  name="PPG AC (%)"
                  stroke="#F26444"
                  strokeWidth={1.6}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
};
