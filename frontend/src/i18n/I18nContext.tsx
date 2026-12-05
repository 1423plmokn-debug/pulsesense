import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type Language = "en" | "ar";

interface Translations {
  appName: string;
  nav: {
    dashboard: string;
    live: string;
    history: string;
    aiCenter: string;
    aiAssistant: string;
    reports: string;
    settings: string;
  };
  header: {
    arduinoDisconnected: string;
    disconnecting: string;
    arduinoConnectedPrefix: string;
    clickToDisconnect: string;
    clickToOpenDeviceCenter: string;
    educationalBadge: string;
    toggleLang: string;
  };
  metrics: {
    heartRate: string;
    hrvRmssd: string;
    spo2Estimate: string;
    experimentalTag: string;
    normalRange: string;
    restingRange: string;
    elevatedRange: string;
    bradyRange: string;
    waitingSignal: string;
    suppressedLabel: string;
    stableVariability: string;
    lowVariability: string;
    liveTag: string;
  };
  hero: {
    subtitle: string;
    title: string;
    active: string;
    optimal: string;
    acceptable: string;
    unstable: string;
    noFinger: string;
    disconnected: string;
    spo2CardTitle: string;
    spo2CardSub: string;
    beatIntervalTitle: string;
    beatIntervalSub: string;
    perfusionTitle: string;
    perfusionSub: string;
  };
  rightColumn: {
    liveWaveTitle: string;
    rhythmStabilityTitle: string;
    sqiMatrixTitle: string;
    signalConfidenceTitle: string;
    sessionsTimelineTitle: string;
    aiInsightTitle: string;
    openAssistant: string;
    exportReports: string;
    noAiYet: string;
    analyzePrompt: string;
    recentSessionsEmptyTitle: string;
    recentSessionsEmptySub: string;
    sessionsCountLabel: string;
    avgLabel: string;
    prevDays: string;
    nextDays: string;
  };
  livePage: {
    sessionTitlePlaceholder: string;
    sessionNotesPlaceholder: string;
    statusIdle: string;
    statusRecording: string;
    statusPaused: string;
    startSession: string;
    pauseSession: string;
    resumeSession: string;
    stopAndSave: string;
    completedBanner: string;
    viewInHistory: string;
    oscilloscopeTitle: string;
    oscilloscopeSub: string;
    serialModeBadge: string;
    disconnectedBadge: string;
    noFingerAlert: string;
    unstableAlert: string;
    disconnectedHint: string;
    connectDeviceFirst: string;
    openDeviceCenterBtn: string;
    hrCardTitle: string;
    spo2CardTitle: string;
    spo2Disclaimer: string;
    hrvCardTitle: string;
    ibiCardTitle: string;
    piCardTitle: string;
    sqiCardTitle: string;
    reasonsLabel: string;
    reasonMap: Record<string, string>;
  };
  historyPage: {
    tabHistory: string;
    tabAnalytics: string;
    searchPlaceholder: string;
    clearDate: string;
    refresh: string;
    emptyTitle: string;
    emptyDesc: string;
    goToLive: string;
    colDate: string;
    colTitle: string;
    colMode: string;
    colDuration: string;
    colBpm: string;
    colSpo2: string;
    colHrv: string;
    colSqi: string;
    colActions: string;
    viewDetails: string;
    deleteBtn: string;
    confirmDelete: string;
    cancelDelete: string;
    backToList: string;
    editTitleLabel: string;
    editNotesLabel: string;
    saveChanges: string;
    savedNotice: string;
    minMaxLabel: string;
    validRatioLabel: string;
    vitalsChartTitle: string;
    sqiChartTitle: string;
    ppgReplayTitle: string;
    ppgReplaySub: string;
    ppgDisabledNotice: string;
    openAiCenter: string;
    generateReport: string;
    range7d: string;
    range14d: string;
    range30d: string;
    range90d: string;
    trendHrSpo2Title: string;
    trendHrvSqiTitle: string;
    noTrendData: string;
    compareTitle: string;
    compareSub: string;
    compareBtn: string;
    comparingLabel: string;
    baselineBadge: string;
    compareChartTitle: string;
    deltaVsBaseline: string;
    selectHint: string;
    simulatorBadge: string;
    serialBadge: string;
  };
  aiCommon: {
    openSettingsBtn: string;
    envKeyHint: string;
    retryableYes: string;
    retryableNo: string;
    disclaimerNotice: string;
  };
  aiCenter: {
    title: string;
    subtitle: string;
    geminiReady: string;
    geminiNotConfigured: string;
    openSettingsBtn: string;
    selectSessionLabel: string;
    noCompletedSessions: string;
    analysisTypeLabel: string;
    typeSessionSummary: string;
    typeAnomalyReview: string;
    typeBaselineComparison: string;
    outputLanguageLabel: string;
    forceRefreshLabel: string;
    runAnalysisBtn: string;
    runningAnalysisBtn: string;
    archiveTitle: string;
    allSessionsFilter: string;
    cachedBadge: string;
    freshBadge: string;
    emptyArchive: string;
    selectAnalysisHint: string;
    verifiedSourceToggle: string;
    goRecordSession: string;
  };
  aiAssistant: {
    newConversation: string;
    conversationsTitle: string;
    noConversations: string;
    confirmDelete: string;
    cancelDelete: string;
    contextLabel: string;
    latest3Label: string;
    maxSessionsHint: string;
    emptyTitle: string;
    emptySub: string;
    starterPrompts: string[];
    inputPlaceholder: string;
    sendBtn: string;
    sendingBtn: string;
    referencedSessions: string;
  };
  reportsPage: {
    generatorTitle: string;
    generatorSub: string;
    selectSessionLabel: string;
    noCompletedSessions: string;
    formatLabel: string;
    formatPdf: string;
    formatCsv: string;
    languageLabel: string;
    includeAiLabel: string;
    generateBtn: string;
    generatingBtn: string;
    successToast: string;
    downloadNow: string;
    historyTitle: string;
    colFormat: string;
    colSession: string;
    colCreated: string;
    colSize: string;
    colAiIncluded: string;
    colActions: string;
    aiYes: string;
    aiNo: string;
    downloadBtn: string;
    deleteBtn: string;
    confirmDelete: string;
    cancelDelete: string;
    emptyReports: string;
    emptyReportsSub: string;
  };
  deviceSettings: {
    tabDevice: string;
    tabSettings: string;
    connectionCardTitle: string;
    connectionCardSub: string;
    modeSerialLabel: string;
    comPortLabel: string;
    scanPortsBtn: string;
    scanningPorts: string;
    ch340Badge: string;
    noPortsHint: string;
    baudRateLabel: string;
    connectBtn: string;
    disconnectBtn: string;
    connectingBtn: string;
    telemetryTitle: string;
    statusLabel: string;
    sensorStatusLabel: string;
    packetRateLabel: string;
    parseErrorsLabel: string;
    activeSourceLabel: string;
    logsTitle: string;
    logsAll: string;
    logsEmpty: string;
    refreshLogs: string;
    geminiCardTitle: string;
    geminiCardSub: string;
    apiKeyConfiguredBadge: string;
    apiKeyMissingBadge: string;
    envManagedNote: string;
    modelLabel: string;
    saveApiBtn: string;
    savingBtn: string;
    testGeminiBtn: string;
    testingGeminiBtn: string;
    testSuccessPrefix: string;
    apiSavedToast: string;
    storageCardTitle: string;
    storageCardSub: string;
    storeRawPpgLabel: string;
    storeRawPpgDesc: string;
    retentionDaysLabel: string;
    defaultBaudLabel: string;
    uiLanguageLabel: string;
    saveSystemBtn: string;
    systemSavedToast: string;
    aboutCardTitle: string;
    aboutHardwareSummary: string;
    aboutDisclaimer: string;
  };
  footerDisclaimer: string;
}

const EN_DICT: Translations = {
  appName: "PulseSense AI",
  nav: {
    dashboard: "Dashboard",
    live: "Live Monitor",
    history: "History & Analytics",
    aiCenter: "AI Center",
    aiAssistant: "AI Assistant",
    reports: "Reports",
    settings: "Device & Settings",
  },
  header: {
    arduinoDisconnected: "Arduino Disconnected",
    disconnecting: "Disconnecting...",
    arduinoConnectedPrefix: "Arduino",
    clickToDisconnect: "Click to Disconnect Arduino",
    clickToOpenDeviceCenter: "Open Device Center to Connect COM Port",
    educationalBadge: "Edu / Lab",
    toggleLang: "عربي",
  },
  metrics: {
    heartRate: "Heart Rate",
    hrvRmssd: "HRV RMSSD",
    spo2Estimate: "SpO2 Estimate",
    experimentalTag: "Experimental",
    normalRange: "Normal Range",
    restingRange: "Resting Band",
    elevatedRange: "Elevated Rate",
    bradyRange: "Low Rate",
    waitingSignal: "Waiting Signal",
    suppressedLabel: "SQI Gated",
    stableVariability: "Balanced HRV",
    lowVariability: "Reduced HRV",
    liveTag: "Live",
  },
  hero: {
    subtitle: "Real-Time PPG Signal",
    title: "Signal Quality Score",
    active: "Active",
    optimal: "Optimal",
    acceptable: "Acceptable",
    unstable: "Unstable",
    noFinger: "No Finger",
    disconnected: "Disconnected",
    spo2CardTitle: "SpO2 Estimate",
    spo2CardSub: "Experimental",
    beatIntervalTitle: "Beat Interval",
    beatIntervalSub: "IBI",
    perfusionTitle: "Perfusion Index",
    perfusionSub: "Blood Flow",
  },
  rightColumn: {
    liveWaveTitle: "Live PPG Wave",
    rhythmStabilityTitle: "Rhythm Stability",
    sqiMatrixTitle: "Signal Quality Matrix",
    signalConfidenceTitle: "Signal Confidence",
    sessionsTimelineTitle: "Sessions Timeline",
    aiInsightTitle: "PulseSense AI Insight",
    openAssistant: "Open AI Assistant",
    exportReports: "Export Reports",
    noAiYet: "No AI analysis generated yet — click to analyze a completed session.",
    analyzePrompt: "Open AI Center",
    recentSessionsEmptyTitle: "Start Session",
    recentSessionsEmptySub: "Record in Live Monitor",
    sessionsCountLabel: "sessions",
    avgLabel: "Avg",
    prevDays: "Previous days",
    nextDays: "Next days",
  },
  livePage: {
    sessionTitlePlaceholder: "Session title (optional, auto-named if empty)",
    sessionNotesPlaceholder: "Session notes (optional, e.g. resting baseline)",
    statusIdle: "Idle",
    statusRecording: "Recording",
    statusPaused: "Paused",
    startSession: "Start Session",
    pauseSession: "Pause",
    resumeSession: "Resume",
    stopAndSave: "Stop & Save",
    completedBanner: "Session saved successfully",
    viewInHistory: "Open in History & Analytics",
    oscilloscopeTitle: "Live Filtered PPG Oscilloscope",
    oscilloscopeSub: "Real-time bandpass AC waveform (0.5–4.0 Hz)",
    serialModeBadge: "Arduino",
    disconnectedBadge: "Disconnected",
    noFingerAlert: "No finger detected — place finger steadily on MAX30102 sensor",
    unstableAlert:
      "Motion artifact / unstable signal — SpO2 & BPM suppressed until signal stabilizes",
    disconnectedHint:
      "Arduino Nano is disconnected. Open Device Center to scan your Windows COM port and connect.",
    connectDeviceFirst: "Connect Arduino Nano in Device Center first before starting a session.",
    openDeviceCenterBtn: "Open Device Center",
    hrCardTitle: "Heart Rate",
    spo2CardTitle: "SpO2 Estimate",
    spo2Disclaimer: "Experimental Estimate",
    hrvCardTitle: "Heart Rate Variability",
    ibiCardTitle: "Inter-Beat Interval",
    piCardTitle: "Perfusion Index",
    sqiCardTitle: "Signal Quality Index",
    reasonsLabel: "Diagnostics",
    reasonMap: {
      no_finger: "No Finger",
      saturation: "ADC Saturation",
      low_perfusion: "Low Perfusion",
      motion_artifact: "Motion Artifact",
      irregular_rhythm: "Irregular Rhythm",
      warming_up: "Warming Up",
      sensor_error: "Sensor Error",
    },
  },
  historyPage: {
    tabHistory: "Session History",
    tabAnalytics: "Analytics & Comparison",
    searchPlaceholder: "Search sessions by title...",
    clearDate: "Clear date",
    refresh: "Refresh",
    emptyTitle: "No recorded sessions found",
    emptyDesc:
      "Record a physiological monitoring session in Live Monitor to inspect metrics, replay PPG waves, and compare trends.",
    goToLive: "Go to Live Monitor",
    colDate: "Date & Time",
    colTitle: "Session Title",
    colMode: "Source",
    colDuration: "Duration",
    colBpm: "Avg BPM",
    colSpo2: "Avg SpO2 Est.",
    colHrv: "Avg HRV",
    colSqi: "Avg SQI",
    colActions: "Actions",
    viewDetails: "Details",
    deleteBtn: "Delete",
    confirmDelete: "Confirm",
    cancelDelete: "Cancel",
    backToList: "Back to Session List",
    editTitleLabel: "Title",
    editNotesLabel: "Notes",
    saveChanges: "Save Changes",
    savedNotice: "Changes saved",
    minMaxLabel: "Min–Max BPM",
    validRatioLabel: "Valid Ratio",
    vitalsChartTitle: "Heart Rate (BPM) & Experimental SpO2 Estimate Over Session",
    sqiChartTitle: "Signal Quality Index (SQI %) Over Session",
    ppgReplayTitle: "Recorded PPG Waveform Replay",
    ppgReplaySub: "Decompressed raw optical pulse trace stored in SQLite",
    ppgDisabledNotice:
      "Raw PPG storage was disabled or no PPG chunks were recorded for this session.",
    openAiCenter: "Open in AI Center",
    generateReport: "Generate Report",
    range7d: "7 Days",
    range14d: "14 Days",
    range30d: "30 Days",
    range90d: "90 Days",
    trendHrSpo2Title: "Heart Rate & SpO2 Estimate Trends",
    trendHrvSqiTitle: "HRV (RMSSD) & Signal Quality Trends",
    noTrendData: "No completed sessions found in the selected time range.",
    compareTitle: "Multi-Session Comparison",
    compareSub: "Select 2 to 5 completed sessions to compute side-by-side deltas",
    compareBtn: "Compare Sessions",
    comparingLabel: "Comparing...",
    baselineBadge: "Baseline",
    compareChartTitle: "Side-by-Side Metrics Comparison",
    deltaVsBaseline: "Delta vs Baseline",
    selectHint: "Select at least 2 sessions above",
    simulatorBadge: "Simulator",
    serialBadge: "Serial",
  },
  aiCommon: {
    openSettingsBtn: "Open Settings",
    envKeyHint:
      "Manage GEMINI_API_KEY locally inside backend/.env and restart the backend server if edited.",
    retryableYes: "Retryable",
    retryableNo: "Backend .env Configuration Required",
    disclaimerNotice:
      "Educational & Experimental Notice: AI output is strictly grounded in recorded session JSON metrics. SpO2 is an experimental estimate; never use for medical diagnosis or treatment.",
  },
  aiCenter: {
    title: "Gemini AI Analysis Center",
    subtitle:
      "Generate strictly grounded session summaries, artifact reviews, and baseline comparisons.",
    geminiReady: "Gemini Ready",
    geminiNotConfigured: "Not Configured in backend/.env",
    openSettingsBtn: "Open Settings",
    selectSessionLabel: "Completed Session",
    noCompletedSessions: "No completed sessions available yet.",
    analysisTypeLabel: "Analysis Type",
    typeSessionSummary: "Session Summary",
    typeAnomalyReview: "Anomaly & Motion Review",
    typeBaselineComparison: "Baseline Comparison",
    outputLanguageLabel: "Output Language",
    forceRefreshLabel: "Force Refresh (bypass cache)",
    runAnalysisBtn: "Run AI Analysis",
    runningAnalysisBtn: "Analyzing with Gemini...",
    archiveTitle: "Saved AI Analyses",
    allSessionsFilter: "All Sessions",
    cachedBadge: "Cached",
    freshBadge: "Fresh",
    emptyArchive: "No saved AI analyses yet.",
    selectAnalysisHint: "Run an analysis or select one from the archive to inspect details.",
    verifiedSourceToggle: "Verified Source Data Sent to Gemini (JSON)",
    goRecordSession: "Record a session in Live Monitor",
  },
  aiAssistant: {
    newConversation: "+ New Conversation",
    conversationsTitle: "Conversations",
    noConversations: "No saved conversations yet.",
    confirmDelete: "Delete",
    cancelDelete: "Cancel",
    contextLabel: "Grounded Session Context",
    latest3Label: "Latest 3 Sessions (Auto)",
    maxSessionsHint: "Select up to 5 sessions",
    emptyTitle: "Grounded PulseSense AI Assistant",
    emptySub:
      "Ask questions about your recorded BPM, HRV, experimental SpO2, motion artifacts, and personal baseline trends.",
    starterPrompts: [
      "Summarize the selected session's heart rate and HRV",
      "Were there any motion artifacts or unstable SpO2 readings?",
      "Compare my selected sessions and highlight key trends",
      "Explain my signal quality score and how to improve it",
    ],
    inputPlaceholder: "Ask about your physiological metrics or signal quality...",
    sendBtn: "Send",
    sendingBtn: "Thinking...",
    referencedSessions: "Referenced Sessions",
  },
  reportsPage: {
    generatorTitle: "Export Session Report",
    generatorSub:
      "Generate A4 PDF reports with Matplotlib trend charts or Excel-ready UTF-8 CSV datasets.",
    selectSessionLabel: "Completed Session",
    noCompletedSessions: "Record and complete a session before generating reports.",
    formatLabel: "Report Format",
    formatPdf: "PDF Report (Charts & AI Summary)",
    formatCsv: "CSV Dataset (Excel-ready)",
    languageLabel: "Report Language",
    includeAiLabel: "Include saved Gemini AI Analysis if available",
    generateBtn: "Generate Report",
    generatingBtn: "Generating...",
    successToast: "Report generated successfully",
    downloadNow: "Download",
    historyTitle: "Generated Reports History",
    colFormat: "Format",
    colSession: "Session",
    colCreated: "Created",
    colSize: "File Size",
    colAiIncluded: "AI Summary",
    colActions: "Actions",
    aiYes: "Included",
    aiNo: "None",
    downloadBtn: "Download",
    deleteBtn: "Delete",
    confirmDelete: "Confirm",
    cancelDelete: "Cancel",
    emptyReports: "No reports generated yet",
    emptyReportsSub:
      "Select a completed session above to generate a downloadable PDF or CSV report.",
  },
  deviceSettings: {
    tabDevice: "Device Center",
    tabSettings: "Settings",
    connectionCardTitle: "Arduino Nano (USB Serial) Connection",
    connectionCardSub:
      "Scan Windows COM ports, detect CH340 USB-Serial adapter, and stream live MAX30102 PPG frames at 100 Hz.",
    modeSerialLabel: "Arduino Nano (USB Serial)",
    comPortLabel: "Windows COM Port",
    scanPortsBtn: "Scan COM Ports",
    scanningPorts: "Scanning...",
    ch340Badge: "CH340 Detected",
    noPortsHint:
      "No COM ports detected — plug in Arduino Nano USB cable and click Scan.",
    baudRateLabel: "Baud Rate",
    connectBtn: "Connect Arduino",
    disconnectBtn: "Disconnect",
    connectingBtn: "Connecting...",
    telemetryTitle: "Live Device Telemetry",
    statusLabel: "Connection",
    sensorStatusLabel: "Sensor State",
    packetRateLabel: "Packet Rate",
    parseErrorsLabel: "Parse Errors",
    activeSourceLabel: "Active Port",
    logsTitle: "Device Logs & Error Console",
    logsAll: "ALL",
    logsEmpty: "No device logs recorded yet.",
    refreshLogs: "Refresh",
    geminiCardTitle: "Gemini Cloud AI Configuration",
    geminiCardSub:
      "Select the active Gemini model and verify live connectivity. API keys are managed securely on the backend only.",
    apiKeyConfiguredBadge: "Gemini API Configured (backend/.env)",
    apiKeyMissingBadge: "Not Configured in backend/.env",
    envManagedNote:
      "For security, GEMINI_API_KEY is configured exclusively inside backend/.env and is never editable or exposed in the browser.",
    modelLabel: "Gemini Model",
    saveApiBtn: "Save Model Preference",
    savingBtn: "Saving...",
    testGeminiBtn: "Test Gemini Connection",
    testingGeminiBtn: "Testing...",
    testSuccessPrefix: "Connected to",
    apiSavedToast: "Model preference saved",
    storageCardTitle: "Storage & Recording Settings",
    storageCardSub:
      "Control compressed raw PPG waveform persistence, retention, serial defaults, and UI language.",
    storeRawPpgLabel: "Store Compressed Raw PPG Waveforms",
    storeRawPpgDesc:
      "Saves zlib-compressed 100 Hz Red/IR chunks in SQLite for full waveform replay.",
    retentionDaysLabel: "Raw PPG Retention (Days)",
    defaultBaudLabel: "Default Serial Baud Rate",
    uiLanguageLabel: "UI Language",
    saveSystemBtn: "Save System Settings",
    systemSavedToast: "System settings saved",
    aboutCardTitle: "About & Safety Notice",
    aboutHardwareSummary:
      "Hardware Pipeline: Arduino Nano (ATmega328P / CH340 USB-Serial) + MAX30102 Optical Sensor + BSS138 I2C Level Shifter -> Python FastAPI DSP Engine -> SQLite WAL -> Gemini Cloud AI.",
    aboutDisclaimer:
      "Educational & Experimental System Notice: PulseSense AI is not a certified medical device. SpO2 is an experimental optical estimate and outputs must never be used for clinical diagnosis or treatment.",
  },
  footerDisclaimer:
    "Educational & Experimental PPG Platform — SpO2 is an estimate. Not a certified medical device.",
};

const AR_DICT: Translations = {
  appName: "PulseSense AI",
  nav: {
    dashboard: "لوحة التحكم",
    live: "المراقبة المباشرة",
    history: "السجل والتحليلات",
    aiCenter: "مركز الذكاء الاصطناعي",
    aiAssistant: "المساعد الذكي",
    reports: "التقارير",
    settings: "الجهاز والإعدادات",
  },
  header: {
    arduinoDisconnected: "أردوينو غير متصل",
    disconnecting: "جاري فصل الاتصال...",
    arduinoConnectedPrefix: "أردوينو",
    clickToDisconnect: "اضغط لفصل أردوينو",
    clickToOpenDeviceCenter: "افتح مركز الأجهزة للاتصال بمنفذ COM",
    educationalBadge: "تعليمي / مخبري",
    toggleLang: "EN",
  },
  metrics: {
    heartRate: "معدل نبض القلب",
    hrvRmssd: "تقلب النبض HRV",
    spo2Estimate: "تقدير SpO2",
    experimentalTag: "تقدير تجريبي",
    normalRange: "نطاق طبيعي",
    restingRange: "حالة راحة",
    elevatedRange: "نبض مرتفع",
    bradyRange: "نبض منخفض",
    waitingSignal: "بانتظار الإشارة",
    suppressedLabel: "موقوف لجودة الإشارة",
    stableVariability: "توازن النبض",
    lowVariability: "تقلب منخفض",
    liveTag: "مباشر",
  },
  hero: {
    subtitle: "إشارة PPG الفورية",
    title: "مؤشر جودة الإشارة",
    active: "نشط",
    optimal: "ممتازة",
    acceptable: "مقبولة",
    unstable: "غير مستقرة",
    noFinger: "لا يوجد إصبع",
    disconnected: "غير متصل",
    spo2CardTitle: "تقدير SpO2",
    spo2CardSub: "تجريبي",
    beatIntervalTitle: "الفاصل بين النبضات",
    beatIntervalSub: "IBI",
    perfusionTitle: "مؤشر التروية",
    perfusionSub: "تدفق الدم",
  },
  rightColumn: {
    liveWaveTitle: "موجة PPG المباشرة",
    rhythmStabilityTitle: "استقرار الإيقاع",
    sqiMatrixTitle: "مصفوفة جودة الإشارة",
    signalConfidenceTitle: "ثقة الإشارة",
    sessionsTimelineTitle: "الجدول الزمني للجلسات",
    aiInsightTitle: "تحليل PulseSense AI",
    openAssistant: "فتح المساعد الذكي",
    exportReports: "تصدير التقارير",
    noAiYet: "لم يتم إنشاء تحليل ذكي بعد — اضغط لتحليل إحدى الجلسات المكتملة.",
    analyzePrompt: "فتح مركز التحليل",
    recentSessionsEmptyTitle: "ابدأ جلسة",
    recentSessionsEmptySub: "سجّل في المراقبة المباشرة",
    sessionsCountLabel: "جلسات",
    avgLabel: "المتوسط",
    prevDays: "الأيام السابقة",
    nextDays: "الأيام التالية",
  },
  livePage: {
    sessionTitlePlaceholder: "عنوان الجلسة (اختياري، يُسمّى تلقائياً إذا تُرك فارغاً)",
    sessionNotesPlaceholder: "ملاحظات الجلسة (اختياري، مثل: قياس في وضع الراحة)",
    statusIdle: "خامل",
    statusRecording: "جاري التسجيل",
    statusPaused: "متوقف مؤقتاً",
    startSession: "بدء الجلسة",
    pauseSession: "إيقاف مؤقت",
    resumeSession: "استئناف",
    stopAndSave: "إيقاف وحفظ",
    completedBanner: "تم حفظ الجلسة بنجاح",
    viewInHistory: "فتح في السجل والتحليلات",
    oscilloscopeTitle: "راسم إشارة PPG المصفّاة المباشر",
    oscilloscopeSub: "موجة AC بنطاق ترددي لحظي (0.5–4.0 Hz)",
    serialModeBadge: "أردوينو",
    disconnectedBadge: "غير متصل",
    noFingerAlert: "لم يتم اكتشاف إصبع — ضع إصبعك بثبات على مستشعر MAX30102",
    unstableAlert:
      "تشويش حركة / إشارة غير مستقرة — تم إيقاف قيم SpO2 و BPM لحين استقرار الإشارة",
    disconnectedHint:
      "لوحة Arduino Nano غير متصلة. افتح مركز الأجهزة لفحص منفذ COM على ويندوز والاتصال.",
    connectDeviceFirst: "وصّل لوحة Arduino Nano من مركز الأجهزة أولاً قبل بدء الجلسة.",
    openDeviceCenterBtn: "فتح مركز الأجهزة",
    hrCardTitle: "معدل النبض",
    spo2CardTitle: "تقدير SpO2",
    spo2Disclaimer: "تقدير تجريبي",
    hrvCardTitle: "تقلب معدل النبض",
    ibiCardTitle: "الفاصل بين النبضات",
    piCardTitle: "مؤشر التروية",
    sqiCardTitle: "مؤشر جودة الإشارة",
    reasonsLabel: "التشخيص",
    reasonMap: {
      no_finger: "لا يوجد إصبع",
      saturation: "تشبّع ADC",
      low_perfusion: "تروية منخفضة",
      motion_artifact: "تشويش حركة",
      irregular_rhythm: "اضطراب إيقاع",
      warming_up: "تهيئة الإشارة",
      sensor_error: "خطأ مستشعر",
    },
  },
  historyPage: {
    tabHistory: "سجل الجلسات",
    tabAnalytics: "التحليلات والمقارنة",
    searchPlaceholder: "ابحث في الجلسات بالعنوان...",
    clearDate: "مسح التاريخ",
    refresh: "تحديث",
    emptyTitle: "لا توجد جلسات مسجلة بعد",
    emptyDesc:
      "قم بتسجيل جلسة مراقبة في صفحة المراقبة المباشرة لعرض التفاصيل وإعادة تشغيل موجة PPG ومقارنة الاتجاهات.",
    goToLive: "الانتقال إلى المراقبة المباشرة",
    colDate: "التاريخ والوقت",
    colTitle: "عنوان الجلسة",
    colMode: "المصدر",
    colDuration: "المدة",
    colBpm: "متوسط BPM",
    colSpo2: "متوسط SpO2 التجريبي",
    colHrv: "متوسط HRV",
    colSqi: "متوسط SQI",
    colActions: "إجراءات",
    viewDetails: "التفاصيل",
    deleteBtn: "حذف",
    confirmDelete: "تأكيد",
    cancelDelete: "إلغاء",
    backToList: "العودة إلى قائمة الجلسات",
    editTitleLabel: "العنوان",
    editNotesLabel: "الملاحظات",
    saveChanges: "حفظ التعديلات",
    savedNotice: "تم حفظ التعديلات",
    minMaxLabel: "أدنى–أعلى BPM",
    validRatioLabel: "نسبة الصلاحية",
    vitalsChartTitle: "معدل النبض (BPM) وتقدير SpO2 التجريبي خلال الجلسة",
    sqiChartTitle: "مؤشر جودة الإشارة (SQI %) خلال الجلسة",
    ppgReplayTitle: "إعادة تشغيل موجة PPG المسجلة",
    ppgReplaySub: "إشارة النبض البصرية المفكوكة المحفوظة في SQLite",
    ppgDisabledNotice:
      "تم تعطيل حفظ إشارة PPG الخام أو لا توجد مقاطع مسجلة لهذه الجلسة.",
    openAiCenter: "فتح في مركز الذكاء الاصطناعي",
    generateReport: "إنشاء تقرير",
    range7d: "7 أيام",
    range14d: "14 يوماً",
    range30d: "30 يوماً",
    range90d: "90 يوماً",
    trendHrSpo2Title: "اتجاهات معدل النبض و SpO2 التجريبي",
    trendHrvSqiTitle: "اتجاهات HRV (RMSSD) وجودة الإشارة",
    noTrendData: "لا توجد جلسات مكتملة ضمن النطاق الزمني المحدد.",
    compareTitle: "مقارنة متعددة الجلسات",
    compareSub: "اختر من 2 إلى 5 جلسات مكتملة لحساب الفروقات جنباً إلى جنب",
    compareBtn: "مقارنة الجلسات",
    comparingLabel: "جاري المقارنة...",
    baselineBadge: "المرجع",
    compareChartTitle: "مقارنة المقاييس جنباً إلى جنب",
    deltaVsBaseline: "الفرق عن المرجع",
    selectHint: "اختر جلستين على الأقل من الأعلى",
    simulatorBadge: "المحاكي",
    serialBadge: "تسلسلي",
  },
  aiCommon: {
    openSettingsBtn: "فتح الإعدادات",
    envKeyHint:
      "يُدار مفتاح GEMINI_API_KEY محلياً داخل ملف backend/.env فقط (أعد تشغيل الخادم بعد تعديله).",
    retryableYes: "قابل لإعادة المحاولة",
    retryableNo: "يتطلب إعداد backend/.env",
    disclaimerNotice:
      "تنبيه تعليمي وتجريبي: تعتمد مخرجات الذكاء الاصطناعي حصراً على ملخص JSON الفعلي للجلسة. قيمة SpO2 تقدير تجريبي ولا يُستخدم للتشخيص الطبي.",
  },
  aiCenter: {
    title: "مركز تحليل Gemini AI",
    subtitle:
      "إنشاء ملخصات جلسات مبنية على البيانات الفعلية، ومراجعة التشويش الحركي، ومقارنة خط الأساس الشخصي.",
    geminiReady: "Gemini جاهز",
    geminiNotConfigured: "غير مُعدّ في backend/.env",
    openSettingsBtn: "فتح الإعدادات",
    selectSessionLabel: "الجلسة المكتملة",
    noCompletedSessions: "لا توجد جلسات مكتملة متاحة بعد.",
    analysisTypeLabel: "نوع التحليل",
    typeSessionSummary: "ملخص الجلسة",
    typeAnomalyReview: "مراجعة الشذوذ والحركة",
    typeBaselineComparison: "مقارنة خط الأساس",
    outputLanguageLabel: "لغة التحليل",
    forceRefreshLabel: "تحديث إجباري (تجاوز الذاكرة المؤقتة)",
    runAnalysisBtn: "تشغيل التحليل الذكي",
    runningAnalysisBtn: "جاري التحليل عبر Gemini...",
    archiveTitle: "أرشيف التحليلات المحفوظة",
    allSessionsFilter: "كل الجلسات",
    cachedBadge: "محفوظ",
    freshBadge: "جديد",
    emptyArchive: "لا توجد تحليلات محفوظة بعد.",
    selectAnalysisHint: "شغّل تحليلاً جديداً أو اختر تحليلاً من الأرشيف لعرض التفاصيل.",
    verifiedSourceToggle: "البيانات الموثقة المرسلة إلى Gemini (JSON)",
    goRecordSession: "سجّل جلسة في المراقبة المباشرة",
  },
  aiAssistant: {
    newConversation: "+ محادثة جديدة",
    conversationsTitle: "المحادثات",
    noConversations: "لا توجد محادثات محفوظة بعد.",
    confirmDelete: "حذف",
    cancelDelete: "إلغاء",
    contextLabel: "سياق الجلسات المرفق",
    latest3Label: "أحدث 3 جلسات (تلقائي)",
    maxSessionsHint: "اختر حتى 5 جلسات",
    emptyTitle: "مساعد PulseSense AI الموثّق",
    emptySub:
      "اسأل عن معدل النبض وتقلب النبض HRV وتقدير SpO2 التجريبي وتشويش الحركة واتجاهات خط الأساس.",
    starterPrompts: [
      "لخّص معدل النبض وتقلب النبض HRV للجلسة المحددة",
      "هل حدث تشويش حركة أو عدم استقرار في قراءات SpO2؟",
      "قارن بين الجلسات المحددة وأبرز أهم الاتجاهات",
      "اشرح مؤشر جودة الإشارة وكيفية تحسينه",
    ],
    inputPlaceholder: "اسأل عن مؤشراتك الفسيولوجية أو جودة الإشارة...",
    sendBtn: "إرسال",
    sendingBtn: "جاري التفكير...",
    referencedSessions: "الجلسات المرجعية",
  },
  reportsPage: {
    generatorTitle: "تصدير تقرير الجلسة",
    generatorSub:
      "إنشاء تقارير PDF بمقاس A4 تتضمن رسوم Matplotlib البيانية أو ملفات CSV متوافقة مع Excel.",
    selectSessionLabel: "الجلسة المكتملة",
    noCompletedSessions: "قم بإكمال جلسة مراقبة أولاً قبل إنشاء التقارير.",
    formatLabel: "صيغة التقرير",
    formatPdf: "تقرير PDF (رسوم بيانية وتحليل ذكي)",
    formatCsv: "بيانات CSV (متوافق مع Excel)",
    languageLabel: "لغة التقرير",
    includeAiLabel: "تضمين تحليل Gemini AI المحفوظ إن وجد",
    generateBtn: "إنشاء التقرير",
    generatingBtn: "جاري الإنشاء...",
    successToast: "تم إنشاء التقرير بنجاح",
    downloadNow: "تحميل الآن",
    historyTitle: "سجل التقارير المُنشأة",
    colFormat: "الصيغة",
    colSession: "الجلسة",
    colCreated: "تاريخ الإنشاء",
    colSize: "الحجم",
    colAiIncluded: "تحليل AI",
    colActions: "إجراءات",
    aiYes: "مُضمّن",
    aiNo: "لا يوجد",
    downloadBtn: "تحميل",
    deleteBtn: "حذف",
    confirmDelete: "تأكيد",
    cancelDelete: "إلغاء",
    emptyReports: "لا توجد تقارير مُنشأة بعد",
    emptyReportsSub:
      "اختر جلسة مكتملة من الأعلى لإنشاء تقرير PDF أو CSV قابل للتحميل.",
  },
  deviceSettings: {
    tabDevice: "مركز الأجهزة",
    tabSettings: "الإعدادات",
    connectionCardTitle: "اتصال Arduino Nano (USB Serial)",
    connectionCardSub:
      "افحص منافذ COM على ويندوز، واكتشف محوّل CH340 USB-Serial، واستقبل إشارة MAX30102 بتردد 100 Hz.",
    modeSerialLabel: "Arduino Nano (USB Serial)",
    comPortLabel: "منفذ COM على ويندوز",
    scanPortsBtn: "فحص المنافذ",
    scanningPorts: "جاري الفحص...",
    ch340Badge: "تم اكتشاف CH340",
    noPortsHint:
      "لم يتم اكتشاف منافذ COM — وصّل كابل Arduino Nano USB واضغط فحص المنافذ.",
    baudRateLabel: "سرعة الاتصال (Baud Rate)",
    connectBtn: "اتصال بأردوينو",
    disconnectBtn: "فصل الاتصال",
    connectingBtn: "جاري الاتصال...",
    telemetryTitle: "القياس اللحظي للجهاز",
    statusLabel: "الاتصال",
    sensorStatusLabel: "حالة المستشعر",
    packetRateLabel: "معدل الحزم",
    parseErrorsLabel: "أخطاء التحليل",
    activeSourceLabel: "المنفذ النشط",
    logsTitle: "سجل الأجهزة والأخطاء",
    logsAll: "الكل",
    logsEmpty: "لا توجد سجلات أجهزة حتى الآن.",
    refreshLogs: "تحديث",
    geminiCardTitle: "إعدادات Gemini Cloud AI",
    geminiCardSub:
      "اختر نموذج Gemini النشط واختبر الاتصال المباشر. تُدار مفاتيح API بأمان من الخادم الخلفي فقط.",
    apiKeyConfiguredBadge: "مفتاح Gemini مُعدّ (backend/.env)",
    apiKeyMissingBadge: "غير مُعدّ في backend/.env",
    envManagedNote:
      "لأسباب أمنية، يتم إعداد GEMINI_API_KEY حصرياً داخل ملف backend/.env ولا يمكن إدخاله أو عرضه في المتصفح.",
    modelLabel: "نموذج Gemini",
    saveApiBtn: "حفظ النموذج المختار",
    savingBtn: "جاري الحفظ...",
    testGeminiBtn: "اختبار اتصال Gemini",
    testingGeminiBtn: "جاري الاختبار...",
    testSuccessPrefix: "تم الاتصال بـ",
    apiSavedToast: "تم حفظ تفضيل النموذج",
    storageCardTitle: "إعدادات التخزين والتسجيل",
    storageCardSub:
      "التحكم في حفظ إشارات PPG الخام المضغوطة وفترة الاحتفاظ وسرعة المنفذ ولغة الواجهة.",
    storeRawPpgLabel: "حفظ موجات PPG الخام المضغوطة",
    storeRawPpgDesc:
      "يحفظ عينات Red/IR بتردد 100 Hz مضغوطة عبر zlib في SQLite لإعادة التشغيل.",
    retentionDaysLabel: "مدة الاحتفاظ ببيانات PPG (بالأيام)",
    defaultBaudLabel: "سرعة Serial الافتراضية",
    uiLanguageLabel: "لغة الواجهة",
    saveSystemBtn: "حفظ إعدادات النظام",
    systemSavedToast: "تم حفظ إعدادات النظام",
    aboutCardTitle: "حول المنصة وتنبيه السلامة",
    aboutHardwareSummary:
      "مسار العتاد: Arduino Nano (ATmega328P / CH340 USB-Serial) + مستشعر MAX30102 + محوّل مستوى I2C BSS138 -> محرك Python FastAPI DSP -> SQLite WAL -> Gemini Cloud AI.",
    aboutDisclaimer:
      "تنبيه نظام تعليمي وتجريبي: منصة PulseSense AI ليست جهازاً طبياً معتمداً. قيمة SpO2 تقدير بصري تجريبي ولا يجب استخدام المخرجات للتشخيص أو العلاج الطبي.",
  },
  footerDisclaimer:
    "منصة PPG تعليمية وتجريبية — قيمة SpO2 تقدير تجريبي وليست جهازاً طبياً معتمداً.",
};

interface I18nContextValue {
  language: Language;
  isRtl: boolean;
  t: Translations;
  toggleLanguage: () => void;
  setLanguage: (lang: Language) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = window.localStorage.getItem("pulsesense_lang");
    return saved === "ar" ? "ar" : "en";
  });

  useEffect(() => {
    const dir = language === "ar" ? "rtl" : "ltr";
    document.documentElement.dir = dir;
    document.documentElement.lang = language;
    window.localStorage.setItem("pulsesense_lang", language);
  }, [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      isRtl: language === "ar",
      t: language === "ar" ? AR_DICT : EN_DICT,
      toggleLanguage: () => setLanguageState((prev) => (prev === "en" ? "ar" : "en")),
      setLanguage: (lang: Language) => setLanguageState(lang),
    }),
    [language],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside I18nProvider");
  }
  return ctx;
}
