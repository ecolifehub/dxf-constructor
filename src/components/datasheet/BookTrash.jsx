import React, { useCallback, useEffect, useState } from "react";
import { Trash2, RotateCcw, ChevronDown, ChevronRight } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { tr } from "@/lib/i18n";
import { confirmDialog, notify } from "@/lib/dialogs";

// Корзина удалённых книг: сервер хранит удалённую книгу 30 дней (BookTrash),
// отсюда её можно вернуть в «Книги» или удалить навсегда.
const DAYS = 30;
const daysLeft = (t) => Math.max(0, Math.ceil((Date.parse(t.deleted_at) + DAYS * 86400000 - Date.now()) / 86400000));
const fmtDate = (s) => {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export default function BookTrash({ refreshKey = 0, onRestored }) {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const load = useCallback(async () => {
    try {
      const list = await base44.entities.BookTrash.list();
      setItems((list || []).filter((t) => t && t.deleted_at).sort((a, b) => (a.deleted_at < b.deleted_at ? 1 : -1)));
    } catch { setItems([]); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const restore = async (t) => {
    setBusy(t.id);
    try {
      const full = await base44.entities.BookTrash.get(t.id);
      if (!full?.item) throw new Error(tr("Книга не найдена в корзине."));
      const { updated_date: _u, ...item } = full.item;
      const created = await base44.entities.Datasheet.create(item);
      await base44.entities.BookTrash.delete(t.id);
      setItems((prev) => prev.filter((x) => x.id !== t.id));
      onRestored?.(created);
      notify(tr("Книга «{0}» восстановлена.", t.name), "success");
    } catch (e) {
      notify(tr("Не удалось восстановить: ") + (e.message || e), "error");
    } finally { setBusy(null); }
  };

  const purge = async (t) => {
    const ok = await confirmDialog({
      title: tr("Удалить «{0}» навсегда?", t.name),
      description: tr("Книгу уже нельзя будет вернуть."),
      confirmText: tr("Удалить навсегда"),
      destructive: true,
    });
    if (!ok) return;
    setBusy(t.id);
    try {
      await base44.entities.BookTrash.delete(t.id);
      setItems((prev) => prev.filter((x) => x.id !== t.id));
    } catch (e) {
      notify(tr("Не удалось удалить: ") + (e.message || e), "error");
    } finally { setBusy(null); }
  };

  if (!items.length) return null;
  return (
    <div className="mb-2 rounded-md border border-dashed border-zinc-300 bg-zinc-50/70 text-[11px]">
      <button type="button" className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-zinc-600 hover:text-zinc-900" onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <Trash2 className="h-3.5 w-3.5" />
        <span className="font-medium">{tr("Корзина")}</span>
        <span className="text-zinc-400">{items.length}</span>
        <span className="ml-auto text-zinc-400">{tr("хранится {0} дней", DAYS)}</span>
      </button>
      {open && (
        <div className="max-h-64 space-y-1 overflow-y-auto px-2 pb-2">
          {items.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded border border-zinc-200 bg-white px-2 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-zinc-800" title={t.name}>{t.name}</div>
                <div className="text-[10px] text-zinc-400">
                  {t.is_book ? tr("листов: {0}", t.sheets || 0) + " · " : ""}
                  {tr("удалена {0}", fmtDate(t.deleted_at))}{t.deleted_by ? ` · ${t.deleted_by}` : ""} · {tr("осталось дней: {0}", daysLeft(t))}
                </div>
              </div>
              <button type="button" disabled={busy === t.id} className="flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-blue-700 hover:bg-blue-100 disabled:opacity-40" onClick={() => restore(t)} title={tr("Вернуть книгу в «Книги»")}>
                <RotateCcw className="h-3 w-3" />{tr("Восстановить")}
              </button>
              <button type="button" disabled={busy === t.id} className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40" onClick={() => purge(t)} title={tr("Удалить навсегда")} aria-label={tr("Удалить навсегда")}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
