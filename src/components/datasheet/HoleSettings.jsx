import React, { useMemo } from "react";
import { Plus, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";
import { bandHalfWidth, isRoundFigure, overlappingHoles, generateHoles, holeEditsKey, holeParams, truncCutSegments } from "@/lib/dxfHoles";
import { cutRowAdvice, cutRowGeom } from "@/lib/dxfSplit";
import { computeFigurePieces, cutLengths } from "@/lib/figurePieces";
import { chamferIssues } from "@/lib/holeChamfer";
import { figureThickness } from "@/lib/thickness";

// Один блок «Отверстия»: вдоль контура и у линий реза (бывшая «оптимизация»).
// Это две независимые функции: у каждой свои ряды и размеры.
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
const SHAPE_PICK = [["circle", "Круг"], ["square", "Квадрат"], ["hex", "Шестигранник"], ["rect", "Прямоугольник"], ["keyhole", "Подвес"]];
const SIDES = [["both", "Оба"], ["outer", "Внешний"], ["inner", "Внутренний"]];
const sizeShort = (shape) => (shape === "square" ? tr("Сторона") : shape === "hex" ? tr("Под ключ") : shape === "rect" ? tr("Длина") : shape === "keyhole" ? tr("Ø головки") : "Ø");
// Второй размер: ширина прямоугольника, длина паза подвеса.
const hasSecond = (shape) => shape === "rect" || shape === "keyhole";
const secondShort = (shape) => (shape === "rect" ? tr("Ширина") : tr("Паз"));
const secondTitle = (shape) => (shape === "rect"
  ? tr("Ширина прямоугольного отверстия (поперёк контура), мм. Пусто — половина длины")
  : tr("Длина паза подвеса: от центра головки до центра конца паза, мм; ширина паза — половина Ø головки. Пусто — равна Ø"));
// Мини-переключатель мм / ° в строке подписи поля «Сдвиг».
function UnitToggle({ value, onChange }) {
  return (
    <button
      type="button"
      onClick={() => onChange(value === "deg" ? "mm" : "deg")}
      title={tr("Единицы сдвига: мм или градусы (щёлкните, чтобы переключить)")}
      className="shrink-0 rounded border border-zinc-300 bg-white px-1 text-[10px] leading-4 text-zinc-700 hover:bg-zinc-100"
    >{value === "deg" ? "°" : tr("мм")}</button>
  );
}
const sizeTitle = (shape) => (shape === "square" ? tr("Сторона квадратного отверстия") : shape === "hex" ? tr("Размер шестигранника между параллельными гранями (под ключ)") : shape === "rect" ? tr("Длина прямоугольного отверстия (вдоль контура)") : shape === "keyhole" ? tr("Подвес (замочная скважина для вешания): диаметр круглой головки; паз идёт вверх, повернуть — за синюю точку после «Разгруппировать»") : tr("Диаметр отверстий"));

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
const FROM = [["edge", "От края"], ["center", "От центра"], ["mid", "Равноудалённо"]];
const fromOf = (v) => (v === "center" || v === "mid" ? v : "edge");
const FROM_TITLE = "От края контура, от центра фигуры или равноудалённо — посередине материала между внешним и внутренним краем";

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

export default function HoleSettings({ es, set, data, split, idPrefix = "holes", small = false, noTitle = false, contourOnly = false }) {
  const contour = !!es.addHoles;
  const atCuts = !!es.optimizeHoles;
  // Настройки «Вдоль контура» видны сразу (без лишнего шага с галочкой), пока
  // пользователь сам не снял галочку (holesOff). Любая правка включает отверстия.
  const showContour = contour || (!atCuts && !es.holesOff);
  const setC = (p) => set(contour ? p : { addHoles: true, holesOff: false, ...p });
  const text = small ? "text-xs" : "text-sm";
  // Сдвинутые мышью отверстия (действуют, пока параметры те же).
  // Сдвинутые и повёрнутые мышью отверстия (действуют, пока параметры те же).
  const movedCount = es.holeEdits && es.holeEdits.key === holeEditsKey(holeParams(es))
    ? new Set([...Object.keys(es.holeEdits.moves || {}), ...Object.keys(es.holeEdits.rots || {}), ...Object.keys(es.holeEdits.dels || {}), ...Object.keys(es.holeEdits.shapes || {})]).size : 0;
  // Дополнительные ряды отверстий: отступ от внешнего края.
  const rows = Array.isArray(es.holeRows) ? es.holeRows : [];
  // Сколько отверстий реально встало в каждом ряду (0 — ряд не помещается).
  const rowCounts = useMemo(() => {
    if (!data || !es.addHoles) return null;
    try {
      const p = holeParams(es);
      if (!p) return null;
      const counts = [];
      let prev = generateHoles(data, { ...p, rows: [], edits: null, keepEdge: true }).length;
      for (let i = 0; i < p.rows.length; i++) {
        const n = generateHoles(data, { ...p, rows: p.rows.slice(0, i + 1), edits: null, keepEdge: true }).length;
        counts.push(n - prev);
        prev = n;
      }
      return counts;
    } catch { return null; }
  }, [data, es]);
  // Сколько встало в основном ряду (0 при заданном ряде — объяснить почему).
  const mainCount = useMemo(() => {
    if (!data || !es.addHoles) return null;
    try {
      const p = holeParams(es);
      return p ? generateHoles(data, { ...p, rows: [], edits: null, fixed: undefined, keepEdge: true }).length : null;
    } catch { return null; }
  }, [data, es]);
  const setRows = (next) => setC({ holeRows: next });
  const setRow = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  // Новый ряд открывается пустым: все значения 0, отсчёт от края.
  const addRow = () => {
    setC({ holeTab: rows.length + 1, holeRows: [...rows, { edgeOffset: 0, step: 0, diameter: 0, mode: "step", count: 0, shift: 0, from: "edge" }] });
  };
  // Ряд задан: есть размер и шаг/количество (пустой новый ряд — без предупреждений).
  const filled = (r) => Number(r?.diameter) > 0 && (r?.mode === "count" ? Number(r?.count) > 0 : Number(r?.step) > 0);
  // Наложения: сколько отверстий не поставлено (задевали соседние) и сколько
  // накладываются после ручного сдвига.
  const overlap = useMemo(() => {
    if (!data || !es.addHoles) return null;
    try {
      const p = holeParams(es);
      if (!p) return null;
      const clean = generateHoles(data, p);
      const raw = generateHoles(data, { ...p, keepOverlaps: true, edits: null, keepEdge: true });
      return { skipped: Math.max(0, raw.length - generateHoles(data, { ...p, edits: null, keepEdge: true }).length), clash: overlappingHoles(clean).length };
    } catch { return null; }
  }, [data, es]);
  // Активная вкладка ряда: 0 — основной ряд, i — дополнительный ряд i-1.
  const tab = Math.max(0, Math.min(rows.length, Number(es.holeTab) || 0));
  const setTab = (i) => { if (i !== (Number(es.holeTab) || 0)) set({ holeTab: i }); };
  const removeRow = (i) => {
    const next = rows.filter((_, j) => j !== i);
    setC({ holeRows: next, holeTab: Math.max(0, Math.min(next.length, tab > i + 1 ? tab - 1 : tab === i + 1 ? i : tab)) });
  };
  // «Равноудалённо» — ряд посередине материала (рамка, кольцо): половина ширины полосы.
  const midHalf = useMemo(() => {
    if (!data) return null;
    try { return bandHalfWidth(data); } catch { return null; }
  }, [data]);
  const round = useMemo(() => !!data && isRoundFigure(data), [data]);
  // У круга «От центра» — радиус ряда.
  const fromOpts = round ? FROM.map(([v, l]) => [v, v === "center" ? "Радиус от центра" : l]) : FROM;
  const offsetField = (from, value, onChange) => {
    if (from === "mid") {
      return (
        <div className="min-w-0 space-y-0.5" title={tr("Ряд посередине материала: на равном расстоянии от внешнего и внутреннего края (рамка, кольцо)")}>
          <Label className="block truncate text-[11px] text-muted-foreground">{tr("От края")}</Label>
          <div className={`flex items-center rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-2 text-xs text-zinc-600 ${small ? "h-7" : "h-8"}`}>
            {midHalf ? `${Math.round(midHalf * 100) / 100}` : tr("нет")}
          </div>
        </div>
      );
    }
    return from === "center"
      ? (round
        ? <Field small={small} label={tr("R от центра")} title={tr("Радиус ряда: от центра круга до центров отверстий, мм")} value={value} onChange={onChange} />
        : <Field small={small} label={tr("От центра")} title={tr("От центра фигуры до ряда отверстий, мм (только внешний контур)")} value={value} onChange={onChange} />)
      : <Field small={small} label={tr("От края")} title={tr("От края контура до центра отверстия, мм")} value={value} onChange={onChange} />;
  };
  const setG = (p) => (showContour ? setC(p) : set(p));
  const groupBlock = (
    <>
      {movedCount > 0 && (
        <button type="button" onClick={() => setG({ holeEdits: null })} className="text-left text-[11px] text-blue-700 hover:underline">
          {tr("Вернуть на места ({0})", movedCount)}
        </button>
      )}
      {/* Отверстия сгруппированы с фигурой (по умолчанию): двигаются только вместе с ней. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium">{es.holesFree ? tr("Отверстия разгруппированы") : tr("Отверстия сгруппированы с фигурой")}</span>
        <button
          type="button"
          onClick={() => setG({ holesFree: !es.holesFree })}
          className="rounded border border-zinc-300 px-1.5 py-0.5 text-[11px] hover:bg-zinc-100"
          title={es.holesFree
            ? tr("Отверстие выделяется щелчком на чертеже (вид сверху, «2D модель») и перетаскивается мышью; квадрат и шестигранник поворачиваются за синюю точку (Shift — шаг 15°). При смене параметров отверстия встают на места заново.")
            : tr("Отверстия двигаются только вместе с фигурой. Чтобы сдвинуть или повернуть отдельное отверстие — «Разгруппировать» (Ctrl+Shift+G) или правьте в «Рисование».")}
        >
          {es.holesFree ? tr("Группировать") : tr("Разгруппировать")}
        </button>
        {es.holesFree && (
          <label className="flex items-center gap-1.5 text-[11px]" htmlFor={`${idPrefix}-along`}
            title={tr("Отверстие при перетаскивании скользит только по линии своего ряда; квадрат и шестигранник поворачиваются вдоль контура. Повернуть вручную — за синюю точку (Shift — шаг 15°)")}>
            <Checkbox id={`${idPrefix}-along`} checked={es.holeAlong !== false} onCheckedChange={(v) => set({ holeAlong: v === true })} />
            {tr("Двигать по контуру")}
          </label>
        )}
      </div>
    </>
  );
  return (
    <div className="space-y-2">
      {!noTitle && <div className={`${text} font-medium`}>{tr("Отверстия")}</div>}
      {Array.isArray(es.fixedHoles) && es.fixedHoles.length > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] text-zinc-700" title={tr("Отверстия, которые деталь получила от целой фигуры при делении: стоят на своих местах, новые добавляются к ним")}>
          <span>{tr("От целой фигуры: {0} отв.", es.fixedHoles.length)}</span>
          <button type="button" className="ml-auto text-red-600 hover:underline" onClick={() => set({ fixedHoles: [], holeEdits: null })}>{tr("Убрать")}</button>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Checkbox id={`${idPrefix}-contour`} checked={contour} onCheckedChange={(v) => set({ addHoles: v === true, holesOff: v !== true })} />
        <Label htmlFor={`${idPrefix}-contour`} className={`${text} cursor-pointer`}>{tr("Вдоль контура")}</Label>
      </div>
      {showContour && (
        <div className={`space-y-2 ${contourOnly ? "" : "pl-6"}`}>
          {/* Вкладки рядов (как листы книги): «Ряд 1» — основной, «+» — новый ряд.
              Выбранная вкладка подсвечивает свои отверстия на макете. */}
          <div className="flex flex-wrap items-end gap-0.5 border-b border-zinc-200">
            {[null, ...rows].map((r, i) => (
              <div
                key={i}
                className={`group flex items-center gap-0.5 rounded-t-md border border-b-0 px-2 py-0.5 text-[11px] ${tab === i ? "-mb-px border-zinc-300 bg-white font-medium text-blue-700" : "cursor-pointer border-transparent bg-zinc-100 text-zinc-600 hover:bg-zinc-200"}`}
                onClick={() => setTab(i)}
                title={tr("Показать отверстия этого ряда на макете")}
              >
                <span>{tr("Ряд {0}", i + 1)}</span>
                {rowCounts && i > 0 && rowCounts[i - 1] === 0 && filled(rows[i - 1]) && <span className="text-amber-600" title={tr("Ряд не помещается: отверстия выходят за край, попадают в вырез или задевают другие отверстия")}>!</span>}
                {i > 0 && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); removeRow(i - 1); }} className="rounded p-px text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700" aria-label={tr("Удалить ряд")} title={tr("Удалить ряд")}><X className="h-3 w-3" /></button>
                )}
              </div>
            ))}
            <button type="button" onClick={addRow} className="mb-px ml-0.5 rounded p-0.5 text-blue-700 hover:bg-blue-50" title={tr("Добавить ряд")} aria-label={tr("Добавить ряд")}><Plus className="h-3.5 w-3.5" /></button>
          </div>
          {tab === 0 ? (
            <>
              <div className={`grid ${contourOnly ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"} gap-1.5`}>
                <Pick small={small} label={tr("Тип")} title={tr("Форма отверстия")} value={es.holeShape || "circle"} onChange={(v) => setC({ holeShape: v })} options={SHAPE_PICK} />
                <Pick small={small} label={tr("Контур")} title={tr("Вдоль какого контура: внешнего, внутренних (вырезов) или обоих")} value={es.holeSide || "both"} onChange={(v) => setC({ holeSide: v })} options={SIDES} />
                <Pick small={small} label={tr("Расстановка")} title={tr("По шагу между центрами или заданным количеством")} value={es.holeMode || "step"} onChange={(v) => setC({ holeMode: v })} options={MODES} />
                <Pick small={small} label={tr("Отсчёт")} title={tr(FROM_TITLE)} value={fromOf(es.holeFrom)} onChange={(v) => setC({ holeFrom: v })} options={fromOpts} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <div className="flex items-center gap-1.5" title={tr("В углах (симметрично)") + ": " + tr("Отверстие в каждом углу, между углами — поровну на каждой стороне")}>
                  <Checkbox id={`${idPrefix}-corners`} checked={!!es.holeCorners} onCheckedChange={(v) => setC({ holeCorners: v === true })} />
                  <Label htmlFor={`${idPrefix}-corners`} className="cursor-pointer whitespace-nowrap text-xs">{tr("В углах")}</Label>
                </div>
                <div className="flex items-center gap-1.5" title={tr("Пунктиром показать линию, на которой сидят отверстия (у каждого ряда)")}>
                  <Checkbox id={`${idPrefix}-guide`} checked={es.holeGuide !== false} onCheckedChange={(v) => setC({ holeGuide: v === true })} />
                  <Label htmlFor={`${idPrefix}-guide`} className="cursor-pointer whitespace-nowrap text-xs">{tr("Линия ряда")}</Label>
                </div>
                <div className="flex items-center gap-1.5" title={tr("Показать центр изделия (центр габарита) — зелёный крестик")}>
                  <Checkbox id={`${idPrefix}-center`} checked={!!es.showCenter} onCheckedChange={(v) => set({ showCenter: v === true })} />
                  <Label htmlFor={`${idPrefix}-center`} className="cursor-pointer whitespace-nowrap text-xs">{tr("Центр")}</Label>
                </div>
              </div>
              <div className={`grid ${contourOnly ? "grid-cols-2" : hasSecond(es.holeShape) ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-4"} gap-1.5`}>
                {offsetField(es.holeFrom, es.edgeOffset, (v) => setC({ edgeOffset: v }))}
                {es.holeMode === "count"
                  ? <Field small={small} label={tr("Кол-во")} title={tr("Отверстий на каждый контур, поровну, шт")} value={es.holeCount ?? 0} onChange={(v) => setC({ holeCount: v })} />
                  : <Field small={small} label={tr("Шаг")} title={tr("Расстояние между центрами отверстий, мм")} value={es.step} onChange={(v) => setC({ step: v })} />}
                <Field small={small} label={sizeShort(es.holeShape)} title={sizeTitle(es.holeShape) + ", " + tr("мм")} value={es.diameter} onChange={(v) => setC({ diameter: v })} />
                {hasSecond(es.holeShape) && <Field small={small} label={secondShort(es.holeShape)} title={secondTitle(es.holeShape)} value={es.holeSize2 ?? ""} onChange={(v) => setC({ holeSize2: v })} />}
                <Field small={small} signed label={tr("Сдвиг")} extra={<UnitToggle value={es.holeShiftUnit === "deg" ? "deg" : "mm"} onChange={(v) => setC({ holeShiftUnit: v })} />} title={es.holeShiftUnit === "deg" ? tr("Поворот ряда вдоль контура в градусах: 360° — полный обход; у круга — точный угол (можно с минусом)") : tr("Все отверстия ряда сдвигаются вдоль контура, мм (можно с минусом)")} value={es.holeShift ?? 0} onChange={(v) => setC({ holeShift: v })} />
              </div>
              {mainCount === 0 && filled({ diameter: es.diameter, mode: es.holeMode, count: es.holeCount, step: es.step }) && (
                <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800">{tr("Ряд не помещается: отверстия выходят за край, попадают в вырез или задевают другие отверстия")}</p>
              )}
            </>
          ) : (() => {
            const i = tab - 1;
            const r = rows[i];
            return (
              <>
                <div className={`grid ${contourOnly ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"} gap-1.5`}>
                  <Pick small label={tr("Тип")} title={tr("Форма отверстия")} value={r.shape || es.holeShape || "circle"} onChange={(v) => setRow(i, { shape: v })} options={SHAPE_PICK} />
                  <Pick small label={tr("Расстановка")} title={tr("По шагу между центрами или заданным количеством")} value={r.mode || "step"} onChange={(v) => setRow(i, { mode: v })} options={MODES} />
                  <Pick small label={tr("Отсчёт")} title={tr(FROM_TITLE)} value={fromOf(r.from)} onChange={(v) => setRow(i, { from: v })} options={fromOpts} />
                </div>
                {rowCounts && rowCounts[i] === 0 && filled(r) && (
                  <p className="text-[11px] leading-snug text-amber-700">{tr("Ряд не помещается: отверстия выходят за край, попадают в вырез или задевают другие отверстия")}</p>
                )}
                <div className={`grid ${contourOnly ? "grid-cols-2" : hasSecond(r.shape || es.holeShape) ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-4"} gap-1.5`}>
                  {offsetField(r.from, r.edgeOffset, (v) => setRow(i, { edgeOffset: v }))}
                  {r.mode === "count"
                    ? <Field small label={tr("Кол-во")} title={tr("Отверстий в ряду, поровну, шт")} value={r.count ?? 0} onChange={(v) => setRow(i, { count: v })} />
                    : <Field small label={tr("Шаг")} title={tr("Расстояние между центрами отверстий, мм")} value={r.step} onChange={(v) => setRow(i, { step: v })} />}
                  <Field small label={sizeShort(r.shape || es.holeShape)} title={sizeTitle(r.shape || es.holeShape) + ", " + tr("мм")} value={r.diameter} onChange={(v) => setRow(i, { diameter: v })} />
                  {hasSecond(r.shape || es.holeShape) && <Field small label={secondShort(r.shape || es.holeShape)} title={secondTitle(r.shape || es.holeShape)} value={r.size2 ?? ""} onChange={(v) => setRow(i, { size2: v })} />}
                  <Field small signed label={tr("Сдвиг")} extra={<UnitToggle value={r.shiftUnit === "deg" ? "deg" : "mm"} onChange={(v) => setRow(i, { shiftUnit: v })} />} title={r.shiftUnit === "deg" ? tr("Поворот ряда вдоль контура в градусах: 360° — полный обход") : tr("Сдвиг ряда вдоль контура, мм")} value={r.shift ?? 0} onChange={(v) => setRow(i, { shift: v })} />
                </div>
              </>
            );
          })()}
          {overlap && overlap.skipped > 0 && (
            <p className="text-[11px] leading-snug text-amber-700">{tr("Накладывались {0} отв. — не поставлены. Увеличьте шаг или уменьшите размер.", overlap.skipped)}</p>
          )}
          {overlap && overlap.clash > 0 && (
            <p className="text-[11px] leading-snug text-amber-700">{tr("Отверстия накладываются друг на друга: {0} шт. (после ручного сдвига)", overlap.clash)}</p>
          )}
          {groupBlock}
        </div>
      )}

      {!contourOnly && (<>
      <div className="flex items-center gap-2">
        <Checkbox id={`${idPrefix}-cuts`} checked={atCuts} onCheckedChange={(v) => set({ optimizeHoles: v === true })} />
        <Label htmlFor={`${idPrefix}-cuts`} className={`${text} cursor-pointer`}>{tr("У линий реза")}</Label>
      </div>
      {atCuts && (
        <div className="space-y-2 pl-6">
          <CutRows es={es} set={set} data={data} split={split} idPrefix={idPrefix} small={small} />
          {/* Неразделённый усечённый круг без отверстий контура: их тоже можно
              разгруппировать и двигать. */}
          {!showContour && !(split && es.cutLines?.length) && truncCutSegments(data).length > 0 && groupBlock}
        </div>
      )}
      </>)}
    </div>
  );
}

// «У линий реза» — самостоятельная функция: ряды всегда идут вдоль линии реза
// (выбора контура нет), у каждого свой тип, размер, отступ, шаг или количество.
// Основной ряд хранится в полях opt…, дополнительные — в optRows.
const CUT_KEYS = { shape: "optHoleShape", size2: "optSize2", diameter: "optDiameter", inset: "optAddInset", end: "optEnd", mode: "optMode", step: "optStep", count: "optCount", start: "optStart", ends: "optEnds", shift: "optShift", across: "optAcross" };
const CUT_MODES = [["count", "Количество"], ["step", "Шаг"]];
const CUT_DIRS = [["along", "Вдоль"], ["across", "Поперёк"]];
const CUT_STARTS = [["edge", "От края"], ["center", "От середины"]];

function CutRows({ es, set, data, split, idPrefix, small }) {
  const extra = Array.isArray(es.optRows) ? es.optRows : [];
  const ownShape = es.optHoleShape || (["square", "hex"].includes(es.holeShape) ? es.holeShape : "circle");
  // Незаданное у основного ряда — как раньше: 2 отверстия у концов реза.
  const first = Object.fromEntries(Object.entries(CUT_KEYS).map(([k, key]) => [k, es[key]]));
  const rows = [{ ...first, shape: ownShape, diameter: es.optDiameter == null || String(es.optDiameter).trim() === "" ? es.diameter : es.optDiameter }, ...extra];
  const tab = Math.max(0, Math.min(extra.length, Number(es.optTab) || 0));
  const row = rows[tab];
  const mode = row.mode === "step" ? "step" : "count";
  const shape = row.shape || "circle";
  const setRow = (patch) => set(tab === 0
    ? Object.fromEntries(Object.entries(patch).map(([k, v]) => [CUT_KEYS[k], v]))
    : { optRows: extra.map((r, i) => (i === tab - 1 ? { ...r, ...patch } : r)) });
  // Новый ряд открывается пустым: все значения 0.
  const addRow = () => set({ optTab: extra.length + 1, optRows: [...extra, { shape: "circle", diameter: 0, inset: 0, end: 0, mode: "count", count: 0, step: 0, shift: 0 }] });
  const removeRow = (i) => {
    const next = extra.filter((_, j) => j !== i);
    set({ optRows: next, optTab: Math.max(0, Math.min(next.length, tab > i + 1 ? tab - 1 : tab === i + 1 ? i : tab)) });
  };
  const trunc = useMemo(() => { try { return truncCutSegments(data).length > 0; } catch { return false; } }, [data]);
  // Есть ли линии реза: применённые разделители или прямые края усечённого круга.
  const divided = split && es.cutLines?.length > 0;
  const works = divided || trunc;
  // Сколько отверстий реально встало у резов в каждом ряду.
  const counts = useMemo(() => {
    if (!data || !works) return null;
    try {
      const list = divided ? computeFigurePieces(data, es).flatMap((p) => p.holes || []) : generateHoles(data, holeParams(es));
      return rows.map((_, i) => list.filter((h) => h.cut === i && !h.fixed).length);
    } catch { return null; }
  }, [data, es, divided, works]); // eslint-disable-line react-hooks/exhaustive-deps
  const filled = (r) => Number(r.diameter) > 0 && (r.mode === "step" ? Number(r.step) > 0 : r.count == null || Number(r.count) > 0);
  const lost = (i) => !!counts && counts[i] === 0 && filled(rows[i]);
  const geom = cutRowGeom(row, 0);
  const spans = useMemo(() => { try { return data && works ? cutLengths(data, es) : []; } catch { return []; } }, [data, es, works]);
  const span = Math.max(0, ...spans);
  // Отверстия ряда налезают друг на друга — лишние не ставятся; сказать, что
  // поменять. Считаем по самому короткому резу, где ряд вообще помещается.
  const room = geom ? spans.filter((v) => v >= 2 * geom.half + 1) : [];
  const advice = filled(row) && !lost(tab) && room.length ? cutRowAdvice(Math.min(...room), row) : null;
  const adviceTips = advice ? [
    advice.mode === "count" ? tr("уменьшите количество до {0}", advice.fits) : tr("увеличьте шаг до {0} мм", advice.step),
    advice.size ? tr("уменьшите размер «{0}» до {1} мм", advice.sizeKey === "size2" ? secondShort(shape) : sizeShort(shape), advice.size) : null,
    advice.end ? tr("уменьшите «От края» до {0} мм", advice.end) : null,
  ].filter(Boolean) : [];
  // Почему ряд не встал: чаще всего отверстие длиннее самого реза (узкая полоса).
  const tight = useMemo(() => {
    if (!lost(tab) || !geom) return null;
    try {
      if (!(span > 0) || 2 * geom.half <= span - 1) return null;
      const r1 = (v) => Math.round(v * 10) / 10;
      return { span: r1(span), need: r1(2 * geom.half), turn: geom.shape === "rect" && 2 * (geom.across ? geom.r0 : geom.r2) <= span - 1 };
    } catch { return null; }
  }, [data, es, counts]); // eslint-disable-line react-hooks/exhaustive-deps
  const picks = 2 + (shape === "rect" ? 1 : 0) + (mode === "step" && !row.ends ? 1 : 0);
  const lostText = tr("Ряд не помещается: отверстия выходят за край, попадают в вырез или задевают другие отверстия");
  return (
    <>
      <div className="flex flex-wrap items-end gap-0.5 border-b border-zinc-200" data-cut-rows>
        {rows.map((_, i) => (
          <div
            key={i}
            className={`flex items-center gap-0.5 rounded-t-md border border-b-0 px-2 py-0.5 text-[11px] ${tab === i ? "-mb-px border-zinc-300 bg-white font-medium text-blue-700" : "cursor-pointer border-transparent bg-zinc-100 text-zinc-600 hover:bg-zinc-200"}`}
            onClick={() => { if (i !== tab) set({ optTab: i }); }}
            title={tr("Показать отверстия этого ряда на макете")}
          >
            <span>{tr("Ряд {0}", i + 1)}</span>
            {lost(i) && <span className="text-amber-600" title={lostText}>!</span>}
            {i > 0 && (
              <button type="button" onClick={(e) => { e.stopPropagation(); removeRow(i - 1); }} className="rounded p-px text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700" aria-label={tr("Удалить ряд")} title={tr("Удалить ряд")}><X className="h-3 w-3" /></button>
            )}
          </div>
        ))}
        <button type="button" onClick={addRow} className="mb-px ml-0.5 rounded p-0.5 text-blue-700 hover:bg-blue-50" title={tr("Добавить ряд")} aria-label={tr("Добавить ряд")}><Plus className="h-3.5 w-3.5" /></button>
      </div>
      <div className={`grid grid-cols-2 gap-1.5 ${picks === 4 ? "" : "sm:grid-cols-3"}`}>
        <Pick small={small} label={tr("Тип")} title={tr("Форма отверстия")} value={shape} onChange={(v) => setRow({ shape: v })} options={SHAPE_PICK} />
        {shape === "rect" && (
          <Pick small={small} label={tr("Положение")} title={tr("Длинная сторона прямоугольника: вдоль линии реза или поперёк неё")} value={row.across ? "across" : "along"} onChange={(v) => setRow({ across: v === "across" })} options={CUT_DIRS} />
        )}
        <Pick small={small} label={tr("Расстановка")} title={tr("Количество — поровну от конца до конца реза; шаг — через заданное расстояние")} value={mode} onChange={(v) => setRow({ mode: v })} options={CUT_MODES} />
        {mode === "step" && !row.ends && (
          <Pick small={small} label={tr("Отсчёт")} title={tr("Откуда идёт шаг: от края детали или от середины реза в обе стороны")} value={row.start === "center" ? "center" : "edge"} onChange={(v) => setRow({ start: v })} options={CUT_STARTS} />
        )}
      </div>
      {mode === "step" && (
        <div className="flex items-center gap-1.5" title={tr("Отверстия обязательно у обоих концов реза, шаг между ними немного подгоняется, чтобы было поровну")}>
          <Checkbox id={`${idPrefix}-cut-ends`} checked={!!row.ends} onCheckedChange={(v) => setRow({ ends: v === true })} />
          <Label htmlFor={`${idPrefix}-cut-ends`} className="cursor-pointer whitespace-nowrap text-xs">{tr("У концов")}</Label>
        </div>
      )}
      <div className={`grid items-end gap-1.5 ${hasSecond(shape) ? "grid-cols-3" : "grid-cols-3 sm:grid-cols-5"}`} data-cut-fields>
        <Field small={small} label={tr("От реза")} title={tr("От линии реза до центра отверстия, мм")} value={row.inset ?? 4} onChange={(v) => setRow({ inset: v })} />
        <Field small={small} label={tr("От края")} title={tr("От края детали вдоль реза до центра крайнего отверстия, мм. Пока не задано — как «От реза»")} value={row.end ?? row.inset ?? 4} onChange={(v) => setRow({ end: v })} />
        {mode === "count"
          ? <Field small={small} label={tr("Кол-во")} title={tr("Отверстий на каждый рез у каждой детали, поровну, шт. Не помещаются — ставится меньше")} value={row.count ?? 2} onChange={(v) => setRow({ count: v })} />
          : <Field small={small} label={tr("Шаг")} title={tr("Расстояние между центрами отверстий, мм")} value={row.step ?? 0} onChange={(v) => setRow({ step: v })} />}
        <Field small={small} label={sizeShort(shape)} title={sizeTitle(shape) + ", " + tr("мм")} value={row.diameter ?? 0} onChange={(v) => setRow({ diameter: v })} />
        {hasSecond(shape) && <Field small={small} label={secondShort(shape)} title={secondTitle(shape)} value={row.size2 ?? ""} onChange={(v) => setRow({ size2: v })} />}
        <Field small={small} signed label={tr("Сдвиг")} title={tr("Все отверстия ряда сдвигаются вдоль реза, мм: плюс — вправо (у вертикального реза вниз), минус — обратно")} value={row.shift ?? 0} onChange={(v) => setRow({ shift: v })} />
      </div>
      {counts && <p className="text-right text-[11px] text-muted-foreground">{tr("Отверстий у резов: {0}", counts.reduce((a, n) => a + n, 0))}</p>}
      {advice && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800" data-cut-advice>
          <p>{advice.mode === "count"
            ? tr("{0} отв. на резе накладываются друг на друга — поставлено {1}. Что можно сделать:", advice.want, advice.fits)
            : tr("При таком шаге отверстия накладываются друг на друга — лишние не поставлены. Что можно сделать:")}</p>
          <ul className="list-disc pl-4">{adviceTips.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      {geom?.tooClose && !lost(tab) && (
        <p className="text-[11px] leading-snug text-amber-700">{tr("«От реза» мало для такого размера — ряд стоит на {0} мм от реза.", geom.inset)}</p>
      )}
      {geom?.tooEnd && !lost(tab) && !(mode === "count" && Number(row.count ?? 2) === 1) && (
        <p className="text-[11px] leading-snug text-amber-700">{tr("«От края» мало для такого размера — крайние отверстия стоят на {0} мм от края.", geom.end)}</p>
      )}
      {lost(tab) && <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] leading-snug text-amber-800">
        {tight
          ? <>{tr("Не помещается: рез длиной {0} мм, а отверстие вдоль него занимает {1} мм.", tight.span, tight.need)}{" "}{tight.turn ? tr("Уменьшите размер или поверните отверстие в списке «Положение».") : tr("Уменьшите размер отверстия.")}</>
          : lostText}
      </p>}
      {!works && <p className="text-[11px] leading-snug text-muted-foreground">{tr("Отверстия появятся, когда есть линия реза: добавьте разделитель на вкладке «Разделить» кнопкой «+ Применить». У усечённого круга резы — его прямые края.")}</p>}
    </>
  );
}
