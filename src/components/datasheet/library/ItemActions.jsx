import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Pencil, PenTool, Trash2 } from "lucide-react";
import { tr } from "@/lib/i18n";

// Кнопки элемента библиотеки: переименовать, скрыть / показать, удалить.
// Видны при наведении (и всегда — у скрытого элемента).
export function ItemActions({ hidden = false, onRename, onEdit, editTitle, onToggleHidden, onDelete, deleteTitle, className = "" }) {
  const btn = "flex h-5 w-5 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700";
  const stop = (fn) => (e) => { e.stopPropagation(); fn?.(); };
  return (
    <div className={`flex shrink-0 items-center gap-0.5 ${hidden ? "" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"} ${className}`}>
      {onRename && (
        <button type="button" className={btn} onClick={stop(onRename)} title={tr("Переименовать")} aria-label={tr("Переименовать")}>
          <Pencil className="h-3 w-3" />
        </button>
      )}
      {onEdit && (
        <button type="button" className={btn} onClick={stop(onEdit)} title={editTitle || tr("Изменить форму")} aria-label={tr("Изменить форму")}>
          <PenTool className="h-3 w-3" />
        </button>
      )}
      {onToggleHidden && (
        <button type="button" className={btn} onClick={stop(onToggleHidden)}
          title={hidden ? tr("Показать снова") : tr("Скрыть (только у вас, можно вернуть)")}
          aria-label={hidden ? tr("Показать снова") : tr("Скрыть")}>
          {hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
        </button>
      )}
      {onDelete && (
        <button type="button" className={`${btn} hover:text-destructive`} onClick={stop(onDelete)} title={deleteTitle || tr("Удалить")} aria-label={tr("Удалить")}>
          <Trash2 className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

// Поле переименования прямо в элементе: Enter — сохранить, Esc — отмена.
export function RenameInput({ value, onCommit, onCancel, className = "" }) {
  const [text, setText] = useState(value || "");
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const commit = () => {
    const name = text.trim();
    if (name && name !== value) onCommit(name);
    else onCancel();
  };
  return (
    <input
      ref={ref}
      value={text}
      aria-label={tr("Новое название")}
      onChange={(e) => setText(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape") { e.preventDefault(); onCancel(); }
      }}
      className={`min-w-0 flex-1 rounded border border-blue-400 bg-white px-1 py-0.5 text-[11px] text-zinc-800 outline-none ${className}`}
    />
  );
}

// Строка под списком: сколько скрыто, показать их / вернуть все.
export function HiddenFooter({ count, show, onToggle, onRestoreAll, extra }) {
  if (!count && !extra) return null;
  const link = "text-blue-600 hover:underline";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-zinc-500">
      {count > 0 && (
        <>
          <span>{tr("Скрытые: {0}", count)}</span>
          <button type="button" className={link} onClick={onToggle}>{show ? tr("спрятать") : tr("показать")}</button>
          <button type="button" className={link} onClick={onRestoreAll}>{tr("вернуть все")}</button>
        </>
      )}
      {extra}
    </div>
  );
}
