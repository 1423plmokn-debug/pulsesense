import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AIErrorAlert } from "../components/common/AIErrorAlert";
import { SafeMarkdown } from "../components/common/SafeMarkdown";
import { useI18n } from "../i18n/I18nContext";
import { api, extractAIError } from "../services/api";
import type {
  AIAnalysisItem,
  AIAnalysisType,
  AIErrorPayload,
  AIStatusResponse,
  NavigateHandler,
  SessionSummary,
} from "../types/pulsesense";

interface AICenterPageProps {
  initialSessionId?: string | null;
  onNavigate: NavigateHandler;
}

export const AICenterPage: React.FC<AICenterPageProps> = ({
  initialSessionId,
  onNavigate,
}) => {
  const { t, language } = useI18n();

  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [analysisType, setAnalysisType] =
    useState<AIAnalysisType>("session_summary");
  const [outputLang, setOutputLang] = useState<"en" | "ar">(language);
  const [forceRefresh, setForceRefresh] = useState(false);

  const [running, setRunning] = useState(false);
  const [aiError, setAiError] = useState<AIErrorPayload | null>(null);

  const [analyses, setAnalyses] = useState<AIAnalysisItem[]>([]);
  const [archiveFilterSessionId, setArchiveFilterSessionId] = useState<string>("");
  const [selectedAnalysis, setSelectedAnalysis] = useState<AIAnalysisItem | null>(
    null,
  );
  const [showSourceJson, setShowSourceJson] = useState(false);

  useEffect(() => {
    setOutputLang(language);
  }, [language]);

  const loadStatusAndSessions = useCallback(async () => {
    const [statusRes, sessRes] = await Promise.allSettled([
      api.getAIStatus(),
      api.listSessions({ status: "completed", limit: 50 }),
    ]);

    if (statusRes.status === "fulfilled") {
      setAiStatus(statusRes.value);
    }
    if (sessRes.status === "fulfilled") {
      const list = sessRes.value.sessions;
      setSessions(list);
      if (initialSessionId && list.some((s) => s.id === initialSessionId)) {
        setSelectedSessionId(initialSessionId);
      } else if (list.length > 0) {
        setSelectedSessionId((prev) =>
          prev && list.some((s) => s.id === prev) ? prev : list[0].id,
        );
      }
    }
  }, [initialSessionId]);

  const loadAnalyses = useCallback(async (filterSid: string) => {
    try {
      const res = await api.listAIAnalyses(filterSid || undefined, 50);
      setAnalyses(res.analyses);
      setSelectedAnalysis((prev) => {
        if (prev && res.analyses.some((a) => a.id === prev.id)) {
          return prev;
        }
        return res.analyses[0] ?? null;
      });
    } catch {
      // keep existing list
    }
  }, []);

  useEffect(() => {
    void loadStatusAndSessions();
  }, [loadStatusAndSessions]);

  useEffect(() => {
    void loadAnalyses(archiveFilterSessionId);
  }, [archiveFilterSessionId, loadAnalyses]);

  const handleRunAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId) return;

    setRunning(true);
    setAiError(null);
    try {
      const result = await api.analyzeSession({
        session_id: selectedSessionId,
        analysis_type: analysisType,
        language: outputLang,
        force_refresh: forceRefresh,
      });
      setSelectedAnalysis(result);
      setShowSourceJson(false);
      await loadAnalyses(archiveFilterSessionId);
    } catch (err) {
      setAiError(extractAIError(err));
    } finally {
      setRunning(false);
    }
  };

  const sessionTitleById = new Map(sessions.map((s) => [s.id, s.title]));

  const analysisTypeLabels: Record<AIAnalysisType, string> = {
    session_summary: t.aiCenter.typeSessionSummary,
    anomaly_review: t.aiCenter.typeAnomalyReview,
    baseline_comparison: t.aiCenter.typeBaselineComparison,
  };

  let formattedSourceJson = selectedAnalysis?.input_summary_json ?? "";
  if (formattedSourceJson) {
    try {
      formattedSourceJson = JSON.stringify(
        JSON.parse(formattedSourceJson),
        null,
        2,
      );
    } catch {
      // leave raw string
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* A. Top AI Status & Run Analysis Card */}
      <section className="bento-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              {t.aiCenter.title}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">{t.aiCenter.subtitle}</p>
          </div>

          {aiStatus && (
            aiStatus.configured ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-700">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>
                  {t.aiCenter.geminiReady}: {aiStatus.model}
                </span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate("settings", { subTab: "settings" })}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{t.aiCenter.geminiNotConfigured}</span>
              </button>
            )
          )}
        </div>

        {sessions.length === 0 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <span className="font-semibold text-slate-600">
              {t.aiCenter.noCompletedSessions}
            </span>
            <button
              type="button"
              onClick={() => onNavigate("live")}
              className="coral-gradient rounded-full px-4 py-1.5 text-xs font-bold text-white shadow-coral"
            >
              {t.aiCenter.goRecordSession}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleRunAnalysis(e)} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Session Selector */}
              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.aiCenter.selectSessionLabel}
                </label>
                <select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:border-coral-400 focus:bg-white focus:outline-none"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} (
                      {s.avg_bpm !== null ? `${Math.round(s.avg_bpm)} BPM` : "-- BPM"}
                      )
                    </option>
                  ))}
                </select>
              </div>

              {/* Analysis Type Pills */}
              <div className="lg:col-span-5">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.aiCenter.analysisTypeLabel}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      "session_summary",
                      "anomaly_review",
                      "baseline_comparison",
                    ] as AIAnalysisType[]
                  ).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setAnalysisType(kind)}
                      className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
                        analysisType === kind
                          ? "coral-gradient text-white shadow-coral"
                          : "border border-slate-200 bg-[#F8FAFC] text-slate-600 hover:bg-white"
                      }`}
                    >
                      {analysisTypeLabels[kind]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Output Language Toggle */}
              <div className="lg:col-span-3">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.aiCenter.outputLanguageLabel}
                </label>
                <div className="inline-flex rounded-full border border-slate-200 bg-[#F8FAFC] p-1">
                  {(["en", "ar"] as const).map((langOpt) => (
                    <button
                      key={langOpt}
                      type="button"
                      onClick={() => setOutputLang(langOpt)}
                      className={`rounded-full px-4 py-1 text-xs font-bold transition ${
                        outputLang === langOpt
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {langOpt === "en" ? "English" : "العربية"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                <input
                  type="checkbox"
                  checked={forceRefresh}
                  onChange={(e) => setForceRefresh(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-coral-500 focus:ring-coral-400"
                />
                <span>{t.aiCenter.forceRefreshLabel}</span>
              </label>

              <button
                type="submit"
                disabled={running || !selectedSessionId}
                className="coral-gradient inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95 disabled:opacity-60"
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>
                  {running
                    ? t.aiCenter.runningAnalysisBtn
                    : t.aiCenter.runAnalysisBtn}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Dedicated Error Banner */}
        {aiError && (
          <div className="mt-4">
            <AIErrorAlert error={aiError} onNavigate={onNavigate} />
          </div>
        )}
      </section>

      {/* B. Two-Column Archive & Detail Viewer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Column (~38%): Archive List */}
        <section className="bento-card flex flex-col p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              {t.aiCenter.archiveTitle}
            </h2>
            <select
              value={archiveFilterSessionId}
              onChange={(e) => setArchiveFilterSessionId(e.target.value)}
              className="max-w-[190px] rounded-full border border-slate-200 bg-[#F8FAFC] px-3 py-1 text-[11px] font-semibold text-slate-700 focus:outline-none"
            >
              <option value="">{t.aiCenter.allSessionsFilter}</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 flex max-h-[540px] flex-col gap-2.5 overflow-y-auto pe-1">
            {analyses.length === 0 ? (
              <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                {t.aiCenter.emptyArchive}
              </div>
            ) : (
              analyses.map((item) => {
                const isSelected = selectedAnalysis?.id === item.id;
                const matchedTitle =
                  (item.session_id && sessionTitleById.get(item.session_id)) ||
                  item.session_id?.slice(0, 8) ||
                  "--";
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedAnalysis(item);
                      setShowSourceJson(false);
                    }}
                    className={`rounded-2xl border p-3.5 text-start transition ${
                      isSelected
                        ? "border-coral-300 bg-[#FFF7F5] shadow-sm"
                        : "border-slate-100 bg-[#F8FAFC] hover:border-coral-200 hover:bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-coral-50 px-2.5 py-0.5 text-[10px] font-bold text-coral-600">
                        {analysisTypeLabels[item.analysis_type as AIAnalysisType] ??
                          item.analysis_type}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500 shadow-sm">
                          {item.language}
                        </span>
                        <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {item.model}
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 truncate text-xs font-bold text-slate-900">
                      {matchedTitle}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      <span>
                        {new Date(item.created_at).toLocaleString(
                          language === "ar" ? "ar-EG" : "en-US",
                        )}
                      </span>
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Column (~62%): Selected Analysis Detail */}
        <section className="bento-card flex flex-col justify-between p-5 lg:col-span-7">
          {!selectedAnalysis ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-coral-50 text-coral-500">
                <Sparkles className="h-6 w-6" />
              </span>
              <p className="max-w-sm text-xs font-semibold text-slate-500">
                {t.aiCenter.selectAnalysisHint}
              </p>
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="coral-gradient rounded-full px-3 py-1 text-[11px] font-bold text-white">
                    {analysisTypeLabels[
                      selectedAnalysis.analysis_type as AIAnalysisType
                    ] ?? selectedAnalysis.analysis_type}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    {selectedAnalysis.model}
                  </span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                    {selectedAnalysis.cached
                      ? t.aiCenter.cachedBadge
                      : t.aiCenter.freshBadge}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(selectedAnalysis.created_at).toLocaleString(
                    language === "ar" ? "ar-EG" : "en-US",
                  )}
                </span>
              </div>

              <div
                dir={selectedAnalysis.language === "ar" ? "rtl" : "ltr"}
                className="mt-4 rounded-2xl bg-[#FAFCFF] p-4"
              >
                <SafeMarkdown content={selectedAnalysis.response_markdown} />
              </div>

              {/* Collapsible Verified Source JSON Inspector */}
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setShowSourceJson((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-[#F8FAFC] px-3.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-white"
                >
                  {showSourceJson ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  <span>{t.aiCenter.verifiedSourceToggle}</span>
                </button>

                {showSourceJson && (
                  <pre
                    dir="ltr"
                    className="mt-2 max-h-72 overflow-auto rounded-2xl border border-slate-200 bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-emerald-300"
                  >
                    {formattedSourceJson}
                  </pre>
                )}
              </div>
            </div>
          )}

          <div className="mt-5 rounded-2xl border border-coral-100 bg-[#FFF7F5] px-4 py-2.5 text-[11px] font-medium text-slate-600">
            {t.aiCommon.disclaimerNotice}
          </div>
        </section>
      </div>
    </div>
  );
};
