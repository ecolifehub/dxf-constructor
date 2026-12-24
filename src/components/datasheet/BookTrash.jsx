import React, { useCallback, useEffect, useState } from "react";
import { Trash2, RotateCcw, ChevronDown, ChevronRight } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { tr } from "@/lib/i18n";
import { confirmDialog, notify } from "@/lib/dialogs";
import { Checkbox } from "@/components/ui/checkbox";

// Корзина удалённых книг: сервер хранит удалённую книгу 30 дней (BookTrash),
// отсюда её можно вернуть в «Книги» или удалить навсегда — по одной, выбранные
// или все сразу («Очистить корзину»).
const DAYS = 30;
const daysLeft = (t) => Math.max(0, Math.ceil((Date.parse(t.deleted_at) + DAYS * 86400000 - Date.now()) / 86400000));
const fmtDate = (s) => {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export default function BookTrash({ refreshKey = 0, onRestored }) {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null); // id книги или "many" — действие над несколькими
  const [picked, setPicked] = useState([]);
  const [done, setDone] = useState(0);
  const load = useCallback(async () => {
    try {
      const list = await base44.entities.BookTrash.list();
      setItems((list || []).filter((t) => t && t.deleted_at).sort((a, b) => (a.deleted_at < b.deleted_at ? 1 : -1)));
    } catch { setItems([]); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const restoreOne = async (t) => {
    const full = await base44.entities.BookTrash.get(t.id);
    if (!full?.item) throw new Error(tr("Книга не найдена в корзине."));
    const { updated_date: _u, ...item } = full.item;
    const created = await base44.entities.Datasheet.create(item);
    await base44.entities.BookTrash.delete(t.id);
    onRestored?.(created);
  };
  const purgeOne = (t) => base44.entities.BookTrash.delete(t.id);

  // Одна книга или несколько: по 4 запроса сразу; книга уходит из списка, как только готова.
  const run = async (list, one, failText) => {
    setBusy(list.length > 1 ? "many" : list[0].id);
    setDone(0);
    const failed = [];
    for (let i = 0; i < list.length; i += 4) {
      const part = list.slice(i, i + 4);
      const res = await Promise.allSettled(part.map(one));
      const ok = part.filter((_, k) => res[k].status === "fulfilled").map((t) => t.id);
      res.forEach((x) => { if (x.status === "rejected") failed.push(x.reason); });
      setItems((prev) => prev.filter((x) => !ok.includes(x.id)));
      setPicked((prev) => prev.filter((id) => !ok.includes(id)));
      setDone(Math.min(i + 4, list.length));
    }
    setBusy(null);
    if (failed.length) notify(failText + (list.length > 1 ? `${failed.length} / ${list.length}. ` : "") + (failed[0]?.message || failed[0]), "error");
    return list.length - failed.length;
  };

  const restore = async (list) => {
    const n = await run(list, restoreOne, tr("Не удалось восстановить: "));
    if (n) notify(list.length === 1 ? tr("Книга «{0}» восстановлена.", list[0].name) : tr("Восстановлено книг: {0}", n), "success");
  };
  const purge = async (list, all = false) => {
    const ok = await confirmDialog({
      title: all ? tr("Очистить корзину? Книг: {0}", list.length) : list.length === 1 ? tr("Удалить «{0}» навсегда?", list[0].name) : tr("Удалить навсегда выбранные книги ({0})?", list.length),
      description: list.length === 1 ? tr("Книгу уже нельзя будет вернуть.") : tr("Корзина общая для всех пользователей. Вернуть эти книги уже нельзя будет."),
      confirmText: tr("Удалить навсегда"),
      destructive: true,
    });
    if (!ok) return;
    const n = await run(list, purgeOne, tr("Не удалось удалить: "));
    if (n && list.length > 1) notify(tr("Удалено навсегда: {0}", n), "success");
  };
  const chosen = items.filter((t) => picked.includes(t.id));
  const allOn = chosen.length === items.length;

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
        <>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pb-1.5">
          <label className="flex cursor-pointer items-center gap-1.5 text-zinc-600">
            <Checkbox
              checked={allOn ? true : chosen.length ? "indeterminate" : false} disabled={!!busy}
              onCheckedChange={() => setPicked(allOn ? [] : items.map((t) => t.id))} aria-label={tr("Выбрать все")}
              className="data-[state=checked]:bg-blue-600 data-[state=indeterminate]:bg-blue-600"
            />
            {chosen.length ? tr("Выбрано: {0}", chosen.length) : tr("Выбрать все")}
          </label>
          <span className="ml-auto flex items-center gap-1">
            {busy === "many" ? <span className="text-zinc-500">{tr("Обработано: {0}", done)}</span> : chosen.length > 0 ? (
              <>
                <button type="button" disabled={!!busy} className="flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-blue-700 hover:bg-blue-100 disabled:opacity-40" onClick={() => restore(chosen)}>
                  <RotateCcw className="h-3 w-3" />{tr("Вернуть ({0})", chosen.length)}
                </button>
                <button type="button" disabled={!!busy} className="flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-red-700 hover:bg-red-100 disabled:opacity-40" onClick={() => purge(chosen, allOn && chosen.length > 1)}>
                  <Trash2 className="h-3 w-3" />{tr("Удалить ({0})", chosen.length)}
                </button>
              </>
            ) : (
              <button type="button" disabled={!!busy} className="flex items-center gap-1 rounded border border-red-200 px-1.5 py-0.5 text-red-700 hover:bg-red-50 disabled:opacity-40" onClick={() => purge(items, true)}>
                <Trash2 className="h-3 w-3" />{tr("Очистить корзину")}
              </button>
            )}
          </span>
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto px-2 pb-2">
          {items.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded border border-zinc-200 bg-white px-2 py-1.5">
              <Checkbox
                checked={picked.includes(t.id)} disabled={!!busy} aria-label={t.name}
                onCheckedChange={() => setPicked((prev) => (prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]))}
                className="shrink-0 data-[state=checked]:bg-blue-600"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-zinc-800" title={t.name}>{t.name}</div>
                <div className="text-[10px] text-zinc-400">
                  {t.is_book ? tr("листов: {0}", t.sheets || 0) + " · " : ""}
                  {tr("удалена {0}", fmtDate(t.deleted_at))}{t.deleted_by ? ` · ${t.deleted_by}` : ""} · {tr("осталось дней: {0}", daysLeft(t))}
                </div>
              </div>
              <button type="button" disabled={!!busy} className="rounded border border-blue-200 bg-blue-50 p-1 text-blue-700 hover:bg-blue-100 disabled:opacity-40" onClick={() => restore([t])} title={tr("Вернуть книгу в «Книги»")} aria-label={tr("Восстановить")}>
                <RotateCcw className="h-3 w-3" />
              </button>
              <button type="button" disabled={!!busy} className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40" onClick={() => purge([t])} title={tr("Удалить навсегда")} aria-label={tr("Удалить навсегда")}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
        </>
      )}
    </div>
  );
}
