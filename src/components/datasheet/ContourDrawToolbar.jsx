import React, { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2, Eraser, Square, Spline, PenLine, Move, Scissors, Circle, Disc, Divide, MoveHorizontal, Ruler, GripHorizontal, Combine, Undo2, Redo2, Hexagon, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, AlignHorizontalSpaceBetween, AlignVerticalSpaceBetween, LayoutGrid, ChevronsLeft, ChevronsRight, Scaling, Lasso, Paintbrush, Info, CircleDot, Puzzle, Flame, Copy, Group, Ungroup, FlipHorizontal2 } from "lucide-react";
import { DEFAULT_FIGURE_COLOR, FIGURE_PALETTE } from "@/lib/figureColors";
import { useStoredState } from "@/hooks/use-stored-state";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";
import { evalNumber } from "@/lib/calc";
import { CUT_TOOLS, cleanLayer } from "@/lib/cutTools";
import StartShapes from "./StartShapes";

// Кнопка инструмента: значок и (если включено) короткое название рядом.
// Полное описание — во всплывающей подсказке.
const ToolNamesContext = React.createContext(false);

function ToolButton({ icon: Icon, name, label, onClick, disabled, active, noTip = false }) {
  const showName = React.useContext(ToolNamesContext) && !!name;
  return (
    <div className={`group relative ${showName ? "w-full" : ""}`}>
      <Button
        size={showName ? "sm" : "icon"}
        variant={active ? "default" : "outline"}
        onClick={onClick}
        disabled={disabled}
        className={showName ? "h-9 w-full justify-start gap-2 px-2.5 text-xs font-normal" : "h-9 w-9"}
        title={noTip ? label : undefined}
        aria-label={name || label}
        aria-pressed={active}
      >
        <Icon className="w-4 h-4 shrink-0" />
        {showName && <span className="truncate">{name}</span>}
      </Button>
      {/* Подсказка: аккуратная скруглённая рамка в 3–4 строки, без тёмного фона (системный title не дублирует). */}
      {!noTip && <span className="pointer-events-none absolute left-full ml-2 top-1/2 z-50 w-56 -translate-y-1/2 whitespace-normal rounded-2xl border border-zinc-300 bg-white px-3 py-1.5 text-[11px] leading-snug text-zinc-700 opacity-0 shadow-sm line-clamp-4 transition-opacity group-hover:opacity-100">
        {label}
      </span>}
    </div>
  );
}

// Значки, которых нет в наборе lucide: эллипс и скругление угла.
function EllipseIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="12" cy="12" rx="10" ry="6" />
    </svg>
  );
}

function FilletIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20V12a8 8 0 0 1 8-8h8" />
      <path d="M4 4h4M4 4v4" strokeDasharray="2 2" />
    </svg>
  );
}

// Мелкие переключатели под активным инструментом.
function SubToggle({ active, onClick, title, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`text-[11px] leading-tight px-2 py-1 rounded border whitespace-nowrap ${active ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
    >
      {children}
    </button>
  );
}

// Настройки активного инструмента — плашка справа от его кнопки: ширина панели
// инструментов не меняется.
function ToolOptions({ children }) {
  return (
    <div className="relative h-0 w-full">
      <div className="absolute left-full top-[-10px] ml-3 z-40 flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-1.5 py-1 shadow-md">
        {children}
      </div>
    </div>
  );
}

function NumberMini({ value, onChange, min, max, step = 1, title, prefix }) {
  return (
    <label className="flex items-center gap-1 text-[11px] text-zinc-500" title={title}>
      {prefix}
      <CalcInput
        as="input"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange?.(Math.min(max, Math.max(min, v)));
        }}
        className="w-14 rounded border border-zinc-300 px-1 py-0.5 text-right text-[11px] text-zinc-800"
      />
    </label>
  );
}

// Выравнивание выделенных объектов, распределение и выпрямление — отдельная
// плашка, открывается кнопкой «Выравнивание».
function AlignPanel({ onAlign, onDistribute, onStraighten, onClose }) {
  const [ref, setRef] = useState("selection");
  const [gap, setGap] = useState("");
  const [maxDeg, setMaxDeg] = useState(3);
  const btn = "flex h-7 w-7 items-center justify-center rounded border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50";
  const aligns = [
    ["left", AlignStartVertical, tr("По левому краю")],
    ["hcenter", AlignCenterVertical, tr("По центру по горизонтали")],
    ["right", AlignEndVertical, tr("По правому краю")],
    ["top", AlignStartHorizontal, tr("По верху")],
    ["vcenter", AlignCenterHorizontal, tr("По середине по вертикали")],
    ["bottom", AlignEndHorizontal, tr("По низу")],
  ];
  const gapValue = gap === "" ? null : evalNumber(gap);
  return (
    <div className="relative h-0 w-full">
      <div className="absolute left-full top-[-10px] ml-3 z-40 w-64 space-y-2 rounded-md border border-zinc-200 bg-white p-2 text-[11px] text-zinc-700 shadow-md">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{tr("Выравнивание")}</span>
          <button type="button" onClick={onClose} className="px-1 text-zinc-400 hover:text-zinc-700" aria-label={tr("Закрыть")}>✕</button>
        </div>
        <div className="flex items-center gap-1">
          {aligns.map(([mode, Icon, label]) => (
            <button key={mode} type="button" title={label} aria-label={label} onClick={() => onAlign?.(mode, ref)} className={btn}>
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-zinc-500">{tr("Относительно")}:</span>
          {[["selection", tr("выделения")], ["first", tr("первого")], ["sheet", tr("листа")]].map(([k, label]) => (
            <SubToggle key={k} active={ref === k} onClick={() => setRef(k)} title={label}>{label}</SubToggle>
          ))}
        </div>
        <div className="flex items-center gap-1 border-t border-zinc-100 pt-2">
          <span className="text-zinc-500">{tr("Распределить")}:</span>
          <button type="button" title={tr("Распределить по горизонтали")} onClick={() => onDistribute?.("x", gapValue)} className={btn}>
            <AlignHorizontalSpaceBetween className="h-4 w-4" />
          </button>
          <button type="button" title={tr("Распределить по вертикали")} onClick={() => onDistribute?.("y", gapValue)} className={btn}>
            <AlignVerticalSpaceBetween className="h-4 w-4" />
          </button>
          <label className="ml-auto flex items-center gap-1 text-zinc-500" title={tr("Пусто — равные промежутки между крайними объектами")}>
            {tr("зазор")}
            <input value={gap} onChange={(e) => setGap(e.target.value)} placeholder={tr("равн.")} inputMode="decimal" className="w-12 rounded border border-zinc-300 px-1 py-0.5 text-right" />
          </label>
        </div>
        <div className="flex items-center gap-1 border-t border-zinc-100 pt-2">
          <SubToggle active={false} onClick={() => onStraighten?.(Number(maxDeg) || 3)} title={tr("Повернуть перекошенные объекты так, чтобы главное ребро стало строго горизонтальным или вертикальным")}>
            {tr("Выпрямить")}
          </SubToggle>
          <label className="flex items-center gap-1 text-zinc-500" title={tr("Только объекты с перекосом не больше этого угла")}>
            {tr("до")}
            <CalcInput as="input" min={0.1} max={45} step={0.5} value={maxDeg} onChange={(e) => setMaxDeg(e.target.value)} className="w-12 rounded border border-zinc-300 px-1 py-0.5 text-right" />°
          </label>
        </div>
        <p className="text-[10px] leading-snug text-zinc-400">{tr("Выделите объекты (рамкой или с Ctrl). Без выделения «Выпрямить» работает для всего рисунка. При переносе объекты сами прилипают к краям и центрам других; Ctrl — без прилипания.")}</p>
      </div>
    </div>
  );
}

// Масштаб выделенных объектов (без выделения — всего рисунка): коэффициент или
// новый размер по ширине / высоте; пропорции сохраняются, дуги остаются дугами.
function ScalePanel({ box, count, onScale, onClose }) {
  const [k, setK] = useState("1");
  const [base, setBase] = useState("center");
  const num = evalNumber;
  const kv = num(k);
  const valid = Number.isFinite(kv) && kv > 0 && kv !== 1;
  const fmt = (v) => String(Math.round(v * 10) / 10);
  const w = box ? box.w : 0, h = box ? box.h : 0;
  const fromSize = (v, size) => {
    const n = num(v);
    if (size > 0 && Number.isFinite(n) && n > 0) setK(String(Math.round((n / size) * 1e6) / 1e6));
  };
  const field = "w-16 rounded border border-zinc-300 px-1 py-0.5 text-right text-[11px] text-zinc-800";
  // После применения поля показывают новый размер (коэффициент снова 1).
  const apply = (value) => { if (value > 0 && value !== 1) { onScale?.(value, base); setK("1"); } };
  return (
    <div className="relative h-0 w-full">
      <div className="absolute left-full bottom-[-40px] ml-3 z-40 w-60 space-y-2 rounded-md border border-zinc-200 bg-white p-2 text-[11px] text-zinc-700 shadow-md">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{tr("Масштаб")}</span>
          <button type="button" onClick={onClose} className="px-1 text-zinc-400 hover:text-zinc-700" aria-label={tr("Закрыть")}>✕</button>
        </div>
        <p className="text-[10px] leading-snug text-zinc-500">
          {count ? tr("Выделено объектов: {0}", count) : tr("Ничего не выделено — масштабируется весь рисунок.")}
          {box ? ` · ${fmt(w)}×${fmt(h)} ${tr("мм")}` : ""}
        </p>
        <label className="flex items-center justify-between gap-1">
          <span className="text-zinc-500">{tr("Коэффициент")}</span>
          <input aria-label={tr("Коэффициент масштаба")} value={k} inputMode="decimal" onChange={(e) => setK(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && valid) apply(kv); }} className={field} />
        </label>
        <label className="flex items-center justify-between gap-1">
          <span className="text-zinc-500">{tr("Новая ширина, мм")}</span>
          <CalcInput as="input" aria-label={tr("Новая ширина, мм")} value={valid || kv === 1 ? fmt(w * kv) : ""} disabled={!w}
            onChange={(e) => fromSize(e.target.value, w)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && valid) apply(kv); }} className={field} />
        </label>
        <label className="flex items-center justify-between gap-1">
          <span className="text-zinc-500">{tr("Новая высота, мм")}</span>
          <CalcInput as="input" aria-label={tr("Новая высота, мм")} value={valid || kv === 1 ? fmt(h * kv) : ""} disabled={!h}
            onChange={(e) => fromSize(e.target.value, h)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && valid) apply(kv); }} className={field} />
        </label>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-zinc-500">{tr("Опорная точка")}:</span>
          <SubToggle active={base === "center"} onClick={() => setBase("center")} title={tr("Масштаб от центра габарита")}>{tr("центр")}</SubToggle>
          <SubToggle active={base === "corner"} onClick={() => setBase("corner")} title={tr("Масштаб от левого нижнего угла габарита")}>{tr("левый нижний угол")}</SubToggle>
        </div>
        <div className="flex items-center gap-1 border-t border-zinc-100 pt-2">
          {[0.5, 2, 0.1, 10].map((q) => (
            <SubToggle key={q} active={false} onClick={() => apply(q)} title={tr("Сразу применить ×{0}", q)}>×{q}</SubToggle>
          ))}
          <button type="button" disabled={!valid || !box} onClick={() => apply(kv)}
            className="ml-auto rounded bg-zinc-900 px-2 py-1 text-[11px] text-white hover:bg-zinc-800 disabled:opacity-40">
            {tr("Применить")}
          </button>
        </div>
      </div>
    </div>
  );
}

// «Раскраска»: инструмент станка для рёбер. Щелчок по ребру — покрасить ребро,
// Shift+щелчок — весь контур. Слой DXF у каждого инструмента свой.
function PaintPanel({ tool, onTool, layers = {}, onLayers, count, onPaintSelected }) {
  return (
    <div className="relative h-0 w-full">
      <div className="absolute left-full bottom-[-40px] ml-3 z-40 w-72 space-y-2 rounded-md border border-zinc-200 bg-white p-2 text-[11px] text-zinc-700 shadow-md">
        <div className="font-semibold">{tr("Раскраска рёбер по инструментам")}</div>
        <p className="text-[10px] leading-snug text-zinc-500">{tr("Щелчок по ребру — покрасить ребро, Shift+щелчок — весь контур. В DXF каждый инструмент — свой слой и цвет, в PLT — своё перо.")}</p>
        <div className="space-y-1">
          {[...CUT_TOOLS, { id: null, hex: null, label: "Без инструмента", layer: "0" }].map((t) => (
            <div key={t.id || "none"} className={`flex items-center gap-1.5 rounded px-1 py-0.5 ${tool === t.id ? "bg-zinc-100 ring-1 ring-zinc-400" : "hover:bg-zinc-50"}`}>
              <button type="button" onClick={() => onTool(t.id)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left" aria-pressed={tool === t.id}>
                <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-zinc-300" style={{ background: t.hex || "#fff" }} />
                <span className="truncate">{tr(t.label)}</span>
                {t.pen && <span className="text-[10px] text-zinc-400">{tr("перо {0}", t.pen)}</span>}
              </button>
              {t.id ? (
                <input
                  aria-label={tr("Слой DXF: {0}", tr(t.label))}
                  title={tr("Имя слоя в DXF (латиница)")}
                  value={layers[t.id] ?? t.layer}
                  onChange={(e) => onLayers?.({ ...layers, [t.id]: cleanLayer(e.target.value) || "" })}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="w-20 rounded border border-zinc-300 px-1 py-0.5 text-right font-mono text-[10px]"
                />
              ) : <span className="w-20 text-right font-mono text-[10px] text-zinc-400">0</span>}
            </div>
          ))}
        </div>
        <button type="button" disabled={!count} onClick={onPaintSelected}
          className="w-full rounded bg-zinc-900 px-2 py-1 text-[11px] text-white hover:bg-zinc-800 disabled:opacity-40">
          {count ? tr("Покрасить выделенные ({0})", count) : tr("Выделите объекты, чтобы покрасить их целиком")}
        </button>
      </div>
    </div>
  );
}

// «Объединить»: слить контуры в один (внутренние линии удаляются) или только
// убрать наложенные линии (внутренние остаются — для подготовки к резке).
function UnionPanel({ count, onUnion, onRemoveOverlaps, onClose }) {
  const btn = "w-full rounded border border-zinc-200 px-2 py-1.5 text-left hover:border-zinc-400 hover:bg-zinc-50";
  return (
    <div className="relative h-0 w-full">
      <div className="absolute left-full bottom-[-40px] ml-3 z-40 w-64 space-y-2 rounded-md border border-zinc-200 bg-white p-2 text-[11px] text-zinc-700 shadow-md">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{tr("Объединить")}</span>
          <button type="button" onClick={onClose} className="px-1 text-zinc-400 hover:text-zinc-700" aria-label={tr("Закрыть")}>✕</button>
        </div>
        <p className="text-[10px] leading-snug text-zinc-500">
          {count ? tr("Выделено объектов: {0}", count) : tr("Ничего не выделено — берётся весь рисунок.")}
        </p>
        <button type="button" className={btn} onClick={() => { onUnion?.(); onClose(); }}>
          <div className="font-medium">{tr("Объединить контуры")}</div>
          <div className="text-[10px] text-zinc-500">{tr("Замкнутые контуры сливаются в один, внутренние линии удаляются.")}</div>
        </button>
        <button type="button" className={btn} onClick={() => { onRemoveOverlaps?.(); onClose(); }}>
          <div className="font-medium">{tr("Убрать наложения")}</div>
          <div className="text-[10px] text-zinc-500">{tr("Внутренние линии остаются, но совпадающие стороны идут одной линией — станок не режет дважды.")}</div>
        </button>
      </div>
    </div>
  );
}

// «Замкнуть и сгладить»: сшить куски, замкнуть разрывы, мелкие отрезки на
// окружности превратить в цельные дуги.
function ClosePanel({ count, openCount, onApply, onClose }) {
  const [tol, setTol] = useState("1");
  const [close, setClose] = useState(true);
  const [prec, setPrec] = useState("0.05");
  const tv = evalNumber(tol);
  const pv = evalNumber(prec);
  const valid = Number.isFinite(tv) && tv >= 0 && Number.isFinite(pv) && pv > 0;
  const run = () => { if (valid) onApply({ tol: tv, close, precision: pv }); };
  const field = "w-16 rounded border border-zinc-300 px-1 py-0.5 text-right text-[11px] text-zinc-800";
  return (
    <div className="relative h-0 w-full">
      <div className="absolute left-full bottom-[-40px] ml-3 z-40 w-64 space-y-2 rounded-md border border-zinc-200 bg-white p-2 text-[11px] text-zinc-700 shadow-md">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{tr("Замкнуть и сгладить")}</span>
          <button type="button" onClick={onClose} className="px-1 text-zinc-400 hover:text-zinc-700" aria-label={tr("Закрыть")}>✕</button>
        </div>
        <p className="text-[10px] leading-snug text-zinc-500">
          {count ? tr("Выделено объектов: {0}", count) : tr("Ничего не выделено — берутся все незамкнутые объекты ({0}).", openCount)}
        </p>
        <label className="flex items-center justify-between gap-1">
          <span className="text-zinc-500">{tr("Допуск стыковки, мм")}</span>
          <CalcInput as="input" aria-label={tr("Допуск стыковки, мм")} value={tol} onChange={(e) => setTol(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") run(); }} className={field} />
        </label>
        <label className="flex items-center justify-between gap-1" title={tr("Насколько линия может отойти от исходных точек. Меньше — точнее, но больше дуг; 0,05 мм незаметно на резке.")}>
          <span className="text-zinc-500">{tr("Точность сглаживания, мм")}</span>
          <CalcInput as="input" aria-label={tr("Точность сглаживания, мм")} value={prec} onChange={(e) => setPrec(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") run(); }} className={field} />
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={close} onChange={(e) => setClose(e.target.checked)} />
          <span>{tr("Замыкать оставшиеся разрывы прямым отрезком")}</span>
        </label>
        <p className="text-[10px] leading-snug text-zinc-500">{tr("Концы ближе допуска сшиваются в один контур. Цепочки мелких отрезков (и свободные кривые) становятся несколькими цельными дугами — одна сплошная линия, без зазоров и сотен точек. Острые углы остаются. Ctrl+Z — отменить.")}</p>
        <div className="flex justify-end border-t border-zinc-100 pt-2">
          <button type="button" disabled={!valid} onClick={run}
            className="rounded bg-zinc-900 px-2 py-1 text-[11px] text-white hover:bg-zinc-800 disabled:opacity-40">
            {tr("Применить")}
          </button>
        </div>
      </div>
    </div>
  );
}

function IconMini({ icon: Icon, label, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="flex h-7 w-[17px] items-center justify-center rounded text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent"
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

export default function ContourDrawToolbar({
  drawTool = null,
  onToolChange,
  onClear,
  onDeleteObject,
  hasSelection = false,
  shapeFrom = "corner",
  onShapeFromChange,
  polygonSides = 6,
  onPolygonSidesChange,
  filletRadius = 20,
  onFilletRadiusChange,
  onFilletAll,
  onAlign,
  onDistribute,
  onStraighten,
  onScale,
  scaleBox = null,
  scaleCount = 0,
  drawOffsetScope = "contour",
  onOffsetScopeChange,
  onUnion,
  onRemoveOverlaps,
  paintTool = "t1",
  onPaintTool,
  toolLayers = {},
  onToolLayers,
  onPaintSelected,
  onCloseSmooth,
  closeCount = 0,
  openCount = 0,
  showDims = false,
  onToggleDims,
  position = { x: 12, y: 12 },
  onMove,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  // «2D модель»: только фигуры (каждая сразу — новая фигура листа) и удаление.
  shapesOnly = false,
  // «2D модель»: открытие панели (выравнивание, масштаб…) включает правку контуров.
  onPanel,
  // Телефон: одни значки, панель прокручивается по высоте экрана.
  compact = false,
  // «Свойства»: панель сведений и правки выделенного.
  propsOpen = false,
  onProps,
  // «2D модель»: окна фигур — деление, шип-паз, отверстия, инструменты резки.
  figurePanel = null,
  onFigurePanel,
  copyActive = false,
  onCopyPanel,
  groupState = null,
  onGroupToggle,
  onReverse,
  figColor,
  onFigColor,
  // Фигуры из меню «+ Фигура» (с размерами): (data, name) → на лист.
  onAddShape,
}) {
  const [alignOpen, setAlignOpen] = useState(false);
  const [scaleOpen, setScaleOpen] = useState(false);
  const [shapesOpen, setShapesOpen] = useState(false);
  const [lastShape, setLastShape] = useStoredState("dxf.lastShapeTool", "rect");
  const shapesRef = useRef(null);
  const flyRef = useRef(null);
  const [flyShift, setFlyShift] = useState(0);
  // Список фигур не уходит за нижний край окна: сдвигается вверх.
  React.useLayoutEffect(() => {
    if (!shapesOpen || !flyRef.current) { setFlyShift(0); return undefined; }
    const fit = () => {
      const el = flyRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top - flyShift;
      const over = top + el.offsetHeight - (window.innerHeight - 8);
      setFlyShift(over > 0 ? -Math.min(over, Math.max(0, top - 8)) : 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(flyRef.current);
    return () => ro.disconnect();
  }, [shapesOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Список фигур закрывается щелчком мимо него.
  React.useEffect(() => {
    if (!shapesOpen) return undefined;
    const close = (e) => { if (shapesRef.current && !shapesRef.current.contains(e.target)) setShapesOpen(false); };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [shapesOpen]);
  // Палитра цвета фигуры (кнопка «Цвет»); закрывается щелчком мимо.
  const [colorOpen, setColorOpen] = useState(false);
  const colorRef = useRef(null);
  React.useEffect(() => {
    if (!colorOpen) return undefined;
    const close = (e) => { if (colorRef.current && !colorRef.current.contains(e.target)) setColorOpen(false); };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [colorOpen]);
  const [closeOpen, setCloseOpen] = useState(false);
  const [unionOpen, setUnionOpen] = useState(false);
  // Названия инструментов можно скрыть — остаются одни значки (выбор запоминается).
  const [storedNames, setShowNames] = useStoredState("dxf.toolNames", true, (v) => typeof v === "boolean");
  const showNames = compact ? false : storedNames;
  const boxRef = useRef(null);

  // Панель перетаскивается за ручку сверху и не выходит за пределы рабочей области.
  const startDrag = (e) => {
    if (e.button !== 0) return;
    const box = boxRef.current;
    const parent = box?.offsetParent;
    if (!box || !parent) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, left: position.x, top: position.y };
    const move = (ev) => {
      const maxX = Math.max(0, parent.clientWidth - box.offsetWidth);
      const maxY = Math.max(0, parent.clientHeight - box.offsetHeight);
      onMove?.({
        x: Math.min(maxX, Math.max(0, start.left + ev.clientX - start.x)),
        y: Math.min(maxY, Math.max(0, start.top + ev.clientY - start.y)),
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <ToolNamesContext.Provider value={showNames}>
    <div
      ref={boxRef}
      data-draw-toolbar=""
      style={compact ? { left: position.x, top: position.y, maxHeight: `calc(100% - ${position.y + 8}px)` } : { left: position.x, top: position.y }}
      className={`absolute z-30 flex flex-col items-center gap-1.5 bg-white border border-zinc-300 rounded-lg shadow-lg ${compact ? "overflow-y-auto overscroll-contain p-1.5" : "p-2"} ${showNames ? "w-[150px]" : ""}`}
    >
      <div
        onPointerDown={startDrag}
        title={tr("Перетащите панель")}
        className="flex w-full cursor-grab touch-none select-none items-center justify-center gap-1 pb-1.5 border-b border-zinc-200 active:cursor-grabbing"
      >
        <Pencil className="w-3.5 h-3.5 text-blue-600" />
        <GripHorizontal className="w-3.5 h-3.5 text-zinc-400" />
      </div>
      <div className={`flex gap-1 ${showNames ? "w-full items-center" : ""}`}>
        <IconMini icon={Undo2} label={tr("Отменить (Ctrl+Z)")} onClick={onUndo} disabled={!canUndo} />
        <IconMini icon={Redo2} label={tr("Вернуть (Ctrl+Shift+Z)")} onClick={onRedo} disabled={!canRedo} />
        {!compact && (
        <button
          type="button"
          onClick={() => setShowNames(!showNames)}
          title={showNames ? tr("Скрыть названия инструментов") : tr("Показать названия инструментов")}
          aria-label={showNames ? tr("Скрыть названия инструментов") : tr("Показать названия инструментов")}
          aria-pressed={showNames}
          className={`flex h-7 items-center justify-center gap-0.5 rounded text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 ${showNames ? "ml-auto px-1.5 text-[10px]" : "w-[17px]"}`}
        >
          {showNames ? <><ChevronsLeft className="h-3.5 w-3.5" />{tr("Значки")}</> : <ChevronsRight className="h-3.5 w-3.5" />}
        </button>
        )}
      </div>
      <ToolButton
        icon={PenLine}
        name={tr("Выделить")}
        label={tr("Выделить: клик по объекту или рамка мышью (слева направо — целиком внутри, справа налево — всё задетое; Ctrl — добавить)")}
        active={drawTool === "select"}
        onClick={() => onToolChange?.("select")}
      />
      {onProps && (
        <ToolButton
          icon={Info}
          name={tr("Свойства")}
          label={tr("Свойства: размеры, площадь, углы, радиусы и правка выделенного")}
          active={propsOpen}
          onClick={onProps}
        />
      )}
      {!shapesOnly && (<>
      <ToolButton
        icon={Disc}
        name={tr("Вершины")}
        label={tr("Вершины: переместить, добавить, удалить (Del)")}
        active={drawTool === "vertex"}
        onClick={() => onToolChange?.("vertex")}
      />
      <ToolButton
        icon={Move}
        name={tr("Смещение")}
        label={tr("Смещение с копированием: копия рядом с оригиналом (Δ мм)")}
        active={drawTool === "edge"}
        onClick={() => onToolChange?.("edge")}
      />
      {drawTool === "edge" && (
        <div className="flex flex-col gap-0.5 w-full">
          <button
            type="button"
            onClick={() => onOffsetScopeChange?.("contour")}
            title={tr("Смещать весь объект целиком")}
            className={`text-[10px] leading-tight py-1 rounded border ${drawOffsetScope === "contour" ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
          >
            {tr("Контур")}
          </button>
          <button
            type="button"
            onClick={() => onOffsetScopeChange?.("edge")}
            title={tr("Смещать только отрезок")}
            className={`text-[10px] leading-tight py-1 rounded border ${drawOffsetScope === "edge" ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
          >
            {tr("Отрезок")}
          </button>
        </div>
      )}
      <ToolButton
        icon={Scissors}
        name={tr("Обрезать")}
        label={tr("Обрезать: клик по линии между пересечениями")}
        active={drawTool === "cut"}
        onClick={() => onToolChange?.("cut")}
      />
      {onPaintTool && (
        <ToolButton
          icon={Paintbrush}
          name={tr("Раскраска")}
          label={tr("Раскраска рёбер по инструментам станка (рез, гравировка, надрез…)")}
          active={drawTool === "paint"}
          onClick={() => onToolChange?.("paint")}
        />
      )}
      {drawTool === "paint" && onPaintTool && (
        <PaintPanel tool={paintTool} onTool={onPaintTool} layers={toolLayers} onLayers={onToolLayers} count={closeCount} onPaintSelected={onPaintSelected} />
      )}
      <ToolButton
        icon={Divide}
        name={tr("Разделить")}
        label={tr("Разделить на части: линии деления и симметричное деление")}
        active={drawTool === "split" || figurePanel === "split"}
        onClick={() => onToolChange?.("split")}
      />
      {onFigurePanel && (
        <>
          <ToolButton
            icon={Puzzle}
            name={tr("Шип-паз")}
            label={tr("Шип-паз (мама/папа) между разделёнными деталями")}
            active={figurePanel === "joint"}
            onClick={() => onFigurePanel("joint")}
          />
          <ToolButton
            icon={CircleDot}
            name={tr("Отверстия")}
            label={tr("Отверстия вдоль контура и у линий реза")}
            active={figurePanel === "holes"}
            onClick={() => onFigurePanel("holes")}
          />
          <ToolButton
            icon={Flame}
            name={tr("Резка")}
            label={tr("Инструменты станка для контуров, перемычки и порядок резки")}
            active={figurePanel === "cut"}
            onClick={() => onFigurePanel("cut")}
          />
        </>
      )}
      {onFigColor && (
        <div ref={colorRef} className="relative w-full flex flex-col items-center">
          <ToolButton
            icon={Paintbrush}
            name={tr("Раскраска")}
            label={tr("Цвет модели: выделенные фигуры в 3D и на листе (операции резки — «Инструменты» вверху)")}
            active={colorOpen}
            noTip={colorOpen}
            onClick={() => setColorOpen((v) => !v)}
          />
          {colorOpen && (
            <div className="absolute left-full top-0 z-50 ml-2 w-[188px] rounded-lg border border-zinc-300 bg-white p-2 shadow-lg">
              <div className="mb-1.5 text-[11px] text-zinc-500">{tr("Цвет фигуры")}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => onFigColor(null)} title={tr("Авто")}
                  className={`h-6 w-6 rounded-full border-2 ${figColor == null ? "border-zinc-900 ring-2 ring-zinc-300" : "border-zinc-200"}`}
                  style={{ background: "repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%) 50% / 8px 8px" }} />
                {FIGURE_PALETTE.map((c) => (
                  <button key={c} type="button" onClick={() => onFigColor(c)} title={c}
                    className={`h-6 w-6 rounded-full border-2 ${figColor === c ? "border-zinc-900 ring-2 ring-zinc-300" : "border-white"}`}
                    style={{ background: c }} />
                ))}
                <input type="color" value={figColor || DEFAULT_FIGURE_COLOR} onChange={(e) => onFigColor(e.target.value)}
                  className="h-7 w-7 cursor-pointer rounded border border-zinc-300 bg-white p-0" title={tr("Свой цвет")} />
              </div>
            </div>
          )}
        </div>
      )}
      {onReverse && (
        <ToolButton
          icon={FlipHorizontal2}
          name={tr("Реверс")}
          label={tr("Реверс (негатив): свободное место листа вокруг фигур становится фигурой")}
          onClick={onReverse}
        />
      )}
      {onCopyPanel && (
        <ToolButton
          icon={Copy}
          name={tr("Копировать")}
          label={tr("Перемещение и копии выделенного: сдвиг ΔX, ΔY и количество копий")}
          active={copyActive}
          onClick={onCopyPanel}
        />
      )}
      {onGroupToggle && (
        <ToolButton
          icon={groupState === "ungroup" ? Ungroup : Group}
          name={groupState === "ungroup" ? tr("Разгруппировать") : tr("Группировать")}
          label={groupState === "ungroup"
            ? tr("Разгруппировать: фигуры снова выделяются по одной (Ctrl+Shift+G)")
            : tr("Группировать выделенные фигуры: выделяются и двигаются только вместе (Ctrl+G)")}
          active={groupState === "ungroup"}
          disabled={!groupState}
          onClick={onGroupToggle}
        />
      )}
      <ToolButton
        icon={MoveHorizontal}
        name={tr("Измерить")}
        label={tr("Измерить расстояние: первый клик — начало, второй — конец")}
        active={drawTool === "measure"}
        onClick={() => onToolChange?.("measure")}
      />
      <ToolButton
        icon={Ruler}
        name={tr("Размеры")}
        label={tr("Показать размеры: длины рёбер, углы, радиусы дуг, полуоси, диаметр")}
        active={showDims}
        onClick={onToggleDims}
      />
      </>)}
      <div className="w-6 h-px bg-zinc-200 my-0.5" />
      {/* «Фигуры»: прямоугольник, окружность, эллипс, многоугольник, дуга,
          скругление — одна кнопка, список раскрывается справа. */}
      {(() => {
        const shapeTools = [
          { id: "rect", icon: Square, name: tr("Прямоугольник"), label: tr("Прямоугольник: протяните мышью (Alt — от угла/от центра, Shift — квадрат)") },
          { id: "circle", icon: Circle, name: tr("Окружность"), label: tr("Окружность: протяните мышью (Alt — от угла/от центра)") },
          { id: "ellipse", icon: EllipseIcon, name: tr("Эллипс"), label: tr("Эллипс: протяните мышью (Alt — от угла/от центра, Shift — равные оси)") },
          { id: "polygon", icon: Hexagon, name: tr("Многоугольник"), label: tr("Многоугольник: протяните мышью; число сторон — справа (из центра — вершина смотрит на курсор)") },
          ...(shapesOnly ? [] : [
            { id: "arc", icon: Spline, name: tr("Дуга"), label: tr("Дуга по трём точкам: начало, точка на дуге, конец (Esc — отмена)") },
            { id: "fillet", icon: FilletIcon, name: tr("Скругление"), label: tr("Скругление углов: щёлкните по углу контура") },
          ]),
        ];
        const cur = shapeTools.find((t) => t.id === drawTool);
        const shown = cur || shapeTools.find((t) => t.id === lastShape) || shapeTools[0];
        return (
          <div ref={shapesRef} className="relative w-full flex flex-col items-center">
            <ToolButton
              icon={shown.icon}
              name={tr("Фигуры")}
              label={onAddShape ? tr("Фигуры: те же, что в «+ Фигура» (с размерами), и рисование мышью") : tr("Фигуры: прямоугольник, окружность, эллипс, многоугольник, дуга, скругление")}
              active={!!cur || shapesOpen}
              noTip={shapesOpen}
              onClick={() => setShapesOpen((v) => !v)}
            />
            {shapesOpen && (
              <div ref={flyRef} style={{ top: flyShift }} className={`absolute left-full ml-2 z-50 flex flex-col gap-1 rounded-lg border border-zinc-300 bg-white p-1.5 shadow-lg ${onAddShape ? "w-[360px] max-h-[calc(100vh-16px)] overflow-y-auto p-3" : "w-[160px]"}`}>
                {onAddShape && (
                  <>
                    <div className="text-sm font-semibold text-zinc-900">{tr("Добавить фигуру на лист")}</div>
                    <StartShapes onCreate={(data, name) => { setShapesOpen(false); onAddShape(data, name); }} />
                    <div className="mt-2 border-t border-zinc-200 pt-2 text-[11px] font-medium text-zinc-600">{tr("Нарисовать мышью")}</div>
                  </>
                )}
                <div className={onAddShape ? "flex flex-wrap gap-1" : "flex flex-col gap-1"}>
                  <ToolNamesContext.Provider value={!onAddShape}>
                    {shapeTools.map((t) => (
                      <ToolButton
                        key={t.id}
                        icon={t.icon}
                        name={t.name}
                        label={t.label}
                        noTip
                        active={drawTool === t.id}
                        onClick={() => { setLastShape(t.id); setShapesOpen(false); onToolChange?.(t.id); }}
                      />
                    ))}
                  </ToolNamesContext.Provider>
                </div>
              </div>
            )}
          </div>
        );
      })()}
      {["rect", "circle", "ellipse", "polygon"].includes(drawTool) && (
        <ToolOptions>
          <SubToggle active={shapeFrom !== "center"} onClick={() => onShapeFromChange?.("corner")} title={tr("Протяжка от угла до угла")}>
            {tr("Из угла")}
          </SubToggle>
          <SubToggle active={shapeFrom === "center"} onClick={() => onShapeFromChange?.("center")} title={tr("Протяжка от центра")}>
            {tr("Из центра")}
          </SubToggle>
          {drawTool === "polygon" && (
            <NumberMini value={polygonSides} min={3} max={64} onChange={onPolygonSidesChange} title={tr("Число сторон")} prefix="n" />
          )}
        </ToolOptions>
      )}
      {!shapesOnly && (<>
      {drawTool === "fillet" && (
        <ToolOptions>
          <NumberMini value={filletRadius} min={0.5} max={10000} step={1} onChange={onFilletRadiusChange} title={tr("Радиус скругления, мм")} prefix="R" />
          <SubToggle active={false} onClick={onFilletAll} title={tr("Скруглить все углы выбранных объектов")}>
            {tr("Скруглить все")}
          </SubToggle>
        </ToolOptions>
      )}
      <ToolButton
        icon={LayoutGrid}
        name={tr("Выравнивание")}
        label={tr("Выравнивание: выровнять и распределить выделенные, выпрямить перекошенные")}
        active={alignOpen}
        onClick={() => { onPanel?.(); setAlignOpen((v) => !v); setScaleOpen(false); setCloseOpen(false); }}
      />
      {alignOpen && <AlignPanel onAlign={onAlign} onDistribute={onDistribute} onStraighten={onStraighten} onClose={() => setAlignOpen(false)} />}
      <ToolButton
        icon={Scaling}
        name={tr("Масштаб")}
        label={tr("Масштаб: увеличить или уменьшить выделенные объекты (без выделения — весь рисунок) в заданное число раз или до нужного размера")}
        active={scaleOpen}
        onClick={() => { onPanel?.(); setScaleOpen((v) => !v); setAlignOpen(false); setCloseOpen(false); }}
      />
      {scaleOpen && <ScalePanel box={scaleBox} count={scaleCount} onScale={onScale} onClose={() => setScaleOpen(false)} />}
      <ToolButton
        icon={Combine}
        name={tr("Объединить")}
        label={tr("Объединить: контуры в один или только убрать наложенные линии")}
        active={unionOpen}
        onClick={() => { onPanel?.(); setUnionOpen((v) => !v); setAlignOpen(false); setScaleOpen(false); setCloseOpen(false); }}
      />
      {unionOpen && <UnionPanel count={closeCount} onUnion={onUnion} onRemoveOverlaps={onRemoveOverlaps} onClose={() => setUnionOpen(false)} />}
      {onCloseSmooth && (
        <ToolButton
          icon={Lasso}
          name={tr("Замкнуть")}
          label={tr("Замкнуть и сгладить: сшить куски, замкнуть контур, мелкие отрезки на окружности — в цельные дуги")}
          active={closeOpen}
          onClick={() => { onPanel?.(); setCloseOpen((v) => !v); setAlignOpen(false); setScaleOpen(false); setUnionOpen(false); }}
        />
      )}
      {closeOpen && <ClosePanel count={closeCount} openCount={openCount} onApply={onCloseSmooth} onClose={() => setCloseOpen(false)} />}
      </>)}
      <div className="w-6 h-px bg-zinc-200 my-0.5" />
      <ToolButton icon={Trash2} name={tr("Удалить")} label={shapesOnly ? tr("Удалить выделенные фигуры") : tr("Удалить выбранный объект")} onClick={onDeleteObject} disabled={!hasSelection} />
      {!shapesOnly && <ToolButton icon={Eraser} name={tr("Очистить всё")} label={tr("Очистить всё")} onClick={onClear} />}
    </div>
    </ToolNamesContext.Provider>
  );
}