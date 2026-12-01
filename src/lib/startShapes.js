// Фигуры меню «С чего начать» и «+ Фигура»: поля размеров, построение данных
// фигуры и название. Значки — в StartShapes.jsx.
// Варианты фигуры задаются в окне размеров (как в левой панели):
//  - «Залить» — сплошная пластина; снять — рамка с кантом W внутрь;
//  - «Скруглить углы» — радиус углов (прямоугольник, треугольник, многоугольник).
// Квадрат, скруглённый прямоугольник и рамка — это тот же прямоугольник,
// кольцо — круг без заливки.
import { tr } from "@/lib/i18n";

const rect = (length, width) => ({
  construction_type: "polygon",
  faces: 4,
  equilateral: false,
  side_lengths: [length, width, length, width],
  angles: [90, 90, 90, 90],
});

const r2 = (v) => Math.round(v * 100) / 100;

export const START_SHAPE_SPECS = [
  {
    id: "triangle",
    label: "Треугольник",
    fields: [["base", "Основание", 600], ["height", "Высота", 520]],
    canFrame: true,
    canRound: true,
    limit: ({ base, height }) => Math.min(base, height) / 3,
    build: ({ base, height }) => {
      const leg = Math.hypot(base / 2, height);
      const a = (Math.atan2(height, base / 2) * 180) / Math.PI;
      return { construction_type: "polygon", faces: 3, equilateral: false, side_lengths: [base, r2(leg), r2(leg)], angles: [r2(a), r2(180 - 2 * a), r2(a)] };
    },
    name: (v) => `${tr("Треугольник")} ${v.base}×${v.height}`,
  },
  {
    id: "rect",
    label: "Прямоугольник",
    fields: [["length", "Длина", 1000], ["height", "Высота", 500]],
    canFrame: true,
    canRound: true,
    limit: ({ length, height }) => Math.min(length, height) / 2 - 1,
    build: ({ length, height }) => rect(length, height),
    name: (v) => (v.length === v.height ? `${tr("Квадрат")} ${v.length}×${v.height}` : `${tr("Прямоугольник")} ${v.length}×${v.height}`),
  },
  {
    id: "circle",
    label: "Круг",
    fields: [["d", "Диаметр", 600]],
    canFrame: true,
    // У круга рамка — ширина кольца; без рамки — сплошной диск.
    circle: true,
    canTrunc: true,
    limit: ({ d }) => d / 2 - 1,
    build: ({ d }) => ({ construction_type: "circle", ring_radius_mm: d / 2, width_mm: 0, side_lengths: [], angles: [] }),
    name: (v) => `${tr("Круг")} Ø${v.d}`,
  },
  {
    id: "ellipse",
    label: "Эллипс",
    fields: [["length", "Длина", 1000], ["height", "Высота", 600]],
    canFrame: true,
    limit: ({ length, height }) => Math.min(length, height) / 2 - 1,
    build: ({ length, height }) => ({ construction_type: "ellipse", ellipse_rx_mm: length / 2, ellipse_ry_mm: height / 2, side_lengths: [], angles: [] }),
    name: (v) => `${tr("Эллипс")} ${v.length}×${v.height}`,
  },
  {
    id: "polygon",
    label: "Многоугольник",
    fields: [["n", "Число сторон", 6, { min: 3, max: 64, integer: true }], ["side", "Сторона", 400]],
    canFrame: true,
    canRound: true,
    limit: ({ side }) => side / 2,
    build: ({ n, side }) => ({
      construction_type: "polygon",
      faces: n,
      equilateral: true,
      side_lengths: Array(n).fill(side),
      angles: Array(n).fill(((n - 2) * 180) / n),
    }),
    name: (v) => `${tr("Многоугольник")} ${v.n}×${v.side}`,
  },
  {
    id: "ovoid",
    label: "Яйцо",
    fields: [["width", "Ширина", 600], ["height", "Высота", 900]],
    canFrame: true,
    limit: ({ width, height }) => Math.min(width, height) / 2 - 1,
    build: ({ width, height }) => ({ construction_type: "ovoid", egg_width_mm: width, egg_height_mm: height, egg_sharpness_k: 0.25, side_lengths: [], angles: [] }),
    name: (v) => `${tr("Яйцо")} ${v.width}×${v.height}`,
  },
  {
    id: "zigzag",
    label: "Зигзаг",
    fields: [["side", "Длина звена", 400], ["n", "Число звеньев", 4, { min: 2, max: 40, integer: true }], ["angle", "Угол между звеньями", 120, { min: 10, max: 170 }], ["band", "Ширина полосы", 50]],
    // Звенья поворачивают поочерёдно в разные стороны: угол и 360 − угол.
    build: ({ side, n, angle, band }) => ({
      construction_type: "zigzag",
      side_lengths: Array(n).fill(side),
      angles: Array.from({ length: n - 1 }, (_, i) => (i % 2 ? 360 - angle : angle)),
      width_mm: band,
    }),
    name: (v) => `${tr("Зигзаг")} ${v.n}×${v.side}`,
  },
  {
    id: "snake",
    label: "Змейка",
    fields: [["r", "Радиус дуги", 200], ["n", "Число дуг", 3, { min: 1, max: 20, integer: true }], ["angle", "Угол дуги", 180, { min: 10, max: 270 }], ["band", "Ширина полосы", 50]],
    // Дуги чередуют направление — змейка не накладывается сама на себя.
    build: ({ r, n, angle, band }) => ({
      construction_type: "snake",
      side_lengths: Array(n).fill(r),
      angles: Array.from({ length: n }, (_, i) => (i % 2 ? -angle : angle)),
      width_mm: Math.min(band, r * 2 - 1),
    }),
    name: (v) => `${tr("Змейка")} ${v.n}×R${v.r}`,
  },
];

export const DEFAULT_SHAPE_OPTIONS = { fill: true, w: 50, round: false, radius: 50, trunc: false, part: "1/2" };

// «Часть» усечённого круга: дробь (1/2, 3/4) или угол в градусах (180, 120°).
// Число ≤ 1 — доля круга. → угол дуги в градусах (0 < угол < 360) или null.
export function parseCirclePart(text) {
  const t = String(text ?? "").replace(/°/g, "").replace(/,/g, ".").trim();
  if (!t) return null;
  let deg;
  const m = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (m) deg = (360 * Number(m[1])) / Number(m[2]);
  else {
    const v = Number(t);
    if (!Number.isFinite(v)) return null;
    deg = v <= 1 ? v * 360 : v;
  }
  return deg > 0.01 && deg < 359.99 ? deg : null;
}

// Усечённый круг одной дугой (bulge), симметрично вверх: с заливкой — сектор
// (у половины — полукруг без лишней точки в центре), с рамкой W — дуга-кольцо.
export function truncatedCircle(R, sweepDeg, w = 0) {
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const a0 = ((90 - sweepDeg / 2) * Math.PI) / 180, a1 = ((90 + sweepDeg / 2) * Math.PI) / 180;
  const b = r6(Math.tan((sweepDeg * Math.PI) / 180 / 4));
  const P = (r, a) => ({ x: r6(r * Math.cos(a)), y: r6(r * Math.sin(a)) });
  const Ri = R - w;
  let outer;
  if (w > 0 && Ri > 0) outer = [{ ...P(R, a0), bulge: b }, P(R, a1), { ...P(Ri, a1), bulge: -b }, P(Ri, a0)];
  else if (Math.abs(sweepDeg - 180) < 1e-9) outer = [{ ...P(R, a0), bulge: b }, P(R, a1)];
  else outer = [{ x: 0, y: 0 }, { ...P(R, a0), bulge: b }, P(R, a1)];
  return { construction_type: "custom", custom_contour: { polygons: [{ outer, holes: [] }] }, side_lengths: [], angles: [], filled: true, width_mm: 0 };
}

// Данные фигуры и название с вариантами: { fill, w, round, radius }.
export function buildShape(spec, values, options = {}) {
  const o = { ...DEFAULT_SHAPE_OPTIONS, ...options };
  const limit = spec.limit ? Math.max(0.5, spec.limit(values)) : Infinity;
  let data = spec.build(values);
  let name = spec.name(values);
  if (spec.canRound && o.round && o.radius > 0) {
    data = { ...data, rounded_corners: true, corner_radius_mm: Math.min(o.radius, limit) };
    name += ` R${o.radius}`;
  }
  if (spec.canFrame) {
    const frame = !o.fill && o.w > 0;
    const w = Math.max(0.5, Math.min(o.w, limit));
    if (spec.circle) data = { ...data, width_mm: frame ? w : 0 };
    else data = frame ? { ...data, filled: false, width_mm: w } : { ...data, filled: true };
    if (frame) name += ` ${tr("рамка")} ${o.w}`;
  }
  // Усечённый круг: часть дуги (1/2, 180°…).
  const sweep = spec.canTrunc && o.trunc ? parseCirclePart(o.part) : null;
  if (sweep != null) {
    const R = (Number(data.ring_radius_mm) || 0);
    data = truncatedCircle(R, sweep, Number(data.width_mm) || 0);
    name += ` ${String(o.part).includes("/") ? String(o.part).replace(/\s+/g, "") : `${Math.round(sweep * 100) / 100}°`}`;
  }
  return { data, name };
}
