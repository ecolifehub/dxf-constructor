// Фигуры меню «С чего начать» и «+ Фигура»: поля размеров, построение данных
// фигуры и название. Значки — в StartShapes.jsx.
import { tr } from "@/lib/i18n";

const rect = (length, width) => ({
  construction_type: "polygon",
  faces: 4,
  equilateral: false,
  side_lengths: [length, width, length, width],
  angles: [90, 90, 90, 90],
});

const r2 = (v) => Math.round(v * 100) / 100;

// «Ширина контура» W — кант внутрь от контура (как «Ширина (W)» в габаритах):
// фигура строится контуром с этим кантом. W = 0 — сплошная пластина.
const W = ["w", "Ширина контура (W)", 50, { min: 0 }];
const kant = (data, w, maxW) => (w > 0
  ? { ...data, filled: false, width_mm: Math.max(0.5, Math.min(w, maxW)) }
  : { ...data, filled: true });

export const START_SHAPE_SPECS = [
  {
    id: "triangle",
    label: "Треугольник",
    fields: [["base", "Основание", 600], ["height", "Высота", 520], W],
    build: ({ base, height, w }) => {
      const leg = Math.hypot(base / 2, height);
      const a = (Math.atan2(height, base / 2) * 180) / Math.PI;
      return kant({ construction_type: "polygon", faces: 3, equilateral: false, side_lengths: [base, r2(leg), r2(leg)], angles: [r2(a), r2(180 - 2 * a), r2(a)] }, w, Math.min(base, height) / 3);
    },
    name: (v) => `${tr("Треугольник")} ${v.base}×${v.height}`,
  },
  {
    id: "square",
    label: "Квадрат",
    fields: [["side", "Сторона", 500], W],
    build: ({ side, w }) => kant(rect(side, side), w, side / 2 - 1),
    name: (v) => `${tr("Квадрат")} ${v.side}×${v.side}`,
  },
  {
    id: "rect",
    label: "Прямоугольник",
    fields: [["length", "Длина", 1000], ["height", "Высота", 400], W],
    build: ({ length, height, w }) => kant(rect(length, height), w, Math.min(length, height) / 2 - 1),
    name: (v) => `${tr("Прямоугольник")} ${v.length}×${v.height}`,
  },
  {
    id: "rounded",
    label: "Скруглённый прямоугольник",
    fields: [["length", "Длина", 800], ["height", "Высота", 400], ["radius", "Радиус углов", 50], W],
    build: ({ length, height, radius, w }) => kant({ ...rect(length, height), rounded_corners: true, corner_radius_mm: Math.min(radius, Math.min(length, height) / 2) }, w, Math.min(length, height) / 2 - 1),
    name: (v) => `${tr("Скруглённый прямоугольник")} ${v.length}×${v.height} R${v.radius}`,
  },
  {
    id: "circle",
    label: "Круг",
    fields: [["d", "Диаметр", 600], W],
    // У круга кант — ширина кольца; W = 0 — сплошной диск.
    build: ({ d, w }) => ({ construction_type: "circle", ring_radius_mm: d / 2, width_mm: Math.min(w, d / 2 - 1), side_lengths: [], angles: [] }),
    name: (v) => `${tr("Круг")} Ø${v.d}`,
  },
  {
    id: "ring",
    frameAlways: true,
    label: "Кольцо",
    fields: [["d", "Наружный диаметр", 1000], ["w", "Ширина контура (W)", 50]],
    build: ({ d, w }) => ({ construction_type: "circle", ring_radius_mm: d / 2, width_mm: Math.min(w, d / 2), side_lengths: [], angles: [] }),
    name: (v) => `${tr("Кольцо")} Ø${v.d}×${v.w}`,
  },
  {
    id: "ellipse",
    label: "Эллипс",
    fields: [["length", "Длина", 1000], ["height", "Высота", 600], W],
    build: ({ length, height, w }) => kant({ construction_type: "ellipse", ellipse_rx_mm: length / 2, ellipse_ry_mm: height / 2, side_lengths: [], angles: [] }, w, Math.min(length, height) / 2 - 1),
    name: (v) => `${tr("Эллипс")} ${v.length}×${v.height}`,
  },
  {
    id: "polygon",
    label: "Многоугольник",
    fields: [["n", "Число сторон", 6, { min: 3, max: 64, integer: true }], ["side", "Сторона", 400], W],
    build: ({ n, side, w }) => kant({
      construction_type: "polygon",
      faces: n,
      equilateral: true,
      side_lengths: Array(n).fill(side),
      angles: Array(n).fill(((n - 2) * 180) / n),
    }, w, side / 2),
    name: (v) => `${tr("Многоугольник")} ${v.n}×${v.side}`,
  },
  {
    id: "frame",
    frameAlways: true,
    label: "Рамка",
    fields: [["length", "Длина", 1000], ["height", "Высота", 600], ["band", "Ширина контура (W)", 40]],
    build: ({ length, height, band }) => ({ ...rect(length, height), filled: false, width_mm: Math.min(band, Math.min(length, height) / 2 - 1) }),
    name: (v) => `${tr("Рамка")} ${v.length}×${v.height}`,
  },
  {
    id: "ovoid",
    label: "Яйцо",
    fields: [["width", "Ширина", 600], ["height", "Высота", 900], W],
    build: ({ width, height, w }) => kant({ construction_type: "ovoid", egg_width_mm: width, egg_height_mm: height, egg_sharpness_k: 0.25, side_lengths: [], angles: [] }, w, Math.min(width, height) / 2 - 1),
    name: (v) => `${tr("Яйцо")} ${v.width}×${v.height}`,
  },
  {
    id: "zigzag",
    label: "Зигзаг",
    band: true,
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
    band: true,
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

// Метка рамки на значке: у фигуры есть поле «Ширина контура (W)» — её можно
// сделать рамкой (кантом внутрь) или оставить сплошной.
export const hasFrameField = (shape) => shape.fields.some(([k]) => k === "w" || k === "band") && !shape.band;
// «optional» — рамку включают галочкой на значке (поле W), «always» — фигура
// всегда рамка (кольцо, рамка), null — рамки нет (зигзаг, змейка: W — полоса).
export const frameKind = (shape) => (shape.frameAlways ? "always" : hasFrameField(shape) ? "optional" : null);
// Фигура для окна размеров: без галочки рамки поле W убирается, W = 0 — сплошная.
export function shapeWithFrame(shape, frameOn) {
  if (frameKind(shape) !== "optional" || frameOn) return shape;
  return { ...shape, fields: shape.fields.filter(([k]) => k !== "w"), build: (v) => shape.build({ ...v, w: 0 }) };
}

