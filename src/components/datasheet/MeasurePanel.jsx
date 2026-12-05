import React from "react";
import { Button } from "@/components/ui/button";
import { Ruler, X } from "lucide-react";
import { measureInfo, fmtMm } from "@/lib/measureLabels";
import { tr } from "@/lib/i18n";

// Список снятых измерений: каждое — длина и угол между двумя точками плана.
export default function MeasurePanel({ measurements = [], selectedId = null, onSelect, onDelete, onClear }) {
  return (
    <div className="absolute top-3 right-3 z-30 w-56 bg-white border border-zinc-300 rounded-lg shadow-lg p-2">
      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-zinc-200">
        <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.15em] text-zinc-500">
          <Ruler className="w-3.5 h-3.5 text-teal-600" />
          {tr("Измерения")}
        </span>
        <span className="font-mono text-[10px] text-zinc-400">{measurements.length}</span>
      </div>

      {measurements.length === 0 ? (
        <p className="text-[11px] leading-tight text-zinc-500">
          {tr("Клик — начало, второй клик — конец. Точка цепляется к вершине объекта.")}
        </p>
      ) : (
        <div className="max-h-48 overflow-y-auto space-y-1">
          {measurements.map((m, i) => {
            const info = measureInfo(m.p1, m.p2);
            return (
              <div
                key={m.id}
                onClick={() => onSelect?.(m.id === selectedId ? null : m.id)}
                className={`flex cursor-pointer items-center gap-1 rounded border px-1.5 py-1 font-mono text-[10px] text-zinc-700 ${m.id === selectedId ? "border-orange-400 bg-orange-50" : "border-zinc-200 bg-zinc-50"}`}
              >
                <span className="text-zinc-400">#{i + 1}</span>
                <span className="flex-1">{fmtMm(info.len)} {tr("мм")}</span>
                <span className="text-zinc-400">∠{fmtMm(info.angle)}°</span>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onDelete?.(m.id); }}
                  title={tr("Удалить измерение")}
                  className="text-zinc-400 hover:text-zinc-700"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {measurements.length > 0 && (
        <p className="mt-1.5 text-[10px] leading-tight text-zinc-400">
          {tr("Клик по размеру — выбрать, Delete — удалить. Повторное нажатие на «Измерить» удаляет все. В PDF размеры идут как на экране, в DXF/PLT — нет.")}
        </p>
      )}
      {measurements.length > 0 && (
        <Button size="sm" variant="outline" className="w-full h-7 mt-1.5 text-[11px]" onClick={onClear}>
          {tr("Очистить все")}
        </Button>
      )}
    </div>
  );
}