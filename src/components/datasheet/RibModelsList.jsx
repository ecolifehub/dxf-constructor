import React, { useState } from "react";
import { Copy, Pencil, Trash2, Plus } from "lucide-react";
import { tr } from "@/lib/i18n";
import { RIB_FORMS } from "@/lib/ribForm";
import { RenameInput } from "./library/ItemActions";

// Блок правой панели «3D модели»: сохранённые конструкции (тип, параметры, правки деталей).
// Клик — открыть в 3D конструкторе; карандаш — переименовать; копия; корзина.
export default function RibModelsList({ models = [], canSaveCurrent = false, onSaveCurrent, onOpen, onRename, onCopy, onDelete }) {
  const [renaming, setRenaming] = useState(null);
  const btn = "flex h-5 w-5 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700";
  const stop = (fn) => (e) => { e.stopPropagation(); fn?.(); };
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={!canSaveCurrent}
        onClick={onSaveCurrent}
        className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-blue-300 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
        title={canSaveCurrent ? tr("Сохранить последнюю конструкцию с листа в этот блок") : tr("На листе нет деталей 3D конструктора. Сохранить модель можно и из самого окна конструктора.")}
      >
        <Plus className="h-3 w-3" /> {tr("Сохранить текущую")}
      </button>
      {models.length === 0 && <div className="px-1 text-[11px] text-zinc-400">{tr("Здесь будут сохранённые 3D модели: открыть, копировать, переименовать, удалить.")}</div>}
      {models.map((m) => {
        const spec = RIB_FORMS.find((f) => f.id === m.form);
        return (
          <div
            key={m.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpen?.(m)}
            onKeyDown={(e) => { if (e.key === "Enter") onOpen?.(m); }}
            className="group flex cursor-pointer items-center justify-between gap-1 rounded border border-zinc-200 bg-white px-2 py-1 hover:border-blue-300 hover:bg-blue-50/40"
            title={tr("Открыть в 3D конструкторе")}
          >
            <div className="min-w-0 flex-1">
              {renaming === m.id ? (
                <RenameInput value={m.name} onCommit={(name) => { setRenaming(null); onRename?.(m, name); }} onCancel={() => setRenaming(null)} className="w-full rounded border border-blue-300 px-1 text-xs" />
              ) : (
                <div className="truncate text-xs font-medium text-zinc-800">{m.name}</div>
              )}
              <div className="truncate text-[10px] text-zinc-400">{spec ? tr(spec.label) : m.form}{m.count ? ` · ${tr("деталей")}: ${m.count}` : ""}</div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
              <button type="button" className={btn} onClick={stop(() => setRenaming(m.id))} title={tr("Переименовать")}><Pencil className="h-3 w-3" /></button>
              <button type="button" className={btn} onClick={stop(() => onCopy?.(m))} title={tr("Копировать")}><Copy className="h-3 w-3" /></button>
              <button type="button" className={`${btn} hover:text-destructive`} onClick={stop(() => onDelete?.(m))} title={tr("Удалить")}><Trash2 className="h-3 w-3" /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
