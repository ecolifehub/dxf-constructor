import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Crosshair, GripHorizontal, Info, Link2, Unlink2, X } from "lucide-react";
import { useStoredState } from "@/hooks/use-stored-state";
import { evalNumber } from "@/lib/calc";
import { summarizeAngles } from "@/lib/objectInfo";
import HoleSettings from "./HoleSettings";
import { lineMoveOf, lineLenOf, shiftForMove } from "./DxfExportPanel";
import { tr } from "@/lib/i18n";

const fmt = (v, d = 1) => (Number.isFinite(v) ? (Math.round(v * 10 ** d) / 10 ** d).toLocaleString("ru-RU") : "—");

// Поле числа: можно считать (2450+2450); применяется по Enter или при уходе.
// reset — после применения поле снова показывает value («Повернуть на»).
function NumField({ label, value, unit = "мм", onCommit, signed = false, disabled = false, reset = false, allowZero = false, stack = false }) {
  const [text, setText] = useState(String(value ?? ""));
  useEffect(() => { setText(String(value ?? "")); }, [value]);
  const commit = () => {
    const v = evalNumber(text);
    if (!Number.isFinite(v) || (!signed && !(v > 0) && !(allowZero && v === 0))) { setText(String(value ?? "")); return; }
    // onCommit вернул false — значение не принято: поле возвращается к прежнему.
    if (Math.abs(v - Number(value)) > 1e-9 && onCommit(v) === false) { setText(String(value ?? "")); return; }
    if (reset) setText(String(value ?? ""));
  };
  // stack — подпись над полем (две колонки в группе).
  return (
    <label className={stack ? "flex min-w-0 flex-col gap-0.5" : "flex items-center justify-between gap-2"}>
      <span className={stack ? "truncate text-[10px] text-zinc-500" : "text-zinc-500"} title={stack ? label : undefined}>{label}</span>
      <span className="flex items-center gap-1">
        <input
          value={text}
          disabled={disabled}
          inputMode="decimal"
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          // Enter только уводит фокус — применяется один раз, при уходе с поля.
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
          className={`${stack ? "w-full min-w-0" : "w-20"} rounded border border-zinc-300 px-1.5 py-0.5 text-right font-mono text-xs focus:border-blue-600 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-400`}
        />
        <span className={`${stack ? "w-4" : "w-6"} shrink-0 text-[10px] text-zinc-400`}>{tr(unit)}</span>
      </span>
    </label>
  );
}

// Сворачиваемая группа; свёрнутые запоминаются.
function Group({ id, title, open, onToggle, children, first = false }) {
  return (
    <div className={first ? "" : "border-t border-zinc-100 pt-2"}>
      <button type="button" onClick={() => onToggle(id)} className="flex w-full items-center gap-1 text-left text-[10px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-600">
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? "" : "-rotate-90"}`} />
        <span className="truncate">{title}</span>
      </button>
      {open && <div className="mt-1.5 space-y-1.5">{children}</div>}
    </div>
  );
}

const Grid = ({ children }) => <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">{children}</div>;

const Row = ({ label, children }) => (
  <div className="flex items-start justify-between gap-3">
    <span className="shrink-0 text-zinc-500">{label}</span>
    <span className="text-right font-medium text-zinc-800">{children}</span>
  </div>
);

// «Свойства»: всё о выделенном (фигура или объекты рисунка) и правка
// положения, размера, поворота; у фигуры — название и отверстия вдоль контура.
// rotation === null — у объектов рисунка нет своего угла: поле «Повернуть на».
export default function PropertiesPanel({ title, info, name, onName, rotation, onRotate, onMove, onScale, round = null, onRound, arc = null, onFillet, fill, onFill, shape, onShape, holes, onHoles, splits = null, onSplits, thickness, onThickness, group = null, onClose, compact = false, figNo = null, pieceLabel = "" }) {
  const [nameText, setNameText] = useState(name || "");
  useEffect(() => { setNameText(name || ""); }, [name]);
  // Панель перетаскивается за заголовок; место запоминается (null — справа сверху).
  const [pos, setPos] = useStoredState("dxf.propsPanelPos", null, (v) => v === null || (v && Number.isFinite(v.x) && Number.isFinite(v.y)));
  const boxRef = useRef(null);
  // Свёрнутые группы запоминаются (по умолчанию все открыты).
  const [closed, setClosed] = useStoredState("dxf.propsClosed", {}, (v) => v && typeof v === "object");
  const toggle = (id) => setClosed((c) => ({ ...c, [id]: !c[id] }));
  // Пропорции ширины и высоты (по умолчанию сохраняются); снят — каждая отдельно.
  const [keepRatio, setKeepRatio] = useStoredState("dxf.propsKeepRatio", true, (v) => typeof v === "boolean");
  const shapeR = !!(shape && onShape && shape.round != null);
  const signedR = shapeR && shape.roundMax == null; // усечённый круг: только наружу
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
  // Телефон: только размеры и радиусы — ширина, высота, R (круг / кольцо), радиус углов, поворот.
  if (compact) {
    const showFillet = !group && onFillet && info && (info.corners > 0 || shapeR);
    return (
      <div ref={boxRef} className="absolute inset-x-2 bottom-2 z-30 flex max-h-[70%] flex-col rounded-lg border border-zinc-200 bg-white text-sm shadow-xl [&_input]:py-1.5 [&_input]:text-base" onPointerDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2">
          <Info className="h-4 w-4" />
          <span className="min-w-0 flex-1 truncate font-semibold">{title || tr("Свойства")}</span>
          <button type="button" onClick={onClose} className="rounded p-1 text-zinc-400 active:bg-zinc-100" aria-label={tr("Закрыть")}><X className="h-5 w-5" /></button>
        </div>
        {!info ? (
          <p className="px-3 py-4 text-zinc-500">{tr("Выделите фигуру — здесь появятся её размеры и радиусы.")}</p>
        ) : (
          <div className="space-y-2 overflow-auto px-3 py-3">
            <Grid>
              {round && onRound ? (
                <>
                  <NumField stack label={tr("R внешний")} value={round.R} onCommit={(v) => onRound(v, round.r)} />
                  <NumField stack label={tr("R внутренний")} value={round.r} allowZero onCommit={(v) => onRound(round.R, v)} />
                </>
              ) : (
                <>
                  <NumField stack label={tr("Ширина")} value={info.width} disabled={!(info.width > 0)} onCommit={(v) => onScale(v / info.width)} />
                  <NumField stack label={tr("Высота")} value={info.height} disabled={!(info.height > 0)} onCommit={(v) => onScale(v / info.height)} />
                </>
              )}
              {showFillet && (
                <NumField stack label={signedR ? tr("Радиус углов (− внутрь)") : tr("Радиус углов")} value={shapeR ? shape.round : info.filletR || 0} allowZero signed={signedR} onCommit={(v) => onFillet(v)} />
              )}
              {onRotate && rotation != null && <NumField stack label={tr("Поворот")} value={Math.round(rotation * 100) / 100} unit="°" signed onCommit={(v) => onRotate(v)} />}
            </Grid>
            {!group && arc && <div className="text-[11px] text-zinc-500">{tr("Радиус дуги")}: R{fmt(arc.outer.r, 2)}{arc.inner ? ` / R${fmt(arc.inner.r, 2)}` : ""} {tr("мм")}</div>}
          </div>
        )}
      </div>
    );
  }
  return (
    <div
      ref={boxRef}
      style={!compact && pos ? { left: pos.x, top: pos.y, maxHeight: `calc(100% - ${pos.y + 12}px)` } : undefined}
      className={compact
        ? "absolute inset-x-2 bottom-2 z-30 flex max-h-[70%] flex-col rounded-lg border border-zinc-200 bg-white text-sm shadow-xl"
        : `absolute z-30 flex w-72 flex-col rounded-lg border border-zinc-200 bg-white text-xs shadow-xl ${pos ? "" : "right-3 top-3 max-h-[calc(100%-24px)]"}`}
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
          {figNo !== null && (
            // Постоянный номер фигуры — клеймо: переходит всем деталям при делении.
            <div className="flex items-center justify-between gap-2 rounded border border-zinc-200 bg-zinc-50 px-2 py-1" title={tr("Номер присваивается при создании фигуры, сквозной по книге, не меняется и наследуется деталями")}>
              <span className="text-zinc-500">{tr("Номер фигуры")}</span>
              <span className="font-semibold text-zinc-800">{figNo > 0 ? `№ ${figNo}` : tr("нет (создана раньше)")}</span>
            </div>
          )}
          {pieceLabel && (
            <div className="flex items-center justify-between gap-2 rounded border border-zinc-200 bg-zinc-50 px-2 py-1" title={tr("Фигура-порядковый-группа")}>
              <span className="text-zinc-500">{tr("Метка детали")}</span>
              <span className="font-semibold text-zinc-800">{pieceLabel}</span>
            </div>
          )}
          {group && (
            // Несколько фигур: сколько, каких и какую площадь занимают.
            <Group id="multi" title={tr("Выделено")} open={!closed.multi} onToggle={toggle} first>
              <div className="space-y-1">
                <Row label={tr("Количество")}>{group.count}</Row>
                <Row label={tr("Занимают")}>{fmt(info.width)} × {fmt(info.height)} {tr("мм")}</Row>
                <Row label={tr("Площадь габарита")}>{fmt((info.width * info.height) / 1e6, 4)} {tr("м²")}</Row>
                <div className="pt-1 text-zinc-500">{tr("Типы")} ({group.types.length})</div>
                <div className="max-h-40 space-y-0.5 overflow-auto rounded border border-zinc-100 px-2 py-1">
                  {group.types.map((t) => (
                    <div key={t.name} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate" title={t.name}>{t.name}</span>
                      <span className="shrink-0 font-mono text-zinc-700">×{t.n}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Group>
          )}
          <Group id="pos" title={tr("Положение и размер")} open={!closed.pos} onToggle={toggle} first={!group}>
            <Grid>
              <NumField stack label={tr("Центр X")} value={info.cx} signed onCommit={(v) => onMove(v - info.cx, 0)} />
              <NumField stack label={tr("Центр Y")} value={info.cy} signed onCommit={(v) => onMove(0, v - info.cy)} />
              <button
                type="button"
                onClick={() => onMove(-info.cx, -info.cy)}
                disabled={Math.abs(info.cx) < 1e-6 && Math.abs(info.cy) < 1e-6}
                title={tr("Поставить центр в начало координат листа: X = 0, Y = 0")}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
              >
                <Crosshair className="h-3.5 w-3.5" />{tr("Центрировать (X = 0, Y = 0)")}
              </button>
              {round && onRound ? (
                // Круг / кольцо: радиусы вместо ширины и высоты (внутренний 0 — сплошной круг).
                <>
                  <NumField stack label={tr("R внешний")} value={round.R} onCommit={(v) => onRound(v, round.r)} />
                  <NumField stack label={tr("R внутренний")} value={round.r} allowZero onCommit={(v) => onRound(round.R, v)} />
                </>
              ) : (
                <>
                  <NumField stack label={tr("Ширина")} value={info.width} disabled={!(info.width > 0)} onCommit={(v) => (keepRatio ? onScale(v / info.width) : onScale(v / info.width, 1))} />
                  <NumField stack label={tr("Высота")} value={info.height} disabled={!(info.height > 0)} onCommit={(v) => (keepRatio ? onScale(v / info.height) : onScale(1, v / info.height))} />
                  <button
                    type="button" onClick={() => setKeepRatio(!keepRatio)} aria-pressed={keepRatio}
                    title={keepRatio ? tr("Ширина и высота меняются вместе. Нажмите, чтобы менять отдельно") : tr("Ширина и высота меняются отдельно: прямые удлиняются, радиусы скруглений сохраняются")}
                    className={`col-span-2 flex items-center gap-1.5 rounded border px-2 py-1 text-left text-[11px] ${keepRatio ? "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50" : "border-amber-300 bg-amber-50 text-amber-800"}`}
                  >
                    {keepRatio ? <Link2 className="h-3.5 w-3.5" /> : <Unlink2 className="h-3.5 w-3.5" />}
                    {keepRatio ? tr("Пропорции сохраняются") : tr("Без пропорций: ширина и высота отдельно")}
                  </button>
                </>
              )}
              {onRotate && (rotation == null
                ? <NumField stack label={tr("Повернуть на")} value={0} unit="°" signed reset onCommit={(v) => onRotate(v)} />
                : <NumField stack label={tr("Поворот")} value={Math.round(rotation * 100) / 100} unit="°" signed onCommit={(v) => onRotate(v)} />)}
              {onThickness && <NumField stack label={tr("Толщина листа (3D)")} value={thickness || 0} onCommit={(v) => v > 0 && onThickness(v)} />}
            </Grid>
          </Group>
          {!group && ((fill && onFill) || (onFillet && (info.corners > 0 || shapeR)) || (shape && onShape)) && (
            // Форма: заливка/рамка, углы и параметры, с которыми фигура создана
            // (меню фигур) — правка перестраивает фигуру.
            <Group id="shape" title={shape && onShape ? `${tr("Форма")} · ${shape.title.split(" · ").map((x) => tr(x)).join(" · ")}` : tr("Форма")} open={!closed.shape} onToggle={toggle}>
              {fill && onFill && (
                <label className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">{tr("Залить")}</span>
                  <input type="checkbox" checked={!!fill.filled} onChange={(e) => onFill(e.target.checked, fill.w)} />
                </label>
              )}
              <Grid>
                {shape && onShape && shape.fields.map((f) => (
                  <NumField
                    stack key={f.key} label={tr(f.label)} value={f.value} unit={f.unit} allowZero={f.allowZero} signed={!!f.signed}
                    onCommit={(v) => onShape({ [f.key]: f.integer ? Math.max(1, Math.round(v)) : v })}
                  />
                ))}
                {fill && onFill && !fill.filled && <NumField stack label={fill.circle ? tr("Ширина кольца (W)") : tr("Ширина рамки, W")} value={fill.w} onCommit={(v) => onFill(false, v)} />}
                {fill && fill.circle && !fill.filled && <NumField stack disabled label={tr("Внутренний диаметр (расчёт)")} value={Math.round((fill.d - 2 * fill.w) * 1000) / 1000} />}
                {onFillet && (info.corners > 0 || shapeR) && (
                  <NumField stack label={signedR ? tr("Радиус углов (− внутрь)") : tr("Скругление углов, R")} value={shapeR ? shape.round : info.filletR || 0} allowZero signed={signedR} onCommit={(v) => onFillet(v)} />
                )}
              </Grid>
              <p className="text-[10px] leading-snug text-zinc-400">{shape && onShape
                ? tr("Внутренние углы рамки предлагаются сами — можно изменить. Скос и радиус — одно из двух (0 — выключить). Контур изменён другим инструментом — параметры фигуры скрываются.")
                : tr("Скругление: 0 — острые углы. Ширина и высота меняются пропорционально. Можно считать: 600*2, 1000/3.")}</p>
            </Group>
          )}
          {!group && arc && (
            // Усечённый круг: параметры дуги (у кольца — внешняя и внутренняя).
            <Group id="arc" title={`${tr("Дуга")} · ${fmt(arc.sweep, 2)}°`} open={!closed.arc} onToggle={toggle}>
              <div className="space-y-1">
                {[[tr("Внешняя дуга"), arc.outer], ...(arc.inner ? [[tr("Внутренняя дуга"), arc.inner]] : [])].map(([t, a]) => (
                  <div key={t} className="space-y-1">
                    {arc.inner && <div className="pt-0.5 text-[11px] font-medium text-zinc-600">{t}</div>}
                    <Row label={tr("Радиус дуги")}>R{fmt(a.r, 2)} {tr("мм")}</Row>
                    <Row label={tr("Длина дуги")}>{fmt(a.len, 2)} {tr("мм")}</Row>
                    <Row label={tr("Хорда")}>{fmt(a.chord, 2)} {tr("мм")}</Row>
                    <Row label={tr("Высота сегмента")}>{fmt(a.height, 2)} {tr("мм")}</Row>
                    <Row label={tr("Площадь сегмента")}>{fmt(a.segArea / 100, 2)} {tr("см²")}</Row>
                    <Row label={tr("Площадь сектора")}>{fmt(a.sectorArea / 100, 2)} {tr("см²")}</Row>
                  </div>
                ))}
                {arc.w > 0 && <Row label={tr("Ширина кольца")}>{fmt(arc.w, 2)} {tr("мм")}</Row>}
                {arc.round > 0 && <Row label={tr("Радиус скругления")}>R{fmt(arc.round, 2)} {tr("мм")}</Row>}
              </div>
            </Group>
          )}
          {!group && <Group id="info" title={tr("Сведения")} open={!closed.info} onToggle={toggle}>
            <div className="space-y-1">
              <Row label={tr("Габарит")}>{fmt(info.width)} × {fmt(info.height)} {tr("мм")}</Row>
              <Row label={tr("Площадь")}>{fmt(info.area / 100, 2)} {tr("см²")} <span className="text-zinc-400">({fmt(info.area / 1e6, 4)} {tr("м²")})</span></Row>
              <Row label={tr("Периметр")}>{fmt(info.perimeter)} {tr("мм")}</Row>
              <Row label={tr("Контуров")}>{info.closed}{info.holes ? ` (${tr("вырезов")}: ${info.holes})` : ""}{info.open ? ` · ${tr("незамкнутых")}: ${info.open}` : ""}</Row>
              <Row label={tr("Углов")}>{info.corners}{info.rounded ? ` (${tr("скруглено")}: ${info.rounded})` : ""}</Row>
              {info.angles.length > 0 && <Row label={tr("Углы")}>{summarizeAngles(info.angles)}</Row>}
              {info.radii.length > 0 && <Row label={tr("Дуги")}>{info.radii.map((x) => `R${fmt(x.r)}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}</Row>}
            </div>
          </Group>}
          {holes && !group && (
            <Group id="holes" title={`${tr("Отверстия вдоль контура")}${holes.enabled ? ` · ${holes.count}` : ""}`} open={!closed.holes} onToggle={toggle}>
              {/* Те же настройки, что в окне «Отверстия»: вкладки рядов, отсчёт
                  (у круга — «Радиус от центра»), «Равноудалённо». */}
              {holes.es
                ? <HoleSettings es={holes.es} set={onHoles} data={holes.data} small noTitle contourOnly idPrefix="props-holes" />
                : <label className="flex items-center justify-between gap-2 text-zinc-600">
                    <span className="text-zinc-500">{tr("Включить")}</span>
                    <input type="checkbox" checked={!!holes.enabled} onChange={(e) => onHoles({ addHoles: e.target.checked })} />
                  </label>}
            </Group>
          )}
          {splits && splits.lines.length > 0 && !group && (
            <Group id="splits" title={`${tr("Разделители")} · ${splits.lines.length}`} open={!closed.splits} onToggle={toggle}>
              <label className="flex items-center gap-2 text-zinc-600">
                <input type="checkbox" checked={splits.show} onChange={(e) => onSplits({ showCuts: e.target.checked })} />
                <span>{tr("Показать разделители")}</span>
              </label>
              {splits.lines.map((l, i) => {
                const edit = (patch) => onSplits({ cutLines: splits.lines.map((x) => (x.id === l.id ? { ...x, ...patch } : x)) });
                const sym = !!l.symVertex;
                const len = lineLenOf(l);
                return (
                  <div key={l.id} className="rounded border border-zinc-200 p-1.5">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-500">
                      <span>{i + 1}. {sym ? tr("Симметрия") : tr({ center: "Центр", top: "Верх", bottom: "Низ", right: "Правый", left: "Левый" }[l.side] || "Центр")}</span>
                      <button type="button" className="text-red-500 hover:text-red-700" title={tr("Удалить разделитель")} onClick={() => onSplits({ cutLines: splits.lines.filter((x) => x.id !== l.id) })}>✕</button>
                    </div>
                    {sym ? (
                      <div className="text-[10px] text-zinc-400">{tr("Луч от центра · ∠{0}°", Math.round((Number(l.angle) || 0) * 10) / 10)}</div>
                    ) : (
                      <Grid>
                        <NumField stack signed label={tr("Перемещение")} value={lineMoveOf(l)} onCommit={(v) => edit({ shiftInput: shiftForMove(l.side, v) })} />
                        <NumField stack signed label={tr("Угол")} unit="°" value={Math.round((Number(l.angle) || 0) * 100) / 100} onCommit={(v) => edit({ angle: v })} />
                        <NumField stack label={tr("Длина")} value={len} onCommit={(v) => {
                          const c = ((Number(evalNumber(l.end1)) || 0) + (Number(evalNumber(l.end2)) || 0)) / 2;
                          edit({ end1: String(Math.round((c - v / 2) * 100) / 100), end2: String(Math.round((c + v / 2) * 100) / 100) });
                        }} />
                      </Grid>
                    )}
                  </div>
                );
              })}
            </Group>
          )}
        </div>
      )}
    </div>
  );
}
