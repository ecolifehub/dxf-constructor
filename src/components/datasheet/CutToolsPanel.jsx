import React from "react";
import { ArrowDown, ArrowUp, Paintbrush, X } from "lucide-react";
import { CUT_TOOLS, cleanLayer, cutTool } from "@/lib/cutTools";
import { tr } from "@/lib/i18n";

const ROLES = [
  ["outer", "Наружный контур"],
  ["inner", "Вырезы"],
  ["holes", "Отверстия"],
];

// Режим DXF: инструмент станка для контуров выделенных фигур (наружный,
// вырезы, отверстия) и порядок резки. Цвет виден в видах DXF, в файле —
// слой и цвет, в PLT — перо.
export default function CutToolsPanel({ selected = [], onAssign, order, onOrder, innerFirst, onInnerFirst, layers = {}, onLayers, onClose }) {
  const current = (role) => {
    const vals = [...new Set(selected.map((f) => f.data?.cut_tools?.[role] || null))];
    return vals.length === 1 ? vals[0] : "mixed";
  };
  const move = (id, d) => {
    const i = order.indexOf(id), j = i + d;
    if (i < 0 || j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    onOrder(next);
  };
  return (
    <div className="absolute right-3 top-3 z-30 flex max-h-[calc(100%-24px)] w-80 flex-col rounded-lg border border-zinc-200 bg-white text-xs shadow-xl" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2">
        <Paintbrush className="h-4 w-4" />
        <span className="flex-1 font-semibold">{tr("Инструменты и порядок резки")}</span>
        <button type="button" onClick={onClose} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Закрыть")}><X className="h-4 w-4" /></button>
      </div>
      <div className="space-y-3 overflow-auto px-3 py-2">
        <p className="text-[11px] text-zinc-500">
          {selected.length ? tr("Выделено фигур: {0}. Щёлкните цвет — инструмент для контура.", selected.length) : tr("Выделите фигуры на листе (Ctrl или рамкой).")}
        </p>
        {ROLES.map(([role, label]) => {
          const cur = current(role);
          return (
            <div key={role} className="space-y-1">
              <div className="text-[11px] font-medium text-zinc-700">{tr(label)}</div>
              <div className="flex flex-wrap gap-1">
                {[...CUT_TOOLS, null].map((t) => {
                  const id = t ? t.id : null;
                  const on = cur === id;
                  return (
                    <button
                      key={id || "none"} type="button" disabled={!selected.length}
                      onClick={() => onAssign(role, id)}
                      title={t ? tr(t.label) : tr("Без инструмента")}
                      aria-label={`${tr(label)}: ${t ? tr(t.label) : tr("Без инструмента")}`}
                      aria-pressed={on}
                      className={`flex h-6 items-center gap-1 rounded border px-1.5 text-[10px] disabled:opacity-40 ${on ? "border-zinc-900 ring-1 ring-zinc-900" : "border-zinc-200 hover:border-zinc-400"}`}
                    >
                      <span className="h-3 w-3 rounded-sm border border-zinc-300" style={{ background: t ? t.hex : "#fff" }} />
                      {t ? tr(t.label) : "—"}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        <div className="space-y-1 border-t border-zinc-100 pt-2">
          <div className="text-[11px] font-medium text-zinc-700">{tr("Порядок резки")}</div>
          {order.map((id, i) => {
            const t = cutTool(id);
            return (
              <div key={id} className="flex items-center gap-1.5">
                <span className="w-4 text-right text-[10px] text-zinc-400">{i + 1}</span>
                <span className="h-3 w-3 rounded-sm" style={{ background: t.hex }} />
                <span className="min-w-0 flex-1 truncate">{tr(t.label)} <span className="text-[10px] text-zinc-400">{tr("перо {0}", t.pen)}</span></span>
                <input
                  aria-label={tr("Слой DXF: {0}", tr(t.label))} title={tr("Имя слоя в DXF (латиница)")}
                  value={layers[id] ?? t.layer}
                  onChange={(e) => onLayers({ ...layers, [id]: cleanLayer(e.target.value) || "" })}
                  className="w-20 rounded border border-zinc-300 px-1 py-0.5 text-right font-mono text-[10px]"
                />
                <button type="button" disabled={i === 0} onClick={() => move(id, -1)} className="rounded p-0.5 hover:bg-zinc-100 disabled:opacity-30" aria-label={tr("Выше")}><ArrowUp className="h-3 w-3" /></button>
                <button type="button" disabled={i === order.length - 1} onClick={() => move(id, 1)} className="rounded p-0.5 hover:bg-zinc-100 disabled:opacity-30" aria-label={tr("Ниже")}><ArrowDown className="h-3 w-3" /></button>
              </div>
            );
          })}
          <label className="flex items-center gap-1.5 pt-1">
            <input type="checkbox" checked={innerFirst} onChange={(e) => onInnerFirst(e.target.checked)} />
            <span>{tr("Сначала вырезы и отверстия, потом наружный контур")}</span>
          </label>
          <p className="text-[10px] leading-snug text-zinc-400">{tr("DXF и PLT пишутся в этом порядке: каждый инструмент — свой слой и цвет (в PLT — перо).")}</p>
        </div>
      </div>
    </div>
  );
}
