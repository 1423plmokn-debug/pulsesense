export type DeviceMode = "simulator" | "serial";

export type SensorStatus =
  | "disconnected"
  | "connected"
  | "streaming"
  | "no_finger"
  | "error";

export type SignalState =
  | "optimal"
  | "acceptable"
  | "unstable"
  | "no_finger"
  | "sensor_error"
  | "disconnected";

export type SimulatorScenario =
  | "normal"
  | "elevated"
  | "motion_artifact"
  | "no_finger";

export type NavTabId =
  | "dashboard"
  | "live"
  | "history"
  | "ai-center"
  | "ai-assistant"
  | "reports"
  | "settings";

export interface NavigateOptions {
  sessionId?: string | null;
  subTab?: "device" | "settings";
}

export type NavigateHandler = (tab: NavTabId, options?: NavigateOptions) => void;

export interface HealthResponse {
  status: string;
  app_name: string;
  version: string;
  database: {
    connected: boolean;
    journal_mode: string;
    foreign_keys: boolean;
    tables_count: number;
  };
  timestamp_utc: string;
  disclaimer: string;
}

export interface SerialPortInfo {
  port: string;
  description: string;
  hwid: string;
  manufacturer: string | null;
  is_ch340_likely: boolean;
}

export interface DeviceStatusResponse {
  connected: boolean;
  mode: DeviceMode;
  port: string | null;
  baud_rate: number;
  scenario: string;
  sensor_status: SensorStatus;
  packets_per_sec: number;
  parse_error_count: number;
  last_packet_ts_ms: number | null;
  last_error: string | null;
}

export interface DeviceConnectRequest {
  mode: DeviceMode;
  port?: string | null;
  baud_rate?: number;
  scenario?: SimulatorScenario;
}

export interface DeviceLogItem {
  id: number;
  level: string;
  source: string;
  message: string;
  details_json: string | null;
  created_at: string;
}

export interface DeviceLogsResponse {
  logs: DeviceLogItem[];
  total: number;
}

export interface MetricPoint {
  id: number;
  session_id: string;
  timestamp_ms: number;
  elapsed_sec: number;
  bpm: number | null;
  spo2: number | null;
  hrv_rmssd: number | null;
  ibi_ms: number | null;
  perfusion_index: number | null;
  sqi: number;
  finger_detected: boolean;
  is_valid: boolean;
  signal_state: SignalState;
}

export interface SessionSummary {
  id: string;
  title: string;
  source_mode: string;
  started_at: string;
  ended_at: string | null;
  duration_sec: number;
  status: string;
  avg_bpm: number | null;
  min_bpm: number | null;
  max_bpm: number | null;
  avg_spo2: number | null;
  avg_hrv_rmssd: number | null;
  avg_hrv_sdnn: number | null;
  avg_perfusion_index: number | null;
  avg_sqi: number | null;
  valid_sample_ratio: number | null;
  notes: string | null;
  created_at: string;
  elapsed_sec: number | null;
}

export interface ActiveSessionResponse {
  active_session: SessionSummary | null;
}

export interface SessionDetailResponse extends SessionSummary {
  metrics: MetricPoint[];
}

export interface SessionListResponse {
  sessions: SessionSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface PPGReplayPoint {
  ts_ms: number;
  elapsed_sec: number;
  red: number;
  ir: number;
  wave: number;
}

export interface SessionPPGResponse {
  session_id: string;
  sample_rate_hz: number;
  total_samples: number;
  returned_samples: number;
  points: PPGReplayPoint[];
}

export interface SessionDeleteResponse {
  deleted: boolean;
  session_id: string;
}

export interface AnalyticsOverviewResponse {
  total_completed_sessions: number;
  latest_session: SessionSummary | null;
  seven_day_averages: {
    avg_bpm: number | null;
    avg_spo2: number | null;
    avg_hrv_rmssd: number | null;
    avg_sqi: number | null;
  };
  recent_sessions: SessionSummary[];
  recent_sqi_points: number[];
}

export interface TrendPoint {
  session_id: string;
  title: string;
  started_at: string;
  duration_sec: number;
  avg_bpm: number | null;
  avg_spo2: number | null;
  avg_hrv_rmssd: number | null;
  avg_sqi: number | null;
  avg_perfusion_index: number | null;
}

export interface AnalyticsTrendsResponse {
  days: number;
  points: TrendPoint[];
}

export interface CalendarDaySummary {
  date: string;
  session_count: number;
  avg_bpm: number | null;
  avg_spo2: number | null;
}

export interface AnalyticsCalendarResponse {
  days: number;
  calendar: CalendarDaySummary[];
}

export interface ComparisonDelta {
  bpm_delta: number | null;
  spo2_delta: number | null;
  hrv_rmssd_delta: number | null;
  sqi_delta: number | null;
  perfusion_index_delta: number | null;
  duration_delta_sec: number | null;
}

export interface ComparedSessionItem {
  session: SessionSummary;
  deltas_vs_baseline: ComparisonDelta;
}

export interface AnalyticsCompareResponse {
  baseline_session_id: string;
  items: ComparedSessionItem[];
}

export type AIAnalysisType =
  | "session_summary"
  | "anomaly_review"
  | "baseline_comparison";

export interface AIStatusResponse {
  configured: boolean;
  provider: string;
  model: string;
  disclaimer: string;
}

export interface AITestConnectionResponse {
  connected: boolean;
  provider: string;
  model: string;
  latency_ms: number;
}

export interface AIAnalyzeRequest {
  session_id: string;
  analysis_type: AIAnalysisType;
  language: "en" | "ar";
  force_refresh?: boolean;
}

export interface AIAnalysisItem {
  id: string;
  session_id: string | null;
  analysis_type: string;
  provider: string;
  model: string;
  language: string;
  input_summary_json: string;
  response_json: string | null;
  response_markdown: string;
  created_at: string;
  cached: boolean;
}

export interface AIAnalysisListResponse {
  analyses: AIAnalysisItem[];
  total: number;
}

export interface AIChatRequest {
  message: string;
  session_ids: string[];
  conversation_id?: string | null;
  language: "en" | "ar";
}

export interface AIChatResponse {
  conversation_id: string;
  reply: string;
  referenced_session_ids: string[];
  provider: string;
  model: string;
  created_at: string;
}

export interface AIChatMessageItem {
  id: number;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  context_session_ids_json: string | null;
  provider: string | null;
  model: string | null;
  created_at: string;
}

export interface AIConversationSummary {
  conversation_id: string;
  message_count: number;
  latest_message_preview: string;
  latest_role: string;
  updated_at: string;
}

export interface AIConversationListResponse {
  conversations: AIConversationSummary[];
}

export interface AIConversationDetailResponse {
  conversation_id: string;
  messages: AIChatMessageItem[];
}

export interface AIConversationDeleteResponse {
  deleted: boolean;
  conversation_id: string;
}

export interface AIErrorPayload {
  status: number;
  error_code: string;
  detail: string;
  provider?: string;
  retryable?: boolean;
}

export type ReportFormat = "pdf" | "csv";

export interface ReportGenerateRequest {
  session_id: string;
  report_format: ReportFormat;
  language: "en" | "ar";
  include_ai_analysis: boolean;
}

export interface GeneratedReportItem {
  id: string;
  session_id: string;
  report_format: ReportFormat;
  language: string;
  file_path: string;
  file_name: string;
  file_size_bytes: number;
  included_ai_analysis_id: string | null;
  created_at: string;
}

export interface ReportListResponse {
  reports: GeneratedReportItem[];
  total: number;
}

export interface ReportDeleteResponse {
  deleted: boolean;
  report_id: string;
}

export interface SettingsResponse {
  settings: Record<string, string>;
  gemini_api_key_configured: boolean;
}

export interface LiveMetricsPayload {
  bpm: number | null;
  spo2: number | null;
  spo2_is_experimental: boolean;
  hrv_rmssd: number | null;
  hrv_sdnn: number | null;
  ibi_ms: number | null;
  perfusion_index: number | null;
  sqi: number;
  finger_detected: boolean;
  is_valid: boolean;
  signal_state: SignalState;
  reasons: string[];
}

export interface LiveDevicePayload {
  connected: boolean;
  mode: DeviceMode;
  port: string | null;
  scenario: string;
  packets_per_sec: number;
  sensor_status: SensorStatus;
}

export interface LiveSessionPayload {
  id: string;
  title: string;
  status: string;
  elapsed_sec: number;
}

export interface LiveUpdateMessage {
  type: "live_update";
  timestamp_ms: number;
  waveform_points: number[];
  metrics: LiveMetricsPayload;
  device: LiveDevicePayload;
  session: LiveSessionPayload | null;
}
