import React, { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Send, Sparkles, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr, getLanguage } from "@/lib/i18n";
import { appUrl } from "@/lib/appUrl";
import { validateActions } from "@/lib/aiActions";
import { readAttachment, attachmentKind } from "@/lib/aiAttachments";

// Просьба дать развёртку / раскрой: модель подставляется и сразу создаются детали на листе.
const UNFOLD_RE = /развертк|развёртк|раскро|раскладк|детали на лист|açılış|kəsim|yayılma/i;

// AI-помощник внутри 3D конструктора: образец (картинка) + текст → тип конструкции и размеры.
// Ответ rib_form сразу подставляется в окно (3D-превью — проверка), «Вернуть» откатывает на прежнее.
// Контекст маленький: текущий тип и параметры окна, а не весь проект.
export default function RibAiHelper({ current, onApply, onUndoTo, onClose }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [att, setAtt] = useState(null);
  const [err, setErr] = useState("");
  const fileRef = useRef(null);
  const listRef = useRef(null);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages, loading]);

  const addFile = async (file) => {
    setErr("");
    if (!file) return;
    if (attachmentKind(file) !== "image" && attachmentKind(file) !== "pdf") { setErr(tr("Нужен рисунок (PNG, JPG) или PDF.")); return; }
    try { setAtt(await readAttachment(file)); } catch (e) { setErr(e.message || tr("Не удалось прочитать файл.")); }
  };
  const onPaste = (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => attachmentKind(x));
    if (f) { e.preventDefault(); addFile(f); }
  };

  const send = async (value = input) => {
    const typed = String(value).trim();
    const text = typed || (att ? tr("Определи конструкцию по образцу и предложи размеры.") : "");
    if (!text || loading) return;
    const userMsg = { id: Date.now(), role: "user", content: text, preview: att?.images?.[0]?.preview };
    const images = att?.images || [...messages].reverse().find((m) => m.images)?.images || null;
    const history = [...messages, { ...userMsg, images: att?.images }];
    setMessages(history); setInput(""); setAtt(null); setErr(""); setLoading(true);
    try {
      const res = await fetch(appUrl("/api/ai/chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.slice(-14).map((m) => ({ role: m.role, content: m.content })),
          context: { lang: getLanguage(), ribDialog: current },
          images: images?.map(({ media, data }) => ({ media, data })),
        }),
      });
      const body = await res.json().catch(() => ({ error: "bad_reply" }));
      if (!res.ok) throw new Error(body.error === "rate_limited" || body.error === "upstream_rate_limited" ? tr("Слишком много запросов, подождите немного.") : body.error === "not_configured" || res.status === 503 ? tr("AI не настроен.") : tr("Не удалось получить ответ AI."));
      const { actions } = validateActions(body.actions);
      const rib = actions.find((a) => a.type === "rib_form");
      let before = null;
      const wantsUnfold = rib && (rib.unfold || UNFOLD_RE.test(text));
      if (rib) before = onApply({ form: rib.form, params: rib.params, unfold: !!wantsUnfold });
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: "assistant", content: body.reply || "", options: body.options || [], applied: rib ? { form: rib.form, before, unfold: !!wantsUnfold } : null }]);
    } catch (e) {
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: "assistant", content: "", error: e.message || tr("Не удалось получить ответ AI.") }]);
    } finally { setLoading(false); }
  };

  return (
    <div className="flex h-72 flex-col rounded-lg border border-zinc-300 bg-white" onPaste={onPaste}>
      <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800"><Sparkles className="h-3.5 w-3.5 text-amber-500" />{tr("AI помощник по 3D моделям")}</div>
        <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-700" title={tr("Свернуть")}><X className="h-3.5 w-3.5" /></button>
      </div>
      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto px-3 py-2 text-xs">
        {messages.length === 0 && (
          <div className="space-y-1 text-zinc-500">
            <p>{tr("Покажите образец (скрепка слева или Ctrl+V) и напишите, что нужно изменить: помощник подберёт тип и размеры, а 3D-превью покажет результат.")}</p>
            <p className="text-zinc-400">{tr("Например: «как на картинке, но шире на 300 мм и с 5 поперечными панелями».")}</p>
          </div>
        )}
        {messages.map((m) => m.role === "user" ? (
          <div key={m.id} className="ml-8 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-white">
            {m.preview && <img src={m.preview} alt="" className="mb-1 max-h-24 rounded" />}
            {m.content}
          </div>
        ) : (
          <div key={m.id} className="mr-8 space-y-1.5 rounded-lg bg-zinc-100 px-2.5 py-1.5 text-zinc-800">
            {m.error ? <span className="text-red-600">{m.error}</span> : <span className="whitespace-pre-wrap">{m.content}</span>}
            {m.applied && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-emerald-700">
                <span>{m.applied.unfold ? tr("Подставлено в окно, детали (развёртка) создаются на листе.") : tr("Подставлено в окно — проверьте 3D-превью.")}</span>
                {m.applied.before && <button type="button" className="flex items-center gap-0.5 text-blue-700 hover:underline" onClick={() => { onUndoTo(m.applied.before); setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, applied: null } : x))); }}><Undo2 className="h-3 w-3" />{tr("Вернуть как было")}</button>}
              </div>
            )}
            {m.options?.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {m.options.map((o) => <button key={o} type="button" disabled={loading} onClick={() => send(o)} className="rounded-full border border-zinc-300 bg-white px-2 py-0.5 text-[11px] hover:border-blue-400 hover:text-blue-700">{o}</button>)}
              </div>
            )}
          </div>
        ))}
        {loading && <div className="text-zinc-400">{tr("Думаю…")}</div>}
      </div>
      {(att || err) && (
        <div className="flex items-center gap-2 border-t border-zinc-100 px-3 py-1 text-[11px]">
          {att && <><img src={att.images?.[0]?.preview} alt="" className="h-8 rounded" /><span className="truncate text-zinc-600">{att.name}</span><button type="button" onClick={() => setAtt(null)} className="text-zinc-400 hover:text-zinc-700"><X className="h-3 w-3" /></button></>}
          {err && <span className="text-red-600">{err}</span>}
        </div>
      )}
      <div className="flex items-end gap-1.5 border-t border-zinc-200 p-2">
        <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { addFile(e.target.files?.[0]); e.target.value = ""; }} />
        <Button type="button" size="icon" variant="outline" className="h-8 w-8 shrink-0" onClick={() => fileRef.current?.click()} title={tr("Приложить образец (рисунок или PDF)")}><ImageIcon className="h-3.5 w-3.5" /></Button>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          rows={2}
          placeholder={tr("Что создать или изменить…")}
          className="min-h-[2rem] flex-1 resize-none rounded-md border border-zinc-300 px-2 py-1 text-xs outline-none focus:border-blue-400"
        />
        <Button type="button" size="icon" className="h-8 w-8 shrink-0" disabled={loading || (!input.trim() && !att)} onClick={() => send()} title={tr("Отправить")}><Send className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  );
}
