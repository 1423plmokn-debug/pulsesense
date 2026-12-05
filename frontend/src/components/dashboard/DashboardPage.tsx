import React, { useEffect, useState } from "react";
import { api } from "../../services/api";
import type { LiveStreamState } from "../../hooks/useLiveStream";
import type {
  AIAnalysisItem,
  AnalyticsCalendarResponse,
  AnalyticsOverviewResponse,
  NavigateHandler,
} from "../../types/pulsesense";
import { AiInsightAndRecentRow } from "./AiInsightAndRecentRow";
import { HeroHeartCard } from "./HeroHeartCard";
import { LivePpgCanvasCard } from "./LivePpgCanvasCard";
import { MiniMetricCards } from "./MiniMetricCards";
import { QualityMatrixAndConfidenceRow } from "./QualityMatrixAndConfidenceRow";
import { RhythmStabilityCard } from "./RhythmStabilityCard";
import { SessionsCalendarCard } from "./SessionsCalendarCard";

interface DashboardPageProps {
  liveStream: LiveStreamState;
  onNavigate: NavigateHandler;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  liveStream,
  onNavigate,
}) => {
  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [calendarData, setCalendarData] = useState<AnalyticsCalendarResponse | null>(
    null,
  );
  const [latestAnalysis, setLatestAnalysis] = useState<AIAnalysisItem | null>(null);

  useEffect(() => {
    let active = true;

    const loadDashboardData = async () => {
      const [ovRes, calRes, aiRes] = await Promise.allSettled([
        api.getAnalyticsOverview(),
        api.getAnalyticsCalendar(14),
        api.listAIAnalyses(1),
      ]);

      if (!active) return;
      if (ovRes.status === "fulfilled") setOverview(ovRes.value);
      if (calRes.status === "fulfilled") setCalendarData(calRes.value);
      if (aiRes.status === "fulfilled") {
        setLatestAnalysis(aiRes.value.analyses[0] ?? null);
      }
    };

    void loadDashboardData();
    const timer = window.setInterval(() => {
      void loadDashboardData();
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Merge live streaming SQI history with historical SQI points from overview
  const combinedSqiHistory =
    liveStream.sqiSamples.length > 0
      ? liveStream.sqiSamples
      : overview?.recent_sqi_points ?? [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT COLUMN (~42-45% width): 3 Mini Cards + Hero 2.5D Heart Card */}
      <div className="flex flex-col gap-4 lg:col-span-5">
        <MiniMetricCards
          metrics={liveStream.metrics}
          connected={liveStream.device.connected}
        />
        <HeroHeartCard
          metrics={liveStream.metrics}
          connected={liveStream.device.connected}
        />
      </div>

      {/* RIGHT COLUMN (~55-58% width): Wave + Stability | SQI Matrix + Confidence | Calendar | AI + Recent */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <LivePpgCanvasCard
            metrics={liveStream.metrics}
            connected={liveStream.device.connected}
            waveformRef={liveStream.waveformRef}
            waveformTick={liveStream.waveformTick}
          />
          <RhythmStabilityCard
            metrics={liveStream.metrics}
            connected={liveStream.device.connected}
          />
        </div>

        <QualityMatrixAndConfidenceRow
          metrics={liveStream.metrics}
          connected={liveStream.device.connected}
          sqiHistory={combinedSqiHistory}
          onNavigateLive={() => onNavigate("live")}
        />

        <SessionsCalendarCard
          calendar={calendarData?.calendar ?? []}
          onOpenHistory={() => onNavigate("history")}
        />

        <AiInsightAndRecentRow
          latestAnalysis={latestAnalysis}
          recentSessions={overview?.recent_sessions ?? []}
          onOpenAiCenter={() =>
            onNavigate("ai-center", {
              sessionId: overview?.latest_session?.id ?? null,
            })
          }
          onOpenAssistant={() =>
            onNavigate("ai-assistant", {
              sessionId: overview?.latest_session?.id ?? null,
            })
          }
          onOpenReports={() =>
            onNavigate("reports", {
              sessionId: overview?.latest_session?.id ?? null,
            })
          }
          onOpenLive={() => onNavigate("live")}
          onOpenHistory={() => onNavigate("history")}
        />
      </div>
    </div>
  );
};
