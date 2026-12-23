import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";
import { defaultThickness, rememberThickness } from "@/lib/thickness";
import { DEFAULT_SHAPE_OPTIONS, START_SHAPE_SPECS, buildShape, parseCirclePart, inscribedSide, canCornerCut as specCornerCut, specFields, triangleOf } from "@/lib/startShapes";
import { TRI_SIDES } from "@/lib/triangle";
import { evalNumber } from "@/lib/calc";

// «С чего начать»: фигуры вместо готовых шаблонов. Выбрали фигуру — задаёте
// размеры (Enter — следующее поле, на последнем — создать).

// Значки — простые контуры, чтобы фигуру было видно сразу.
const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    {children}
  </svg>
);

const ICONS = {
  triangle: <Icon><path d="M12 4 21 20H3Z" /></Icon>,
  rect: <Icon><rect x="2.5" y="7" width="19" height="10" /></Icon>,
  circle: <Icon><circle cx="12" cy="12" r="8.5" /></Icon>,
  ellipse: <Icon><ellipse cx="12" cy="12" rx="9.5" ry="6" /></Icon>,
  polygon: <Icon><path d="M12 3 20 8.5V15.5L12 21 4 15.5V8.5Z" /></Icon>,
  ovoid: <Icon><path d="M12 3C7.5 3 5 9 5 13.5a7 7 0 0 0 14 0C19 9 16.5 3 12 3Z" /></Icon>,
  zigzag: <Icon><path d="M3 16 8 8l4 8 4-8 5 8" /></Icon>,
  snake: <Icon><path d="M3 12c0-4 4-4 4.5 0S12 16 12 12s4-4 4.5 0 4.5 4 4.5 0" /></Icon>,
  rack: <Icon><path d="M2 18h20M2 18v-4h2l1-4h2l1 4h2l1-4h2l1 4h2l1-4h2l1 4h2v4" /></Icon>,
  gear: <Icon><path d="M10.6 2.5h2.8l.5 2.6 2 .9 2.2-1.5 2 2-1.5 2.2.9 2 2.6.5v2.8l-2.6.5-.9 2 1.5 2.2-2 2-2.2-1.5-2 .9-.5 2.6h-2.8l-.5-2.6-2-.9-2.2 1.5-2-2 1.5-2.2-.9-2-2.6-.5v-2.8l2.6-.5.9-2-1.5-2.2 2-2 2.2 1.5 2-.9Z" /><circle cx="12" cy="12" r="3" /></Icon>,
  star: <Icon><path d="M12 2.5 14.6 9 21.5 9.3 16.1 13.6 18 20.5 12 16.6 6 20.5 7.9 13.6 2.5 9.3 9.4 9Z" /></Icon>,
};

export const START_SHAPES = START_SHAPE_SPECS.map((s) => ({ ...s, icon: ICONS[s.id] }));

// Галочка варианта. Отдельный компонент (не внутри формы): иначе он
// пересоздаётся при каждой перерисовке, и щелчок может потеряться.
function Check2({ on, label, onClick }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onMouseDown={(e) => e.preventDefault()} onClick={onClick} className="flex items-center gap-1.5 py-0.5 text-xs text-zinc-700">
      <span className={`flex h-4 w-4 items-center justify-center rounded border ${on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white"}`}>
        {on && <Check className="h-3 w-3" strokeWidth={3} />}
      </span>
      {label}
    </button>
  );
}

// Окно размеров: поля фигуры и варианты, как в левой панели — «Залить»
// (снять — рамка с полем W) и «Скруглить углы» (поле радиуса).
// Enter — следующее поле, на последнем — создать.
// Последние введённые значения каждой фигуры (размеры, W, радиус, заливка…) —
// чтобы при следующем открытии они не «слетали» к значениям по умолчанию.
const MEMO_KEY = "dxf.shapeForm";
const MEMO_OPTS = ["fill", "w", "round", "radius", "chamfer", "chamferSize", "trunc", "part", "inscribe", "cd", "cutA", "cutB", "slot"];
function readMemo(id) {
  try { return JSON.parse(globalThis.localStorage?.getItem(MEMO_KEY) || "{}")[id] || null; } catch { return null; }
}
function writeMemo(id, memo) {
  try {
    const all = JSON.parse(globalThis.localStorage?.getItem(MEMO_KEY) || "{}");
    all[id] = memo;
    globalThis.localStorage?.setItem(MEMO_KEY, JSON.stringify(all));
  } catch { /* нет хранилища */ }
}

// Прежняя память формы хранила у кольца внутренний диаметр — переводится в ширину W.
function ringMemoW(shape, memo) {
  const d = evalNumber(memo?.values?.d), di = evalNumber(memo?.opts?.di);
  return shape.circle && di > 0 && di < d ? { w: String(Math.round(((d - di) / 2) * 1000) / 1000) } : {};
}

function SizeForm({ shape, onCreate, onBack }) {
  const memo = readMemo(shape.id);
  // Значения всех вариантов фигуры (у треугольника у каждого варианта свои поля).
  const [values, setValues] = useState(() => ({ ...Object.fromEntries([...(shape.kinds || []).flatMap((k) => k.fields), ...shape.fields].map(([k, , v]) => [k, String(v)])), ...(memo?.values || {}) }));
  const [opts, setOpts] = useState({ ...DEFAULT_SHAPE_OPTIONS, w: String(DEFAULT_SHAPE_OPTIONS.w), radius: String(DEFAULT_SHAPE_OPTIONS.radius), chamferSize: String(DEFAULT_SHAPE_OPTIONS.chamferSize), cd: String(DEFAULT_SHAPE_OPTIONS.cd), cutA: String(DEFAULT_SHAPE_OPTIONS.cutA), cutB: String(DEFAULT_SHAPE_OPTIONS.cutB), slot: String(DEFAULT_SHAPE_OPTIONS.slot), rel0: "0", rel1: "0", rel2: "0", rel3: "0", thick: String(defaultThickness()), triKind: "iso", triLocks: (shape.kinds || []).find((k) => k.free)?.locks || [], ...(memo?.opts || {}), ...ringMemoW(shape, memo) });
  const [error, setError] = useState("");
  const refs = useRef({});
  // Видимые поля по порядку: размеры, затем W (без заливки) и радиус (скругление).
  // Скругление углов: у фигур с углами и у усечённого круга (концы дуги).
  // Дуга-кольцо (усечённый круг без заливки): концы скругляются только по
  // «Скруглить углы»; радиус по умолчанию W/2 — круглые концы (D = W).
  const ringArc = shape.canTrunc && opts.trunc && !opts.fill;
  const canRound = (shape.canRound || (shape.canTrunc && opts.trunc)) && !(specCornerCut(shape, { n: evalNumber(values.n) }) && opts.cornerCut);
  // Скос углов — у многоугольников (не у круга).
  // Вырезы по углам (коробка) — у прямоугольника и четырёхугольника.
  const cornerCutOk = specCornerCut(shape, { n: evalNumber(values.n) });
  const cutOn = cornerCutOk && opts.cornerCut;
  const canChamfer = !!shape.canRound && !cutOn;
  // Треугольник «Произвольный»: закреплённые величины (ровно 3, хотя бы одна
  // сторона) задаются, остальные считаются и показываются серым.
  const kind = shape.kinds ? shape.kinds.find((k) => k.id === opts.triKind) || shape.kinds[0] : null;
  const free = !!(kind && kind.free);
  const locks = opts.triLocks || [];
  const solved = free ? triangleOf(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, evalNumber(v)])), { triKind: "free", triLocks: locks }) : null;
  const lockKey = (k) => setOpts((o) => {
    let next = (o.triLocks || []).filter((x) => x !== k).concat(k);
    // Больше трёх — снимается самая старая, но одна сторона остаётся.
    while (next.length > 3) {
      const i = next.findIndex((x, j) => x !== k && next.filter((y, m) => m !== j).some((y) => TRI_SIDES.includes(y)));
      next = next.filter((_, j) => j !== (i < 0 ? 0 : i));
    }
    return { ...o, triLocks: next };
  });
  const toggleLock = (k) => (locks.includes(k) ? setOpts((o) => ({ ...o, triLocks: (o.triLocks || []).filter((x) => x !== k) })) : lockKey(k));
  const rows = [
    // «Вписать в окружность»: поле стороны заменяет диаметр окружности.
    ...specFields(shape, opts).flatMap(([k, label, , o]) => (shape.canInscribe && opts.inscribe && k === "side"
      ? [{ k: "cd", label: "Диаметр окружности", o: {}, opt: true }]
      : [{ k, label, o: o || {}, opt: false, lockable: free }])),
    ...(cutOn ? [
      { k: "cutA", label: "Вырез по длине", o: { min: 0 }, opt: true },
      { k: "cutB", label: "Вырез по высоте", o: { min: 0 }, opt: true },
      { k: "rel0", label: "Прорезь глубже: низ", o: { min: 0 }, opt: true },
      { k: "rel1", label: "Прорезь глубже: право", o: { min: 0 }, opt: true },
      { k: "rel2", label: "Прорезь глубже: верх", o: { min: 0 }, opt: true },
      { k: "rel3", label: "Прорезь глубже: лево", o: { min: 0 }, opt: true },
      { k: "slot", label: "Ширина прорези (0 — одна линия)", o: { min: 0 }, opt: true },
    ] : []),
    // Кольцо и рамка задаются шириной полосы W; внутренний диаметр кольца
    // считается сам: Ø внутр. = Ø − 2·W.
    ...(shape.canFrame && !opts.fill && !cutOn
      ? (shape.circle
        ? [{ k: "w", label: "Ширина кольца (W)", o: {}, opt: true }, { k: "diCalc", label: "Внутренний диаметр (расчёт)", calc: true, o: {}, opt: true }]
        : [{ k: "w", label: "Ширина рамки (W)", o: {}, opt: true }])
      : []),
    ...(shape.canTrunc && opts.trunc ? [{ k: "part", label: "Часть (1/2 или 180°)", o: {}, opt: true, text: true }] : []),
    // Минус — скругление внутрь (у многоугольников; у усечённого круга — только наружу).
    ...(canRound && opts.round ? [{ k: "radius", label: canChamfer ? "Радиус углов (− внутрь)" : "Радиус углов", o: canChamfer ? { min: -100000, nonZero: true } : {}, opt: true }] : []),
    ...(canChamfer && opts.chamfer ? [{ k: "chamferSize", label: "Скос, мм", o: {}, opt: true }] : []),
    // Рамка со скосом: скос внутреннего контура — по умолчанию как снаружи, можно изменить (0 — острые).
    ...(canChamfer && opts.chamfer && shape.canFrame && !opts.fill ? [{ k: "innerChamfer", label: "Скос внутри, мм", o: { min: 0 }, opt: true }] : []),
    // Толщина листа — для 3D (у любой фигуры).
    { k: "thick", label: "Толщина листа (3D)", o: { min: 0.01, max: 10000 }, opt: true },
  ];
  useEffect(() => {
    refs.current[rows[0].k]?.focus();
    refs.current[rows[0].k]?.select();
   
  }, []);
  const num = evalNumber;
  // Поле со значением: внутренний скос, пока его не трогали, повторяет наружный.
  const shown = (r) => {
    if (r.calc) {
      const d = num(values.d), w = num(opts.w);
      return Number.isFinite(d) && Number.isFinite(w) ? String(Math.round((d - 2 * w) * 1000) / 1000) : "";
    }
    if (r.lockable && !locks.includes(r.k)) return solved && !solved.error ? String(Math.round(solved[r.k] * 100) / 100) : "";
    return r.opt ? (r.k === "innerChamfer" && opts.innerChamfer == null ? opts.chamferSize : opts[r.k]) : values[r.k];
  };
  const submit = () => {
    const nums = {};
    for (const r of rows) {
      if (r.calc) continue; // внутренний диаметр считается сам
      if (r.lockable && !locks.includes(r.k)) continue; // считается сам
      if (r.text) {
        if (parseCirclePart(opts[r.k]) == null) {
          setError(tr("Часть круга: дробь (1/2, 3/4) или угол от 1 до 359°"));
          refs.current[r.k]?.focus();
          return;
        }
        continue;
      }
      const v = num(shown(r));
      const min = r.o.min ?? 0.1, max = r.o.max ?? 100000;
      if (!Number.isFinite(v) || v < min || v > max || (r.o.nonZero && Math.abs(v) < 0.1) || (r.o.integer && !Number.isInteger(v))) {
        setError(r.o.integer ? tr("Целое число от {0} до {1}", min, max) : tr("Введите положительное число"));
        refs.current[r.k]?.focus();
        return;
      }
      nums[r.k] = v;
    }
    if (kind) {
      const t = triangleOf(nums, { triKind: kind.id, triLocks: locks });
      if (t && t.error) { setError(tr(t.error)); return; }
      // Произвольный: сохраняются и посчитанные величины (видно в «Свойствах»).
      if (free) Object.assign(nums, ...["a", "b", "c", "alpha", "beta", "gamma"].filter((k) => !locks.includes(k)).map((k) => ({ [k]: t[k] })));
    }
    // Кольцо: ширина W должна оставлять внутренний диаметр больше нуля (W < Ø/2).
    if (shape.circle && shape.canFrame && !opts.fill && !cutOn) {
      if (!(nums.w < nums.d / 2)) {
        setError(tr("Ширина кольца W должна быть меньше радиуса: не более {0} мм.", Math.round((nums.d / 2 - 0.01) * 100) / 100));
        refs.current.w?.focus();
        refs.current.w?.select();
        return;
      }
    }
    // Ширина рамки не должна съедать всю фигуру: раньше лишнее молча
    // обрезалось, и W «слетал». Теперь — понятное сообщение.
    if (!shape.circle && shape.canFrame && !opts.fill && !cutOn && shape.limit && Number.isFinite(nums.w)) {
      const lim = shape.limit(nums, opts);
      if (Number.isFinite(lim) && nums.w > lim) {
        setError(tr(shape.circle ? "Ширина кольца W больше допустимой: не более {0} мм (радиус − 1)." : "Ширина рамки W больше допустимой: не более {0} мм.", Math.round(lim * 100) / 100));
        refs.current.w?.focus();
        refs.current.w?.select();
        return;
      }
    }
    writeMemo(shape.id, {
      values: Object.fromEntries(Object.entries(values).filter(([, v]) => v !== "" && v != null)),
      opts: Object.fromEntries(MEMO_OPTS.filter((k) => opts[k] != null).map((k) => [k, opts[k]])),
    });
    const { data, name } = buildShape(shape, nums, { triKind: kind ? kind.id : undefined, triLocks: free ? locks : undefined, fill: opts.fill, w: nums.w, round: canRound && opts.round, radius: nums.radius, chamfer: canChamfer && opts.chamfer, chamferSize: nums.chamferSize, innerChamfer: opts.innerChamfer == null ? null : nums.innerChamfer, cornerCut: cutOn, cutA: nums.cutA, cutB: nums.cutB, slot: nums.slot, relief: [nums.rel0, nums.rel1, nums.rel2, nums.rel3], starTips: !!shape.star && opts.starTips, trunc: opts.trunc, part: opts.part, cap: false, inscribe: shape.canInscribe && opts.inscribe, cd: nums.cd });
    rememberThickness(nums.thick);
    onCreate({ ...data, thickness_mm: nums.thick }, name);
  };
  const focusNext = (i) => {
    const next = rows.slice(i + 1).find((x) => !x.calc);
    if (!next) { submit(); return; }
    refs.current[next.k]?.focus();
    refs.current[next.k]?.select();
  };
  const unit = (k) => (k === "n" || k === "z" || k === "m" || k === "part" ? "" : k === "angle" || k === "alpha" || k === "beta" || k === "gamma" ? "°" : tr("мм"));
  const toggle = (key) => {
    setOpts((o) => {
      const next = { ...o, [key]: !o[key] };
      // Скругление и скос — одно из двух.
      if (key === "round" && next.round) next.chamfer = false;
      if (key === "chamfer" && next.chamfer) next.round = false;
      // Вырезы по углам — сплошная пластина без скруглений.
      if (key === "cornerCut" && next.cornerCut) { next.round = false; next.chamfer = false; next.fill = true; }
      if ((key === "round" || key === "chamfer" || key === "fill") && next[key] !== o[key] && (next.round || next.chamfer || !next.fill)) next.cornerCut = false;
      // Сняли «Залить»: если W не помещается в фигуру — предложить подходящий.
      if (key === "fill" && !next.fill && shape.circle) {
        const d = evalNumber(values.d), w = evalNumber(o.w);
        if (Number.isFinite(d) && d > 0 && !(w > 0 && w < d / 2)) next.w = String(Math.round(d / 4 * 10) / 10);
      } else if (key === "fill" && !next.fill && shape.limit) {
        const nums = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, evalNumber(v)]));
        const lim = shape.limit(nums, next);
        const w = evalNumber(o.w);
        if (Number.isFinite(lim) && lim > 0 && (!Number.isFinite(w) || w > lim)) next.w = String(Math.max(0.5, Math.round(Math.min(lim, lim / 2) * 10) / 10));
      }
      // Дуга-кольцо: при включении скругления радиус = W/2 (круглые концы).
      if (key === "round" && next.round && ringArc) {
        const w = evalNumber(o.w);
        if (Number.isFinite(w) && w > 0) next.radius = String(Math.round((w / 2) * 100) / 100);
      }
      return next;
    });
    setError("");
    // Появившееся поле (W или радиус) — сразу под курсор.
    setTimeout(() => {
      const k = key === "fill" ? "w" : key === "trunc" ? "part" : key === "inscribe" ? (opts.inscribe ? "side" : "cd") : key === "chamfer" ? "chamferSize" : key === "cornerCut" ? "cutA" : "radius";
      refs.current[k]?.focus();
      refs.current[k]?.select();
    }, 0);
  };
  return (
    // Не <form>: браузер не отправит её сам по Enter.
    <div className="mt-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
        <span className="text-zinc-500">{shape.icon}</span>
        {tr(shape.label)}
      </div>
      {shape.kinds && (
        <div className="flex flex-wrap gap-1">
          {shape.kinds.map((k) => (
            <button
              key={k.id} type="button" onMouseDown={(e) => e.preventDefault()}
              onClick={() => { setOpts((o) => ({ ...o, triKind: k.id })); setError(""); }}
              className={`rounded-md border px-2 py-0.5 text-[11px] ${opts.triKind === k.id ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"}`}
            >{tr(k.label)}</button>
          ))}
        </div>
      )}
      {free && <p className="text-[11px] leading-snug text-zinc-500">{tr("Закрепите замком 3 величины (хотя бы одну сторону) — остальные посчитаются. Ввели число — величина закрепляется.")}</p>}
      {rows.map((r, i) => (
        <label key={r.k} className="flex items-center justify-between gap-3 text-xs text-zinc-600">
          {tr(r.label)}
          <span className="flex items-center gap-1">
            <input
              ref={(el) => { refs.current[r.k] = el; }}
              value={shown(r)}
              readOnly={!!r.calc} tabIndex={r.calc ? -1 : undefined} title={r.calc ? tr("Считается: внешний диаметр − 2 × W") : undefined}
              inputMode={r.text ? "text" : "decimal"}
              onChange={(e) => {
                if (r.opt) setOpts({ ...opts, [r.k]: e.target.value });
                else setValues({ ...values, [r.k]: e.target.value });
                if (r.lockable && !locks.includes(r.k)) lockKey(r.k);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.preventDefault(); onBack(); }
                if (e.key !== "Enter") return;
                e.preventDefault();
                focusNext(i);
              }}
              className={`w-24 rounded-md border border-zinc-300 px-2 py-1 text-right font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 ${r.calc ? "bg-zinc-50 text-zinc-500" : r.lockable && !locks.includes(r.k) ? "bg-zinc-50 text-zinc-400" : ""}`}
            />
            <span className="w-6 text-zinc-400">{unit(r.k)}</span>
            {r.lockable && (
              <button
                type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => toggleLock(r.k)}
                title={locks.includes(r.k) ? tr("Закреплено — нажмите, чтобы считать само") : tr("Закрепить")}
                className={`rounded p-0.5 ${locks.includes(r.k) ? "text-zinc-900" : "text-zinc-300 hover:text-zinc-600"}`}
              >{locks.includes(r.k) ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}</button>
            )}
          </span>
        </label>
      ))}
      {shape.canInscribe && opts.inscribe && (() => {
        const n = evalNumber(values.n), d = evalNumber(opts.cd);
        return n >= 3 && d > 0 ? <p className="text-[11px] text-zinc-500">{tr("Сторона: {0} мм (окружность не создаётся)", Math.round(inscribedSide(n, d) * 100) / 100)}</p> : null;
      })()}
      {(shape.canFrame || shape.canRound || shape.canTrunc || shape.canInscribe || cornerCutOk) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-zinc-100 pt-2">
          {shape.canFrame && <Check2 on={opts.fill} label={tr("Залить")} onClick={() => toggle("fill")} />}
          {shape.canInscribe && <Check2 on={opts.inscribe} label={tr("Вписать в окружность")} onClick={() => toggle("inscribe")} />}
          {shape.canTrunc && <Check2 on={opts.trunc} label={tr("Усечённый")} onClick={() => toggle("trunc")} />}
          {canRound && <Check2 on={opts.round} label={tr("Скруглить углы")} onClick={() => toggle("round")} />}
          {canChamfer && <Check2 on={opts.chamfer} label={tr("Скосить углы")} onClick={() => toggle("chamfer")} />}
          {cornerCutOk && <Check2 on={opts.cornerCut} label={tr("Вырезать углы")} onClick={() => toggle("cornerCut")} />}
          {shape.star && (opts.round || opts.chamfer) && (
            <div className="flex w-full items-center gap-2 text-xs text-zinc-600">
              {tr("Какие углы")}
              <div className="inline-flex overflow-hidden rounded-md border border-zinc-300">
                {[[false, "Все углы"], [true, "Только вершины"]].map(([v, label]) => (
                  <button
                    key={label} type="button" onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setOpts((o) => ({ ...o, starTips: v }))}
                    className={`border-l border-zinc-300 px-2 py-0.5 first:border-l-0 ${opts.starTips === v ? "bg-zinc-900 text-white" : "bg-white hover:bg-zinc-50"}`}
                  >{tr(label)}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {cutOn && (
        <p className="text-[11px] text-zinc-400">{tr("Из каждого угла вырезается прямоугольник (развёртка коробки). «Прорезь глубже» продолжает разрез по линии сгиба этой стороны одной линией реза (лазер проходит один раз); ширина больше 0 — щель.")}</p>
      )}
      {shape.canFrame && !opts.fill && !cutOn && (
        <p className="text-[11px] text-zinc-400">{shape.circle ? tr("Без заливки — кольцо: внутренний диаметр = диаметр − 2 × W.") : tr("Без заливки — рамка: W — ширина канта внутрь от контура.")}</p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5" /> {tr("Назад")}
        </Button>
        <Button type="button" size="sm" className="flex-1 gap-1" onClick={submit}>
          <Check className="h-3.5 w-3.5" /> {tr("Создать")}
        </Button>
      </div>
    </div>
  );
}

export default function StartShapes({ onCreate }) {
  const [shape, setShape] = useState(null);
  if (shape) return <SizeForm shape={shape} onCreate={onCreate} onBack={() => setShape(null)} />;
  return (
    <div className="mt-3 grid grid-cols-3 gap-2">
      {START_SHAPES.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => setShape(s)}
          className="flex flex-col items-center gap-1 rounded-lg border border-zinc-200 bg-white px-1 py-2 text-[11px] leading-tight text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50"
        >
          <span className="text-zinc-600">{s.icon}</span>
          {tr(s.label)}
        </button>
      ))}
    </div>
  );
}
