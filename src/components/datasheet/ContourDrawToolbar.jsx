import React, { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Link2, Unlink2, Pencil, Trash2, Eraser, Square, Spline, PenLine, Move, Scissors, Circle, Disc, Divide, MoveHorizontal, Ruler, GripHorizontal, Combine, Undo2, Redo2, Hexagon, AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, AlignHorizontalSpaceBetween, AlignVerticalSpaceBetween, LayoutGrid, ChevronsLeft, ChevronsRight, Scaling, Lasso, Paintbrush, Info, CircleDot, Puzzle, Flame, Copy, Group, Ungroup, FlipHorizontal2, FlipHorizontal, FolderPlus, Shapes, X, Type, Waypoints, Highlighter } from "lucide-react";
import { DEFAULT_FIGURE_COLOR, FIGURE_PALETTE } from "@/lib/figureColors";
import { useStoredState } from "@/hooks/use-stored-state";
import { useAccountState } from "@/hooks/use-account-state";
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
// Папка группы инструментов — цветная, как в Windows (жёлтая папка с вкладкой).
function WinFolderIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M2 6.2C2 5.5 2.6 5 3.3 5h5.6c.4 0 .8.2 1 .5L11.2 7H20.7c.7 0 1.3.6 1.3 1.3V9H2V6.2Z" fill="#E0A21B" />
      <path d="M2 8.6c0-.7.6-1.2 1.3-1.2h17.4c.7 0 1.3.5 1.3 1.2v9.6c0 .7-.6 1.3-1.3 1.3H3.3c-.7 0-1.3-.6-1.3-1.3V8.6Z" fill="#FFC83D" />
      <path d="M2 10.2h20v.8H2z" fill="#FFD970" />
      <path d="M3.3 19.5h17.4c.7 0 1.3-.6 1.3-1.3v-.6H2v.6c0 .7.6 1.3 1.3 1.3Z" fill="#E9AE24" />
    </svg>
  );
}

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
    <div className="relative col-span-2 h-0 w-full">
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
// «Смещение → новая фигура»: величина, направление (внутрь / наружу), «Создать».
function OffsetFigurePanel({ onCreate }) {
  const [opt, setOpt] = useStoredState("dxf.offsetFigure", { d: "5", dir: "out" }, (v) => v && typeof v === "object");
  const d = evalNumber(opt.d);
  const ok = Number.isFinite(d) && d > 0;
  const create = () => { if (ok) onCreate?.({ d, dir: opt.dir }); };
  return (
    <div className="col-span-2 w-full space-y-1 rounded border border-zinc-200 bg-zinc-50 p-1.5 text-[10px] text-zinc-700">
      <div className="flex items-center gap-1">
        <span className="text-zinc-500">{tr("Смещение, мм")}</span>
        <CalcInput as="input" value={opt.d} onChange={(e) => setOpt((o) => ({ ...o, d: e.target.value }))}
          onKeyDown={(e) => { if (e.key === "Enter") create(); }}
          className="w-14 rounded border border-zinc-300 bg-white px-1 py-0.5 text-right" />
      </div>
      <div className="grid grid-cols-2 gap-0.5">
        <SubToggle active={opt.dir === "in"} onClick={() => setOpt((o) => ({ ...o, dir: "in" }))} title={tr("Внешний контур меньше, вырез больше")}>{tr("Внутрь")}</SubToggle>
        <SubToggle active={opt.dir !== "in"} onClick={() => setOpt((o) => ({ ...o, dir: "out" }))} title={tr("Внешний контур больше, вырез меньше")}>{tr("Наружу")}</SubToggle>
      </div>
      <button type="button" disabled={!ok} onClick={create}
        className="w-full rounded bg-zinc-900 py-1 text-white disabled:opacity-40">{tr("Создать фигуру")}</button>
      <p className="leading-tight text-zinc-500">{tr("Выделите фигуру — новая встанет рядом. Наружу: внешний контур больше на d, вырез меньше на d; внутрь — наоборот.")}</p>
    </div>
  );
}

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
    <div className="relative col-span-2 h-0 w-full">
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
// новый размер по ширине / высоте. Замок пропорций (по умолчанию закрыт): открыт —
// ширина и высота меняются отдельно (дуги пересчитываются, scaleObjects).
const SCALE_LOCK_KEY = "dxf.scaleLock";
function ScalePanel({ box, count, onScale, onClose }) {
  const [kx, setKx] = useState("1");
  const [ky, setKy] = useState("1");
  const [base, setBase] = useState("center");
  const [locked, setLocked] = useState(() => { try { return localStorage.getItem(SCALE_LOCK_KEY) !== "0"; } catch { return true; } });
  const num = evalNumber;
  const vx = num(kx), vy = num(locked ? kx : ky);
  const ok = (v) => Number.isFinite(v) && v > 0;
  const valid = ok(vx) && ok(vy) && (vx !== 1 || vy !== 1);
  const fmt = (v) => String(Math.round(v * 10) / 10);
  const w = box ? box.w : 0, h = box ? box.h : 0;
  const ratio = (v, size) => { const n = num(v); return size > 0 && Number.isFinite(n) && n > 0 ? String(Math.round((n / size) * 1e6) / 1e6) : null; };
  const setX = (v) => { setKx(v); if (locked) setKy(v); };
  const setY = (v) => { setKy(v); if (locked) setKx(v); };
  const toggleLock = () => {
    const next = !locked;
    setLocked(next);
    if (next) setKy(kx);
    try { localStorage.setItem(SCALE_LOCK_KEY, next ? "1" : "0"); } catch { /* нет хранилища */ }
  };
  const field = "w-16 rounded border border-zinc-300 px-1 py-0.5 text-right text-[11px] text-zinc-800";
  // После применения поля показывают новый размер (коэффициенты снова 1).
  const apply = (x, y = x) => { if (ok(x) && ok(y) && (x !== 1 || y !== 1)) { onScale?.(x, base, y); setKx("1"); setKy("1"); } };
  const enter = (e) => { e.stopPropagation(); if (e.key === "Enter" && valid) apply(vx, vy); };
  const shownW = ok(vx) ? fmt(w * vx) : "";
  const shownH = ok(vy) ? fmt(h * vy) : "";
  return (
    <div className="relative col-span-2 h-0 w-full">
      <div className="absolute left-full bottom-[-40px] ml-3 z-40 w-60 space-y-2 rounded-md border border-zinc-200 bg-white p-2 text-[11px] text-zinc-700 shadow-md">
        <div className="flex items-center justify-between">
          <span className="font-semibold">{tr("Масштаб")}</span>
          <button type="button" onClick={onClose} className="px-1 text-zinc-400 hover:text-zinc-700" aria-label={tr("Закрыть")}>✕</button>
        </div>
        <p className="text-[10px] leading-snug text-zinc-500">
          {count ? tr("Выделено объектов: {0}", count) : tr("Ничего не выделено — масштабируется весь рисунок.")}
          {box ? ` · ${fmt(w)}×${fmt(h)} ${tr("мм")}` : ""}
        </p>
        {locked ? (
          <label className="flex items-center justify-between gap-1">
            <span className="text-zinc-500">{tr("Коэффициент")}</span>
            <input aria-label={tr("Коэффициент масштаба")} value={kx} inputMode="decimal" onChange={(e) => setX(e.target.value)} onKeyDown={enter} className={field} />
          </label>
        ) : (
          <div className="flex items-center justify-between gap-1">
            <span className="text-zinc-500">{tr("Коэфф. X / Y")}</span>
            <span className="flex gap-1">
              <input aria-label={tr("Коэффициент по X")} value={kx} inputMode="decimal" onChange={(e) => setX(e.target.value)} onKeyDown={enter} className="w-12 rounded border border-zinc-300 px-1 py-0.5 text-right text-[11px] text-zinc-800" />
              <input aria-label={tr("Коэффициент по Y")} value={ky} inputMode="decimal" onChange={(e) => setY(e.target.value)} onKeyDown={enter} className="w-12 rounded border border-zinc-300 px-1 py-0.5 text-right text-[11px] text-zinc-800" />
            </span>
          </div>
        )}
        <div className="flex items-stretch gap-1">
          <div className="flex-1 space-y-2">
            <label className="flex items-center justify-between gap-1">
              <span className="text-zinc-500">{tr("Новая ширина, мм")}</span>
              <CalcInput as="input" aria-label={tr("Новая ширина, мм")} value={shownW} disabled={!w}
                onChange={(e) => { const r = ratio(e.target.value, w); if (r) setX(r); }} onKeyDown={enter} className={field} />
            </label>
            <label className="flex items-center justify-between gap-1">
              <span className="text-zinc-500">{tr("Новая высота, мм")}</span>
              <CalcInput as="input" aria-label={tr("Новая высота, мм")} value={shownH} disabled={!h}
                onChange={(e) => { const r = ratio(e.target.value, h); if (r) setY(r); }} onKeyDown={enter} className={field} />
            </label>
          </div>
          <button type="button" onClick={toggleLock} aria-pressed={locked}
            title={locked ? tr("Пропорции сохраняются — нажмите, чтобы менять ширину и высоту отдельно") : tr("Ширина и высота меняются отдельно — нажмите, чтобы сохранять пропорции")}
            className={`flex w-6 flex-col items-center justify-center rounded border ${locked ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-400 hover:text-zinc-700"}`}>
            {locked ? <Link2 className="h-3.5 w-3.5" /> : <Unlink2 className="h-3.5 w-3.5" />}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-zinc-500">{tr("Опорная точка")}:</span>
          <SubToggle active={base === "center"} onClick={() => setBase("center")} title={tr("Масштаб от центра габарита")}>{tr("центр")}</SubToggle>
          <SubToggle active={base === "corner"} onClick={() => setBase("corner")} title={tr("Масштаб от левого нижнего угла габарита")}>{tr("левый нижний угол")}</SubToggle>
        </div>
        <div className="flex items-center gap-1 border-t border-zinc-100 pt-2">
          {[0.5, 2, 0.1, 10].map((q) => (
            <SubToggle key={q} active={false} onClick={() => apply(q)} title={tr("Сразу применить ×{0}", q)}>×{q}</SubToggle>
          ))}
          <button type="button" disabled={!valid || !box} onClick={() => apply(vx, vy)}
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
    <div className="relative col-span-2 h-0 w-full">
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

// «Объединить»: из выделенного — одна новая фигура (пересечения сливаются,
// вложенный контур — вырез; обратно — «Разгруппировать») или только
// убрать наложенные линии (внутренние остаются — для подготовки к резке).
function UnionPanel({ count, onUnion, onRemoveOverlaps, onClose }) {
  const btn = "w-full rounded border border-zinc-200 px-2 py-1.5 text-left hover:border-zinc-400 hover:bg-zinc-50";
  return (
    <div className="relative col-span-2 h-0 w-full">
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
          <div className="text-[10px] text-zinc-500">{tr("Из выделенного — одна новая фигура: пересекающиеся контуры сливаются, контур внутри другого становится вырезом. Обратно — «Разгруппировать».")}</div>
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
    <div className="relative col-span-2 h-0 w-full">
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

// Всплывающий список не уходит ниже рабочей области (панель книг внизу не
// перекрывается): сдвигается вверх на сколько нужно.
function useFitBelow(ref, open, boundRef) {
  const [shift, setShift] = useState(0);
  React.useLayoutEffect(() => {
    if (!open || !ref.current) { setShift(0); return undefined; }
    let cur = 0;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const bound = boundRef?.current?.offsetParent?.getBoundingClientRect?.();
      const bottom = Math.min(window.innerHeight, bound ? bound.bottom : window.innerHeight) - 8;
      const top = el.getBoundingClientRect().top - cur;
      const over = top + el.offsetHeight - bottom;
      cur = over > 0 ? -Math.min(over, Math.max(0, top - 8 - (bound ? Math.max(0, bound.top) : 0))) : 0;
      setShift(cur);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return shift;
}

// Пользовательская группа: одна кнопка с названием, её инструменты — в списке
// справа. Список закрывается щелчком мимо (по холсту — нет: можно работать
// выбранным инструментом, не теряя его настроек).
// Инструменты, которые есть вкладками в окне «Разделить на части».
const SPLIT_WINDOW_TOOLS = ["split", "holes", "joint"];

function ToolGroupButton({ group, active, open, onToggle, onClose, boundRef, children }) {
  const ref = useRef(null);
  const flyRef = useRef(null);
  const shift = useFitBelow(flyRef, open, boundRef);
  React.useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (ref.current?.contains(e.target)) return;
      if (e.target?.tagName === "CANVAS") return;
      if (e.target?.closest?.("[data-tool-panel]")) return;
      onClose();
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open, onClose]);
  return (
    <div ref={ref} className="relative flex w-full flex-col items-center">
      <ToolButton icon={WinFolderIcon} name={group.name || tr("Группа")} label={tr("Группа «{0}»: {1}", group.name || tr("Группа"), group.titles)} active={active || open} noTip={open || active} onClick={onToggle} />
      {open && (
        <div ref={flyRef} style={{ top: shift }} className="absolute left-full z-50 ml-2 flex w-[160px] flex-col items-center gap-1.5 rounded-lg border border-zinc-300 bg-white p-2 shadow-lg">
          <div className="w-full truncate pb-1 text-[11px] font-semibold text-zinc-700">{group.name}</div>
          <ToolNamesContext.Provider value>
            {children}
          </ToolNamesContext.Provider>
        </div>
      )}
    </div>
  );
}

// «Группы инструментов»: создать группу (название + инструменты), изменить, удалить.
// Новичку фигуры сразу собраны в группу «Фигуры» (панель не длиннее прежней).
const DEFAULT_TOOL_GROUPS = [{ id: "g-shapes", name: "Фигуры", tools: ["addShape", "rect", "circle", "ellipse", "polygon", "arc", "fillet"] }];

function GroupsPanel({ tools, groups, onChange, onClose, boundRef }) {
  const [editId, setEditId] = useState(null);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState([]);
  const ref = useRef(null);
  const shift = useFitBelow(ref, true, boundRef);
  const owner = (id) => groups.find((g) => g.id !== editId && g.tools.includes(id));
  const startEdit = (g) => { setEditId(g.id); setName(g.name); setPicked(g.tools); };
  const reset = () => { setEditId(null); setName(""); setPicked([]); };
  const save = () => {
    if (!picked.length) return;
    const id = editId || `g${Date.now().toString(36)}`;
    const nm = name.trim() || tr("Группа {0}", groups.length + 1);
    // Инструмент — только в одной группе: из других он убирается.
    const rest = groups.filter((g) => g.id !== id).map((g) => ({ ...g, tools: g.tools.filter((t) => !picked.includes(t)) })).filter((g) => g.tools.length);
    const mine = { id, name: nm, tools: tools.map((t) => t.id).filter((t) => picked.includes(t)) };
    const pos = groups.findIndex((g) => g.id === id);
    onChange(pos >= 0 ? [...rest.slice(0, pos), mine, ...rest.slice(pos)] : [...rest, mine]);
    reset();
  };
  return (
    <div data-tool-panel="" ref={ref} style={{ top: shift }} className="absolute left-full z-50 ml-2 w-64 space-y-2 rounded-lg border border-zinc-300 bg-white p-2 text-[11px] text-zinc-700 shadow-lg">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{tr("Группы инструментов")}</span>
        <button type="button" onClick={onClose} className="px-1 text-zinc-400 hover:text-zinc-700" aria-label={tr("Закрыть")}>✕</button>
      </div>
      {groups.length > 0 && (
        <div className="space-y-1">
          {groups.map((g) => (
            <div key={g.id} className={`flex items-center gap-1 rounded border px-1.5 py-1 ${editId === g.id ? "border-blue-400 bg-blue-50" : "border-zinc-200"}`}>
              <WinFolderIcon className="h-3.5 w-3.5 shrink-0" />
              <button type="button" onClick={() => startEdit(g)} className="min-w-0 flex-1 truncate text-left hover:underline" title={tr("Изменить")}>
                {g.name} <span className="text-zinc-400">· {g.tools.length}</span>
              </button>
              <button type="button" onClick={() => { onChange(groups.filter((x) => x.id !== g.id)); if (editId === g.id) reset(); }} className="text-zinc-400 hover:text-red-600" title={tr("Удалить группу (инструменты вернутся на панель)")} aria-label={tr("Удалить группу")}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-1.5 border-t border-zinc-100 pt-2">
        <div className="font-medium">{editId ? tr("Изменить группу") : tr("Новая группа")}</div>
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") save(); }}
          placeholder={tr("Название группы")} aria-label={tr("Название группы")} className="w-full rounded border border-zinc-300 px-1.5 py-1 text-[11px]" />
        <div className="grid max-h-80 grid-cols-2 gap-x-2 gap-y-0.5 overflow-y-auto">
          {tools.map((t) => {
            const o = owner(t.id);
            return (
              <label key={t.id} className="flex min-w-0 cursor-pointer items-center gap-1" title={o ? tr("Сейчас в группе «{0}»", o.name) : t.name}>
                <input type="checkbox" checked={picked.includes(t.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, t.id] : p.filter((x) => x !== t.id)))} />
                <span className={`truncate ${o ? "text-zinc-400" : ""}`}>{t.name}</span>
              </label>
            );
          })}
        </div>
        <div className="flex items-center gap-1">
          {editId && <button type="button" onClick={reset} className="rounded border border-zinc-300 px-2 py-1 hover:bg-zinc-50">{tr("Отмена")}</button>}
          <button type="button" disabled={!picked.length} onClick={save} className="ml-auto rounded bg-zinc-900 px-2 py-1 text-white hover:bg-zinc-800 disabled:opacity-40">
            {editId ? tr("Сохранить") : tr("Создать группу")}
          </button>
        </div>
        <p className="text-[10px] leading-snug text-zinc-400">{tr("Отмеченные инструменты прячутся под одну кнопку с названием группы — панель короче. Инструмент может быть только в одной группе.")}</p>
      </div>
    </div>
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
  onOffsetFigure,
  onUnion,
  onRemoveOverlaps,
  paintTool = "t1",
  onPaintTool,
  toolLayers = {},
  onToolLayers,
  onPaintSelected,
  onCloseSmooth,
  onSimplify,
  simplifyActive = false,
  closeCount = 0,
  openCount = 0,
  showDims = false,
  onToggleDims,
  // Инструмент «Текст» (надписи на листе).
  textActive = false,
  onTextTool = null,
  penActive = false,
  onPenTool = null,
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
  onMirror,
  // «Заполнить»: панель раскладки (модель).
  onNest,
  nestActive = false,
  figColor,
  onFigColor,
  // Фигуры из меню «+ Фигура» (с размерами): (data, name) → на лист.
  onAddShape,
}) {
  const [alignOpen, setAlignOpen] = useState(false);
  const [scaleOpen, setScaleOpen] = useState(false);
  const [shapesOpen, setShapesOpen] = useState(false);
  const shapesRef = useRef(null);
  const flyRef = useRef(null);
  const boxRef = useRef(null);
  const flyShift = useFitBelow(flyRef, shapesOpen, boxRef);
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
  // Пользовательские группы инструментов — в учётной записи (и копия в браузере).
  const [toolGroups, setToolGroups] = useAccountState("dxf.toolGroups", DEFAULT_TOOL_GROUPS, (v) => Array.isArray(v));
  // Новый инструмент «Фаска» один раз кладётся в папку «Разделение» (если она есть
  // и инструмент ещё ни в какой папке); дальше папки — как настроит пользователь.
  const [chamferPlaced, setChamferPlaced] = useAccountState("dxf.toolPlaced.chamfer", false, (v) => typeof v === "boolean");
  React.useEffect(() => {
    if (chamferPlaced || !Array.isArray(toolGroups)) return;
    const g = toolGroups.find((x) => /раздел/i.test(String(x.name || "")));
    if (!g) return;
    if (!toolGroups.some((x) => (x.tools || []).includes("chamfer"))) {
      setToolGroups(toolGroups.map((x) => (x === g ? { ...x, tools: [...(x.tools || []), "chamfer"] } : x)));
    }
    setChamferPlaced(true);
  }, [chamferPlaced, toolGroups]); // eslint-disable-line react-hooks/exhaustive-deps
  const [openGroup, setOpenGroup] = useState(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const closeGroup = React.useCallback(() => setOpenGroup(null), []);
  // Панель не выходит за низ рабочей области (под ней — панель книг): если не
  // помещается — поднимается, а если и так длинная — остаётся в одну колонку с
  // полосой прокрутки (`maxH`).
  const cols = 1;
  const [fitY, setFitY] = useState(null);
  const [fitX, setFitX] = useState(null);
  // Режим прокрутки: { box — высота панели, view — высота окна инструментов, total — их полная высота }.
  const [scrollBox, setScrollBox] = useState(null);
  const [scrollTop, setScrollTop] = useState(0);
  const innerRef = useRef(null);
  const viewRef = useRef(null);
  React.useLayoutEffect(() => {
    if (compact) return undefined;
    const box = boxRef.current, parent = box?.offsetParent;
    if (!box || !parent) return undefined;
    const fit = () => {
      const ph = parent.clientHeight;
      if (!ph) return;
      // Панель не бывает шире одной колонки: если инструменты не помещаются —
      // окно инструментов прокручивается (колесо или полоса справа).
      const inner = innerRef.current, view = viewRef.current;
      let h = box.offsetHeight;
      if (inner && view) {
        const avail = Math.max(160, ph - 16);
        const total = inner.offsetHeight;
        const chrome = box.offsetHeight - view.offsetHeight;
        if (chrome + total > avail) {
          const viewH = Math.max(80, avail - chrome);
          setScrollBox((p) => (p && p.box === avail && p.view === viewH && p.total === total ? p : { box: avail, view: viewH, total }));
          h = avail;
        } else {
          setScrollBox((p) => (p ? null : p));
        }
      }
      const y = Math.max(0, Math.min(position.y, ph - 8 - h));
      setFitY(y === position.y ? null : y);
      // Окно стало уже (или панель утащили за край) — панель не уходит за правый край.
      const x = Math.max(0, Math.min(position.x, parent.clientWidth - box.offsetWidth - 4));
      setFitX(x === position.x ? null : x);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [compact, position.x, position.y, scrollBox?.box, scrollBox?.view]); // eslint-disable-line react-hooks/exhaustive-deps

  // Колесо мыши над инструментами прокручивает окно, когда оно включено.
  const maxScroll = scrollBox ? Math.max(0, scrollBox.total - scrollBox.view) : 0;
  React.useEffect(() => {
    const el = viewRef.current;
    if (!el || !scrollBox) { setScrollTop(0); return undefined; }
    const onWheel = (e) => {
      e.preventDefault();
      setScrollTop((v) => Math.max(0, Math.min(maxScroll, v + e.deltaY)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [scrollBox, maxScroll]);
  React.useEffect(() => { setScrollTop((v) => Math.min(v, maxScroll)); }, [maxScroll]);
  const dragThumb = (e) => {
    if (!scrollBox || maxScroll <= 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY, start = scrollTop;
    const thumbH = Math.max(24, scrollBox.view * scrollBox.view / scrollBox.total);
    const k = maxScroll / Math.max(1, scrollBox.view - thumbH);
    const move = (ev) => setScrollTop(Math.max(0, Math.min(maxScroll, start + (ev.clientY - startY) * k)));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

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

  // Инструменты по порядку: id, название и разметка (кнопка + её плашки).
  // Пользовательские группы прячут свои инструменты под одну кнопку.
  const toolItems = [
    { id: "props", name: tr("Свойства"), on: !!onProps, el: (<React.Fragment key="props">
      {onProps && (
        <ToolButton
          icon={Info}
          name={tr("Свойства")}
          label={tr("Свойства: размеры, площадь, углы, радиусы и правка выделенного")}
          active={propsOpen}
          onClick={onProps}
        />
      )}
      </React.Fragment>) },
    { id: "vertex", name: tr("Вершины"), on: true, el: (<React.Fragment key="vertex">
      <ToolButton
        icon={Disc}
        name={tr("Вершины")}
        label={tr("Вершины: переместить, добавить, удалить (Del)")}
        active={drawTool === "vertex"}
        onClick={() => onToolChange?.("vertex")}
      />
      </React.Fragment>) },
    { id: "edge", name: tr("Смещение"), on: true, el: (<React.Fragment key="edge">
      <ToolButton
        icon={Move}
        name={tr("Смещение")}
        label={tr("Смещение с копированием: копия рядом с оригиналом (Δ мм)")}
        active={drawTool === "edge"}
        onClick={() => onToolChange?.("edge")}
      />
      {drawTool === "edge" && (
        <div className="col-span-2 flex flex-col gap-0.5 w-full">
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
          {onOffsetFigure && (
            <button
              type="button"
              onClick={() => onOffsetScopeChange?.("figure")}
              title={tr("Новая фигура: все контуры смещены внутрь или наружу, рядом с оригиналом")}
              className={`text-[10px] leading-tight py-1 rounded border ${drawOffsetScope === "figure" ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
            >
              {tr("Новая фигура")}
            </button>
          )}
          {onOffsetFigure && drawOffsetScope === "figure" && <OffsetFigurePanel onCreate={onOffsetFigure} />}
        </div>
      )}
      </React.Fragment>) },
    { id: "cut", name: tr("Обрезать"), on: true, el: (<React.Fragment key="cut">
      <ToolButton
        icon={Scissors}
        name={tr("Обрезать")}
        label={tr("Обрезать: клик по линии между пересечениями")}
        active={drawTool === "cut"}
        onClick={() => onToolChange?.("cut")}
      />
      </React.Fragment>) },
    { id: "paint", name: tr("Раскраска рёбер"), on: !!onPaintTool, el: (<React.Fragment key="paint">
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
      </React.Fragment>) },
    { id: "split", name: tr("Разделить"), on: true, el: (<React.Fragment key="split">
      <ToolButton
        icon={Divide}
        name={tr("Разделить")}
        label={tr("Разделить на части: линии деления и симметричное деление")}
        active={drawTool === "split" || figurePanel === "split"}
        onClick={() => onToolChange?.("split")}
      />
      </React.Fragment>) },
    { id: "joint", name: tr("Шип-паз"), on: !!onFigurePanel, el: (<React.Fragment key="joint">
          <ToolButton
            icon={Puzzle}
            name={tr("Шип-паз")}
            label={tr("Шип-паз (мама/папа) между разделёнными деталями")}
            active={figurePanel === "joint"}
            onClick={() => onFigurePanel("joint")}
          />
      </React.Fragment>) },
    { id: "holes", name: tr("Отверстия"), on: !!onFigurePanel, el: (<React.Fragment key="holes">
          <ToolButton
            icon={CircleDot}
            name={tr("Отверстия")}
            label={tr("Отверстия вдоль контура и у линий реза")}
            active={figurePanel === "holes"}
            onClick={() => onFigurePanel("holes")}
          />
      </React.Fragment>) },
    { id: "chamfer", name: tr("Фаска"), on: !!onFigurePanel, el: (
          <ToolButton
            key="chamfer"
            icon={Disc}
            name={tr("Фаска")}
            label={tr("Фаска (зенковка) отверстий: радиус и глубина по рядам")}
            active={figurePanel === "chamfer"}
            onClick={() => onFigurePanel("chamfer")}
          />) },
    { id: "cutTools", name: tr("Резка"), on: !!onFigurePanel, el: (<React.Fragment key="cutTools">
          <ToolButton
            icon={Flame}
            name={tr("Резка")}
            label={tr("Инструменты станка для контуров, перемычки и порядок резки")}
            active={figurePanel === "cut"}
            onClick={() => onFigurePanel("cut")}
          />
      </React.Fragment>) },
    { id: "color", name: tr("Раскраска"), on: !!onFigColor, el: (<React.Fragment key="color">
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
      </React.Fragment>) },
    { id: "reverse", name: tr("Реверс"), on: !!onReverse, el: (<React.Fragment key="reverse">
      {onReverse && (
        <ToolButton
          icon={FlipHorizontal2}
          name={tr("Реверс")}
          label={tr("Реверс (негатив): свободное место листа вокруг фигур становится фигурой")}
          onClick={onReverse}
        />
      )}
      </React.Fragment>) },
    { id: "mirror", name: tr("Зеркало"), on: !!onMirror, el: (<React.Fragment key="mirror">
      {onMirror && (
        <ToolButton
          icon={FlipHorizontal}
          name={tr("Зеркало")}
          label={tr("Зеркало: выделенные фигуры переворачиваются слева направо (контур зеркальных — красный)")}
          onClick={onMirror}
        />
      )}
      </React.Fragment>) },
    { id: "nest", name: tr("Заполнить"), on: !!onNest, el: (<React.Fragment key="nest">
      {onNest && (
        <ToolButton
          icon={LayoutGrid}
          name={tr("Заполнить")}
          label={tr("Заполнить: разложить детали в основу, область или на лист")}
          active={nestActive}
          onClick={onNest}
        />
      )}
      </React.Fragment>) },
    { id: "copy", name: tr("Копировать"), on: !!onCopyPanel, el: (<React.Fragment key="copy">
      {onCopyPanel && (
        <ToolButton
          icon={Copy}
          name={tr("Копировать")}
          label={tr("Перемещение и копии выделенного: сдвиг ΔX, ΔY и количество копий")}
          active={copyActive}
          onClick={onCopyPanel}
        />
      )}
      </React.Fragment>) },
    { id: "group", name: tr("Группировать"), on: !!onGroupToggle, el: (<React.Fragment key="group">
      {onGroupToggle && (
        <ToolButton
          icon={groupState === "ungroup" ? Ungroup : Group}
          name={groupState === "ungroup" ? tr("Разгруппировать") : tr("Группировать")}
          label={groupState === "ungroup"
            ? tr("Разгруппировать: каждая фигура снова свободна; объединённая фигура — снова отдельными фигурами (Ctrl+Shift+G)")
            : tr("Группировать: фигуры остаются отдельными, но выделяются, двигаются и копируются вместе (Ctrl+G)")}
          active={groupState === "ungroup"}
          disabled={!groupState}
          onClick={onGroupToggle}
        />
      )}
      </React.Fragment>) },
    { id: "measure", name: tr("Измерить"), on: true, el: (<React.Fragment key="measure">
      <ToolButton
        icon={MoveHorizontal}
        name={tr("Измерить")}
        label={tr("Измерить расстояние: первый клик — начало, второй — конец")}
        active={drawTool === "measure"}
        onClick={() => onToolChange?.("measure")}
      />
      </React.Fragment>) },
    { id: "text", name: tr("Текст"), on: !!onTextTool, el: (<React.Fragment key="text">
      {onTextTool && (
        <ToolButton
          icon={Type}
          name={tr("Текст")}
          label={tr("Текст: щёлкните на листе и введите надпись. Надпись перетаскивается; на фигуре её можно закрепить замком")}
          active={textActive}
          onClick={onTextTool}
        />
      )}
      </React.Fragment>) },
    { id: "pen", name: tr("Перо"), on: !!onPenTool, el: (<React.Fragment key="pen">
      {onPenTool && (
        <ToolButton
          icon={Highlighter}
          name={tr("Перо")}
          label={tr("Перо: обвести место на экране для скриншота. Работает в любом режиме, в чертёж не попадает; Esc — закрыть")}
          active={penActive}
          onClick={onPenTool}
        />
      )}
      </React.Fragment>) },
    { id: "dims", name: tr("Размеры"), on: true, el: (<React.Fragment key="dims">
      <ToolButton
        icon={Ruler}
        name={tr("Размеры")}
        label={tr("Размеры: длины рёбер, углы, радиусы, диаметр — у всех контуров или только у выделенного щелчком (выбор вверху). Надпись перетаскивается; щелчок — правка значения и «Убрать размер»; повторное нажатие — скрыть")}
        active={showDims}
        onClick={onToggleDims}
      />
      </React.Fragment>) },
    // «Фигуры» — каждая отдельным инструментом: их можно сложить в свою
    // группу (по умолчанию — группа «Фигуры»).
    { id: "addShape", name: tr("Фигура по размерам"), on: !!onAddShape, el: (<React.Fragment key="addShape">
      <div ref={shapesRef} className="relative w-full flex flex-col items-center">
        <ToolButton
          icon={Shapes}
          name={tr("Фигура по размерам")}
          label={tr("Фигура по размерам: те же, что в «+ Фигура»")}
          active={shapesOpen}
          noTip={shapesOpen}
          onClick={() => setShapesOpen((v) => !v)}
        />
        {shapesOpen && (
          <div ref={flyRef} style={{ top: flyShift }} className="absolute left-full ml-2 z-50 flex w-[360px] max-h-[calc(100vh-16px)] flex-col gap-1 overflow-y-auto rounded-lg border border-zinc-300 bg-white p-3 shadow-lg">
            <div className="text-sm font-semibold text-zinc-900">{tr("Добавить фигуру на лист")}</div>
            <StartShapes onCreate={(data, name) => { setShapesOpen(false); onAddShape(data, name); }} />
          </div>
        )}
      </div>
      </React.Fragment>) },
    ...[
      { id: "rect", icon: Square, name: tr("Прямоугольник"), label: tr("Прямоугольник: протяните мышью (Alt — от угла/от центра, Shift — квадрат)") },
      { id: "circle", icon: Circle, name: tr("Окружность"), label: tr("Окружность: протяните мышью (Alt — от угла/от центра)") },
      { id: "ellipse", icon: EllipseIcon, name: tr("Эллипс"), label: tr("Эллипс: протяните мышью (Alt — от угла/от центра, Shift — равные оси)") },
      { id: "polygon", icon: Hexagon, name: tr("Многоугольник"), label: tr("Многоугольник: протяните мышью; число сторон — справа (из центра — вершина смотрит на курсор)") },
      { id: "arc", icon: Spline, name: tr("Дуга"), label: tr("Дуга по трём точкам: начало, точка на дуге, конец (Esc — отмена)"), full: true },
      { id: "fillet", icon: FilletIcon, name: tr("Скругление"), label: tr("Скругление углов: щёлкните по углу контура"), full: true },
    ].map((t) => ({ id: t.id, name: t.name, on: !(t.full && shapesOnly), el: (<React.Fragment key={t.id}>
      <ToolButton icon={t.icon} name={t.name} label={t.label} active={drawTool === t.id} onClick={() => onToolChange?.(t.id)} />
      {t.id === drawTool && ["rect", "circle", "ellipse", "polygon"].includes(t.id) && (
        <ToolOptions>
          <SubToggle active={shapeFrom !== "center"} onClick={() => onShapeFromChange?.("corner")} title={tr("Протяжка от угла до угла")}>
            {tr("Из угла")}
          </SubToggle>
          <SubToggle active={shapeFrom === "center"} onClick={() => onShapeFromChange?.("center")} title={tr("Протяжка от центра")}>
            {tr("Из центра")}
          </SubToggle>
          {t.id === "polygon" && (
            <NumberMini value={polygonSides} min={3} max={64} onChange={onPolygonSidesChange} title={tr("Число сторон")} prefix="n" />
          )}
        </ToolOptions>
      )}
      {t.id === drawTool && t.id === "fillet" && (
        <ToolOptions>
          <NumberMini value={filletRadius} min={0.5} max={10000} step={1} onChange={onFilletRadiusChange} title={tr("Радиус скругления, мм")} prefix="R" />
          <SubToggle active={false} onClick={onFilletAll} title={tr("Скруглить все углы выбранных объектов")}>
            {tr("Скруглить все")}
          </SubToggle>
        </ToolOptions>
      )}
      </React.Fragment>) })),
    { id: "align", name: tr("Выравнивание"), on: true, el: (<React.Fragment key="align">
      <ToolButton
        icon={LayoutGrid}
        name={tr("Выравнивание")}
        label={tr("Выравнивание: выровнять и распределить выделенные, выпрямить перекошенные")}
        active={alignOpen}
        onClick={() => { onPanel?.(); setAlignOpen((v) => !v); setScaleOpen(false); setCloseOpen(false); }}
      />
      {alignOpen && <AlignPanel onAlign={onAlign} onDistribute={onDistribute} onStraighten={onStraighten} onClose={() => setAlignOpen(false)} />}
      </React.Fragment>) },
    { id: "scale", name: tr("Масштаб"), on: true, el: (<React.Fragment key="scale">
      <ToolButton
        icon={Scaling}
        name={tr("Масштаб")}
        label={tr("Масштаб: увеличить или уменьшить выделенные объекты (без выделения — весь рисунок) в заданное число раз или до нужного размера")}
        active={scaleOpen}
        onClick={() => { onPanel?.(); setScaleOpen((v) => !v); setAlignOpen(false); setCloseOpen(false); }}
      />
      {scaleOpen && <ScalePanel box={scaleBox} count={scaleCount} onScale={onScale} onClose={() => setScaleOpen(false)} />}
      </React.Fragment>) },
    { id: "union", name: tr("Объединить"), on: true, el: (<React.Fragment key="union">
      <ToolButton
        icon={Combine}
        name={tr("Объединить")}
        label={tr("Объединить: контуры в один или только убрать наложенные линии")}
        active={unionOpen}
        onClick={() => { onPanel?.(); setUnionOpen((v) => !v); setAlignOpen(false); setScaleOpen(false); setCloseOpen(false); }}
      />
      {unionOpen && <UnionPanel count={closeCount} onUnion={onUnion} onRemoveOverlaps={onRemoveOverlaps} onClose={() => setUnionOpen(false)} />}
      </React.Fragment>) },
    { id: "close", name: tr("Замкнуть"), on: !!onCloseSmooth, el: (<React.Fragment key="close">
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
      </React.Fragment>) },
    { id: "simplify", name: tr("Лишние узлы"), on: !!onSimplify, el: (
      <ToolButton
        key="simplify"
        icon={Waypoints}
        name={tr("Лишние узлы")}
        label={tr("Убрать лишние узлы: форма не меняется — точки посреди прямой и между дугами одной окружности удаляются, окружность становится цельной. Выберите объекты и нажмите Enter.")}
        active={simplifyActive}
        onClick={() => { onPanel?.(); onSimplify(); }}
      />) },
  ].filter((t) => t.on);

  const activeOf = {
    props: propsOpen, vertex: drawTool === "vertex", edge: drawTool === "edge", cut: drawTool === "cut", paint: drawTool === "paint",
    split: drawTool === "split" || figurePanel === "split", joint: figurePanel === "joint", holes: figurePanel === "holes", chamfer: figurePanel === "chamfer", cutTools: figurePanel === "cut",
    color: colorOpen, copy: copyActive, measure: drawTool === "measure", text: textActive, pen: penActive, dims: showDims, addShape: shapesOpen, rect: drawTool === "rect", circle: drawTool === "circle", ellipse: drawTool === "ellipse", polygon: drawTool === "polygon", arc: drawTool === "arc", fillet: drawTool === "fillet",
    align: alignOpen, scale: scaleOpen, union: unionOpen, close: closeOpen,
  };
  const renderTools = () => {
    const ids = new Set(toolItems.map((t) => t.id));
    const groupOf = {};
    for (const g of toolGroups || []) for (const t of g.tools || []) if (ids.has(t) && !groupOf[t]) groupOf[t] = g.id;
    // Порядок: сначала папки (группы), потом инструменты — по алфавиту.
    const byName = (x, y) => String(x).localeCompare(String(y), undefined, { sensitivity: "base" });
    const shown = toolItems.filter((t) => t.on !== false).sort((x, y) => byName(x.name, y.name));
    const folders = [];
    const singles = [];
    const done = new Set();
    const splitGroup = shown.some((t) => t.id === "split") ? groupOf.split : null;
    for (const t of shown) {
      const gid = groupOf[t.id];
      if (!gid) { singles.push(t.el); continue; }
      if (splitGroup === gid && !SPLIT_WINDOW_TOOLS.includes(t.id)) { singles.push(t.el); continue; }
      if (done.has(gid)) continue;
      done.add(gid);
      const g = toolGroups.find((x) => x.id === gid);
      const inFolder = shown.filter((x) => groupOf[x.id] === gid);
      // Папка с «Разделить» открывает сразу его окно: «Отверстия» и «Шип-паз» —
      // вкладки этого окна, промежуточное меню не нужно. Остальные инструменты
      // такой папки («Фаска», «Резка») — обычными кнопками на панели.
      const direct = inFolder.some((m) => m.id === "split");
      const members = direct ? inFolder.filter((m) => SPLIT_WINDOW_TOOLS.includes(m.id)) : inFolder;
      folders.push({ name: g.name || "", el: (
        <ToolGroupButton key={`g-${gid}`} group={{ ...g, titles: members.map((m) => m.name).join(", ") }} boundRef={boxRef}
          active={members.some((m) => activeOf[m.id])} open={!direct && openGroup === gid}
          onToggle={() => { if (direct) { setOpenGroup(null); onToolChange?.("split"); } else setOpenGroup((v) => (v === gid ? null : gid)); }} onClose={closeGroup}>
          {members.map((m) => m.el)}
        </ToolGroupButton>
      ) });
    }
    const list = [...folders.sort((x, y) => byName(x.name, y.name)).map((f) => f.el), ...singles];
    return <div className={cols === 2 ? "grid w-full grid-cols-2 gap-1.5" : "contents"}>{list}</div>;
  };

  return (
    <ToolNamesContext.Provider value={showNames}>
    <div
      ref={boxRef}
      data-draw-toolbar=""
      style={compact ? { left: position.x, top: position.y, maxHeight: `calc(100% - ${position.y + 8}px)` } : { left: fitX ?? position.x, top: fitY ?? position.y, ...(scrollBox ? { height: scrollBox.box } : {}) }}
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
          <div className="relative">
            <IconMini icon={FolderPlus} label={tr("Группы инструментов: создать группу и спрятать в неё инструменты")} onClick={() => setGroupsOpen((v) => !v)} />
            {groupsOpen && <GroupsPanel tools={toolItems.map(({ id, name }) => ({ id, name }))} groups={toolGroups} onChange={setToolGroups} onClose={() => setGroupsOpen(false)} boundRef={boxRef} />}
          </div>
        )}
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
      <div
        ref={viewRef}
        className={`relative w-full ${scrollBox ? "min-h-0 flex-1" : ""}`}
        style={scrollBox ? { clipPath: "inset(0 -2000px 0 -2000px)" } : undefined}
      >
      <div
        ref={innerRef}
        className="flex w-full flex-col items-center gap-1.5"
        style={scrollBox ? { transform: `translateY(${-scrollTop}px)` } : undefined}
      >
      <ToolButton
        icon={PenLine}
        name={tr("Выделить")}
        label={tr("Выделить: клик по объекту или рамка мышью (слева направо — целиком внутри, справа налево — всё задетое; Ctrl — добавить)")}
        active={drawTool === "select"}
        onClick={() => onToolChange?.("select")}
      />
      {renderTools()}
      <div className="w-6 h-px bg-zinc-200 my-0.5" />
      <ToolButton icon={Trash2} name={tr("Удалить")} label={shapesOnly ? tr("Удалить выделенные фигуры") : tr("Удалить выбранный объект")} onClick={onDeleteObject} disabled={!hasSelection} />
      {!shapesOnly && <ToolButton icon={Eraser} name={tr("Очистить всё")} label={tr("Очистить всё")} onClick={onClear} />}
      </div>
      {scrollBox && maxScroll > 0 && (() => {
        const thumbH = Math.max(24, scrollBox.view * scrollBox.view / scrollBox.total);
        const thumbY = (scrollTop / maxScroll) * (scrollBox.view - thumbH);
        return (
          <div className="absolute right-[-1px] top-0 z-10 w-1.5 rounded-full bg-zinc-100" style={{ height: scrollBox.view }}>
            <div
              onPointerDown={dragThumb}
              title={tr("Прокрутка панели")}
              className="absolute left-0 w-full cursor-pointer rounded-full bg-zinc-400 hover:bg-zinc-500"
              style={{ height: thumbH, top: thumbY }}
            />
          </div>
        );
      })()}
      </div>
    </div>
    </ToolNamesContext.Provider>
  );
}