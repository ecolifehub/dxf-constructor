import React from "react";
import { LayoutGrid, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CalcInput } from "@/components/ui/calc-input";
import { tr } from "@/lib/i18n";

// Панель «Заполнить» (модель и рисунок): голубой — что раскладываем (с
// количеством; пусто — сколько поместится), фиолетовый — куда (несколько основ
// заполняются по очереди). Роли — кнопками в строке или из выделения на листе.
export default function NestPanel({ items, roles, counts, onRole, onCount, onMarkSelected, selectedCount, gap, onGap, busy, error, onRun, onClose }) {
  const sources = items.filter((it) => roles[it.id] === "source");
  const targets = items.filter((it) => roles[it.id] === "target");
  const order = { source: 0, target: 1 };
  const rows = [...items].sort((a, b) => (order[roles[a.id]] ?? 2) - (order[roles[b.id]] ?? 2));
  const roleBtn = (it, role) => {
    const on = roles[it.id] === role;
    const cls = role === "source"
      ? (on ? "border-sky-500 bg-sky-500 text-white" : "border-sky-300 text-sky-700 hover:bg-sky-50")
      : (on ? "border-purple-600 bg-purple-600 text-white" : "border-purple-300 text-purple-700 hover:bg-purple-50");
    return (
      <button type="button" onClick={() => onRole(it.id, on ? null : role)} className={`rounded-full border px-2 py-0.5 text-[10px] ${cls}`}
        title={role === "source" ? tr("Что раскладывать") : tr("Куда раскладывать")}>
        {role === "source" ? tr("Что") : tr("Куда")}
      </button>
    );
  };
  return (
    <div className="absolute right-3 top-3 z-30 flex max-h-[calc(100%-24px)] w-80 flex-col rounded-lg border border-zinc-200 bg-white text-xs shadow-xl" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2">
        <LayoutGrid className="h-4 w-4" />
        <span className="flex-1 font-semibold">{tr("Заполнить")}</span>
        <button type="button" onClick={onClose} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Закрыть")}><X className="h-4 w-4" /></button>
      </div>
      <div className="space-y-2 overflow-auto px-3 py-2">
        <p className="text-[11px] leading-snug text-zinc-500">
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border-2 border-sky-500 align-middle" />{tr("голубой — что раскладывать")} ·{" "}
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border-2 border-purple-600 align-middle" />{tr("фиолетовый — куда")}.{" "}
          {tr("Количество пусто — сколько поместится.")}
        </p>
        <div className="flex gap-1.5">
          <button type="button" disabled={!selectedCount} onClick={() => onMarkSelected("source")} className="flex-1 rounded-md border border-sky-300 px-2 py-1 text-[11px] text-sky-700 hover:bg-sky-50 disabled:opacity-40">{tr("Что ← выделенные")}</button>
          <button type="button" disabled={!selectedCount} onClick={() => onMarkSelected("target")} className="flex-1 rounded-md border border-purple-300 px-2 py-1 text-[11px] text-purple-700 hover:bg-purple-50 disabled:opacity-40">{tr("Куда ← выделенные")}</button>
        </div>
        <div className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
          {rows.map((it) => (
            <div key={it.id} className="flex items-center gap-1.5 px-2 py-1">
              <span className="min-w-0 flex-1 truncate" title={it.name}>{it.name}</span>
              {roleBtn(it, "source")}
              {roleBtn(it, "target")}
              {roles[it.id] === "source" ? (
                <CalcInput
                  aria-label={tr("Количество: {0}", it.name)}
                  placeholder={tr("макс.")}
                  value={counts[it.id] ?? ""}
                  onChange={(e) => onCount(it.id, e.target.value)}
                  className="h-6 w-16 px-1 text-right text-[11px]"
                />
              ) : <span className="w-16" />}
            </div>
          ))}
          {!rows.length && <p className="px-2 py-3 text-center text-zinc-400">{tr("Нет замкнутых контуров.")}</p>}
        </div>
        <label className="flex items-center justify-between gap-2">
          <span className="text-zinc-500">{tr("Зазор между деталями, мм")}</span>
          <CalcInput value={gap} onChange={(e) => onGap(e.target.value)} className="h-7 w-20 text-right text-xs" />
        </label>
        {error && <p role="alert" className="text-[11px] text-destructive">{error}</p>}
      </div>
      <div className="border-t border-zinc-100 px-3 py-2">
        <Button className="w-full gap-1.5" disabled={busy || !sources.length || !targets.length} onClick={onRun}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? tr("Раскладка…") : !sources.length ? tr("Отметьте, что раскладывать") : !targets.length ? tr("Отметьте, куда раскладывать") : tr("Заполнить ({0} → {1})", sources.length, targets.length)}
        </Button>
      </div>
    </div>
  );
}
