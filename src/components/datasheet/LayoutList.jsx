import React from "react";
import { Square, Trash2 } from "lucide-react";
import { tr } from "@/lib/i18n";

const KIND_LABEL = { filled: tr("Заполненный"), ring: tr("Между контурами") };

export default function LayoutList({ layouts = [], loading = false, onLoad, onDelete }) {
  if (loading) {
    return <div className="px-3 py-6 text-center text-[11px] text-muted-foreground">{tr("Загрузка макетов…")}</div>;
  }

  if (!layouts.length) {
    return (
      <div className="px-3 py-6 text-center text-[11px] leading-relaxed text-muted-foreground">
        {tr("Автосохранённых макетов нет. В режиме «Рисование» выделите контур и нажмите «Создать макет».")}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {layouts.map((l) => {
        const holes = (l.polygons || []).reduce((s, p) => s + (p.holes || []).length, 0);
        const points = (l.polygons || []).reduce((s, p) => s + (p.outer || []).length, 0);
        return (
          <div
            key={l.id}
            className="flex items-center gap-2 rounded-md border border-zinc-200 bg-white px-2 py-1.5 hover:bg-zinc-50"
          >
            <button
              type="button"
              onClick={() => onLoad?.(l)}
              className="min-w-0 flex-1 text-left"
              title={tr("Загрузить макет в работу")}
            >
              <div className="flex items-center gap-1.5">
                <Square className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                <span className="truncate text-xs font-medium text-zinc-800">{l.name}</span>
              </div>
              <div className="truncate text-[10px] text-zinc-500">
                {KIND_LABEL[l.kind] || KIND_LABEL.filled} · {points} {tr("точек")}{holes ? tr(" · отверстий {0}", holes) : ""}
              </div>
            </button>
            <button
              type="button"
              onClick={() => onDelete?.(l)}
              className="p-1 text-zinc-400 hover:text-destructive"
              title={tr("Удалить макет")}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}