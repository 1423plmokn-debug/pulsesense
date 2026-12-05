import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AIErrorAlert } from "../components/common/AIErrorAlert";
import { SafeMarkdown } from "../components/common/SafeMarkdown";
import { useI18n } from "../i18n/I18nContext";
import { api, extractAIError } from "../services/api";
import type {
  AIChatMessageItem,
  AIConversationSummary,
  AIErrorPayload,
  NavigateHandler,
  SessionSummary,
} from "../types/pulsesense";

interface AIAssistantPageProps {
  initialSessionId?: string | null;
  onNavigate: NavigateHandler;
}

export const AIAssistantPage: React.FC<AIAssistantPageProps> = ({
  initialSessionId,
  onNavigate,
}) => {
  const { t, language } = useI18n();

  const [conversations, setConversations] = useState<AIConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIChatMessageItem[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [contextSessionIds, setContextSessionIds] = useState<string[]>(() =>
    initialSessionId ? [initialSessionId] : [],
  );

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<AIErrorPayload | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSessionId) {
      setContextSessionIds([initialSessionId]);
    }
  }, [initialSessionId]);

  const loadConversationsAndSessions = useCallback(async () => {
    const [convRes, sessRes] = await Promise.allSettled([
      api.listAIConversations(),
      api.listSessions({ status: "completed", limit: 30 }),
    ]);
    if (convRes.status === "fulfilled") {
      setConversations(convRes.value.conversations);
    }
    if (sessRes.status === "fulfilled") {
      setSessions(sessRes.value.sessions);
    }
  }, []);

  useEffect(() => {
    void loadConversationsAndSessions();
  }, [loadConversationsAndSessions]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const handleSelectConversation = async (convId: string) => {
    setChatError(null);
    setActiveConvId(convId);
    try {
      const detail = await api.getAIConversation(convId);
      setMessages(detail.messages);
    } catch (err) {
      setChatError(extractAIError(err));
    }
  };

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setChatError(null);
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await api.deleteAIConversation(convId);
      setConfirmDeleteId(null);
      setConversations((prev) =>
        prev.filter((c) => c.conversation_id !== convId),
      );
      if (activeConvId === convId) {
        handleNewConversation();
      }
    } catch (err) {
      setChatError(extractAIError(err));
    }
  };

  const toggleContextSession = (sid: string) => {
    setContextSessionIds((prev) => {
      if (prev.includes(sid)) {
        return prev.filter((item) => item !== sid);
      }
      if (prev.length >= 5) return prev;
      return [...prev, sid];
    });
  };

  const submitMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? draft).trim();
    if (!clean || sending) return;

    setSending(true);
    setChatError(null);
    try {
      const res = await api.sendAIChat({
        message: clean,
        session_ids: contextSessionIds,
        conversation_id: activeConvId,
        language,
      });

      if (!textToSend) setDraft("");
      setActiveConvId(res.conversation_id);

      const detail = await api.getAIConversation(res.conversation_id);
      setMessages(detail.messages);
      await loadConversationsAndSessions();
    } catch (err) {
      // Never append fake messages; display real structured error alert
      setChatError(extractAIError(err));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitMessage();
    }
  };

  const sessionTitleMap = new Map(sessions.map((s) => [s.id, s.title]));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* A. Left Sidebar (~28-30%): Conversations */}
      <aside className="bento-card flex flex-col p-4 lg:col-span-4 xl:col-span-3">
        <button
          type="button"
          onClick={handleNewConversation}
          className="coral-gradient inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-white shadow-coral transition hover:opacity-95"
        >
          <Plus className="h-4 w-4" />
          <span>{t.aiAssistant.newConversation}</span>
        </button>

        <h2 className="mt-4 px-1 text-xs font-extrabold uppercase tracking-wide text-slate-400">
          {t.aiAssistant.conversationsTitle}
        </h2>

        <div className="mt-2.5 flex max-h-[540px] flex-1 flex-col gap-2 overflow-y-auto pe-1">
          {conversations.length === 0 ? (
            <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-5 text-center text-xs text-slate-400">
              {t.aiAssistant.noConversations}
            </div>
          ) : (
            conversations.map((conv) => {
              const isSelected = activeConvId === conv.conversation_id;
              return (
                <div
                  key={conv.conversation_id}
                  className={`rounded-2xl border p-3 transition ${
                    isSelected
                      ? "border-coral-300 bg-[#FFF7F5]"
                      : "border-slate-100 bg-[#F8FAFC] hover:bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectConversation(conv.conversation_id)}
                    className="w-full text-start"
                  >
                    <p className="line-clamp-2 text-xs font-bold text-slate-800">
                      {conv.latest_message_preview}
                    </p>
                  </button>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium text-slate-400">
                      {new Date(conv.updated_at).toLocaleDateString(
                        language === "ar" ? "ar-EG" : "en-US",
                        { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" },
                      )}
                    </span>

                    {confirmDeleteId === conv.conversation_id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteConversation(conv.conversation_id)
                          }
                          className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          {t.aiAssistant.confirmDelete}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                        >
                          {t.aiAssistant.cancelDelete}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(conv.conversation_id)}
                        aria-label={t.aiAssistant.confirmDelete}
                        className="rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* B. Main Chat Area (~70-72%) */}
      <section className="bento-card flex min-h-[620px] flex-col justify-between p-5 lg:col-span-8 xl:col-span-9">
        {/* Top Session Context Selector */}
        <div className="border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-slate-800">
              {t.aiAssistant.contextLabel}
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              {contextSessionIds.length === 0
                ? t.aiAssistant.latest3Label
                : `${contextSessionIds.length}/5 · ${t.aiAssistant.maxSessionsHint}`}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {sessions.slice(0, 8).map((s) => {
              const selected = contextSessionIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleContextSession(s.id)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                    selected
                      ? "border-coral-400 bg-coral-50 text-coral-600"
                      : "border-slate-200 bg-[#F8FAFC] text-slate-600 hover:bg-white"
                  }`}
                >
                  {s.title}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Message Thread */}
        <div className="my-4 flex flex-1 flex-col gap-3 overflow-y-auto pe-1">
          {messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center justify-center py-6 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1ED] text-coral-500">
                <MessageSquare className="h-6 w-6" />
              </span>
              <h2 className="text-base font-extrabold text-slate-900">
                {t.aiAssistant.emptyTitle}
              </h2>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                {t.aiAssistant.emptySub}
              </p>

              <div className="mt-5 grid max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
                {t.aiAssistant.starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitMessage(prompt)}
                    disabled={sending}
                    className="rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-start text-xs font-semibold text-slate-700 transition hover:border-coral-300 hover:bg-coral-50/50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              let refIds: string[] = [];
              if (msg.context_session_ids_json) {
                try {
                  refIds = JSON.parse(msg.context_session_ids_json) as string[];
                } catch {
                  refIds = [];
                }
              }

              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? "coral-gradient text-xs font-medium text-white shadow-coral sm:text-[13px]"
                        : "border border-slate-100 bg-[#FAFCFF] shadow-sm"
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    ) : (
                      <>
                        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
                          <Sparkles className="h-3 w-3 text-coral-500" />
                          <span>{msg.model ?? "Gemini"}</span>
                        </div>
                        <SafeMarkdown content={msg.content} />
                        {refIds.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                            <span className="text-[10px] font-semibold text-slate-400">
                              {t.aiAssistant.referencedSessions}:
                            </span>
                            {refIds.map((rid) => (
                              <span
                                key={rid}
                                className="rounded-full bg-coral-50 px-2 py-0.5 text-[10px] font-semibold text-coral-600"
                              >
                                {sessionTitleMap.get(rid) ?? rid.slice(0, 8)}
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Real AI Error Alert (Zero Fake AI) */}
        {chatError && (
          <div className="mb-3">
            <AIErrorAlert error={chatError} onNavigate={onNavigate} />
          </div>
        )}

        {/* Bottom Input Bar */}
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-3">
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t.aiAssistant.inputPlaceholder}
              className="flex-1 resize-none rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-coral-400 focus:bg-white focus:outline-none sm:text-[13px]"
            />
            <button
              type="button"
              disabled={sending || !draft.trim()}
              onClick={() => void submitMessage()}
              className="coral-gradient inline-flex items-center gap-1.5 rounded-2xl px-5 py-3 text-xs font-bold text-white shadow-coral transition hover:opacity-95 disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{sending ? t.aiAssistant.sendingBtn : t.aiAssistant.sendBtn}</span>
            </button>
          </div>
          <p className="text-[10px] font-medium text-slate-400">
            {t.aiCommon.disclaimerNotice}
          </p>
        </div>
      </section>
    </div>
  );
};
