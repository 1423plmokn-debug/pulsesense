import React from "react";
import {
  Activity,
  ArrowUpLeft,
  ArrowUpRight,
  FileDown,
  MessageSquare,
  PlayCircle,
  Sparkles,
} from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";
import type { AIAnalysisItem, SessionSummary } from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface AiInsightAndRecentRowProps {
  latestAnalysis: AIAnalysisItem | null;
  recentSessions: SessionSummary[];
  onOpenAiCenter: () => void;
  onOpenAssistant: () => void;
  onOpenReports: () => void;
  onOpenLive: () => void;
  onOpenHistory: () => void;
}

export const AiInsightAndRecentRow: React.FC<AiInsightAndRecentRowProps> = ({
  latestAnalysis,
  recentSessions,
  onOpenAiCenter,
  onOpenAssistant,
  onOpenReports,
  onOpenLive,
  onOpenHistory,
}) => {
  const { t, language, isRtl } = useI18n();
  const ArrowIcon = isRtl ? ArrowUpLeft : ArrowUpRight;

  const snippet = latestAnalysis
    ? latestAnalysis.response_markdown
        .replace(/[#*_`>-]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 145) +
      (latestAnalysis.response_markdown.length > 145 ? "..." : "")
    : null;

  const cards = [0, 1, 2];

  return (
    <div className="flex flex-col gap-4">
      {/* Main PulseSense AI Insight Card */}
      <div className="bento-card p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-800">
            {t.rightColumn.aiInsightTitle}
          </p>
          <button
            type="button"
            onClick={onOpenAiCenter}
            aria-label={t.nav.aiCenter}
            className="rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <ArrowIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FFF1ED] text-coral-500">
              <Sparkles className="h-5 w-5" />
            </span>

            {latestAnalysis && snippet ? (
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    {latestAnalysis.model}
                  </span>
                  <span className="rounded-full bg-coral-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-coral-600">
                    {latestAnalysis.analysis_type.replace("_", " ")}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                  {snippet}
                </p>
              </div>
            ) : (
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  {t.rightColumn.noAiYet}
                </p>
                <button
                  type="button"
                  onClick={onOpenAiCenter}
                  className="mt-1 text-xs font-bold text-coral-600 hover:underline"
                >
                  {t.rightColumn.analyzePrompt}
                </button>
              </div>
            )}
          </div>

          {/* 2 Coral Circular Action Buttons matching Reference Image 2 */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAssistant}
              title={t.rightColumn.openAssistant}
              aria-label={t.rightColumn.openAssistant}
              className="coral-gradient flex h-10 w-10 items-center justify-center rounded-full text-white shadow-coral transition hover:scale-105"
            >
              <MessageSquare className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenReports}
              title={t.rightColumn.exportReports}
              aria-label={t.rightColumn.exportReports}
              className="coral-gradient flex h-10 w-10 items-center justify-center rounded-full text-white shadow-coral transition hover:scale-105"
            >
              <FileDown className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 3 Recent Sessions Mini Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {cards.map((slotIdx) => {
          const session = recentSessions[slotIdx];
          if (!session) {
            return (
              <button
                key={`empty-${slotIdx}`}
                type="button"
                onClick={onOpenLive}
                className="bento-card group flex flex-col justify-between p-4 text-start transition hover:border-coral-200"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-coral-50 text-coral-500 transition group-hover:scale-105">
                    <PlayCircle className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-medium text-slate-400">--</span>
                </div>
                <div className="mt-3">
                  <p className="truncate text-xs font-bold text-slate-800">
                    {t.rightColumn.recentSessionsEmptyTitle}
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    {t.rightColumn.recentSessionsEmptySub}
                  </p>
                </div>
              </button>
            );
          }

          const dateLabel = new Date(session.started_at).toLocaleDateString(
            language === "ar" ? "ar-EG" : "en-US",
            { day: "numeric", month: "short" },
          );

          return (
            <button
              key={session.id}
              type="button"
              onClick={onOpenHistory}
              className="bento-card flex flex-col justify-between p-4 text-start transition hover:border-coral-200"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFF1ED] text-coral-500">
                  <Activity className="h-4 w-4" />
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {dateLabel}
                </span>
              </div>
              <div className="mt-3">
                <p className="truncate text-xs font-bold text-slate-900">
                  {session.title}
                </p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                  <MetricValue>
                    {session.avg_bpm !== null
                      ? `${Math.round(session.avg_bpm)} BPM`
                      : "-- BPM"}
                  </MetricValue>
                  {" · "}
                  <MetricValue>
                    {session.avg_spo2 !== null
                      ? `${session.avg_spo2.toFixed(1)}%`
                      : `SQI ${session.avg_sqi !== null ? Math.round(session.avg_sqi) : 0}%`}
                  </MetricValue>
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
