import React, { useState } from "react";
import { DEFAULT_FIGURE_COLOR } from "@/lib/figureColors";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import StartShapes from "./StartShapes";
import { Plus, Trash2, Copy, Layers, Scissors } from "lucide-react";
import { tr } from "@/lib/i18n";

const TYPE_SHORT = {
  linear: tr("Лин"), polygon: tr("Мног"), circle: tr("Окр"), ellipse: tr("Элл"),
  zigzag: tr("Зиг"), snake: tr("Змей"), ring: tr("Кольцо"), double_sided: tr("2стор"),
  triangle: tr("Треуг"), square: tr("Квад"), custom: tr("Негатив"),
};

export default function FigureList({ figures = [], activeIndex = 0, selectedIds = [], onSelect, onAdd, onAddShape, onOpenRibs, onOpenAcoustic, onDelete, onDuplicate }) {
  // «+ Фигура» открывает то же меню фигур, что и «С чего начать» на новом листе.
  const [addOpen, setAddOpen] = useState(false);
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {figures.map((f, i) => {
        const isActive = i === activeIndex;
        const isSelected = !isActive && selectedIds.includes(f.id);
        const label = f.data?.construction_type === 'custom' ? (f.data.model || tr("Контур")) : (TYPE_SHORT[f.data?.construction_type] || tr("Фиг"));
        return (
          <div
            key={f.id}
            className={`group flex items-center gap-1 pl-2 pr-1 py-1 rounded-md border text-xs cursor-pointer transition-colors ${
              isActive ? "bg-zinc-900 text-white border-zinc-900" : isSelected ? "bg-blue-50 text-blue-800 border-blue-400 ring-1 ring-blue-300" : "bg-white text-zinc-600 border-zinc-200 hover:border-zinc-300"
            }`}
            onClick={(e) => onSelect(i, e)}
            title={tr("Фигура {0} · {1} · Ctrl — выделить несколько", i + 1, f.data?.construction_type || "")}
          >
            <span className="font-medium">{i + 1}</span>
            <span
              className="w-3 h-3 rounded-full border border-black/10 shrink-0"
              style={{ background: f.color || DEFAULT_FIGURE_COLOR }}
              title={f.color || tr("Авто")}
            />
            <span className="opacity-70 max-w-28 truncate" title={label}>{label}</span>
            <button
              type="button"
              className={`ml-1 p-0.5 rounded hover:bg-black/10 ${isActive ? "text-white/80" : "text-zinc-400"}`}
              onClick={(e) => { e.stopPropagation(); onDuplicate(i); }}
              title={tr("Дублировать")}
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              className={`p-1 rounded hover:bg-red-100 ${isActive ? "text-white/80 hover:text-red-300" : "text-red-400 hover:text-red-600"}`}
              onClick={(e) => { e.stopPropagation(); onDelete(i); }}
              title={tr("Удалить (Del)")}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
      {onAddShape ? (
        <Popover open={addOpen} onOpenChange={setAddOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-dashed border-zinc-300 text-xs text-zinc-500 hover:border-zinc-400 hover:text-zinc-700"
              title={tr("Добавить фигуру")}
            >
              <Plus className="w-3 h-3" />
              {tr("Фигура")}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[340px] p-3">
            <div className="text-sm font-semibold text-zinc-900">{tr("Добавить фигуру на лист")}</div>
            <StartShapes onCreate={(data, name) => { setAddOpen(false); onAddShape(data, name); }} />
            {onOpenRibs && (
              <button type="button" onClick={() => { setAddOpen(false); onOpenRibs(); }} className="mt-3 flex w-full items-center gap-2 rounded-md border border-zinc-200 px-3 py-2 text-left text-xs text-zinc-700 hover:border-zinc-300">
                <Layers className="h-4 w-4 text-zinc-500" />
                {tr("Форма из панелей (3D)")}
              </button>
            )}
            {onOpenAcoustic && (
              <button type="button" onClick={() => { setAddOpen(false); onOpenAcoustic(); }} className="mt-2 flex w-full items-center gap-2 rounded-md border border-zinc-200 px-3 py-2 text-left text-xs text-zinc-700 hover:border-zinc-300">
                <Scissors className="h-4 w-4 text-zinc-500" />
                {tr("Раскрой акустики (коробка)")}
              </button>
            )}
          </PopoverContent>
        </Popover>
      ) : (
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1 px-2 py-1 rounded-md border border-dashed border-zinc-300 text-xs text-zinc-500 hover:border-zinc-400 hover:text-zinc-700"
          title={tr("Добавить фигуру")}
        >
          <Plus className="w-3 h-3" />
          {tr("Фигура")}
        </button>
      )}
    </div>
  );
}
