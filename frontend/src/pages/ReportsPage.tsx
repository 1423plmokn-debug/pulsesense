import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Trash2,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import { api } from "../services/api";
import type {
  GeneratedReportItem,
  NavigateHandler,
  ReportFormat,
  SessionSummary,
} from "../types/pulsesense";
import { MetricValue } from "../components/common/MetricValue";

interface ReportsPageProps {
  initialSessionId?: string | null;
  onNavigate: NavigateHandler;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  initialSessionId,
  onNavigate,
}) => {
  const { t, language } = useI18n();

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [reportFormat, setReportFormat] = useState<ReportFormat>("pdf");
  const [reportLang, setReportLang] = useState<"en" | "ar">(language);
  const [includeAi, setIncludeAi] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [generatedToast, setGeneratedToast] =
    useState<GeneratedReportItem | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [reports, setReports] = useState<GeneratedReportItem[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setReportLang(language);
  }, [language]);

  const loadData = useCallback(async () => {
    const [sessRes, repRes] = await Promise.allSettled([
      api.listSessions({ status: "completed", limit: 50 }),
      api.listReports(),
    ]);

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
    if (repRes.status === "fulfilled") {
      setReports(repRes.value.reports);
    }
  }, [initialSessionId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId) return;

    setGenerating(true);
    setErrorMsg(null);
    setGeneratedToast(null);
    try {
      const created = await api.generateReport({
        session_id: selectedSessionId,
        report_format: reportFormat,
        language: reportLang,
        include_ai_analysis: includeAi,
      });
      setGeneratedToast(created);
      const repRes = await api.listReports();
      setReports(repRes.reports);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to generate report",
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setErrorMsg(null);
    try {
      await api.deleteReport(id);
      setConfirmDeleteId(null);
      setReports((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete report");
    } finally {
      setDeletingId(null);
    }
  };

  const sessionMap = new Map(sessions.map((s) => [s.id, s.title]));

  return (
    <div className="flex flex-col gap-4">
      {/* A. Report Generator Card */}
      <section className="bento-card p-5">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
            {t.reportsPage.generatorTitle}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            {t.reportsPage.generatorSub}
          </p>
        </div>

        {sessions.length === 0 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <span className="font-semibold text-slate-600">
              {t.reportsPage.noCompletedSessions}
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
          <form onSubmit={(e) => void handleGenerate(e)} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.reportsPage.selectSessionLabel}
                </label>
                <select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:border-coral-400 focus:bg-white focus:outline-none"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-5">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.reportsPage.formatLabel}
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setReportFormat("pdf")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                      reportFormat === "pdf"
                        ? "coral-gradient text-white shadow-coral"
                        : "border border-slate-200 bg-[#F8FAFC] text-slate-600 hover:bg-white"
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>{t.reportsPage.formatPdf}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportFormat("csv")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                      reportFormat === "csv"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "border border-slate-200 bg-[#F8FAFC] text-slate-600 hover:bg-white"
                    }`}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>{t.reportsPage.formatCsv}</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-3">
                <label className="mb-1.5 block text-[11px] font-bold text-slate-500">
                  {t.reportsPage.languageLabel}
                </label>
                <div className="inline-flex rounded-full border border-slate-200 bg-[#F8FAFC] p-1">
                  {(["en", "ar"] as const).map((langOpt) => (
                    <button
                      key={langOpt}
                      type="button"
                      onClick={() => setReportLang(langOpt)}
                      className={`rounded-full px-4 py-1 text-xs font-bold transition ${
                        reportLang === langOpt
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {langOpt === "en" ? "EN" : "AR"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label
                className={`inline-flex cursor-pointer items-center gap-2 text-xs font-semibold ${
                  reportFormat === "csv" ? "text-slate-400" : "text-slate-600"
                }`}
              >
                <input
                  type="checkbox"
                  checked={includeAi}
                  disabled={reportFormat === "csv"}
                  onChange={(e) => setIncludeAi(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-coral-500 focus:ring-coral-400"
                />
                <span>{t.reportsPage.includeAiLabel}</span>
              </label>

              <button
                type="submit"
                disabled={generating || !selectedSessionId}
                className="coral-gradient inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95 disabled:opacity-60"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>
                  {generating
                    ? t.reportsPage.generatingBtn
                    : t.reportsPage.generateBtn}
                </span>
              </button>
            </div>
          </form>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        {generatedToast && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                {t.reportsPage.successToast}: <strong>{generatedToast.file_name}</strong> (
                <MetricValue>{formatFileSize(generatedToast.file_size_bytes)}</MetricValue>)
              </span>
            </div>
            <a
              href={api.getReportDownloadUrl(generatedToast.id)}
              download={generatedToast.file_name}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.reportsPage.downloadNow}</span>
            </a>
          </div>
        )}
      </section>

      {/* B. Generated Reports History Table */}
      <section className="bento-card p-5">
        <h2 className="text-sm font-extrabold text-slate-900">
          {t.reportsPage.historyTitle}
        </h2>

        {reports.length === 0 ? (
          <div className="mt-4 flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-slate-100 bg-slate-50/70 p-8 text-center">
            <FileText className="mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-bold text-slate-700">
              {t.reportsPage.emptyReports}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-400">
              {t.reportsPage.emptyReportsSub}
            </p>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400">
                  <th className="px-3 py-2.5 text-start">{t.reportsPage.colFormat}</th>
                  <th className="px-3 py-2.5 text-start">{t.reportsPage.colSession}</th>
                  <th className="px-3 py-2.5 text-start">{t.reportsPage.colCreated}</th>
                  <th className="px-3 py-2.5 text-start">{t.reportsPage.colSize}</th>
                  <th className="px-3 py-2.5 text-start">{t.reportsPage.colAiIncluded}</th>
                  <th className="px-3 py-2.5 text-end">{t.reportsPage.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-3 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          rep.report_format === "pdf"
                            ? "bg-coral-50 text-coral-600"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {rep.report_format}
                      </span>
                    </td>
                    <td className="max-w-[240px] px-3 py-3">
                      <p className="truncate font-bold text-slate-900">
                        {sessionMap.get(rep.session_id) ?? rep.session_id.slice(0, 8)}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {rep.file_name}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-slate-500">
                      {new Date(rep.created_at).toLocaleString(
                        language === "ar" ? "ar-EG" : "en-US",
                        {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        },
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono font-semibold text-slate-700">
                      <MetricValue>{formatFileSize(rep.file_size_bytes)}</MetricValue>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          rep.included_ai_analysis_id
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {rep.included_ai_analysis_id
                          ? t.reportsPage.aiYes
                          : t.reportsPage.aiNo}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={api.getReportDownloadUrl(rep.id)}
                          download={rep.file_name}
                          className="inline-flex items-center gap-1 rounded-full bg-[#FFF1ED] px-3 py-1 text-[11px] font-bold text-coral-600 transition hover:bg-coral-100"
                        >
                          <Download className="h-3 w-3" />
                          <span>{t.reportsPage.downloadBtn}</span>
                        </a>

                        {confirmDeleteId === rep.id ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === rep.id}
                              onClick={() => void handleDelete(rep.id)}
                              className="rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white"
                            >
                              {t.reportsPage.confirmDelete}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
                            >
                              {t.reportsPage.cancelDelete}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rep.id)}
                            aria-label={t.reportsPage.deleteBtn}
                            className="rounded-full p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
