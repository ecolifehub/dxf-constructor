import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";
import { START_SHAPE_SPECS, frameKind, hasFrameField, shapeWithFrame } from "@/lib/startShapes";
import { useStoredState } from "@/hooks/use-stored-state";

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
  square: <Icon><rect x="4" y="4" width="16" height="16" /></Icon>,
  rect: <Icon><rect x="2.5" y="7" width="19" height="10" /></Icon>,
  rounded: <Icon><rect x="2.5" y="7" width="19" height="10" rx="3.5" /></Icon>,
  circle: <Icon><circle cx="12" cy="12" r="8.5" /></Icon>,
  ring: <Icon><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /></Icon>,
  ellipse: <Icon><ellipse cx="12" cy="12" rx="9.5" ry="6" /></Icon>,
  polygon: <Icon><path d="M12 3 20 8.5V15.5L12 21 4 15.5V8.5Z" /></Icon>,
  frame: <Icon><rect x="3" y="5" width="18" height="14" /><rect x="6.5" y="8.5" width="11" height="7" /></Icon>,
  ovoid: <Icon><path d="M12 3C7.5 3 5 9 5 13.5a7 7 0 0 0 14 0C19 9 16.5 3 12 3Z" /></Icon>,
  zigzag: <Icon><path d="M3 16 8 8l4 8 4-8 5 8" /></Icon>,
  snake: <Icon><path d="M3 12c0-4 4-4 4.5 0S12 16 12 12s4-4 4.5 0 4.5 4 4.5 0" /></Icon>,
};

export const START_SHAPES = START_SHAPE_SPECS.map((s) => ({ ...s, icon: ICONS[s.id] }));
export { hasFrameField };

function SizeForm({ shape, onCreate, onBack }) {
  const [values, setValues] = useState(() => Object.fromEntries(shape.fields.map(([k, , v]) => [k, String(v)])));
  const [error, setError] = useState("");
  const refs = useRef([]);
  useEffect(() => {
    refs.current[0]?.focus();
    refs.current[0]?.select();
  }, []);
  const submit = () => {
    const nums = {};
    for (const [k, , , opts = {}] of shape.fields) {
      const v = Number(String(values[k]).replace(",", "."));
      const min = opts.min ?? 0.1, max = opts.max ?? 100000;
      if (!Number.isFinite(v) || v < min || v > max || (opts.integer && !Number.isInteger(v))) {
        setError(opts.integer ? tr("Целое число от {0} до {1}", min, max) : tr("Введите положительное число"));
        return;
      }
      nums[k] = v;
    }
    onCreate(shape.build(nums), shape.name(nums));
  };
  return (
    // Не <form>: браузер не отправит её сам по Enter. Enter — следующее поле,
    // на последнем — создать; щелчок мышью просто ставит курсор в поле.
    <div className="mt-3 space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
        <span className="text-zinc-500">{shape.icon}</span>
        {tr(shape.label)}
      </div>
      {shape.fields.map(([k, label], i) => (
        <label key={k} className="flex items-center justify-between gap-3 text-xs text-zinc-600">
          {tr(label)}
          <span className="flex items-center gap-1">
            <input
              ref={(el) => { refs.current[i] = el; }}
              value={values[k]}
              inputMode="decimal"
              onChange={(e) => { setValues({ ...values, [k]: e.target.value }); setError(""); }}
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.preventDefault(); onBack(); }
                if (e.key !== "Enter") return;
                e.preventDefault();
                if (i < shape.fields.length - 1) {
                  refs.current[i + 1]?.focus();
                  refs.current[i + 1]?.select();
                } else {
                  submit();
                }
              }}
              className="w-24 rounded-md border border-zinc-300 px-2 py-1 text-right font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
            />
            <span className="w-6 text-zinc-400">{k === "n" ? "" : k === "angle" ? "°" : tr("мм")}</span>
          </span>
        </label>
      ))}
      {hasFrameField(shape) && (
        <p className="text-[11px] text-zinc-400">{tr("W — кант внутрь от контура; 0 — сплошная фигура без канта.")}</p>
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

// Галочка рамки на значке: стоит — в окне размеров поле W (кант внутрь),
// снята — фигура сплошная. Выбор запоминается в этом браузере.
export default function StartShapes({ onCreate, footer = true }) {
  const [shape, setShape] = useState(null);
  const [frames, setFrames] = useStoredState("dxf.shapeFrames", {}, (v) => v && typeof v === "object" && !Array.isArray(v));
  const frameOn = (s) => frameKind(s) === "always" || (frameKind(s) === "optional" && !!frames[s.id]);
  if (shape) return <SizeForm shape={shapeWithFrame(shape, frameOn(shape))} onCreate={onCreate} onBack={() => setShape(null)} />;
  return (
    <div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {START_SHAPES.map((s) => {
        const kind = frameKind(s);
        const on = frameOn(s);
        return (
          <div key={s.id} className="relative">
            <button
              type="button"
              onClick={() => setShape(s)}
              className="flex w-full flex-col items-center gap-1 rounded-lg border border-zinc-200 bg-white px-1 py-2 text-[11px] leading-tight text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50"
            >
              <span className="text-zinc-600">{s.icon}</span>
              {tr(s.label)}
            </button>
            {kind && (
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={kind === "always"}
                onClick={() => setFrames((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                title={kind === "always" ? tr("Эта фигура всегда рамка (поле W)") : on ? tr("Рамка: в размерах есть поле W. Снять — сплошная фигура") : tr("Сделать рамкой: в размерах появится поле W")}
                aria-label={tr("Рамка: {0}", tr(s.label))}
                className={`absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-[3px] border-[1.5px] ${on ? "border-blue-600 bg-blue-600 text-white" : "border-blue-600 bg-white hover:bg-blue-50"} ${kind === "always" ? "cursor-default opacity-60" : "cursor-pointer"}`}
              >
                {on && <Check className="h-3 w-3" strokeWidth={3} />}
              </button>
            )}
          </div>
        );
      })}
    </div>
    {footer && (
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400">
        <span className="inline-flex h-3 w-3 items-center justify-center rounded-[2px] border-[1.5px] border-blue-600 bg-blue-600 text-white"><Check className="h-2 w-2" strokeWidth={3} /></span>
        {tr("— рамка: в размерах поле W (кант внутрь). Без галочки — сплошная фигура.")}
      </p>
    )}
    </div>
  );
}
