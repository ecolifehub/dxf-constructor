import React, { useMemo } from "react";
import { Plus, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";
import { generateHoles, holeEditsKey, holeParams } from "@/lib/dxfHoles";
import { chamferIssues } from "@/lib/holeChamfer";
import { figureThickness } from "@/lib/thickness";

// Один блок «Отверстия»: вдоль контура и у линий реза (бывшая «оптимизация»).
// Диаметр общий для обоих видов.
function Field({ label, title, value, onChange, small, signed = false, extra = null }) {
  return (
    <div className="min-w-0 space-y-0.5" title={title}>
      <div className="flex items-center justify-between gap-1">
        <Label className="block truncate text-[11px] text-muted-foreground">{label}</Label>
        {extra}
      </div>
      <CalcInput min={signed ? undefined : 0} className={small ? "h-7 px-2 text-xs" : "h-8 px-2"} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

// Переключатель из нескольких кнопок.
function Seg({ value, options, onChange, small }) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-zinc-300">
      {options.map(([v, label]) => (
        <button
          key={v} type="button" onClick={() => onChange(v)}
          className={`${small ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-1 text-xs"} border-l border-zinc-300 first:border-l-0 ${value === v ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 hover:bg-zinc-50"}`}
        >{tr(label)}</button>
      ))}
    </div>
  );
}

// Компактный выпадающий список с подписью сверху (как у полей).
function Pick({ label, title, value, options, onChange, small }) {
  return (
    <div className="min-w-0 space-y-0.5" title={title}>
      <Label className="block truncate text-[11px] text-muted-foreground">{label}</Label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full min-w-0 rounded-md border border-zinc-300 bg-white ${small ? "h-7 px-1 text-xs" : "h-8 px-1.5 text-xs"}`}
      >
        {options.map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
      </select>
    </div>
  );
}

const MODES = [["step", "Шаг"], ["count", "Количество"]];
const SHAPE_PICK = [["circle", "Круг"], ["square", "Квадрат"], ["hex", "Шестигранник"]];
const SIDES = [["both", "Оба"], ["outer", "Внешний"], ["inner", "Внутренний"]];
// Тип отверстия: круг (по умолчанию), квадрат, шестигранник.
const SHAPES = [["circle", "○ Круг"], ["square", "□ Квадрат"], ["hex", "⬡ Шестигранник"]];
const sizeLabel = (shape) => (shape === "square" ? tr("Сторона, мм") : shape === "hex" ? tr("Под ключ, мм") : tr("Ø, мм"));
const sizeShort = (shape) => (shape === "square" ? tr("Сторона") : shape === "hex" ? tr("Под ключ") : "Ø");
// Мини-переключатель мм / ° в строке подписи поля «Сдвиг».
function UnitToggle({ value, onChange }) {
  return (
    <span className="inline-flex overflow-hidden rounded border border-zinc-300 text-[10px] leading-none">
      {SHIFT_UNITS.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} className={`px-1 py-0.5 ${value === v ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}>{tr(l)}</button>
      ))}
    </span>
  );
}
const sizeTitle = (shape) => (shape === "square" ? tr("Сторона квадратного отверстия") : shape === "hex" ? tr("Размер шестигранника между параллельными гранями (под ключ)") : tr("Диаметр отверстий"));

// Фаска ряда: радиус на поверхности листа и глубина; под полями — замечания.
function ChamferFields({ R, d, onChange, issues, small }) {
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-2 gap-2">
        <Field small={small} label={tr("Фаска R, мм")} title={tr("Радиус фаски (зенковки) на поверхности листа; 0 — без фаски")} value={R ?? 0} onChange={(v) => onChange({ R: v })} />
        <Field small={small} label={tr("Глубина фаски, мм")} title={tr("Глубина фаски от поверхности листа")} value={d ?? 0} onChange={(v) => onChange({ d: v })} />
      </div>
      {(issues || []).map((m, i) => (
        <p key={i} className={`text-[11px] leading-snug ${m.warn ? "text-amber-700" : "text-muted-foreground"}`}>{tr(m.text, ...m.args)}</p>
      ))}
    </div>
  );
}
const FROM = [["edge", "От края"], ["center", "От центра"]];
// Сдвиг по контуру: в мм или в градусах (360° — полный обход контура).
const SHIFT_UNITS = [["mm", "мм"], ["deg", "°"]];

// «Фаска» — отдельный инструмент: фаска (зенковка) круглых отверстий каждого ряда.
export function HoleChamfer({ es, set, data, small = false }) {
  const rows = Array.isArray(es.holeRows) ? es.holeRows : [];
  const chIssues = useMemo(() => {
    try { return chamferIssues(data, es, figureThickness(data)); } catch { return []; }
  }, [data, es]);
  if (!es.addHoles) return <p className="text-[11px] leading-snug text-muted-foreground">{tr("Фаска делается на отверстиях вдоль контура. Сначала включите их: «Отверстия» → «Вдоль контура».")}</p>;
  const setRow = (i, patch) => set({ holeRows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const list = [
    { title: tr("Основной ряд"), shape: es.holeShape || "circle", R: es.holeChamferR, d: es.holeChamferD, issues: chIssues[0], onChange: (c) => set("R" in c ? { holeChamferR: c.R } : { holeChamferD: c.d }) },
    ...rows.map((r, i) => ({ title: tr("Ряд {0}", i + 2), shape: r.shape || es.holeShape || "circle", R: r.chamferR, d: r.chamferD, issues: chIssues[i + 1], onChange: (c) => setRow(i, "R" in c ? { chamferR: c.R } : { chamferD: c.d }) })),
  ];
  return (
    <div className="space-y-2">
      <p className="text-[11px] leading-snug text-muted-foreground">{tr("Фаска (зенковка) круглых отверстий: радиус на поверхности листа и глубина; 0 — без фаски.")}</p>
      {list.map((x, i) => (
        <div key={i} className="space-y-1">
          {list.length > 1 && <div className="text-[11px] font-medium">{x.title}</div>}
          {x.shape === "circle"
            ? <ChamferFields small={small} R={x.R} d={x.d} issues={x.issues} onChange={x.onChange} />
            : <p className="text-[11px] text-muted-foreground">{tr("Фаска — только у круглых отверстий.")}</p>}
        </div>
      ))}
    </div>
  );
}

export default function HoleSettings({ es, set, data, split, idPrefix = "holes", small = false }) {
  const contour = !!es.addHoles;
  const atCuts = !!es.optimizeHoles;
  const text = small ? "text-xs" : "text-sm";
  // Сдвинутые мышью отверстия (действуют, пока параметры те же).
  // Сдвинутые и повёрнутые мышью отверстия (действуют, пока параметры те же).
  const movedCount = es.holeEdits && es.holeEdits.key === holeEditsKey(holeParams(es))
    ? new Set([...Object.keys(es.holeEdits.moves || {}), ...Object.keys(es.holeEdits.rots || {})]).size : 0;
  // Дополнительные ряды отверстий: отступ от внешнего края.
  const rows = Array.isArray(es.holeRows) ? es.holeRows : [];
  // Сколько отверстий реально встало в каждом ряду (0 — ряд не помещается).
  const rowCounts = useMemo(() => {
    if (!data || !es.addHoles) return null;
    try {
      const p = holeParams(es);
      if (!p) return null;
      const counts = [];
      let prev = generateHoles(data, { ...p, rows: [], edits: null }).length;
      for (let i = 0; i < p.rows.length; i++) {
        const n = generateHoles(data, { ...p, rows: p.rows.slice(0, i + 1), edits: null }).length;
        counts.push(n - prev);
        prev = n;
      }
      return counts;
    } catch { return null; }
  }, [data, es]);
  const setRows = (next) => set({ holeRows: next });
  const setRow = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => {
    const prev = rows.length ? rows[rows.length - 1] : { edgeOffset: Number(es.edgeOffset) || 4, step: es.step, diameter: es.diameter, mode: es.holeMode, count: es.holeCount, from: es.holeFrom };
    const from = prev.from === "center" ? "center" : "edge";
    const gap = Math.max(10, (Number(prev.diameter || es.diameter) || 2) * 3);
    // От центра следующий ряд ближе к центру, от края — дальше от края.
    const off = from === "center" ? Math.max(0, (Number(prev.edgeOffset) || 0) - gap) : (Number(prev.edgeOffset) || 0) + gap;
    setRows([...rows, { edgeOffset: Math.round(off * 100) / 100, step: prev.step ?? 50, diameter: prev.diameter ?? es.diameter, mode: prev.mode || "step", count: prev.count ?? 8, from }]);
  };
  return (
    <div className="space-y-2">
      <div className={`${text} font-medium`}>{tr("Отверстия")}</div>

      <div className="flex items-center gap-2">
        <Checkbox id={`${idPrefix}-contour`} checked={contour} onCheckedChange={(v) => set({ addHoles: v === true })} />
        <Label htmlFor={`${idPrefix}-contour`} className={`${text} cursor-pointer`}>{tr("Вдоль контура")}</Label>
      </div>
      {contour && (
        <div className="space-y-2 pl-6">
          <div className="grid grid-cols-4 gap-1.5">
            <Pick small={small} label={tr("Тип")} title={tr("Форма отверстия")} value={es.holeShape || "circle"} onChange={(v) => set({ holeShape: v })} options={SHAPE_PICK} />
            <Pick small={small} label={tr("Контур")} title={tr("Вдоль какого контура: внешнего, внутренних (вырезов) или обоих")} value={es.holeSide || "both"} onChange={(v) => set({ holeSide: v })} options={SIDES} />
            <Pick small={small} label={tr("Расстановка")} title={tr("По шагу между центрами или заданным количеством")} value={es.holeMode || "step"} onChange={(v) => set({ holeMode: v })} options={MODES} />
            <Pick small={small} label={tr("Отсчёт")} title={tr("Ряд отсчитывается от края контура или от центра фигуры")} value={es.holeFrom === "center" ? "center" : "edge"} onChange={(v) => set({ holeFrom: v })} options={FROM} />
          </div>
          <div className="flex items-center gap-2" title={tr("Отверстие в каждом углу, между углами — поровну на каждой стороне")}>
            <Checkbox id={`${idPrefix}-corners`} checked={!!es.holeCorners} onCheckedChange={(v) => set({ holeCorners: v === true })} />
            <Label htmlFor={`${idPrefix}-corners`} className="cursor-pointer text-xs">{tr("В углах (симметрично)")}</Label>
          </div>
          <div className="flex items-center gap-2" title={tr("Пунктиром показать линию, на которой сидят отверстия (у каждого ряда)")}>
            <Checkbox id={`${idPrefix}-guide`} checked={es.holeGuide !== false} onCheckedChange={(v) => set({ holeGuide: v === true })} />
            <Label htmlFor={`${idPrefix}-guide`} className="cursor-pointer text-xs">{tr("Показывать линию ряда (пунктир)")}</Label>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {es.holeFrom === "center"
              ? <Field small={small} label={tr("От центра")} title={tr("От центра фигуры до ближайшего ряда отверстий, мм (только внешний контур)")} value={es.edgeOffset} onChange={(v) => set({ edgeOffset: v })} />
              : <Field small={small} label={tr("От края")} title={tr("От края контура до центра отверстия, мм")} value={es.edgeOffset} onChange={(v) => set({ edgeOffset: v })} />}
            {es.holeMode === "count"
              ? <Field small={small} label={tr("Кол-во")} title={tr("Отверстий на каждый контур, поровну, шт")} value={es.holeCount ?? 8} onChange={(v) => set({ holeCount: v })} />
              : <Field small={small} label={tr("Шаг")} title={tr("Расстояние между центрами отверстий, мм")} value={es.step} onChange={(v) => set({ step: v })} />}
            <Field small={small} label={sizeShort(es.holeShape)} title={sizeTitle(es.holeShape) + ", " + tr("мм")} value={es.diameter} onChange={(v) => set({ diameter: v })} />
            <Field small={small} signed label={tr("Сдвиг")} extra={<UnitToggle value={es.holeShiftUnit === "deg" ? "deg" : "mm"} onChange={(v) => set({ holeShiftUnit: v })} />} title={es.holeShiftUnit === "deg" ? tr("Поворот ряда вдоль контура в градусах: 360° — полный обход; у круга — точный угол (можно с минусом)") : tr("Все отверстия ряда сдвигаются вдоль контура, мм (можно с минусом)")} value={es.holeShift ?? 0} onChange={(v) => set({ holeShift: v })} />
          </div>
          {movedCount > 0 && (
            <button type="button" onClick={() => set({ holeEdits: null })} className="text-left text-[11px] text-blue-700 hover:underline">
              {tr("Вернуть на места ({0})", movedCount)}
            </button>
          )}
          {/* Отверстия сгруппированы с фигурой (по умолчанию): двигаются только вместе с ней. */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium">{es.holesFree ? tr("Отверстия разгруппированы") : tr("Отверстия сгруппированы с фигурой")}</span>
            <button type="button" onClick={() => set({ holesFree: !es.holesFree })} className="rounded border border-zinc-300 px-1.5 py-0.5 text-[11px] hover:bg-zinc-100">
              {es.holesFree ? tr("Группировать") : tr("Разгруппировать")}
            </button>
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">{es.holesFree
            ? tr("Отверстие выделяется щелчком на чертеже (вид сверху, «2D модель») и перетаскивается мышью; квадрат и шестигранник поворачиваются за синюю точку (Shift — шаг 15°). При смене параметров отверстия встают на места заново.")
            : tr("Отверстия двигаются только вместе с фигурой. Чтобы сдвинуть или повернуть отдельное отверстие — «Разгруппировать» (Ctrl+Shift+G) или правьте в «Рисование».")}</p>
          {rows.map((r, i) => (
            <div key={i} className="space-y-1.5 rounded-md border border-zinc-200 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium">{r.from === "center" ? tr("Ряд {0} — от центра", i + 2) : tr("Ряд {0} — от внешнего края", i + 2)}</span>
                <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Удалить ряд")} title={tr("Удалить ряд")}><X className="h-3.5 w-3.5" /></button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <Pick small label={tr("Тип")} title={tr("Форма отверстия")} value={r.shape || es.holeShape || "circle"} onChange={(v) => setRow(i, { shape: v })} options={SHAPE_PICK} />
                <Pick small label={tr("Расстановка")} title={tr("По шагу между центрами или заданным количеством")} value={r.mode || "step"} onChange={(v) => setRow(i, { mode: v })} options={MODES} />
                <Pick small label={tr("Отсчёт")} title={tr("Ряд отсчитывается от внешнего края или от центра фигуры")} value={r.from === "center" ? "center" : "edge"} onChange={(v) => setRow(i, { from: v })} options={FROM} />
              </div>
              {rowCounts && rowCounts[i] === 0 && (
                <p className="text-[11px] leading-snug text-amber-700">{tr("Ряд не помещается: отверстия выходят за край, попадают в вырез или задевают другие отверстия")}</p>
              )}
              <div className="grid grid-cols-4 gap-1.5">
                {r.from === "center"
                  ? <Field small label={tr("От центра")} title={tr("От центра фигуры до ряда отверстий, мм")} value={r.edgeOffset} onChange={(v) => setRow(i, { edgeOffset: v })} />
                  : <Field small label={tr("От края")} title={tr("От внешнего края до центра отверстия, мм")} value={r.edgeOffset} onChange={(v) => setRow(i, { edgeOffset: v })} />}
                {r.mode === "count"
                  ? <Field small label={tr("Кол-во")} title={tr("Отверстий в ряду, поровну, шт")} value={r.count ?? 8} onChange={(v) => setRow(i, { count: v })} />
                  : <Field small label={tr("Шаг")} title={tr("Расстояние между центрами отверстий, мм")} value={r.step} onChange={(v) => setRow(i, { step: v })} />}
                <Field small label={sizeShort(r.shape || es.holeShape)} title={sizeTitle(r.shape || es.holeShape) + ", " + tr("мм")} value={r.diameter} onChange={(v) => setRow(i, { diameter: v })} />
                <Field small signed label={tr("Сдвиг")} extra={<UnitToggle value={r.shiftUnit === "deg" ? "deg" : "mm"} onChange={(v) => setRow(i, { shiftUnit: v })} />} title={r.shiftUnit === "deg" ? tr("Поворот ряда вдоль контура в градусах: 360° — полный обход") : tr("Сдвиг ряда вдоль контура, мм")} value={r.shift ?? 0} onChange={(v) => setRow(i, { shift: v })} />
              </div>
            </div>
          ))}
          <button type="button" onClick={addRow} className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
            <Plus className="h-3.5 w-3.5" /> {tr("Добавить ряд")}
          </button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Checkbox id={`${idPrefix}-cuts`} checked={atCuts} onCheckedChange={(v) => set({ optimizeHoles: v === true })} />
        <Label htmlFor={`${idPrefix}-cuts`} className={`${text} cursor-pointer`}>{tr("У линий реза")}</Label>
      </div>
      {atCuts && (
        <div className="space-y-1.5 pl-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-muted-foreground">{tr("Тип")}</span>
            <Seg small={small} value={es.optHoleShape || es.holeShape || "circle"} onChange={(v) => set({ optHoleShape: v })} options={SHAPES} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field
              small={small} label={tr("Отступ, мм")}
              title={tr("Новые отверстия: от линии реза и от конца реза до центра отверстия")}
              value={es.optAddInset} onChange={(v) => set({ optAddInset: v })}
            />
            <Field
              small={small} label={tr("Зазор, мм")}
              title={tr("Отверстия, край которых ближе этого к линии реза, убираются")}
              value={es.optEdgeMargin} onChange={(v) => set({ optEdgeMargin: v })}
            />
            <Field
              small={small} label={sizeLabel(es.optHoleShape || es.holeShape)}
              title={tr("{0}. Пусто — как у отверстий вдоль контура.", sizeTitle(es.optHoleShape || es.holeShape))}
              value={es.optDiameter ?? es.diameter} onChange={(v) => set({ optDiameter: v })}
            />
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {split
              ? tr("По 2 отверстия у концов каждого реза (квадрат и шестигранник — стороной вдоль реза); отверстия ближе зазора к резу убираются.")
              : tr("Работает при «Разделить на части».")}
          </p>
        </div>
      )}
    </div>
  );
}
