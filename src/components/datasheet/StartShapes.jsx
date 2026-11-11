import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";

// «С чего начать»: фигуры вместо готовых шаблонов. Выбрали фигуру — задаёте
// размеры (Enter — следующее поле, на последнем — создать).

const rect = (length, width) => ({
  construction_type: "polygon",
  faces: 4,
  equilateral: false,
  side_lengths: [length, width, length, width],
  angles: [90, 90, 90, 90],
});

const r2 = (v) => Math.round(v * 100) / 100;

// Значки — простые контуры, чтобы фигуру было видно сразу.
const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
    {children}
  </svg>
);

// «Ширина контура» W — кант профиля внутрь от контура (как «Ширина (W)» в
// габаритах фигуры). Вид фигуры не меняется: она остаётся сплошной.
const W = ["w", "Ширина контура (W)", 50];

export const START_SHAPES = [
  {
    id: "triangle",
    label: "Треугольник",
    icon: <Icon><path d="M12 4 21 20H3Z" /></Icon>,
    fields: [["base", "Основание", 600], ["height", "Высота", 520], W],
    build: ({ base, height, w }) => ({
      construction_type: "custom",
      custom_contour: { polygons: [{ outer: [{ x: r2(-base / 2), y: r2(-height / 2) }, { x: r2(base / 2), y: r2(-height / 2) }, { x: 0, y: r2(height / 2) }], holes: [] }] },
      side_lengths: [],
      angles: [],
      filled: true,
      width_mm: w,
    }),
    name: (v) => `${tr("Треугольник")} ${v.base}×${v.height}`,
  },
  {
    id: "square",
    label: "Квадрат",
    icon: <Icon><rect x="4" y="4" width="16" height="16" /></Icon>,
    fields: [["side", "Сторона", 500], W],
    build: ({ side, w }) => ({ ...rect(side, side), filled: true, width_mm: w }),
    name: (v) => `${tr("Квадрат")} ${v.side}×${v.side}`,
  },
  {
    id: "rect",
    label: "Прямоугольник",
    icon: <Icon><rect x="2.5" y="7" width="19" height="10" /></Icon>,
    fields: [["length", "Длина", 1000], ["height", "Высота", 400], W],
    build: ({ length, height, w }) => ({ ...rect(length, height), filled: true, width_mm: w }),
    name: (v) => `${tr("Прямоугольник")} ${v.length}×${v.height}`,
  },
  {
    id: "rounded",
    label: "Скруглённый прямоугольник",
    icon: <Icon><rect x="2.5" y="7" width="19" height="10" rx="3.5" /></Icon>,
    fields: [["length", "Длина", 800], ["height", "Высота", 400], ["radius", "Радиус углов", 50], W],
    build: ({ length, height, radius, w }) => ({ ...rect(length, height), filled: true, width_mm: w, rounded_corners: true, corner_radius_mm: Math.min(radius, Math.min(length, height) / 2) }),
    name: (v) => `${tr("Скруглённый прямоугольник")} ${v.length}×${v.height} R${v.radius}`,
  },
  {
    id: "circle",
    label: "Круг",
    icon: <Icon><circle cx="12" cy="12" r="8.5" /></Icon>,
    fields: [["d", "Диаметр", 600]],
    build: ({ d }) => ({ construction_type: "circle", ring_radius_mm: d / 2, width_mm: 0, side_lengths: [], angles: [] }),
    name: (v) => `${tr("Круг")} Ø${v.d}`,
  },
  {
    id: "ring",
    label: "Кольцо",
    icon: <Icon><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /></Icon>,
    fields: [["d", "Наружный диаметр", 1000], ["w", "Ширина контура (W)", 50]],
    build: ({ d, w }) => ({ construction_type: "circle", ring_radius_mm: d / 2, width_mm: Math.min(w, d / 2), side_lengths: [], angles: [] }),
    name: (v) => `${tr("Кольцо")} Ø${v.d}×${v.w}`,
  },
  {
    id: "ellipse",
    label: "Эллипс",
    icon: <Icon><ellipse cx="12" cy="12" rx="9.5" ry="6" /></Icon>,
    fields: [["length", "Длина", 1000], ["height", "Высота", 600], W],
    build: ({ length, height, w }) => ({ construction_type: "ellipse", ellipse_rx_mm: length / 2, ellipse_ry_mm: height / 2, filled: true, width_mm: w, side_lengths: [], angles: [] }),
    name: (v) => `${tr("Эллипс")} ${v.length}×${v.height}`,
  },
  {
    id: "polygon",
    label: "Многоугольник",
    icon: <Icon><path d="M12 3 20 8.5V15.5L12 21 4 15.5V8.5Z" /></Icon>,
    fields: [["n", "Число сторон", 6, { min: 3, max: 64, integer: true }], ["side", "Сторона", 400], W],
    build: ({ n, side, w }) => ({
      construction_type: "polygon",
      faces: n,
      equilateral: true,
      side_lengths: Array(n).fill(side),
      angles: Array(n).fill(((n - 2) * 180) / n),
      filled: true,
      width_mm: w,
    }),
    name: (v) => `${tr("Многоугольник")} ${v.n}×${v.side}`,
  },
  {
    id: "frame",
    label: "Рамка",
    icon: <Icon><rect x="3" y="5" width="18" height="14" /><rect x="6.5" y="8.5" width="11" height="7" /></Icon>,
    fields: [["length", "Длина", 1000], ["height", "Высота", 600], ["band", "Ширина контура (W)", 40]],
    build: ({ length, height, band }) => ({ ...rect(length, height), filled: false, width_mm: Math.min(band, Math.min(length, height) / 2 - 1) }),
    name: (v) => `${tr("Рамка")} ${v.length}×${v.height}`,
  },
];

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
            <span className="w-6 text-zinc-400">{k === "n" ? "" : tr("мм")}</span>
          </span>
        </label>
      ))}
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
