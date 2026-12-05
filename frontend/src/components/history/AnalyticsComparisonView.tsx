import React, { useEffect, useState } from "react";
import { GitCompare } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useI18n } from "../../i18n/I18nContext";
import { api } from "../../services/api";
import type {
  AnalyticsCompareResponse,
  SessionSummary,
  TrendPoint,
} from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface AnalyticsComparisonViewProps {
  completedSessions: SessionSummary[];
}

function formatDelta(val: number | null, suffix = "", decimals = 1): string {
  if (val === null) return "--";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(decimals)}${suffix}`;
}

export const AnalyticsComparisonView: React.FC<AnalyticsComparisonViewProps> = ({
  completedSessions,
}) => {
  const { t, language } = useI18n();
  const [days, setDays] = useState<number>(30);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [loadingTrends, setLoadingTrends] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    completedSessions.slice(0, 2).map((s) => s.id),
  );
  const [compareResult, setCompareResult] =
    useState<AnalyticsCompareResponse | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingTrends(true);
    void api
      .getAnalyticsTrends(days)
      .then((res) => {
        if (active) setTrends(res.points);
      })
      .catch(() => {
        if (active) setTrends([]);
      })
      .finally(() => {
        if (active) setLoadingTrends(false);
      });
    return () => {
      active = false;
    };
  }, [days]);

  const toggleSelectSession = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 5) {
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleCompare = async () => {
    if (selectedIds.length < 2) return;
    setComparing(true);
    setCompareError(null);
    try {
      const res = await api.compareSessions(selectedIds);
      setCompareResult(res);
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Failed to compare sessions",
      );
    } finally {
      setComparing(false);
    }
  };

  const trendChartData = trends.map((pt) => ({
    label: new Date(pt.started_at).toLocaleDateString(
      language === "ar" ? "ar-EG" : "en-US",
      { month: "short", day: "numeric" },
    ),
    bpm: pt.avg_bpm,
    spo2: pt.avg_spo2,
    hrv: pt.avg_hrv_rmssd,
    sqi: pt.avg_sqi,
  }));

  const barData =
    compareResult?.items.map((item, idx) => ({
      name:
        item.session.title.length > 16
          ? `${item.session.title.slice(0, 15)}…`
          : item.session.title || `#${idx + 1}`,
      bpm: item.session.avg_bpm ?? 0,
      hrv: item.session.avg_hrv_rmssd ?? 0,
      sqi: item.session.avg_sqi ?? 0,
    })) ?? [];

  return (
    <div className="flex flex-col gap-4">
      {/* Range Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { val: 7, label: t.historyPage.range7d },
              { val: 14, label: t.historyPage.range14d },
              { val: 30, label: t.historyPage.range30d },
              { val: 90, label: t.historyPage.range90d },
            ] as const
          ).map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setDays(opt.val)}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                days === opt.val
                  ? "coral-gradient text-white shadow-coral"
                  : "bg-white text-slate-600 shadow-sm hover:bg-slate-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top 2 Trend Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="bento-card p-5">
          <h3 className="text-sm font-extrabold text-slate-900">
            {t.historyPage.trendHrSpo2Title}
          </h3>
          {loadingTrends ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              Loading...
            </div>
          ) : trendChartData.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              {t.historyPage.noTrendData}
            </div>
          ) : (
            <div className="mt-3 h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#F26444" }} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[85, 100]}
                    tick={{ fontSize: 11, fill: "#10B981" }}
                  />
                  <Tooltip />
                  <Legend />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="bpm"
                    name="Avg BPM"
                    stroke="#F26444"
                    strokeWidth={2.3}
                    dot={{ r: 3 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="spo2"
                    name="Avg SpO2 Est. (%)"
                    stroke="#10B981"
                    strokeWidth={2.1}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="bento-card p-5">
          <h3 className="text-sm font-extrabold text-slate-900">
            {t.historyPage.trendHrvSqiTitle}
          </h3>
          {loadingTrends ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              Loading...
            </div>
          ) : trendChartData.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              {t.historyPage.noTrendData}
            </div>
          ) : (
            <div className="mt-3 h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="hrv"
                    name="Avg HRV RMSSD (ms)"
                    stroke="#3B82F6"
                    strokeWidth={2.2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="sqi"
                    name="Avg SQI (%)"
                    stroke="#F26444"
                    strokeWidth={2.2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Multi-Session Comparison Tool */}
      <section className="bento-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              {t.historyPage.compareTitle}
            </h3>
            <p className="text-xs text-slate-400">{t.historyPage.compareSub}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCompare()}
            disabled={selectedIds.length < 2 || comparing}
            className="coral-gradient inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-bold text-white shadow-coral transition hover:opacity-95 disabled:opacity-50"
          >
            <GitCompare className="h-3.5 w-3.5" />
            <span>
              {comparing ? t.historyPage.comparingLabel : t.historyPage.compareBtn}
            </span>
          </button>
        </div>

        {/* Selectable Session Pills */}
        <div className="mt-4 flex flex-wrap gap-2">
          {completedSessions.map((s) => {
            const idx = selectedIds.indexOf(s.id);
            const selected = idx >= 0;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleSelectSession(s.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  selected
                    ? "border-coral-400 bg-coral-50 text-coral-600"
                    : "border-slate-200 bg-[#F8FAFC] text-slate-600 hover:bg-white"
                }`}
              >
                <span>{s.title}</span>
                {idx === 0 && (
                  <span className="rounded-full bg-coral-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {t.historyPage.baselineBadge}
                  </span>
                )}
              </button>
            );
          })}
          {completedSessions.length < 2 && (
            <p className="text-xs text-slate-400">{t.historyPage.selectHint}</p>
          )}
        </div>

        {compareError && (
          <p className="mt-3 text-xs font-semibold text-coral-600">{compareError}</p>
        )}

        {compareResult && (
          <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="overflow-x-auto xl:col-span-7">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400">
                    <th className="py-2 pe-3 text-start font-bold">
                      {t.historyPage.colTitle}
                    </th>
                    <th className="px-3 py-2 text-start font-bold">
                      {t.historyPage.colBpm}
                    </th>
                    <th className="px-3 py-2 text-start font-bold">
                      {t.historyPage.colSpo2}
                    </th>
                    <th className="px-3 py-2 text-start font-bold">
                      {t.historyPage.colHrv}
                    </th>
                    <th className="px-3 py-2 text-start font-bold">
                      {t.historyPage.colSqi}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {compareResult.items.map((item) => {
                    const isBase =
                      item.session.id === compareResult.baseline_session_id;
                    const d = item.deltas_vs_baseline;
                    return (
                      <tr key={item.session.id}>
                        <td className="py-2.5 pe-3 font-bold text-slate-900">
                          {item.session.title}
                          {isBase && (
                            <span className="ms-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {t.historyPage.baselineBadge}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <MetricValue className="font-bold text-slate-800">
                            {item.session.avg_bpm !== null
                              ? item.session.avg_bpm.toFixed(1)
                              : "--"}
                          </MetricValue>
                          {!isBase && d.bpm_delta !== null && (
                            <span
                              className={`ms-1.5 text-[11px] font-bold ${
                                d.bpm_delta > 0 ? "text-coral-600" : "text-emerald-600"
                              }`}
                            >
                              <MetricValue>({formatDelta(d.bpm_delta)})</MetricValue>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <MetricValue className="font-bold text-slate-800">
                            {item.session.avg_spo2 !== null
                              ? `${item.session.avg_spo2.toFixed(1)}%`
                              : "--"}
                          </MetricValue>
                          {!isBase && d.spo2_delta !== null && (
                            <span
                              className={`ms-1.5 text-[11px] font-bold ${
                                d.spo2_delta >= 0 ? "text-emerald-600" : "text-coral-600"
                              }`}
                            >
                              <MetricValue>({formatDelta(d.spo2_delta, "%")})</MetricValue>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <MetricValue className="font-bold text-slate-800">
                            {item.session.avg_hrv_rmssd !== null
                              ? `${item.session.avg_hrv_rmssd.toFixed(1)} ms`
                              : "--"}
                          </MetricValue>
                          {!isBase && d.hrv_rmssd_delta !== null && (
                            <span
                              className={`ms-1.5 text-[11px] font-bold ${
                                d.hrv_rmssd_delta >= 0
                                  ? "text-emerald-600"
                                  : "text-coral-600"
                              }`}
                            >
                              <MetricValue>({formatDelta(d.hrv_rmssd_delta)})</MetricValue>
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <MetricValue className="font-bold text-slate-800">
                            {item.session.avg_sqi !== null
                              ? `${Math.round(item.session.avg_sqi)}%`
                              : "--"}
                          </MetricValue>
                          {!isBase && d.sqi_delta !== null && (
                            <span
                              className={`ms-1.5 text-[11px] font-bold ${
                                d.sqi_delta >= 0 ? "text-emerald-600" : "text-coral-600"
                              }`}
                            >
                              <MetricValue>({formatDelta(d.sqi_delta, "%")})</MetricValue>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="xl:col-span-5">
              <p className="mb-2 text-xs font-bold text-slate-600">
                {t.historyPage.compareChartTitle}
              </p>
              <div className="h-56 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748B" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="bpm" name="Avg BPM" fill="#F26444" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="hrv" name="Avg HRV" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="sqi" name="Avg SQI" fill="#10B981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
