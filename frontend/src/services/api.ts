import type {
  ActiveSessionResponse,
  AIAnalysisItem,
  AIAnalysisListResponse,
  AIAnalyzeRequest,
  AIChatRequest,
  AIChatResponse,
  AIConversationDeleteResponse,
  AIConversationDetailResponse,
  AIConversationListResponse,
  AIErrorPayload,
  AIStatusResponse,
  AITestConnectionResponse,
  AnalyticsCalendarResponse,
  AnalyticsCompareResponse,
  AnalyticsOverviewResponse,
  AnalyticsTrendsResponse,
  DeviceConnectRequest,
  DeviceLogsResponse,
  DeviceStatusResponse,
  GeneratedReportItem,
  HealthResponse,
  ReportDeleteResponse,
  ReportGenerateRequest,
  ReportListResponse,
  SerialPortInfo,
  SessionDeleteResponse,
  SessionDetailResponse,
  SessionListResponse,
  SessionPPGResponse,
  SessionSummary,
  SettingsResponse,
} from "../types/pulsesense";

export class ApiRequestError extends Error {
  status: number;
  detail: string;
  errorCode?: string;
  provider?: string;
  retryable?: boolean;

  constructor(
    status: number,
    detail: string,
    extra?: { errorCode?: string; provider?: string; retryable?: boolean },
  ) {
    super(detail);
    this.status = status;
    this.detail = detail;
    this.errorCode = extra?.errorCode;
    this.provider = extra?.provider;
    this.retryable = extra?.retryable;
  }

  toAIErrorPayload(): AIErrorPayload {
    return {
      status: this.status,
      error_code: this.errorCode ?? `HTTP_${this.status}`,
      detail: this.detail,
      provider: this.provider,
      retryable: this.retryable,
    };
  }
}

export function extractAIError(err: unknown): AIErrorPayload {
  if (err instanceof ApiRequestError) {
    return err.toAIErrorPayload();
  }
  return {
    status: 0,
    error_code: "AI_NETWORK_ERROR",
    detail: err instanceof Error ? err.message : "Unexpected network error",
    provider: "gemini",
    retryable: true,
  };
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    let errorCode: string | undefined;
    let provider: string | undefined;
    let retryable: boolean | undefined;

    try {
      const errBody = (await response.json()) as {
        detail?: string;
        error_code?: string;
        provider?: string;
        retryable?: boolean;
      };
      if (errBody?.detail) detail = errBody.detail;
      if (errBody?.error_code) errorCode = errBody.error_code;
      if (errBody?.provider) provider = errBody.provider;
      if (typeof errBody?.retryable === "boolean") retryable = errBody.retryable;
    } catch {
      // keep HTTP status fallback
    }
    throw new ApiRequestError(response.status, detail, {
      errorCode,
      provider,
      retryable,
    });
  }

  return (await response.json()) as T;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>("/api/health"),

  // Device APIs
  listSerialPorts: () => requestJson<SerialPortInfo[]>("/api/device/ports"),

  getDeviceStatus: () => requestJson<DeviceStatusResponse>("/api/device/status"),

  connectDevice: (payload: DeviceConnectRequest) =>
    requestJson<DeviceStatusResponse>("/api/device/connect", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  disconnectDevice: () =>
    requestJson<DeviceStatusResponse>("/api/device/disconnect", {
      method: "POST",
    }),

  getDeviceLogs: (limit = 50, level?: string) => {
    const sp = new URLSearchParams({ limit: String(limit) });
    if (level && level !== "ALL") sp.set("level", level);
    return requestJson<DeviceLogsResponse>(`/api/device/logs?${sp.toString()}`);
  },

  // Session APIs
  startSession: (payload?: { title?: string | null; notes?: string | null }) =>
    requestJson<SessionSummary>("/api/sessions/start", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  pauseSession: (sessionId: string) =>
    requestJson<SessionSummary>(`/api/sessions/${sessionId}/pause`, {
      method: "POST",
    }),

  resumeSession: (sessionId: string) =>
    requestJson<SessionSummary>(`/api/sessions/${sessionId}/resume`, {
      method: "POST",
    }),

  stopSession: (sessionId: string) =>
    requestJson<SessionSummary>(`/api/sessions/${sessionId}/stop`, {
      method: "POST",
    }),

  getActiveSession: () =>
    requestJson<ActiveSessionResponse>("/api/sessions/active"),

  listSessions: (params?: {
    limit?: number;
    offset?: number;
    date?: string;
    status?: string;
    search?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.limit !== undefined) sp.set("limit", String(params.limit));
    if (params?.offset !== undefined) sp.set("offset", String(params.offset));
    if (params?.date) sp.set("date", params.date);
    if (params?.status) sp.set("status", params.status);
    if (params?.search) sp.set("search", params.search);
    const qs = sp.toString();
    return requestJson<SessionListResponse>(`/api/sessions${qs ? `?${qs}` : ""}`);
  },

  getSessionDetail: (sessionId: string) =>
    requestJson<SessionDetailResponse>(`/api/sessions/${sessionId}`),

  getSessionPpg: (sessionId: string, maxPoints = 1200) =>
    requestJson<SessionPPGResponse>(
      `/api/sessions/${sessionId}/ppg?max_points=${maxPoints}`,
    ),

  updateSession: (
    sessionId: string,
    payload: { title?: string; notes?: string },
  ) =>
    requestJson<SessionSummary>(`/api/sessions/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteSession: (sessionId: string) =>
    requestJson<SessionDeleteResponse>(`/api/sessions/${sessionId}`, {
      method: "DELETE",
    }),

  // Analytics APIs
  getAnalyticsOverview: () =>
    requestJson<AnalyticsOverviewResponse>("/api/analytics/overview"),

  getAnalyticsTrends: (days = 30) =>
    requestJson<AnalyticsTrendsResponse>(`/api/analytics/trends?days=${days}`),

  getAnalyticsCalendar: (days = 14) =>
    requestJson<AnalyticsCalendarResponse>(`/api/analytics/calendar?days=${days}`),

  compareSessions: (sessionIds: string[]) =>
    requestJson<AnalyticsCompareResponse>("/api/analytics/compare", {
      method: "POST",
      body: JSON.stringify({ session_ids: sessionIds }),
    }),

  // AI APIs
  getAIStatus: () => requestJson<AIStatusResponse>("/api/ai/status"),

  testAIConnection: () =>
    requestJson<AITestConnectionResponse>("/api/ai/test-connection", {
      method: "POST",
    }),

  analyzeSession: (payload: AIAnalyzeRequest) =>
    requestJson<AIAnalysisItem>("/api/ai/analyze", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listAIAnalyses: (sessionIdOrLimit?: string | number, limit = 50) => {
    const sp = new URLSearchParams();
    if (typeof sessionIdOrLimit === "number") {
      sp.set("limit", String(sessionIdOrLimit));
    } else {
      if (sessionIdOrLimit) sp.set("session_id", sessionIdOrLimit);
      sp.set("limit", String(limit));
    }
    return requestJson<AIAnalysisListResponse>(`/api/ai/analyses?${sp.toString()}`);
  },

  getAIAnalysis: (analysisId: string) =>
    requestJson<AIAnalysisItem>(`/api/ai/analyses/${analysisId}`),

  sendAIChat: (payload: AIChatRequest) =>
    requestJson<AIChatResponse>("/api/ai/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listAIConversations: () =>
    requestJson<AIConversationListResponse>("/api/ai/conversations"),

  getAIConversation: (conversationId: string) =>
    requestJson<AIConversationDetailResponse>(
      `/api/ai/conversations/${conversationId}`,
    ),

  deleteAIConversation: (conversationId: string) =>
    requestJson<AIConversationDeleteResponse>(
      `/api/ai/conversations/${conversationId}`,
      { method: "DELETE" },
    ),

  // Reports APIs
  generateReport: (payload: ReportGenerateRequest) =>
    requestJson<GeneratedReportItem>("/api/reports/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listReports: (sessionId?: string) => {
    const sp = new URLSearchParams();
    if (sessionId) sp.set("session_id", sessionId);
    const qs = sp.toString();
    return requestJson<ReportListResponse>(`/api/reports${qs ? `?${qs}` : ""}`);
  },

  getReportDownloadUrl: (reportId: string) =>
    `/api/reports/${reportId}/download`,

  deleteReport: (reportId: string) =>
    requestJson<ReportDeleteResponse>(`/api/reports/${reportId}`, {
      method: "DELETE",
    }),

  // Settings APIs
  getSettings: () => requestJson<SettingsResponse>("/api/settings"),

  updateSettings: (settingsPayload: Record<string, string | number | boolean>) =>
    requestJson<SettingsResponse>("/api/settings", {
      method: "PUT",
      body: JSON.stringify({ settings: settingsPayload }),
    }),
};
