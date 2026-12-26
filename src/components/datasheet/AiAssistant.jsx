import React, { useEffect, useRef, useState } from "react";
import { Bot, Check, FileText, Image as ImageIcon, Loader2, Paperclip, Plus, Send, Shapes, Sparkles, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeAction, historyContent, validateActions } from "@/lib/aiActions";
import { appUrl } from "@/lib/appUrl";
import { tr } from "@/lib/i18n";
import { ACCEPT, attachmentKind, readAttachment } from "@/lib/aiAttachments";

// Mesajlar istifadəçiyə nə etməli olduğunu deyir; texniki ayar yalnız administrator üçündür.
const ERRORS = {
  rate_limited: "Слишком много запросов подряд. Подождите минуту и повторите.",
  upstream_rate_limited: "AI-сервис сейчас перегружен (лимит провайдера). Повторите через {0} с.",
  timeout: "Модель не ответила вовремя. Повторите запрос.",
  auth_failed: "AI-сервис отклонил ключ доступа. Администратор может сменить ключ в «Настройки → AI модель».",
  empty_reply: "Модель вернула пустой ответ. Повторите запрос.",
  bad_reply: "Модель ответила в неверном формате. Повторите запрос.",
  upstream_error: "AI-сервис вернул ошибку. Повторите запрос; если ошибка повторяется — сообщите администратору.",
  network_error: "Нет связи с AI-сервисом. Проверьте интернет и повторите.",
  not_configured: "AI не настроен. Администратор задаёт модель в «Настройки → AI модель».",
  images_not_supported: "Подключённая модель не принимает изображения. Приложите CAD-файл или опишите фигуру словами; администратор может выбрать модель с поддержкой изображений.",
  bad_request: "Запрос не принят: вложение повреждено или слишком большое.",
};

const DEFAULT_ATTACHMENT_REQUEST = "Распознай и нарисуй фигуру";
const KIND_ICONS = { image: ImageIcon, pdf: FileText, cad: Shapes };

// Вложение в сообщении пользователя и в черновике: миниатюра или значок и имя файла.
function AttachmentChip({ attachment, onRemove, dark = false }) {
  const Icon = KIND_ICONS[attachment.kind] || Paperclip;
  const preview = attachment.images?.[0]?.preview || attachment.preview;
  return (
    <div className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs ${dark ? "border-zinc-700 bg-zinc-800 text-zinc-100" : "border-zinc-200 bg-zinc-50 text-zinc-700"}`}>
      {preview ? <img src={preview} alt="" className="h-8 w-8 rounded object-cover" /> : <Icon className="h-4 w-4 shrink-0" />}
      <span className="min-w-0 flex-1 truncate" title={attachment.name}>{attachment.name}</span>
      {onRemove && (
        <button type="button" aria-label={tr("Убрать вложение")} onClick={onRemove} className="rounded p-0.5 text-zinc-500 hover:bg-zinc-200">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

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
          {message.state === "merged" && <p className="text-xs text-zinc-500">{tr("Уточнено ниже: применяйте последний ответ.")}</p>}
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
      {onRetry && (message.retryText || message.retryAttachment) && (
        <Button size="sm" variant="outline" className="w-full" disabled={busy} onClick={() => onRetry(message)}>
          {tr("Повторить запрос")}
        </Button>
      )}
    </div>
  );
}

// docked: кнопка стоит в левой панели, чат занимает ровно эту панель (не выходит за её край,
// поэтому не закрывает рабочую область); ширину панели можно менять перетаскиванием.
// openRef — внешняя кнопка открывает помощника (телефон: значок в верхней
// панели); тогда плавающая кнопка не рисуется и не закрывает поля.
export default function AiAssistant({ getContext, onApply, onUndo, docked = false, requestRef = null, openRef = null }) {
  const [open, setOpen] = useState(false);
  if (openRef) openRef.current = () => setOpen(true);
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const listRef = useRef(null);
  const fileRefs = { image: useRef(null), pdf: useRef(null), cad: useRef(null) };
  // Страница открывает чат с готовым вложением (картинка-подложка) и черновиком вопроса.
  useEffect(() => {
    if (!requestRef) return undefined;
    requestRef.current = ({ attachment: att, text }) => {
      setOpen(true);
      setAttachError("");
      setAttachment(att);
      if (text) setInput(text);
    };
    return () => { requestRef.current = null; };
  }, [requestRef]);

  const addFile = async (file) => {
    if (!file) return;
    setMenuOpen(false);
    setAttachError("");
    setAttachBusy(true);
    try {
      setAttachment(await readAttachment(file));
    } catch (error) {
      setAttachError(error.message || tr("Не удалось прочитать файл."));
    } finally {
      setAttachBusy(false);
    }
  };

  // Ctrl+V: скриншот или скопированный файл (рисунок, PDF, DXF) становится вложением.
  const handlePaste = (e) => {
    const files = [...(e.clipboardData?.files || [])];
    const file = files.find((f) => attachmentKind(f));
    if (!file) return;
    e.preventDefault();
    addFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = [...(e.dataTransfer?.files || [])].find((f) => attachmentKind(f));
    if (file) addFile(file);
    else if (e.dataTransfer?.files?.length) setAttachError(tr("Поддерживаются рисунки (PNG, JPG), PDF и CAD (DXF, DWG, PLT)."));
  };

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
  // Без текста вложение распознаётся и рисуется (запрос по умолчанию). CAD без
  // уточнения читается сразу, без модели. Рисунок уходит только с этим сообщением.
  const send = async (value = input, base = messages, att = value === input ? attachment : null) => {
    const typed = value.trim();
    const text = typed || (att ? tr(DEFAULT_ATTACHMENT_REQUEST) : "");
    if (!text || loading || attachBusy) return;
    // Черновик: последний ответ с действиями, ещё не применённый. Новое сообщение
    // его уточняет — модель видит его результат, и ответы складываются в один.
    const lastAssistant = [...base].reverse().find((m) => m.role === "assistant");
    // Ответ, который не удалось применить, черновиком не считается.
    let draft = lastAssistant?.state === "ready" && !lastAssistant.error && lastAssistant.actions.length ? lastAssistant : null;
    // Рисунок последнего вложения снова уходит модели, пока идёт уточнение.
    const recent = base.slice(-20).reverse().find((m) => m.role === "user" && m.images?.length);
    const images = att?.images || (recent ? recent.images : null);
    const userMessage = { id: Date.now(), role: "user", content: text, images: att?.images, attachment: att ? { kind: att.kind, name: att.name, preview: att.images?.[0]?.preview, background: att.background } : null };
    // Ответы на уточнения: AI по-прежнему знает, где лежит картинка-подложка.
    const ctxAttachment = att || (recent?.attachment?.background ? { kind: "image", name: recent.attachment.name, background: recent.attachment.background } : null);
    const history = [...base, userMessage];
    // Контекст для модели. Если черновик уже не применяется к рисунку (например,
    // его объект удалён), запрос уходит без черновика — иначе чат «зависает».
    let context;
    try {
      context = getContext(ctxAttachment, draft ? draft.actions : []);
    } catch {
      if (draft) setMessages((prev) => prev.map((m) => (m.id === draft.id ? { ...m, state: "stale" } : m)));
      draft = null;
      context = getContext(ctxAttachment, []);
    }
    const merge = (actions) => {
      if (draft && actions.length) setMessages((prev) => prev.map((m) => (m.id === draft.id ? { ...m, state: "merged" } : m)));
      return draft && actions.length ? [...draft.actions, ...actions] : actions;
    };
    setMessages(history);
    if (value === input) {
      setInput("");
      setAttachment(null);
      setAttachError("");
    }
    if (att?.kind === "cad" && !typed) {
      const actions = merge(att.actions);
      setMessages((prev) => [...prev, {
        id: Date.now() + 1, role: "assistant", steps: [], options: [], rejected: 0, state: "ready", actions,
        content: tr("Из файла «{0}» прочитано контуров: {1}, габарит {2}×{3} мм. «Применить» добавит их в рисунок по центру листа.", att.name, att.actions.length, att.width, att.height),
      }]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(appUrl("/api/ai/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.map((m) => ({
            role: m.role,
            content: m.attachment ? `${historyContent(m)}\n[${tr("Вложение")}: ${m.attachment.name}]` : historyContent(m),
          })),
          context,
          images: images?.map(({ media, data }) => ({ media, data })),
        }),
      });
      const body = await res.json().catch(() => ({ error: "bad_reply" }));
      if (!res.ok) throw Object.assign(new Error(body.error), { retryAfter: body.retryAfter });
      const { actions, rejected } = validateActions(body.actions);
      // Контуры CAD уже стоят в рисунке, который видела модель: они идут первыми.
      const all = merge(att?.kind === "cad" ? [...att.actions, ...actions] : actions);
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: "assistant", content: body.reply, steps: body.steps || [], actions: all, options: body.options || [], rejected, state: "ready" }]);
    } catch (error) {
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: "assistant", content: "", steps: [], actions: [], rejected: 0, state: "ready", error: errorText(error.message, error.retryAfter), retryText: typed, retryAttachment: att, userId: userMessage.id }]);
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
    send(message.retryText, base, message.retryAttachment || null);
  };

  const undo = (message) => {
    onUndo(message.snapshot);
    updateMessage(message.id, { state: "undone" });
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

  if (!open && openRef) return null;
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
      onPaste={handlePaste}
      onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); setDragOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }}
      onDrop={handleDrop}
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
          <div className="space-y-2 text-sm text-zinc-500">
            <p>{tr("Напишите, что нужно сделать. Например: «Добавь кольцо диаметром 800 мм и разрежь его пополам». Помощник объяснит шаги, а кнопка «Применить» выполнит их.")}</p>
            <p>{tr("Кнопка «+» или Ctrl+V: приложите рисунок, фото эскиза, PDF или DXF — помощник распознает фигуру и нарисует её. В тексте можно уточнить размеры и что сделать.")}</p>
          </div>
        )}
        {messages.map((message, index) => (message.role === "user"
          ? (
            <div key={message.id} className="ml-8 space-y-2 whitespace-pre-wrap rounded-lg bg-zinc-900 p-3 text-sm text-white">
              {message.attachment && <AttachmentChip attachment={message.attachment} dark />}
              <div>{message.content}</div>
            </div>
          )
          : <AssistantMessage key={message.id} message={message} onApply={apply} onUndo={undo} onChoose={index === messages.length - 1 ? send : null} onRetry={index === messages.length - 1 ? retry : null} busy={loading} />))}
        {loading && <Loader2 className="h-5 w-5 animate-spin text-zinc-400" aria-label={tr("Загрузка")} />}
      </div>

      {dragOver && (
        <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-zinc-400 bg-white/85 text-sm font-medium text-zinc-700">
          {tr("Отпустите файл: рисунок, PDF или DXF")}
        </div>
      )}

      <div className="border-t border-zinc-200 p-3 space-y-2">
        {(attachment || attachBusy || attachError) && (
          <div className="space-y-1">
            {attachBusy && <div className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {tr("Читаю файл…")}</div>}
            {attachment && <AttachmentChip attachment={attachment} onRemove={() => setAttachment(null)} />}
            {attachment?.note && <p className="text-[11px] text-zinc-500">{attachment.note}</p>}
            {attachment && !input.trim() && <p className="text-[11px] text-zinc-500">{tr("Без текста: «{0}». Можно уточнить, например: «ширина 600 мм, только внешний контур».", tr(DEFAULT_ATTACHMENT_REQUEST))}</p>}
            {attachError && <p className="text-xs text-destructive">{attachError}</p>}
          </div>
        )}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="relative">
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={tr("Приложить файл")}
              aria-expanded={menuOpen}
              title={tr("Приложить рисунок, PDF или CAD (или Ctrl+V)")}
              disabled={!status?.configured || attachBusy}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Plus className="h-4 w-4" />
            </Button>
            {menuOpen && (
              <div role="menu" className="absolute bottom-11 left-0 z-20 w-56 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg">
                {[
                  ["image", ImageIcon, tr("Рисунок или фото"), tr("PNG, JPG; эскиз, скан, скриншот")],
                  ["pdf", FileText, "PDF", tr("Первые 2 страницы")],
                  ["cad", Shapes, tr("CAD-файл"), "DXF, DWG, PLT"],
                ].map(([kind, Icon, label, hint]) => (
                  <button
                    key={kind}
                    type="button"
                    role="menuitem"
                    onClick={() => fileRefs[kind].current?.click()}
                    className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-100"
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-600" />
                    <span>
                      <span className="block font-medium text-zinc-800">{label}</span>
                      <span className="block text-[11px] text-zinc-500">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {Object.entries(ACCEPT).map(([kind, accept]) => (
              <input
                key={kind}
                ref={fileRefs[kind]}
                type="file"
                accept={accept}
                className="hidden"
                onChange={(e) => { addFile(e.target.files?.[0]); e.target.value = ""; }}
              />
            ))}
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            rows={2}
            maxLength={4000}
            disabled={!status?.configured}
            placeholder={attachment ? tr("Уточнение (необязательно)…") : tr("Напишите запрос или вставьте рисунок (Ctrl+V)…")}
            className="min-h-[44px] flex-1 resize-none rounded-lg border border-zinc-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 disabled:bg-zinc-100"
          />
          <Button type="submit" size="icon" aria-label={tr("Отправить")} disabled={loading || attachBusy || (!input.trim() && !attachment) || !status?.configured}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </section>
  );
}
