import React, { useState, useEffect, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Trash2, Mail, Send, Plus, X } from "lucide-react";
import { getDimensionsPdfBlob } from "@/lib/exportDimensionsPdf";
import { getDxfBlob } from "@/lib/exportDxf";
import { tr } from "@/lib/i18n";

export default function EmailSendPanel({ data, holes = [], splitOpts = null }) {
  const [recipients, setRecipients] = useState([]);
  const [newEmail, setNewEmail] = useState("");
  const [selected, setSelected] = useState(new Set());
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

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
      alert(tr("Не удалось добавить: ") + (e.message || e));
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
      alert(tr("Не удалось удалить: ") + (e.message || e));
    }
  };

  const clearAll = async () => {
    if (!recipients.length) return;
    if (!confirm(tr("Очистить список адресатов ({0})?", recipients.length))) return;
    try {
      await base44.entities.EmailRecipient.deleteMany({});
      setRecipients([]);
      setSelected(new Set());
    } catch (e) {
      alert(tr("Не удалось очистить: ") + (e.message || e));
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
      const pdfFile = new File([pdfBlob], `${baseName}.pdf`, { type: "application/pdf" });
      const { file_url: pdfUrl } = await base44.integrations.Core.UploadPublicFile({ file: pdfFile });

      const dxfBlob = getDxfBlob(data, holes, splitOpts);
      const dxfFile = new File([dxfBlob], `${baseName}.dxf`, { type: "application/dxf" });
      const { file_url: dxfUrl } = await base44.integrations.Core.UploadPublicFile({ file: dxfFile });

      const subject = `Datasheet: ${data.model || "export"}`;
      const html = tr("\n        <h3>Техническая документация: {0}</h3>\n        <p><a href=\"{1}\">Скачать PDF (с размерами)</a></p>\n        <p><a href=\"{2}\">Скачать DXF</a></p>\n      ", data.model || "—", pdfUrl, dxfUrl);

      let sent = 0;
      for (const email of emails) {
        try {
          await base44.integrations.Core.SendEmail({ to: email, subject, html });
          sent++;
        } catch (e) {
          console.error(`Failed to send to ${email}:`, e);
        }
      }
      alert(tr("Отправлено на {0} из {1} адрес(ов)", sent, emails.length));
    } catch (e) {
      alert(tr("Ошибка отправки: ") + (e.message || e));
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

      <Button
        onClick={handleSend}
        disabled={sending || selected.size === 0}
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