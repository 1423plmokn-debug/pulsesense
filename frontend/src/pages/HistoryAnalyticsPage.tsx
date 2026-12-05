import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Eye,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AnalyticsComparisonView } from "../components/history/AnalyticsComparisonView";
import { SessionDetailView } from "../components/history/SessionDetailView";
import { MetricValue } from "../components/common/MetricValue";
import { useI18n } from "../i18n/I18nContext";
import { api } from "../services/api";
import type { NavigateHandler, SessionSummary } from "../types/pulsesense";

interface HistoryAnalyticsPageProps {
  onNavigate: NavigateHandler;
}

function formatDurationMmSs(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const HistoryAnalyticsPage: React.FC<HistoryAnalyticsPageProps> = ({
  onNavigate,
}) => {
  const { t, language } = useI18n();
  const [subTab, setSubTab] = useState<"history" | "analytics">("history");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.listSessions({
        limit: 50,
        search: searchQuery.trim() || undefined,
        date: dateFilter || undefined,
      });
      setSessions(res.sessions);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load sessions");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, dateFilter]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleDeleteSession = async (id: string) => {
    setDeletingId(id);
    setErrorMsg(null);
    try {
      await api.deleteSession(id);
      setConfirmDeleteId(null);
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete session");
    } finally {
      setDeletingId(null);
    }
  };

  const completedSessions = sessions.filter((s) => s.status === "completed");

  return (
    <div className="flex flex-col gap-4">
      {/* Top Segmented Pill Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-white/80 bg-white/90 p-1 shadow-bento">
          <button
            type="button"
            onClick={() => {
              setSubTab("history");
              setSelectedSessionId(null);
            }}
            className={`rounded-full px-5 py-2 text-xs font-bold transition ${
              subTab === "history"
                ? "coral-gradient text-white shadow-coral"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.historyPage.tabHistory}
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("analytics");
              setSelectedSessionId(null);
            }}
            className={`rounded-full px-5 py-2 text-xs font-bold transition ${
              subTab === "analytics"
                ? "coral-gradient text-white shadow-coral"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {t.historyPage.tabAnalytics}
          </button>
        </div>
      </div>

      {subTab === "analytics" ? (
        <AnalyticsComparisonView completedSessions={completedSessions} />
      ) : selectedSessionId ? (
        <SessionDetailView
          sessionId={selectedSessionId}
          onBack={() => setSelectedSessionId(null)}
          onNavigate={onNavigate}
          onSessionUpdated={() => void loadSessions()}
        />
      ) : (
        <>
          {/* Filter Bar */}
          <section className="bento-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.historyPage.searchPlaceholder}
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] py-2 pe-4 ps-10 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-coral-400 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-medium text-slate-700 focus:border-coral-400 focus:bg-white focus:outline-none"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter("")}
                    aria-label={t.historyPage.clearDate}
                    className="rounded-full bg-slate-100 p-1.5 text-slate-500 hover:bg-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void loadSessions()}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin text-coral-500" : ""}`}
                />
                <span>{t.historyPage.refresh}</span>
              </button>
            </div>

            {errorMsg && (
              <p className="mt-2 text-xs font-semibold text-coral-600">{errorMsg}</p>
            )}
          </section>

          {/* Session Table or Empty State */}
          {!loading && sessions.length === 0 ? (
            <section className="bento-card flex min-h-[340px] flex-col items-center justify-center p-10 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-coral-50 text-coral-500">
                <Activity className="h-6 w-6" />
              </span>
              <h2 className="text-lg font-extrabold text-slate-900">
                {t.historyPage.emptyTitle}
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                {t.historyPage.emptyDesc}
              </p>
              <button
                type="button"
                onClick={() => onNavigate("live")}
                className="coral-gradient mt-5 rounded-full px-5 py-2.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95"
              >
                {t.historyPage.goToLive}
              </button>
            </section>
          ) : (
            <section className="bento-card overflow-hidden p-4">
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400">
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colDate}</th>
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colTitle}</th>
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colMode}</th>
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colDuration}</th>
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colBpm}</th>
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colSpo2}</th>
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colHrv}</th>
                      <th className="px-3 py-2.5 text-start">{t.historyPage.colSqi}</th>
                      <th className="px-3 py-2.5 text-end">{t.historyPage.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sessions.map((s) => {
                      const sqiVal = s.avg_sqi !== null ? Math.round(s.avg_sqi) : null;
                      const sqiPillClass =
                        sqiVal === null
                          ? "bg-slate-100 text-slate-500"
                          : sqiVal >= 80
                            ? "bg-emerald-50 text-emerald-700"
                            : sqiVal >= 50
                              ? "bg-amber-50 text-amber-800"
                              : "bg-coral-50 text-coral-600";

                      const dateStr = new Date(s.started_at).toLocaleString(
                        language === "ar" ? "ar-EG" : "en-US",
                        {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        },
                      );

                      return (
                        <tr
                          key={s.id}
                          className="transition hover:bg-slate-50/70"
                        >
                          <td className="whitespace-nowrap px-3 py-3 text-slate-500">
                            {dateStr}
                          </td>
                          <td className="max-w-[210px] px-3 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedSessionId(s.id)}
                              className="truncate text-start font-bold text-slate-900 hover:text-coral-600"
                            >
                              {s.title}
                            </button>
                            {s.notes && (
                              <p className="truncate text-[11px] text-slate-400">
                                {s.notes}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                              {s.source_mode === "serial"
                                ? t.historyPage.serialBadge
                                : t.historyPage.simulatorBadge}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-mono font-semibold text-slate-700">
                            <MetricValue>{formatDurationMmSs(s.duration_sec)}</MetricValue>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <MetricValue className="font-bold text-slate-900">
                              {s.avg_bpm !== null ? s.avg_bpm.toFixed(1) : "--"}
                            </MetricValue>
                            {s.min_bpm !== null && s.max_bpm !== null && (
                              <span className="block text-[10px] text-slate-400">
                                <MetricValue>
                                  {Math.round(s.min_bpm)}–{Math.round(s.max_bpm)}
                                </MetricValue>
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-bold text-slate-800">
                            <MetricValue>
                              {s.avg_spo2 !== null ? `${s.avg_spo2.toFixed(1)}%` : "--"}
                            </MetricValue>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-semibold text-slate-700">
                            <MetricValue>
                              {s.avg_hrv_rmssd !== null
                                ? `${s.avg_hrv_rmssd.toFixed(1)} ms`
                                : "--"}
                            </MetricValue>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${sqiPillClass}`}
                            >
                              <MetricValue>
                                {sqiVal !== null ? `${sqiVal}%` : "--"}
                              </MetricValue>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-end">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedSessionId(s.id)}
                                className="inline-flex items-center gap-1 rounded-full bg-[#FFF1ED] px-3 py-1 text-[11px] font-bold text-coral-600 transition hover:bg-coral-100"
                              >
                                <Eye className="h-3 w-3" />
                                <span>{t.historyPage.viewDetails}</span>
                              </button>

                              {confirmDeleteId === s.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={deletingId === s.id}
                                    onClick={() => void handleDeleteSession(s.id)}
                                    className="rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700"
                                  >
                                    {t.historyPage.confirmDelete}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200"
                                  >
                                    {t.historyPage.cancelDelete}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(s.id)}
                                  aria-label={t.historyPage.deleteBtn}
                                  className="rounded-full p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
