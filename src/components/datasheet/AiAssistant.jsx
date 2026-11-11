import React, { useEffect, useRef, useState } from "react";
import { Bot, Check, Loader2, Send, Sparkles, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeAction, historyContent, validateActions } from "@/lib/aiActions";
import { appUrl } from "@/lib/appUrl";
import { tr } from "@/lib/i18n";

// Mesajlar istifadəçiyə nə etməli olduğunu deyir; texniki ayar yalnız administrator üçündür.
const ERRORS = {
  rate_limited: "Слишком много запросов подряд. Подождите минуту и повторите.",
  upstream_rate_limited: "AI-сервис сейчас перегружен (лимит провайдера). Повторите через {0} с.",
  timeout: "Модель не ответила вовремя. Повторите запрос.",
  auth_failed: "AI-сервис отклонил ключ доступа. Сообщите администратору (секрет AI_API_KEY).",
  empty_reply: "Модель вернула пустой ответ. Повторите запрос.",
  bad_reply: "Модель ответила в неверном формате. Повторите запрос.",
  upstream_error: "AI-сервис вернул ошибку. Повторите запрос; если ошибка повторяется — сообщите администратору.",
  network_error: "Нет связи с AI-сервисом. Проверьте интернет и повторите.",
  not_configured: "AI не настроен. Сообщите администратору (секреты AI_BASE_URL, AI_API_KEY, AI_MODEL).",
};

const errorText = (code, retryAfter) => tr(ERRORS[code] || "Не удалось получить ответ.", Math.max(5, Number(retryAfter) || 30));

// onChoose есть только у последнего сообщения: старый вопрос уже не актуален.
function AssistantMessage({ message, onApply, onUndo, onChoose, onRetry, busy }) {
  const canApply = message.actions.length > 0 && message.state === "ready";
  return (
    <div className="space-y-2 rounded-lg bg-zinc-100 p-3 text-sm text-zinc-800">
      {message.content && <p className="whitespace-pre-wrap">{message.content}</p>}
      {message.steps.length > 0 && (
        <ol className="list-decimal space-y-1 pl-5">
          {message.steps.map((step, i) => <li key={i}>{step}</li>)}
        </ol>
      )}
      {message.actions.length > 0 && (
        <div className="space-y-2 border-t border-zinc-200 pt-2">
          <ul className="space-y-0.5 text-xs text-zinc-600">
            {message.actions.map((action, i) => <li key={i}>• {describeAction(action)}</li>)}
          </ul>
          {canApply && (
            <Button size="sm" className="w-full gap-1.5" disabled={busy} onClick={() => onApply(message)}>
              <Check className="h-3.5 w-3.5" /> {tr("Применить")}
            </Button>
          )}
          {message.state === "applied" && (
            <Button size="sm" variant="outline" className="w-full gap-1.5" onClick={() => onUndo(message)}>
              <Undo2 className="h-3.5 w-3.5" /> {tr("Отменить")}
            </Button>
          )}
          {message.state === "undone" && <p className="text-xs text-zinc-500">{tr("Отменено.")}</p>}
        </div>
      )}
      {onChoose && message.options?.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-zinc-200 pt-2">
          {message.options.map((option) => (
            <Button
              key={option}
              size="sm"
              variant="outline"
              className="h-auto w-full justify-start whitespace-normal py-1.5 text-left"
              disabled={busy}
              onClick={() => onChoose(option)}
            >
              {option}
            </Button>
          ))}
        </div>
      )}
      {message.rejected > 0 && <p className="text-xs text-amber-700">{tr("Пропущено недопустимых действий: {0}", message.rejected)}</p>}
      {message.error && <p className="text-xs text-destructive">{message.error}</p>}
      {onRetry && message.retryText && (
        <Button size="sm" variant="outline" className="w-full" disabled={busy} onClick={() => onRetry(message)}>
          {tr("Повторить запрос")}
        </Button>
      )}
    </div>
  );
}

// docked: кнопка стоит в левой панели, чат занимает ровно эту панель (не выходит за её край,
// поэтому не закрывает рабочую область); ширину панели можно менять перетаскиванием.
export default function AiAssistant({ getContext, onApply, onUndo, docked = false }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    fetch(appUrl("/api/ai/status"))
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => setStatus({ configured: false, error: "network_error" }));
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, loading]);

  const updateMessage = (id, patch) => setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  // Выбор кнопкой не трогает черновик в поле ввода.
  const send = async (value = input, base = messages) => {
    const text = value.trim();
    if (!text || loading) return;
    const userMessage = { id: Date.now(), role: "user", content: text };
    const history = [...base, userMessage];
    setMessages(history);
    if (value === input) setInput("");
    setLoading(true);
    try {
      const res = await fetch(appUrl("/api/ai/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.map((m) => ({ role: m.role, content: historyContent(m) })),
          context: getContext(),
        }),
      });
      const body = await res.json().catch(() => ({ error: "bad_reply" }));
      if (!res.ok) throw Object.assign(new Error(body.error), { retryAfter: body.retryAfter });
      const { actions, rejected } = validateActions(body.actions);
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: "assistant", content: body.reply, steps: body.steps || [], actions, options: body.options || [], rejected, state: "ready" }]);
    } catch (error) {
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: "assistant", content: "", steps: [], actions: [], rejected: 0, state: "ready", error: errorText(error.message, error.retryAfter), retryText: text, userId: userMessage.id }]);
    } finally {
      setLoading(false);
    }
  };

  const apply = (message) => {
    try {
      const snapshot = onApply(message.actions);
      updateMessage(message.id, { state: "applied", snapshot, error: "" });
    } catch (error) {
      updateMessage(message.id, { error: `${tr("Не удалось применить")}: ${error.message}` });
    }
  };

  // Uğursuz sorğu təkrarlananda köhnə sual və xəta tarixçədən çıxarılır.
  const retry = (message) => {
    const base = messages.filter((m) => m.id !== message.id && m.id !== message.userId);
    setMessages(base);
    send(message.retryText, base);
  };

  const undo = (message) => {
    try {
      onUndo(message.snapshot);
      updateMessage(message.id, { state: "undone" });
    } catch (error) {
      updateMessage(message.id, { error: error.message });
    }
  };

  if (!open && docked) {
    return (
      <div className="ui-card shrink-0 border-t border-zinc-200 p-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 text-sm font-semibold text-white hover:bg-zinc-700"
        >
          <Sparkles className="h-4 w-4 text-[#FCD757]" /> {tr("AI помощник")}
        </button>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-20 right-6 z-40 flex h-12 items-center gap-2 rounded-full bg-zinc-900 px-4 text-sm font-semibold text-white shadow-lg hover:bg-zinc-700"
      >
        <Sparkles className="h-4 w-4 text-[#FCD757]" /> {tr("AI помощник")}
      </button>
    );
  }

  return (
    <section
      aria-label={tr("AI помощник")}
      className={docked
        ? "absolute inset-0 z-30 flex flex-col bg-white"
        : "fixed inset-0 z-50 flex flex-col bg-white"}
    >
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
        <div className="flex items-center gap-2 font-semibold text-zinc-900">
          <Bot className="h-5 w-5" /> {tr("AI помощник")}
        </div>
        <Button size="icon" variant="ghost" aria-label={tr("Закрыть")} onClick={() => setOpen(false)}>
          <X className="h-4 w-4" />
        </Button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {status && !status.configured && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {errorText(status.error === "not_configured" ? "not_configured" : "network_error")}
          </div>
        )}
        {status?.configured && !messages.length && (
          <p className="text-sm text-zinc-500">{tr("Напишите, что нужно сделать. Например: «Добавь кольцо диаметром 800 мм и разрежь его пополам». Помощник объяснит шаги, а кнопка «Применить» выполнит их.")}</p>
        )}
        {messages.map((message, index) => (message.role === "user"
          ? <div key={message.id} className="ml-8 whitespace-pre-wrap rounded-lg bg-zinc-900 p-3 text-sm text-white">{message.content}</div>
          : <AssistantMessage key={message.id} message={message} onApply={apply} onUndo={undo} onChoose={index === messages.length - 1 ? send : null} onRetry={index === messages.length - 1 ? retry : null} busy={loading} />))}
        {loading && <Loader2 className="h-5 w-5 animate-spin text-zinc-400" aria-label={tr("Загрузка")} />}
      </div>

      <form
        className="flex items-end gap-2 border-t border-zinc-200 p-3"
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          rows={2}
          maxLength={4000}
          disabled={!status?.configured}
          placeholder={tr("Напишите запрос…")}
          className="min-h-[44px] flex-1 resize-none rounded-lg border border-zinc-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:bg-zinc-100"
        />
        <Button type="submit" size="icon" aria-label={tr("Отправить")} disabled={loading || !input.trim() || !status?.configured}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </section>
  );
}
