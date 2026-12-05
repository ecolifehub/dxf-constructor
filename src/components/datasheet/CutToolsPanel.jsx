import React from "react";
import { ArrowDown, ArrowUp, Paintbrush, X } from "lucide-react";
import { CUT_TOOLS, cleanLayer, cutTool } from "@/lib/cutTools";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";
import { evalNumber } from "@/lib/calc";

const ROLES = [
  ["outer", "Наружный контур"],
  ["inner", "Вырезы"],
  ["holes", "Отверстия"],
];

// Режим DXF: инструмент станка для контуров выделенных фигур (наружный,
// вырезы, отверстия) и порядок резки. Цвет виден в видах DXF, в файле —
// слой и цвет, в PLT — перо.
export default function CutToolsPanel({ selected = [], onAssign, order, onOrder, innerFirst, onInnerFirst, layers = {}, onLayers, onBridges, onClose, onSlot, inline = false }) {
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
    <div className={inline ? "text-xs" : "absolute right-3 top-3 z-30 flex max-h-[calc(100%-24px)] w-[340px] flex-col rounded-lg border border-zinc-200 bg-white text-xs shadow-xl"} onPointerDown={(e) => e.stopPropagation()}>
      {!inline && <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2">
        <Paintbrush className="h-4 w-4" />
        <span className="flex-1 font-semibold">{tr("Инструменты и порядок резки")}</span>
        <button type="button" onClick={onClose} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Закрыть")}><X className="h-4 w-4" /></button>
      </div>}
      <div className={inline ? "space-y-3" : "space-y-3 overflow-auto px-3 py-2"}>
        {/* Отверстия, деление на части, шип-паз активной фигуры (из DxfExportPanel). */}
        {onSlot && <div ref={onSlot} className="border-b border-zinc-200 pb-3 empty:hidden" />}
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
        {onBridges && <BridgeFields selected={selected} onBridges={onBridges} />}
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

// Перемычки на наружном контуре выделенных фигур: количество и ширина.
function BridgeFields({ selected, onBridges }) {
  const same = (get) => { const v = [...new Set(selected.map(get))]; return v.length === 1 ? String(v[0]) : ""; };
  const count = same((f) => Number(f.exportState?.bridges?.count) || 0);
  const width = same((f) => Number(f.exportState?.bridges?.width) || 0.5);
  const apply = (c, w) => {
    const cn = evalNumber(c), wn = evalNumber(w);
    if (!Number.isFinite(cn) || !Number.isFinite(wn)) return;
    // count 0 — перемычек нет (ширина помнится).
    onBridges({ count: Math.max(0, Math.floor(cn)), width: Math.max(0, wn) });
  };
  return (
    <div className="space-y-1 border-t border-zinc-100 pt-2" title={tr("Полоска шириной N через зазор соединяет соседние детали: всё режется одним контуром, детали не проваливаются")}>
      <div className="text-[11px] font-medium text-zinc-700">{tr("Перемычки между деталями")}</div>
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center justify-between gap-1">
          <span className="text-zinc-500">{tr("Кол-во")}</span>
          <CalcInput disabled={!selected.length} aria-label={tr("Количество перемычек")} value={count} onChange={(e) => apply(e.target.value, width || 0.5)} className="h-6 w-14 text-right text-[11px]" />
        </label>
        <label className="flex flex-1 items-center justify-between gap-1">
          <span className="text-zinc-500">{tr("Ширина, мм")}</span>
          <CalcInput disabled={!selected.length} aria-label={tr("Ширина перемычки, мм")} value={width} onChange={(e) => apply(count || 0, e.target.value)} className="h-6 w-14 text-right text-[11px]" />
        </label>
      </div>
    </div>
  );
}
