import React from "react";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { objectLabel, objectMetrics } from "@/lib/drawObjects";
import { tr } from "@/lib/i18n";

const mm = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);

export default function ContourObjectsList({
  objects = [],
  selectedId = null,
  selectedIds = null,
  onSelect,
  onToggleHidden,
  onDelete,
  onColorChange,
}) {
  if (!objects.length) {
    return (
      <div className="px-3 py-6 text-center text-[11px] leading-relaxed text-muted-foreground">
        {tr("Контуров и отрезков нет. Добавьте объект инструментами на макете.")}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {objects.map((o, i) => {
        const m = objectMetrics(o);
        const active = Array.isArray(selectedIds) ? selectedIds.includes(o.id) : o.id === selectedId;
        return (
          <div
            key={o.id}
            onClick={(e) => onSelect?.(o.id, e.ctrlKey || e.metaKey)}
            title={tr("Клик — выбрать · Ctrl+клик — добавить к выделению")}
            className={`group flex items-center gap-2 rounded-md border px-2 py-1.5 cursor-pointer transition-colors ${
              active ? "border-orange-300 bg-orange-50" : "border-zinc-200 bg-white hover:bg-zinc-50"
            } ${o.hidden ? "opacity-50" : ""}`}
          >
            <label
              className="relative w-4 h-4 shrink-0 rounded-full border border-zinc-300 cursor-pointer overflow-hidden"
              style={{ background: o.color || "#334155" }}
              title={tr("Цвет объекта")}
            >
              <input
                type="color"
                value={o.color || "#334155"}
                onChange={(e) => onColorChange?.(o.id, e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </label>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-1.5">
                <span className={`truncate text-xs font-medium ${active ? "text-orange-700" : "text-zinc-800"}`}>
                  {objectLabel(o, i)}
                </span>
                <span className="shrink-0 text-[10px] text-zinc-400">{o.ellipse ? tr("эллипс") : m.circle ? tr("окружность") : tr("{0} отр.", m.segments)}</span>
              </div>
              <div className="truncate font-mono text-[10px] text-zinc-500">
                {mm(m.width)}×{mm(m.height)} {tr("мм · L=")}{mm(m.total)} {tr("мм")}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onToggleHidden?.(o.id); }}
              className="p-1 text-zinc-400 hover:text-zinc-700"
              title={o.hidden ? tr("Показать") : tr("Скрыть")}
            >
              {o.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDelete?.(o.id); }}
              className="p-1 text-zinc-400 hover:text-destructive"
              title={tr("Удалить объект")}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}