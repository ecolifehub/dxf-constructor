import React, { useEffect, useRef, useState } from "react";
import { BookPlus, FilePlus2, Plus, X } from "lucide-react";
import { tr } from "@/lib/i18n";

// Вкладки внизу экрана: каждая — отдельный проект (макеты, рисунок, плоскость).
// Щелчок — открыть; Ctrl — добавить к выбору; Shift — выбрать подряд.
// Выбранные вкладки сохраняются в книгу или в шаблоны.
function SheetTab({ sheet, active, selected, onClick, onClose, onRename }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(sheet.name);
  const inputRef = useRef(null);
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);
  const commit = () => {
    const name = value.trim();
    if (name && name !== sheet.name) onRename(name);
    setEditing(false);
  };
  return (
    <div
      role="tab"
      aria-selected={active}
      onClick={(e) => { if (!editing) onClick(e); }}
      onDoubleClick={() => { setValue(sheet.name); setEditing(true); }}
      title={sheet.book ? tr("Книга «{0}» · двойной щелчок — переименовать", sheet.book) : tr("Двойной щелчок — переименовать")}
      className={`group relative flex h-8 max-w-[220px] shrink-0 cursor-pointer select-none items-center gap-1 rounded-b-md border border-t-0 pl-3 pr-1 text-xs transition-colors ${
        active
          ? "z-10 -mt-px border-zinc-300 bg-white font-medium text-zinc-900 shadow-sm"
          : selected
            ? "border-blue-200 bg-blue-50 text-blue-800"
            : "border-transparent text-zinc-600 hover:bg-zinc-200/60"
      }`}
    >
      {active && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b bg-blue-600" />}
      {selected && !active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />}
      {editing ? (
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={commit}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(); }
            if (e.key === "Escape") { e.preventDefault(); setEditing(false); }
          }}
          className="w-32 rounded border border-blue-400 px-1 py-0.5 text-xs outline-none"
        />
      ) : (
        <span className="truncate">{sheet.name}</span>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        title={tr("Закрыть вкладку")}
        aria-label={tr("Закрыть вкладку")}
        className={`rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 ${active ? "" : "opacity-0 group-hover:opacity-100"}`}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

export default function SheetTabs({ sheets, activeId, selectedIds, onActivate, onSelect, onAdd, onClose, onRename, onSaveBook, onSaveTemplate, saving }) {
  const chosen = selectedIds.length ? selectedIds : [activeId];
  const click = (sheet, e) => {
    if (e.ctrlKey || e.metaKey) {
      // Ctrl: добавить к выбору или убрать из него, вкладка не открывается.
      const base = selectedIds.length ? selectedIds : [activeId];
      onSelect(base.includes(sheet.id) ? base.filter((id) => id !== sheet.id) : [...base, sheet.id]);
      return;
    }
    if (e.shiftKey) {
      const ids = sheets.map((s) => s.id);
      const a = ids.indexOf(activeId), b = ids.indexOf(sheet.id);
      onSelect(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
      return;
    }
    onSelect([]);
    onActivate(sheet.id);
  };
  return (
    <div className="flex h-10 shrink-0 items-start gap-2 border-t border-zinc-300 bg-zinc-100 pl-2 pr-3">
      <div role="tablist" className="flex min-w-0 flex-1 items-start gap-0.5 overflow-x-auto">
        {sheets.map((s) => (
          <SheetTab
            key={s.id}
            sheet={s}
            active={s.id === activeId}
            selected={chosen.length > 1 && chosen.includes(s.id)}
            onClick={(e) => click(s, e)}
            onClose={() => onClose(s.id)}
            onRename={(name) => onRename(s.id, name)}
          />
        ))}
        <button
          type="button"
          onClick={onAdd}
          title={tr("Новая вкладка")}
          aria-label={tr("Новая вкладка")}
          className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-1.5 text-[11px] text-zinc-500">
        <span className="hidden xl:inline">
          {chosen.length > 1 ? tr("Выбрано вкладок: {0}", chosen.length) : tr("Ctrl / Shift — выбрать несколько")}
        </span>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSaveBook(chosen)}
          className="flex h-7 items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          <BookPlus className="h-3.5 w-3.5" /> {tr("Сохранить в книгу")}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => onSaveTemplate(chosen)}
          className="flex h-7 items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          <FilePlus2 className="h-3.5 w-3.5" /> {tr("Сохранить в шаблон")}
        </button>
      </div>
    </div>
  );
}
