import React, { useMemo, useState } from "react";
import { ArrowUpLeft, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";
import type { CalendarDaySummary } from "../../types/pulsesense";
import { MetricValue } from "../common/MetricValue";

interface SessionsCalendarCardProps {
  calendar: CalendarDaySummary[];
  onOpenHistory: () => void;
}

export const SessionsCalendarCard: React.FC<SessionsCalendarCardProps> = ({
  calendar,
  onOpenHistory,
}) => {
  const { t, language, isRtl } = useI18n();
  const [windowEndOffset, setWindowEndOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  // Build fallback 14-day dates if API hasn't returned yet
  const daysList = useMemo<CalendarDaySummary[]>(() => {
    if (calendar.length > 0) return calendar;
    const today = new Date();
    return Array.from({ length: 14 }, (_, idx) => {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() - (13 - idx));
      return {
        date: d.toISOString().slice(0, 10),
        session_count: 0,
        avg_bpm: null,
        avg_spo2: null,
      };
    });
  }, [calendar]);

  const maxOffset = Math.max(0, daysList.length - 7);
  const clampedOffset = Math.min(maxOffset, Math.max(0, windowEndOffset));
  const endIdx = daysList.length - clampedOffset;
  const startIdx = Math.max(0, endIdx - 7);
  const visibleDays = daysList.slice(startIdx, endIdx);

  const activeDate =
    selectedDate ??
    [...visibleDays].reverse().find((d) => d.session_count > 0)?.date ??
    visibleDays[visibleDays.length - 1]?.date ??
    "";

  const activeSummary = visibleDays.find((d) => d.date === activeDate);
  const ArrowIcon = isRtl ? ArrowUpLeft : ArrowUpRight;

  return (
    <div className="bento-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-bold text-slate-800">
            {t.rightColumn.sessionsTimelineTitle}
          </h3>
          {activeSummary && activeSummary.session_count > 0 && (
            <span className="rounded-full bg-coral-50 px-2.5 py-0.5 text-[11px] font-semibold text-coral-600">
              <MetricValue>{activeSummary.session_count}</MetricValue>{" "}
              {t.rightColumn.sessionsCountLabel}
              {activeSummary.avg_bpm !== null && (
                <>
                  {" · "}
                  {t.rightColumn.avgLabel}{" "}
                  <MetricValue>{Math.round(activeSummary.avg_bpm)} BPM</MetricValue>
                </>
              )}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenHistory}
          aria-label={t.nav.history}
          className="rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <ArrowIcon className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setWindowEndOffset((o) => Math.min(maxOffset, o + 1))}
          disabled={clampedOffset >= maxOffset}
          aria-label={t.rightColumn.prevDays}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral-50 text-coral-500 transition hover:bg-coral-100 disabled:opacity-40"
        >
          {isRtl ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>

        <div className="grid flex-1 grid-cols-7 gap-1.5">
          {visibleDays.map((day) => {
            const parsed = new Date(`${day.date}T00:00:00Z`);
            const dayNum = parsed.getUTCDate();
            const weekday = parsed.toLocaleDateString(
              language === "ar" ? "ar-EG" : "en-US",
              { weekday: "short", timeZone: "UTC" },
            );
            const isSelected = day.date === activeDate;
            const hasSessions = day.session_count > 0;

            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setSelectedDate(day.date)}
                className={`relative flex flex-col items-center justify-center rounded-2xl py-2.5 text-center transition-all ${
                  isSelected
                    ? "coral-gradient text-white shadow-coral"
                    : "bg-transparent text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="text-sm font-bold leading-none">{dayNum}</span>
                <span
                  className={`mt-1 text-[11px] font-medium ${
                    isSelected ? "text-white/90" : "text-slate-400"
                  }`}
                >
                  {weekday}
                </span>
                {hasSessions && (
                  <span
                    className={`mt-1 h-1.5 w-1.5 rounded-full ${
                      isSelected ? "bg-white" : "bg-coral-500"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setWindowEndOffset((o) => Math.max(0, o - 1))}
          disabled={clampedOffset <= 0}
          aria-label={t.rightColumn.nextDays}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral-50 text-coral-500 transition hover:bg-coral-100 disabled:opacity-40"
        >
          {isRtl ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
};
