import React, { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Trash2, Mail, Send, Plus, X } from "lucide-react";
import { getDimensionsPdfBlob } from "@/lib/exportDimensionsPdf";
import { getDxfBlob } from "@/lib/exportDxf";
import { tr } from "@/lib/i18n";
import { appUrl } from "@/lib/appUrl";
import { confirmDialog, notify } from "@/lib/dialogs";

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

export default function EmailSendPanel({ data, holes = [], splitOpts = null }) {
  const [recipients, setRecipients] = useState([]);
  const [newEmail, setNewEmail] = useState("");
  const [selected, setSelected] = useState(new Set());
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  // null — yoxlanılır; false — serverdə e-poçt qurulmayıb (göndəriş bağlıdır).
  const [configured, setConfigured] = useState(null);

  useEffect(() => {
    fetch(appUrl("/api/email/status"), { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : { configured: false }))
      .then((body) => setConfigured(Boolean(body?.configured)))
      .catch(() => setConfigured(false));
  }, []);

  const load = useCallback(async () => {
    try {
      const list = await base44.entities.EmailRecipient.list("-created_date", 200);
      setRecipients(list);
      setSelected(new Set(list.map((r) => r.email)));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addRecipient = async () => {
    const email = newEmail.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    try {
      const created = await base44.entities.EmailRecipient.create({ email });
      setRecipients((prev) => [...prev, created]);
      setSelected((prev) => new Set(prev).add(email));
      setNewEmail("");
    } catch (e) {
      notify(tr("Не удалось добавить: ") + (e.message || e), "error");
    }
  };

  const removeRecipient = async (id, email) => {
    try {
      await base44.entities.EmailRecipient.delete(id);
      setRecipients((prev) => prev.filter((r) => r.id !== id));
      setSelected((prev) => {
        const s = new Set(prev);
        s.delete(email);
        return s;
      });
    } catch (e) {
      notify(tr("Не удалось удалить: ") + (e.message || e), "error");
    }
  };

  const clearAll = async () => {
    if (!recipients.length) return;
    if (!await confirmDialog({ title: tr("Очистить список адресатов ({0})?", recipients.length), confirmText: tr("Очистить"), destructive: true })) return;
    try {
      await base44.entities.EmailRecipient.deleteMany({});
      setRecipients([]);
      setSelected(new Set());
    } catch (e) {
      notify(tr("Не удалось очистить: ") + (e.message || e), "error");
    }
  };

  const toggleSelect = (email) => {
    setSelected((prev) => {
      const s = new Set(prev);
      if (s.has(email)) s.delete(email);
      else s.add(email);
      return s;
    });
  };

  const handleSend = async () => {
    const emails = [...selected];
    if (!emails.length) return;
    setSending(true);
    try {
      const baseName = `datasheet_${data.model || "export"}`;

      const pdfBlob = await getDimensionsPdfBlob(data, holes, splitOpts);
      const dxfBlob = getDxfBlob(data, holes, splitOpts);
      const res = await fetch(appUrl("/api/email/send"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          to: emails,
          subject: tr("Техническая документация: {0}", data.model || "export"),
          text: tr("Во вложении — DXF и PDF с размерами: {0}", data.model || "export"),
          attachments: [
            { filename: `${baseName}.pdf`, content: await blobToBase64(pdfBlob) },
            { filename: `${baseName}.dxf`, content: await blobToBase64(dxfBlob) },
          ],
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok && !body.sent) throw new Error(body.error === "not_configured" ? tr("Отправка почты не настроена на сервере") : body.error || res.status);
      if (body.sent === body.total) notify(tr("Отправлено на {0} из {1} адрес(ов)", body.sent, body.total), "success");
      else notify(tr("Отправлено на {0} из {1} адрес(ов)", body.sent, body.total) + ". " + tr("Не доставлено: ") + (body.failed || []).join(", ") + (body.error ? ` (${body.error})` : ""), "error");
    } catch (e) {
      notify(tr("Ошибка отправки: ") + (e.message || e), "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border-t border-zinc-200 pt-2 space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5" /> {tr("Отправить на почту")}
        </h4>
        {recipients.length > 0 && (
          <button
            type="button"
            onClick={clearAll}
            className="text-[10px] text-red-500 hover:underline flex items-center gap-0.5"
          >
            <Trash2 className="w-2.5 h-2.5" /> {tr("Очистить список")}
          </button>
        )}
      </div>

      <div className="flex gap-1">
        <Input
          type="email"
          placeholder="email@example.com"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addRecipient();
            }
          }}
          className="h-8 text-xs"
        />
        <Button
          onClick={addRecipient}
          size="sm"
          variant="outline"
          className="h-8 px-2 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </Button>
      </div>

      {recipients.length > 0 && (
        <div className="space-y-1 max-h-32 overflow-y-auto">
          {recipients.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-2 px-2 py-1 rounded border border-zinc-200 bg-white text-xs"
            >
              <Checkbox
                checked={selected.has(r.email)}
                onCheckedChange={() => toggleSelect(r.email)}
              />
              <span className="flex-1 truncate text-muted-foreground">{r.email}</span>
              <button
                type="button"
                onClick={() => removeRecipient(r.id, r.email)}
                className="text-zinc-400 hover:text-red-500 shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {configured === false && (
        <p className="text-[10px] leading-tight text-amber-700">
          {tr("Отправка почты пока не настроена на сервере — файлы скачайте через «Экспорт».")}
        </p>
      )}
      <Button
        onClick={handleSend}
        disabled={sending || selected.size === 0 || !configured}
        size="sm"
        variant="outline"
        className="w-full h-8 text-xs gap-1.5"
      >
        <Send className="w-3.5 h-3.5" />
        {sending ? tr("Отправка…") : tr("Отправить ({0})", selected.size)}
      </Button>
    </div>
  );
}