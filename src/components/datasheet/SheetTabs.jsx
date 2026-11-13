import React, { useEffect, useRef, useState } from "react";
import { BookOpen, BookPlus, Flag, Pencil, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { tr } from "@/lib/i18n";
import { SHEET_COLORS, sheetColor } from "@/lib/sheetColors";

// Выбор цветного флажка вкладки.
function ColorFlag({ color, onColor, count = 1 }) {
  const [open, setOpen] = useState(false);
  const c = sheetColor(color);
  const pick = (id) => { onColor(id); setOpen(false); };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          title={count > 1 ? tr("Цвет флажка для выбранных вкладок ({0})", count) : tr("Цвет флажка")}
          aria-label={tr("Цвет флажка")}
          className={`rounded p-0.5 hover:bg-zinc-200 ${c || open ? "" : "text-zinc-400 opacity-0 group-hover:opacity-100"}`}
        >
          <Flag className="h-3 w-3" style={c ? { color: c.hex, fill: c.hex } : undefined} />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-auto p-2" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1.5 text-[11px] font-medium text-zinc-600">{count > 1 ? tr("Цвет флажка для выбранных вкладок ({0})", count) : tr("Цвет флажка")}</div>
        <div className="grid grid-cols-5 gap-1.5">
          {SHEET_COLORS.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => pick(x.id)}
              title={tr(x.label)}
              aria-label={tr(x.label)}
              className={`h-6 w-6 rounded-full border-2 ${color === x.id ? "border-zinc-900" : "border-white shadow-[0_0_0_1px_#d4d4d8]"}`}
              style={{ background: x.hex }}
            />
          ))}
          <button
            type="button"
            onClick={() => pick(null)}
            title={tr("Без цвета")}
            aria-label={tr("Без цвета")}
            className={`flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white text-zinc-400 ${color ? "border-white shadow-[0_0_0_1px_#d4d4d8]" : "border-zinc-900"}`}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// Вкладки внизу экрана в два уровня: сверху книги, под ними — вкладки выбранной
// книги (каждая — отдельный проект: макеты, рисунок, плоскость).
// Щелчок — открыть; Ctrl — добавить к выбору; Shift — выбрать подряд.
// Книга сохраняется целиком или выбранными вкладками; вкладки — и в шаблоны.
const DRAG_TYPE = "application/x-dxf-sheet";
// Перетаскивается ли сейчас вкладка (в dragover данные недоступны, только тип).
const isSheetDrag = (e) => Array.from(e.dataTransfer?.types || []).includes(DRAG_TYPE);

function SheetTab({ sheet, active, selected, onClick, onClose, onRename, book = false, count = 0, title, onDragStart, onDragEnd, dropTarget = false, onDropSheets, onReorder, onColor, colorCount = 1 }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(sheet.name);
  const inputRef = useRef(null);
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);
  const [over, setOver] = useState(false);
  // Перестановка внутри книги: куда встанет перетаскиваемая вкладка.
  const [side, setSide] = useState(null);
  const sideOf = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX < r.left + r.width / 2 ? "before" : "after";
  };
  const reorderProps = onReorder ? {
    onDragOver: (e) => { if (isSheetDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setSide(sideOf(e)); } },
    onDragLeave: () => setSide(null),
    onDrop: (e) => {
      setSide(null);
      const ids = (e.dataTransfer.getData(DRAG_TYPE) || "").split(",").filter(Boolean);
      if (ids.length) { e.preventDefault(); onReorder(ids, sideOf(e)); }
    },
  } : {};
  const startEdit = () => { setValue(sheet.name); setEditing(true); };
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
      onDoubleClick={() => { if (!editing) startEdit(); }}
      // Второе нажатие двойного щелчка ловится и здесь: если мышь чуть сдвинулась,
      // браузер начинает перетаскивание вкладки и dblclick не приходит.
      onMouseDown={(e) => { if (e.detail === 2 && !editing && e.button === 0) { e.preventDefault(); startEdit(); } }}
      title={title || tr("Двойной щелчок — переименовать · перетащите, чтобы поменять порядок или перенести в другую книгу")}
      draggable={!book && !editing}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={dropTarget ? (e) => { if (isSheetDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setOver(true); } } : undefined}
      onDragLeave={dropTarget ? () => setOver(false) : undefined}
      onDrop={dropTarget ? (e) => {
        setOver(false);
        const ids = (e.dataTransfer.getData(DRAG_TYPE) || "").split(",").filter(Boolean);
        if (ids.length) { e.preventDefault(); onDropSheets?.(ids); }
      } : undefined}
      {...reorderProps}
      className={`${over ? "ring-2 ring-blue-400 ring-inset " : ""}${book
        ? `group relative flex h-7 max-w-[240px] shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-t-md border border-b-0 pl-2.5 pr-1 text-xs transition-colors ${
          active ? "border-zinc-300 bg-zinc-100 font-semibold text-zinc-900" : "border-transparent text-zinc-300 hover:bg-zinc-700 hover:text-white"
        }`
        : `active:cursor-grabbing group relative flex h-8 max-w-[220px] shrink-0 cursor-pointer select-none items-center gap-1 rounded-b-md border border-t-0 pl-1.5 pr-1 text-xs transition-colors ${
          active
            ? "z-10 -mt-px border-zinc-300 bg-white font-medium text-zinc-900 shadow-sm"
            : selected
              ? "border-blue-200 bg-blue-50 text-blue-800"
              : "border-zinc-300 bg-zinc-200/70 text-zinc-600 hover:bg-zinc-200"
        }`}`}
    >
      {side && <span className={`pointer-events-none absolute inset-y-0.5 w-0.5 rounded bg-blue-500 ${side === "before" ? "-left-0.5" : "-right-0.5"}`} />}
      {book && <BookOpen className={`h-3.5 w-3.5 shrink-0 ${active ? "text-blue-600" : ""}`} />}
      {active && !book && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-b bg-blue-600" />}
      {!book && sheetColor(sheet.color) && <span className="pointer-events-none absolute inset-x-0 top-0 h-[3px]" style={{ background: sheetColor(sheet.color).hex }} />}
      {!book && onColor && <ColorFlag color={sheet.color} onColor={onColor} count={colorCount} />}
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
      {!editing && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); startEdit(); }}
          title={tr("Переименовать")}
          aria-label={tr("Переименовать")}
          className={`rounded p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 ${book && !active ? "hover:bg-zinc-600 hover:text-white" : "hover:bg-zinc-200 hover:text-zinc-700"}`}
        >
          <Pencil className="h-3 w-3" />
        </button>
      )}
      {book && <span className={`text-[10px] font-normal ${active ? "text-zinc-500" : "text-zinc-400"}`}>{count}</span>}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        title={book ? tr("Закрыть книгу") : tr("Закрыть вкладку")}
        aria-label={book ? tr("Закрыть книгу") : tr("Закрыть вкладку")}
        className={`rounded p-0.5 text-zinc-400 ${book && !active ? "hover:bg-zinc-600 hover:text-white" : "hover:bg-zinc-200 hover:text-zinc-700"} ${active ? "" : "opacity-0 group-hover:opacity-100"}`}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

export default function SheetTabs({
  books, sheets, activeBookId, activeId, selectedIds,
  onActivate, onActivateBook, onSelect, onAdd, onAddBook, onClose, onCloseBook, onRename, onRenameBook,
  onSaveBook, onMoveSheets, onReorderSheets, onColor, saving,
}) {
  const [newBookOver, setNewBookOver] = useState(false);
  // Видны только вкладки выбранной книги.
  const own = sheets.filter((s) => s.bookId === activeBookId);
  const book = books.find((b) => b.id === activeBookId);
  const chosen = selectedIds.length ? selectedIds.filter((id) => own.some((s) => s.id === id)) : [activeId];
  const click = (sheet, e) => {
    if (e.ctrlKey || e.metaKey) {
      // Ctrl: добавить к выбору или убрать из него, вкладка не открывается.
      const base = selectedIds.length ? selectedIds : [activeId];
      onSelect(base.includes(sheet.id) ? base.filter((id) => id !== sheet.id) : [...base, sheet.id]);
      return;
    }
    if (e.shiftKey) {
      const ids = own.map((s) => s.id);
      const a = ids.indexOf(activeId), b = ids.indexOf(sheet.id);
      onSelect(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
      return;
    }
    onSelect([]);
    onActivate(sheet.id);
  };
  // Без выбора книга сохраняется целиком, с выбором — выбранные вкладки.
  const bookIds = chosen.length > 1 ? chosen : own.map((s) => s.id);
  return (
    <div className="shrink-0 border-t border-zinc-300">
      <div role="tablist" aria-label={tr("Книги")} className="flex h-8 items-end gap-0.5 overflow-x-auto bg-zinc-800 px-2">
        {books.map((b) => (
          <SheetTab
            key={b.id}
            book
            sheet={b}
            count={sheets.filter((s) => s.bookId === b.id).length}
            active={b.id === activeBookId}
            title={b.templateId ? tr("Книга сохранена в шаблонах · двойной щелчок — переименовать") : tr("Книга не сохранена · двойной щелчок — переименовать")}
            onClick={() => onActivateBook(b.id)}
            onClose={() => onCloseBook(b.id)}
            onRename={(name) => onRenameBook(b.id, name)}
            dropTarget={b.id !== activeBookId}
            onDropSheets={(ids) => onMoveSheets?.(ids, b.id)}
          />
        ))}
        <button
          type="button"
          onClick={onAddBook}
          title={tr("Новая книга · перетащите сюда вкладку — она перейдёт в новую книгу")}
          aria-label={tr("Новая книга")}
          onDragOver={(e) => { if (isSheetDrag(e)) { e.preventDefault(); setNewBookOver(true); } }}
          onDragLeave={() => setNewBookOver(false)}
          onDrop={(e) => {
            setNewBookOver(false);
            const ids = (e.dataTransfer.getData(DRAG_TYPE) || "").split(",").filter(Boolean);
            if (ids.length) { e.preventDefault(); onMoveSheets?.(ids, null); }
          }}
          className={`${newBookOver ? "ring-2 ring-blue-400 " : ""}mb-1 flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] text-zinc-400 hover:bg-zinc-700 hover:text-white`}
        >
          <Plus className="h-3.5 w-3.5" /> {tr("Книга")}
        </button>
      </div>
      <div className="flex h-10 items-start gap-2 bg-zinc-100 pl-2 pr-3">
        <div role="tablist" aria-label={tr("Вкладки")} className="flex min-w-0 flex-1 items-start gap-0.5 overflow-x-auto">
          {own.map((s) => (
            <SheetTab
              key={s.id}
              sheet={s}
              active={s.id === activeId}
              selected={chosen.length > 1 && chosen.includes(s.id)}
              onClick={(e) => click(s, e)}
              onClose={() => onClose(s.id)}
              onRename={(name) => onRename(s.id, name)}
              onDragStart={(e) => {
                // Выбранные вкладки переносятся вместе, иначе — одна.
                const ids = chosen.length > 1 && chosen.includes(s.id) ? chosen : [s.id];
                e.dataTransfer.setData(DRAG_TYPE, ids.join(","));
                e.dataTransfer.effectAllowed = "copyMove";
              }}
              onReorder={(ids, where) => onReorderSheets?.(ids, s.id, where)}
              colorCount={chosen.length > 1 && chosen.includes(s.id) ? chosen.length : 1}
              onColor={onColor ? (color) => onColor(chosen.length > 1 && chosen.includes(s.id) ? chosen : [s.id], color) : undefined}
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
            onClick={() => onSaveBook(bookIds)}
            title={chosen.length > 1 ? tr("Сохранить выбранные вкладки в книгу «{0}»", book?.name || "") : tr("Сохранить все вкладки книги «{0}»", book?.name || "")}
            className="flex h-7 items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <BookPlus className="h-3.5 w-3.5" /> {tr("Сохранить книгу")}
          </button>
        </div>
      </div>
    </div>
  );
}
