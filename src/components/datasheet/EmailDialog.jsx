import React, { useState, useEffect, useCallback, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Trash2, Send, Plus, X, Bookmark, Paperclip, Loader2 } from "lucide-react";
import { useStoredState } from "@/hooks/use-stored-state";
import { tr } from "@/lib/i18n";
import { appUrl } from "@/lib/appUrl";
import { confirmDialog, notify } from "@/lib/dialogs";

const LABELS = { dxf: "DXF", plt: "PLT", pdf: "PDF", xlsx: "Excel", book: tr("Файл книги") };
const BOOK_FORMATS = ["pdf", "xlsx", "book"];
const DEFAULT_CHOICE = { scope: "sheet", dxf: true, plt: false, pdf: true, xlsx: false, book: false };
const validChoice = (v) => v && typeof v === "object" && (v.scope === "sheet" || v.scope === "book");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

// PDF-in birinci səhifəsi şəkil kimi: iframe telefonlarda PDF-i yükləməyə çevirir.
async function pdfFirstPageImage(blob) {
  const pdfjs = await import("pdfjs-dist");
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 900 / base.width) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    doc.destroy();
  }
}

const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Pəncərə: hansı fayllar (format), başlıq, mətn, ünvanlar; önbaxış və göndəriş.
// collect({ scope, formats }) — faylları yükləmədən siyahı kimi qaytarır ([{filename, blob}]).
export default function EmailDialog({ open, onOpenChange, collect, formats = ["dxf", "plt", "pdf", "xlsx"], bookSheets = 0, modelName = "" }) {
  const [choice, setChoice] = useStoredState("dxf.emailChoice", DEFAULT_CHOICE, validChoice);
  const scope = bookSheets > 0 ? choice.scope : "sheet";
  const bookFormats = formats.filter((f) => BOOK_FORMATS.includes(f));
  const sheetFormats = formats.filter((f) => f !== "book");
  const shown = scope === "book" ? bookFormats : sheetFormats;
  const picked = shown.filter((f) => choice[f]);
  const pickedKey = `${scope}:${picked.join(",")}`;

  const [files, setFiles] = useState([]);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [saved, setSaved] = useState([]);
  const [temp, setTemp] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [newEmail, setNewEmail] = useState("");
  const [sending, setSending] = useState(false);
  // null — yoxlanılır; false — serverdə e-poçt qurulmayıb.
  const [configured, setConfigured] = useState(null);
  const buildToken = useRef(0);
  const collectRef = useRef(collect);
  collectRef.current = collect;

  useEffect(() => {
    if (!open) return;
    fetch(appUrl("/api/email/status"), { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : { configured: false }))
      .then((body) => setConfigured(Boolean(body?.configured)))
      .catch(() => setConfigured(false));
    base44.entities.EmailRecipient.list("-created_date", 200)
      .then((list) => {
        setSaved(list);
        setSelected((prev) => new Set([...prev, ...list.map((r) => r.email)]));
      })
      .catch((e) => console.error(e));
  }, [open]);

  // Fayllar pəncərə açılanda və format dəyişəndə yenidən qurulur; köhnə nəticə atılır.
  useEffect(() => {
    if (!open) return undefined;
    const token = ++buildToken.current;
    setBuilding(true);
    setBuildError("");
    setFiles([]);
    if (!picked.length) {
      setBuilding(false);
      return undefined;
    }
    (async () => {
      try {
        const list = await collectRef.current({ scope, formats: Object.fromEntries(picked.map((f) => [f, true])) });
        if (token !== buildToken.current) return;
        setFiles(list);
        if (!list.length) setBuildError(tr("Не удалось подготовить файлы."));
      } catch (e) {
        if (token === buildToken.current) setBuildError(String(e?.message || e));
      } finally {
        if (token === buildToken.current) setBuilding(false);
      }
    })();
    return () => { buildToken.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pickedKey]);

  useEffect(() => {
    const pdf = files.find((f) => /\.pdf$/i.test(f.filename));
    setPdfUrl("");
    if (!pdf) return undefined;
    let alive = true;
    pdfFirstPageImage(pdf.blob).then((url) => { if (alive) setPdfUrl(url); }).catch((e) => console.error(e));
    return () => { alive = false; };
  }, [files]);

  const toggleFormat = (f, on) => setChoice((c) => ({ ...c, [f]: on }));
  const isSaved = (email) => saved.some((r) => r.email.toLowerCase() === email.toLowerCase());
  const select = (email) => setSelected((prev) => new Set(prev).add(email));

  const addEmail = () => {
    const email = newEmail.trim();
    if (!EMAIL_RE.test(email)) return;
    const known = [...saved.map((r) => r.email), ...temp].find((e) => e.toLowerCase() === email.toLowerCase());
    if (!known) setTemp((prev) => [...prev, email]);
    select(known || email);
    setNewEmail("");
  };

  const saveEmail = async (email) => {
    try {
      const created = await base44.entities.EmailRecipient.create({ email });
      setSaved((prev) => [...prev, created]);
      setTemp((prev) => prev.filter((e) => e !== email));
    } catch (e) {
      notify(tr("Не удалось добавить: ") + (e.message || e), "error");
    }
  };

  const removeSaved = async (r) => {
    try {
      await base44.entities.EmailRecipient.delete(r.id);
      setSaved((prev) => prev.filter((x) => x.id !== r.id));
      setSelected((prev) => { const s = new Set(prev); s.delete(r.email); return s; });
    } catch (e) {
      notify(tr("Не удалось удалить: ") + (e.message || e), "error");
    }
  };

  const clearSaved = async () => {
    if (!saved.length) return;
    if (!await confirmDialog({ title: tr("Очистить список адресатов ({0})?", saved.length), confirmText: tr("Очистить"), destructive: true })) return;
    try {
      await base44.entities.EmailRecipient.deleteMany({});
      setSelected((prev) => { const s = new Set(prev); saved.forEach((r) => s.delete(r.email)); return s; });
      setSaved([]);
    } catch (e) {
      notify(tr("Не удалось очистить: ") + (e.message || e), "error");
    }
  };

  const toggle = (email) => setSelected((prev) => {
    const s = new Set(prev);
    if (s.has(email)) s.delete(email); else s.add(email);
    return s;
  });

  const name = modelName || "export";
  const autoSubject = tr("Техническая документация: {0}", name);
  const autoText = tr("Во вложении — {0}: {1}", files.map((f) => f.filename.split(".").pop().toUpperCase()).join(", ") || "—", name);
  const recipients = [...saved.map((r) => r.email), ...temp].filter((e) => selected.has(e));
  const canSend = configured && !building && !sending && files.length > 0 && recipients.length > 0;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const attachments = [];
      for (const f of files) attachments.push({ filename: f.filename, content: await blobToBase64(f.blob) });
      const res = await fetch(appUrl("/api/email/send"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ to: recipients, subject: subject.trim() || autoSubject, text: text.trim() || autoText, attachments }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok && !body.sent) {
        const reason = { not_configured: tr("Отправка почты не настроена на сервере"), too_large: tr("Файлы слишком большие для письма (до 15 МБ)"), bad_attachment: tr("Недопустимое вложение") }[body.error];
        throw new Error(reason || body.error || res.status);
      }
      if (body.sent === body.total) {
        notify(tr("Отправлено на {0} из {1} адрес(ов)", body.sent, body.total), "success");
        onOpenChange(false);
      } else {
        notify(tr("Отправлено на {0} из {1} адрес(ов)", body.sent, body.total) + ". " + tr("Не доставлено: ") + (body.failed || []).join(", "), "error");
      }
    } catch (e) {
      notify(tr("Ошибка отправки: ") + (e.message || e), "error");
    } finally {
      setSending(false);
    }
  };

  const callback = useCallback((v) => onOpenChange(v), [onOpenChange]);
  const addressRow = (email, savedRow) => (
    <div key={email} className="flex items-center gap-2 rounded border border-zinc-200 bg-white px-2 py-1 text-xs">
      <Checkbox checked={selected.has(email)} onCheckedChange={() => toggle(email)} />
      <span className="flex-1 truncate text-muted-foreground">{email}</span>
      {savedRow ? (
        <button type="button" onClick={() => removeSaved(savedRow)} className="shrink-0 text-zinc-400 hover:text-red-500" title={tr("Удалить из сохранённых")}>
          <X className="h-3 w-3" />
        </button>
      ) : (
        <>
          <button type="button" onClick={() => saveEmail(email)} className="flex shrink-0 items-center gap-0.5 text-[10px] text-blue-600 hover:underline" title={tr("Сохранить адрес, чтобы не вводить каждый раз")}>
            <Bookmark className="h-3 w-3" /> {tr("Сохранить")}
          </button>
          <button type="button" onClick={() => { setTemp((p) => p.filter((e) => e !== email)); setSelected((p) => { const s = new Set(p); s.delete(email); return s; }); }} className="shrink-0 text-zinc-400 hover:text-red-500">
            <X className="h-3 w-3" />
          </button>
        </>
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={callback}>
      <DialogContent className="max-h-[92vh] w-[min(96vw,56rem)] max-w-none overflow-y-auto p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle>{tr("Отправить на почту")}</DialogTitle>
          <DialogDescription>{tr("Выберите файлы, адреса и при желании тему и текст. Пустые поля заполнятся сами.")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            {bookSheets > 0 && (
              <div className="flex gap-1 rounded-md bg-zinc-100 p-0.5" role="group">
                {[["sheet", tr("Текущий лист")], ["book", tr("Вся книга ({0})", bookSheets)]].map(([v, label]) => (
                  <button key={v} type="button" onClick={() => setChoice((c) => ({ ...c, scope: v }))} className={`flex-1 rounded px-2 py-1 text-xs ${scope === v ? "bg-white font-medium shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}>{label}</button>
                ))}
              </div>
            )}
            <div>
              <div className="mb-1 text-xs font-semibold">{tr("Формат файлов")}</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                {shown.map((f) => (
                  <label key={f} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={!!choice[f]} onCheckedChange={(v) => toggleFormat(f, v === true)} aria-label={LABELS[f]} />
                    {LABELS[f]}
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-xs font-semibold">{tr("Кому")}</div>
              <div className="flex gap-1">
                <Input
                  type="email"
                  placeholder="email@example.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addEmail(); } }}
                  className="h-8 text-xs"
                />
                <Button type="button" onClick={addEmail} size="sm" variant="outline" className="h-8 shrink-0 px-2"><Plus className="h-3.5 w-3.5" /></Button>
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {temp.map((e) => addressRow(e, null))}
                {saved.map((r) => addressRow(r.email, r))}
              </div>
              {saved.length > 0 && (
                <button type="button" onClick={clearSaved} className="flex items-center gap-0.5 text-[10px] text-red-500 hover:underline">
                  <Trash2 className="h-2.5 w-2.5" /> {tr("Очистить список")}
                </button>
              )}
            </div>

            <div className="space-y-1">
              <div className="text-xs font-semibold">{tr("Тема")}</div>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={autoSubject} maxLength={200} className="h-8 text-xs" />
              <div className="text-xs font-semibold">{tr("Текст письма")}</div>
              <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={autoText} maxLength={2000} rows={4} className="text-xs" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold">{tr("Предпросмотр")}</div>
            <div className="space-y-1.5 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs">
              <div><span className="text-muted-foreground">{tr("Кому")}: </span>{recipients.join(", ") || "—"}</div>
              <div><span className="text-muted-foreground">{tr("Тема")}: </span><b>{subject.trim() || autoSubject}</b></div>
              <div className="whitespace-pre-wrap border-t border-zinc-200 pt-1.5">{text.trim() || autoText}</div>
              <div className="flex flex-wrap gap-1 border-t border-zinc-200 pt-1.5">
                {building && <span className="flex items-center gap-1 text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> {tr("Готовлю файлы…")}</span>}
                {!building && files.map((f) => (
                  <span key={f.filename} className="flex items-center gap-1 rounded bg-white px-1.5 py-0.5 ring-1 ring-zinc-200">
                    <Paperclip className="h-3 w-3" /> {f.filename} <span className="text-muted-foreground">{sizeText(f.blob.size)}</span>
                  </span>
                ))}
                {!building && !files.length && <span className="text-muted-foreground">{picked.length ? buildError : tr("Выберите формат")}</span>}
              </div>
            </div>
            {pdfUrl && <img alt={tr("Предпросмотр")} src={pdfUrl} className="max-h-80 w-full rounded-md border border-zinc-200 bg-white object-contain" />}
            {!pdfUrl && !building && files.length > 0 && !files.some((f) => /\.pdf$/i.test(f.filename)) && (
              <p className="text-[11px] text-muted-foreground">{tr("Предпросмотр чертежа доступен при выбранном PDF.")}</p>
            )}
          </div>
        </div>

        {configured === false && (
          <p className="text-[11px] leading-tight text-amber-700">{tr("Отправка почты пока не настроена на сервере — файлы скачайте через «Экспорт».")}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{tr("Отмена")}</Button>
          <Button type="button" onClick={send} disabled={!canSend} className="gap-1.5">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {sending ? tr("Отправка…") : tr("Отправить ({0})", recipients.length)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
