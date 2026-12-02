import React, { useEffect, useRef, useState } from "react";
import { GripHorizontal, Info, X } from "lucide-react";
import { useStoredState } from "@/hooks/use-stored-state";
import { evalNumber } from "@/lib/calc";
import { summarizeAngles } from "@/lib/objectInfo";
import { tr } from "@/lib/i18n";

const fmt = (v, d = 1) => (Number.isFinite(v) ? (Math.round(v * 10 ** d) / 10 ** d).toLocaleString("ru-RU") : "—");

// Поле числа: можно считать (2450+2450); применяется по Enter или при уходе.
// reset — после применения поле снова показывает value («Повернуть на»).
function NumField({ label, value, unit = "мм", onCommit, signed = false, disabled = false, reset = false, allowZero = false }) {
  const [text, setText] = useState(String(value ?? ""));
  useEffect(() => { setText(String(value ?? "")); }, [value]);
  const commit = () => {
    const v = evalNumber(text);
    if (!Number.isFinite(v) || (!signed && !(v > 0) && !(allowZero && v === 0))) { setText(String(value ?? "")); return; }
    if (Math.abs(v - Number(value)) > 1e-9) onCommit(v);
    if (reset) setText(String(value ?? ""));
  };
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="text-zinc-500">{label}</span>
      <span className="flex items-center gap-1">
        <input
          value={text}
          disabled={disabled}
          inputMode="decimal"
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          // Enter только уводит фокус — применяется один раз, при уходе с поля.
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
          className="w-20 rounded border border-zinc-300 px-1.5 py-0.5 text-right font-mono text-xs focus:border-blue-600 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-400"
        />
        <span className="w-6 text-[10px] text-zinc-400">{tr(unit)}</span>
      </span>
    </label>
  );
}

const Row = ({ label, children }) => (
  <div className="flex items-start justify-between gap-3">
    <span className="shrink-0 text-zinc-500">{label}</span>
    <span className="text-right font-medium text-zinc-800">{children}</span>
  </div>
);

// «Свойства»: всё о выделенном (фигура или объекты рисунка) и правка
// положения, размера, поворота; у фигуры — название и отверстия вдоль контура.
// rotation === null — у объектов рисунка нет своего угла: поле «Повернуть на».
export default function PropertiesPanel({ title, info, name, onName, rotation, onRotate, onMove, onScale, onFillet, fill, onFill, holes, onHoles, onClose }) {
  const [nameText, setNameText] = useState(name || "");
  useEffect(() => { setNameText(name || ""); }, [name]);
  // Панель перетаскивается за заголовок; место запоминается (null — справа сверху).
  const [pos, setPos] = useStoredState("dxf.propsPanelPos", null, (v) => v === null || (v && Number.isFinite(v.x) && Number.isFinite(v.y)));
  const boxRef = useRef(null);
  const startDrag = (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const box = boxRef.current, parent = box?.offsetParent;
    if (!box || !parent) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, left: box.offsetLeft, top: box.offsetTop };
    const move = (ev) => {
      const maxX = Math.max(0, parent.clientWidth - box.offsetWidth), maxY = Math.max(0, parent.clientHeight - 60);
      setPos({ x: Math.min(maxX, Math.max(0, start.left + ev.clientX - start.x)), y: Math.min(maxY, Math.max(0, start.top + ev.clientY - start.y)) });
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div
      ref={boxRef}
      style={pos ? { left: pos.x, top: pos.y, maxHeight: `calc(100% - ${pos.y + 12}px)` } : undefined}
      className={`absolute z-30 flex w-72 flex-col rounded-lg border border-zinc-200 bg-white text-xs shadow-xl ${pos ? "" : "right-3 top-3 max-h-[calc(100%-24px)]"}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div onPointerDown={startDrag} onDoubleClick={() => setPos(null)} title={tr("Перетащите панель. Двойной щелчок — на место")} className="flex cursor-grab touch-none select-none items-center gap-2 border-b border-zinc-100 px-3 py-2 active:cursor-grabbing">
        <Info className="h-4 w-4" />
        <GripHorizontal className="h-3.5 w-3.5 text-zinc-300" />
        <span className="min-w-0 flex-1 truncate font-semibold">{title || tr("Свойства")}</span>
        <button type="button" onClick={onClose} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Закрыть")}><X className="h-4 w-4" /></button>
      </div>
      {!info ? (
        <p className="px-3 py-4 text-zinc-500">{tr("Выделите фигуру или объект — здесь появятся его размеры, площадь, углы и параметры.")}</p>
      ) : (
        <div className="space-y-3 overflow-auto px-3 py-2">
          {onName && (
            <label className="block space-y-1">
              <span className="text-zinc-500">{tr("Название")}</span>
              <input
                value={nameText}
                onChange={(e) => setNameText(e.target.value)}
                onBlur={() => nameText !== (name || "") && onName(nameText)}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                className="w-full rounded border border-zinc-300 px-2 py-1 text-xs focus:border-blue-600 focus:outline-none"
              />
            </label>
          )}
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{tr("Положение и размер")}</div>
            <NumField label={tr("Центр X")} value={info.cx} signed onCommit={(v) => onMove(v - info.cx, 0)} />
            <NumField label={tr("Центр Y")} value={info.cy} signed onCommit={(v) => onMove(0, v - info.cy)} />
            <NumField label={tr("Ширина")} value={info.width} disabled={!(info.width > 0)} onCommit={(v) => onScale(v / info.width)} />
            <NumField label={tr("Высота")} value={info.height} disabled={!(info.height > 0)} onCommit={(v) => onScale(v / info.height)} />
            {fill && onFill && (
              <>
                <label className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">{tr("Залить")}</span>
                  <input type="checkbox" checked={!!fill.filled} onChange={(e) => onFill(e.target.checked, fill.w)} />
                </label>
                {!fill.filled && <NumField label={tr("Ширина рамки, W")} value={fill.w} onCommit={(v) => onFill(false, v)} />}
              </>
            )}
            {onFillet && info.corners > 0 && (
              <NumField label={tr("Скругление углов, R")} value={info.filletR || 0} allowZero onCommit={(v) => onFillet(v)} />
            )}
            {onRotate && (rotation == null
              ? <NumField label={tr("Повернуть на")} value={0} unit="°" signed reset onCommit={(v) => onRotate(v)} />
              : <NumField label={tr("Поворот")} value={Math.round(rotation * 100) / 100} unit="°" signed onCommit={(v) => onRotate(v)} />)}
            <p className="text-[10px] leading-snug text-zinc-400">{tr("Ширина и высота меняются пропорционально. Скругление: 0 — острые углы. Можно считать: 600*2, 1000/3.")}</p>
          </div>
          <div className="space-y-1 border-t border-zinc-100 pt-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{tr("Сведения")}</div>
            <Row label={tr("Габарит")}>{fmt(info.width)} × {fmt(info.height)} {tr("мм")}</Row>
            <Row label={tr("Площадь")}>{fmt(info.area / 100, 2)} {tr("см²")} <span className="text-zinc-400">({fmt(info.area / 1e6, 4)} {tr("м²")})</span></Row>
            <Row label={tr("Периметр")}>{fmt(info.perimeter)} {tr("мм")}</Row>
            <Row label={tr("Контуров")}>{info.closed}{info.holes ? ` (${tr("вырезов")}: ${info.holes})` : ""}{info.open ? ` · ${tr("незамкнутых")}: ${info.open}` : ""}</Row>
            <Row label={tr("Углов")}>{info.corners}{info.rounded ? ` (${tr("скруглено")}: ${info.rounded})` : ""}</Row>
            {info.angles.length > 0 && <Row label={tr("Углы")}>{summarizeAngles(info.angles)}</Row>}
            {info.radii.length > 0 && <Row label={tr("Дуги")}>{info.radii.map((x) => `R${fmt(x.r)}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}</Row>}
          </div>
          {holes && (
            <div className="space-y-1.5 border-t border-zinc-100 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{tr("Отверстия вдоль контура")}</span>
                <label className="flex items-center gap-1 text-zinc-600">
                  <input type="checkbox" checked={!!holes.enabled} onChange={(e) => onHoles({ addHoles: e.target.checked })} />
                  {tr("вкл.")}
                </label>
              </div>
              <Row label={tr("Количество")}>{holes.count}</Row>
              <NumField label={tr("От края")} value={holes.edgeOffset} disabled={!holes.enabled} onCommit={(v) => onHoles({ edgeOffset: v })} />
              <label className="flex items-center justify-between gap-2">
                <span className="text-zinc-500">{tr("Контур")}</span>
                <select value={holes.side} disabled={!holes.enabled} onChange={(e) => onHoles({ holeSide: e.target.value })} className="rounded border border-zinc-300 px-1 py-0.5 text-xs disabled:text-zinc-400">
                  <option value="both">{tr("Оба")}</option>
                  <option value="outer">{tr("Внешний")}</option>
                  <option value="inner">{tr("Внутренний")}</option>
                </select>
              </label>
              <label className="flex items-center justify-between gap-2">
                <span className="text-zinc-500">{tr("Расстановка")}</span>
                <select value={holes.mode} disabled={!holes.enabled} onChange={(e) => onHoles({ holeMode: e.target.value })} className="rounded border border-zinc-300 px-1 py-0.5 text-xs disabled:text-zinc-400">
                  <option value="step">{tr("Шаг")}</option>
                  <option value="count">{tr("Количество")}</option>
                </select>
              </label>
              {holes.mode === "count"
                ? <NumField label={tr("Кол-во на контур")} value={holes.holeCount} unit="шт" disabled={!holes.enabled} onCommit={(v) => onHoles({ holeCount: Math.round(v) })} />
                : <NumField label={tr("Шаг")} value={holes.step} disabled={!holes.enabled} onCommit={(v) => onHoles({ step: v })} />}
              {holes.rows > 0 && <Row label={tr("Доп. рядов")}>{holes.rows}</Row>}
              <NumField label="Ø" value={holes.diameter} disabled={!holes.enabled} onCommit={(v) => onHoles({ diameter: v })} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
