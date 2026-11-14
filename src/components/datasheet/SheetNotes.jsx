import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GripHorizontal, Table2, Trash2 } from "lucide-react";
import { confirmDialog } from "@/lib/dialogs";
import { tr } from "@/lib/i18n";
import { NOTE_MIN_H, NOTE_MIN_W, clampNoteFont, emptyTableHtml, noteIsEmpty, sanitizeNoteHtml, tableHtml, tsvToTable } from "@/lib/sheetNotes";
import { evalNumber } from "@/lib/calc";

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const EDGE = 5; // px у границы ячейки, где можно тянуть
const MIN_COL = 24;
const MIN_ROW = 18;

// Граница ячейки под курсором: { cell, kind: "col" | "row" } или null.
function edgeAt(e, root) {
  const cell = e.target?.closest?.("td,th");
  if (!cell || !root.contains(cell)) return null;
  const r = cell.getBoundingClientRect();
  if (r.right - e.clientX <= EDGE) return { cell, kind: "col" };
  if (r.bottom - e.clientY <= EDGE) return { cell, kind: "row" };
  return null;
}

const rowsOf = (table) => [...table.rows];

// Ширины столбцов фиксируются в px, чтобы таблицу можно было тянуть.
function freezeWidths(table) {
  if (table.style.width) return;
  const first = table.rows[0];
  if (!first) return;
  const widths = [...first.cells].map((c) => c.getBoundingClientRect().width);
  rowsOf(table).forEach((tr) => [...tr.cells].forEach((c, i) => { c.style.width = `${Math.round(widths[i] ?? MIN_COL * 2)}px`; }));
  table.style.width = `${Math.round(widths.reduce((a, b) => a + b, 0))}px`;
}

const emptyCell = (like) => {
  const td = document.createElement(like?.tagName === "TH" ? "th" : "td");
  td.innerHTML = "<br>";
  return td;
};

// Одно примечание: тянется за полосу сверху, размер — за левый верхний угол
// (поле привязано к правому нижнему углу). Текст правится прямо в поле; Ctrl+V
// с таблицей из Excel / Word вставляет таблицу.
function NoteBox({ note, area, onChange, onDelete }) {
  const boxRef = useRef(null);
  const editRef = useRef(null);
  const [live, setLive] = useState(null);
  // Ячейка таблицы, в которой стоит курсор: для кнопок «столбец / строка».
  const [cell, setCell] = useState(null);
  useEffect(() => {
    const onSel = () => {
      const node = window.getSelection()?.anchorNode;
      const el = node && (node.nodeType === 1 ? node : node.parentElement);
      const c = el?.closest?.("td,th");
      if (c && editRef.current?.contains(c)) setCell(c);
      else if (document.activeElement === editRef.current) setCell(null);
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);
  const n = live ? { ...note, ...live } : note;
  // Размер шрифта всего примечания (px): A− / A+ или число.
  const font = clampNoteFont(note.fontSize);
  const [fontText, setFontText] = useState(String(font));
  useEffect(() => setFontText(String(font)), [font]);
  const setFont = (v) => {
    const next = clampNoteFont(evalNumber(v));
    setFontText(String(next));
    if (next !== note.fontSize) onChange({ fontSize: next });
  };
  const w = clamp(n.w, NOTE_MIN_W, area.w - 8);
  const h = clamp(n.h, NOTE_MIN_H, area.h - 8);
  const right = clamp(n.right, 0, area.w - w);
  const bottom = clamp(n.bottom, 0, area.h - h);

  // HTML в поле ставится только снаружи (загрузка листа), иначе прыгает курсор.
  useLayoutEffect(() => {
    const el = editRef.current;
    if (el && document.activeElement !== el && el.innerHTML !== note.html) el.innerHTML = note.html;
  }, [note.html]);

  const commitHtml = () => {
    const el = editRef.current;
    if (!el) return;
    const html = sanitizeNoteHtml(el.innerHTML);
    if (html !== note.html) onChange({ html });
  };

  const startDrag = (e, mode) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY;
    const base = { right, bottom, w, h };
    let last = base;
    const move = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (mode === "move") {
        last = { ...base, right: clamp(base.right - dx, 0, area.w - base.w), bottom: clamp(base.bottom - dy, 0, area.h - base.h) };
      } else {
        // Левый верхний угол: правый нижний стоит на месте.
        last = { ...base, w: clamp(base.w - dx, NOTE_MIN_W, area.w - base.right), h: clamp(base.h - dy, NOTE_MIN_H, area.h - base.bottom) };
      }
      setLive(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setLive(null);
      onChange({ ...last, cw: area.w, ch: area.h });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const insertHtml = (html) => {
    editRef.current?.focus();
    document.execCommand("insertHTML", false, html);
    commitHtml();
  };

  const onPaste = (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const html = cd.getData("text/html");
    const text = cd.getData("text/plain");
    e.preventDefault();
    if (html && /<table/i.test(html)) { insertHtml(sanitizeNoteHtml(html)); return; }
    const rows = tsvToTable(text);
    if (rows) { insertHtml(tableHtml(rows)); return; }
    document.execCommand("insertText", false, text || "");
    commitHtml();
  };

  // Столбцы и строки: добавить после текущей ячейки / удалить текущую.
  // Ячейка для кнопок: где стоит курсор, иначе последняя ячейка последней таблицы.
  const cellInNote = cell && editRef.current?.contains(cell) ? cell : null;
  const lastCell = () => {
    const tables = editRef.current?.querySelectorAll("table");
    const t = tables?.[tables.length - 1];
    const row = t?.rows[t.rows.length - 1];
    return row?.cells[row.cells.length - 1] || null;
  };
  const hasTable = /<table/i.test(note.html || "");
  const tableOp = (op) => {
    const c = cellInNote || lastCell();
    const table = c?.closest("table");
    if (!c || !table || !editRef.current?.contains(table)) return;
    const col = c.cellIndex;
    const tr = c.parentElement;
    const fixed = !!table.style.width;
    let focus = null;
    if (op === "addCol") {
      const w = fixed ? Math.max(MIN_COL * 2, Math.round(c.getBoundingClientRect().width)) : 0;
      rowsOf(table).forEach((row) => {
        const ref = row.cells[col];
        const td = emptyCell(ref);
        if (w) td.style.width = `${w}px`;
        row.insertBefore(td, ref ? ref.nextSibling : null);
        if (row === tr) focus = td;
      });
      if (w) table.style.width = `${Math.round(parseFloat(table.style.width) + w)}px`;
    } else if (op === "delCol") {
      const w = fixed ? parseFloat(c.style.width) || c.getBoundingClientRect().width : 0;
      rowsOf(table).forEach((row) => row.cells[col]?.remove());
      if (!table.rows[0]?.cells.length) table.remove();
      else {
        if (w) table.style.width = `${Math.round(Math.max(MIN_COL, parseFloat(table.style.width) - w))}px`;
        focus = tr.cells[Math.min(col, tr.cells.length - 1)];
      }
    } else if (op === "addRow") {
      const row = document.createElement("tr");
      [...tr.cells].forEach((ref) => {
        const td = emptyCell(ref);
        if (ref.style.width) td.style.width = ref.style.width;
        row.appendChild(td);
      });
      tr.after(row);
      focus = row.cells[col];
    } else if (op === "delRow") {
      const rows = rowsOf(table);
      const i = rows.indexOf(tr);
      tr.remove();
      if (!table.rows.length) table.remove();
      else focus = (rows[i + 1] || rows[i - 1])?.cells[Math.min(col, (rows[i + 1] || rows[i - 1]).cells.length - 1)];
    }
    if (focus) {
      const range = document.createRange();
      range.selectNodeContents(focus);
      range.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      setCell(focus);
    } else setCell(null);
    commitHtml();
  };

  // Ширина столбца и высота строки — перетаскиванием границы ячейки.
  const onEditPointerMove = (e) => {
    const root = editRef.current;
    if (!root || e.buttons) return;
    const hit = edgeAt(e, root);
    root.style.cursor = hit ? (hit.kind === "col" ? "col-resize" : "row-resize") : "";
  };
  const onEditPointerDown = (e) => {
    const root = editRef.current;
    if (!root || e.button !== 0) return;
    const hit = edgeAt(e, root);
    if (!hit) return;
    e.preventDefault();
    const table = hit.cell.closest("table");
    const sx = e.clientX, sy = e.clientY;
    let move;
    if (hit.kind === "col") {
      freezeWidths(table);
      const col = hit.cell.cellIndex;
      const w0 = parseFloat(hit.cell.style.width) || hit.cell.getBoundingClientRect().width;
      const t0 = parseFloat(table.style.width);
      move = (ev) => {
        const w = Math.round(Math.max(MIN_COL, w0 + ev.clientX - sx));
        rowsOf(table).forEach((tr) => { if (tr.cells[col]) tr.cells[col].style.width = `${w}px`; });
        table.style.width = `${Math.round(t0 + w - w0)}px`;
      };
    } else {
      const tr = hit.cell.parentElement;
      const h0 = tr.getBoundingClientRect().height;
      move = (ev) => { tr.style.height = `${Math.round(Math.max(MIN_ROW, h0 + ev.clientY - sy))}px`; };
    }
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      root.style.cursor = "";
      commitHtml();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const opBtn = (op, label, hint) => (
    <button type="button" className="rounded border border-amber-300 bg-white px-1 leading-4 hover:bg-amber-100" onMouseDown={(e) => e.preventDefault()} onClick={() => tableOp(op)} title={hint}>{label}</button>
  );

  return (
    <div
      ref={boxRef}
      className="pointer-events-auto absolute flex flex-col overflow-hidden rounded-md border border-amber-300 bg-amber-50/95 shadow-md"
      style={{ right, bottom, width: w, height: h }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      data-note={note.id}
    >
      <div
        className="flex h-6 shrink-0 cursor-move select-none items-center gap-1 border-b border-amber-200 bg-amber-100/80 pl-1 pr-0.5 text-[11px] text-amber-900"
        onPointerDown={(e) => startDrag(e, "move")}
        title={tr("Перетащите, чтобы переместить")}
      >
        <span
          className="h-3 w-3 shrink-0 cursor-nwse-resize border-l-2 border-t-2 border-amber-500"
          onPointerDown={(e) => startDrag(e, "resize")}
          title={tr("Потяните, чтобы изменить размер")}
        />
        <GripHorizontal className="h-3.5 w-3.5 shrink-0 opacity-60" />
        <span className="min-w-0 flex-1 truncate font-medium">{tr("Примечание")}</span>
        <div className="flex shrink-0 items-center" onPointerDown={(e) => e.stopPropagation()} title={tr("Размер шрифта")}>
          <button type="button" className="rounded px-1 text-[10px] font-semibold hover:bg-amber-200" onMouseDown={(e) => e.preventDefault()} onClick={() => setFont(font - 1)} aria-label={tr("Уменьшить шрифт")}>A−</button>
          <input
            type="text" inputMode="numeric" value={fontText}
            aria-label={tr("Размер шрифта")}
            onChange={(e) => setFontText(e.target.value)}
            onBlur={() => setFont(fontText)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); setFont(fontText); } if (e.key === "Escape") setFontText(String(font)); }}
            className="h-4 w-6 rounded border border-amber-300 bg-white text-center text-[10px] text-amber-900"
          />
          <button type="button" className="rounded px-1 text-xs font-semibold hover:bg-amber-200" onMouseDown={(e) => e.preventDefault()} onClick={() => setFont(font + 1)} aria-label={tr("Увеличить шрифт")}>A+</button>
        </div>
        <button
          type="button"
          className="rounded p-0.5 hover:bg-amber-200"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insertHtml(emptyTableHtml())}
          title={tr("Вставить таблицу 3×3 (или вставьте таблицу из Excel через Ctrl+V)")}
          aria-label={tr("Вставить таблицу")}
        >
          <Table2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          className="rounded p-0.5 hover:bg-amber-200"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onDelete}
          title={tr("Удалить примечание")}
          aria-label={tr("Удалить примечание")}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {hasTable && (
        <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-amber-200 bg-amber-50 px-1 py-0.5 text-[10px] text-amber-900" onPointerDown={(e) => e.stopPropagation()}>
          <span>{tr("Столбец")}</span>
          {opBtn("addCol", "+", tr("Добавить столбец справа"))}
          {opBtn("delCol", "−", tr("Удалить столбец"))}
          <span className="ml-1">{tr("Строка")}</span>
          {opBtn("addRow", "+", tr("Добавить строку ниже"))}
          {opBtn("delRow", "−", tr("Удалить строку"))}
          <span className="ml-auto truncate text-amber-700/70" title={tr("Щёлкните ячейку — кнопки действуют от неё; без выбора — от последней ячейки. Границы ячеек тянутся мышью.")}>
            {cellInNote ? tr("Границы ячеек тянутся мышью") : tr("Щёлкните ячейку")}
          </span>
        </div>
      )}
      <div
        ref={editRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={tr("Текст примечания")}
        data-placeholder={tr("Текст примечания… Таблицу можно вставить из Excel (Ctrl+V).")}
        className="sheet-note min-h-0 flex-1 overflow-auto px-2 py-1.5 leading-snug text-zinc-900 outline-none"
        style={{ fontSize: font }}
        onInput={commitHtml}
        onBlur={commitHtml}
        onPaste={onPaste}
        onPointerMove={onEditPointerMove}
        onPointerDown={onEditPointerDown}
      />
    </div>
  );
}

// Все примечания листа поверх области чертежа.
export default function SheetNotes({ notes, onChange }) {
  const wrapRef = useRef(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setArea({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setArea({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const update = (id, patch) => onChange((list) => list.map((x) => (x.id === id ? { ...x, ...patch, cw: patch.cw ?? (x.cw || area.w), ch: patch.ch ?? (x.ch || area.h) } : x)));
  const remove = async (note) => {
    if (!noteIsEmpty(note) && !(await confirmDialog({ title: tr("Удалить примечание?"), description: tr("Текст и таблицы примечания будут удалены."), confirmText: tr("Удалить"), destructive: true }))) return;
    onChange((list) => list.filter((x) => x.id !== note.id));
  };
  return (
    <div ref={wrapRef} className="pointer-events-none absolute inset-0 z-[15]">
      {area.w > 0 && notes.map((note) => (
        <NoteBox key={note.id} note={note} area={area} onChange={(patch) => update(note.id, patch)} onDelete={() => remove(note)} />
      ))}
    </div>
  );
}
