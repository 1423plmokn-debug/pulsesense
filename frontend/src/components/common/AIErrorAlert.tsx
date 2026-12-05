import React from "react";
import { AlertCircle, Settings } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext";
import type { AIErrorPayload, NavigateHandler } from "../../types/pulsesense";

interface AIErrorAlertProps {
  error: AIErrorPayload;
  onNavigate: NavigateHandler;
}

export const AIErrorAlert: React.FC<AIErrorAlertProps> = ({
  error,
  onNavigate,
}) => {
  const { t } = useI18n();
  const isConfigOrAuthError =
    error.error_code === "AI_NOT_CONFIGURED" ||
    error.error_code === "AI_AUTH_ERROR";

  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-200 bg-red-50/95 p-4 text-xs shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-red-600" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                className="inline-block rounded-full bg-red-600 px-2.5 py-0.5 font-mono text-[10px] font-bold text-white"
              >
                {error.error_code}
              </span>
              {error.provider && (
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-red-700">
                  {error.provider}
                </span>
              )}
              {error.retryable !== undefined && (
                <span className="text-[11px] font-semibold text-red-700">
                  {error.retryable ? t.aiCommon.retryableYes : t.aiCommon.retryableNo}
                </span>
              )}
            </div>
            <p className="mt-1.5 font-semibold text-red-900">{error.detail}</p>
            {isConfigOrAuthError && (
              <p className="mt-1 text-[11px] font-medium text-red-700">
                {t.aiCommon.envKeyHint}
              </p>
            )}
          </div>
        </div>

        {isConfigOrAuthError && (
          <button
            type="button"
            onClick={() => onNavigate("settings", { subTab: "settings" })}
            className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3.5 py-1.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-red-700"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{t.aiCommon.openSettingsBtn}</span>
          </button>
        )}
      </div>
    </div>
  );
};
