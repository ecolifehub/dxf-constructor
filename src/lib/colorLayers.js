// Многоцветная модель → слои по цветам в DXF (и перья в PLT).
// Цвет фигуры (или объекта рисунка) → слой «COL_ИМЯ» и ближайший цвет AutoCAD
// (ACI, группа 62 — R12 не знает true color). Одноцветная модель — как раньше,
// в слое 0.
import { DEFAULT_FIGURE_COLOR } from "./figureColors";

export const COLOR_LAYER_PREFIX = "COL_";

// Палитра фигур — понятные имена и подобранные ACI.
const NAMED = {
  "#3b82f6": ["BLUE", 5],
  "#06b6d4": ["CYAN", 4],
  "#22c55e": ["GREEN", 3],
  "#facc15": ["YELLOW", 2],
  "#f97316": ["ORANGE", 30],
  "#ef4444": ["RED", 1],
  "#ec4899": ["PINK", 6],
  "#a855f7": ["PURPLE", 200],
  "#cbd5e1": ["GRAY", 9],
  "#111827": ["BLACK", 7],
};
// Основные цвета ACI для произвольного цвета (ближайший по RGB).
const ACI_RGB = [
  [1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255],
  [7, 0, 0, 0], [8, 128, 128, 128], [9, 192, 192, 192], [30, 255, 127, 0], [200, 170, 0, 255],
];

export function normColor(c) {
  const s = String(c || DEFAULT_FIGURE_COLOR).trim().toLowerCase();
  const m = s.match(/^#?([0-9a-f]{6})$/) || s.match(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (!m) return DEFAULT_FIGURE_COLOR;
  return m.length === 2 ? `#${m[1]}` : `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`;
}

export function colorLayer(color) {
  const hex = normColor(color);
  if (NAMED[hex]) return { name: COLOR_LAYER_PREFIX + NAMED[hex][0], aci: NAMED[hex][1], hex };
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  let best = ACI_RGB[0], bestD = Infinity;
  for (const c of ACI_RGB) {
    const d = (c[1] - r) ** 2 + (c[2] - g) ** 2 + (c[3] - b) ** 2;
    if (d < bestD) { bestD = d; best = c; }
  }
  return { name: COLOR_LAYER_PREFIX + hex.slice(1).toUpperCase(), aci: best[0], hex };
}

// Больше одного цвета — модель многоцветная (пустой цвет = цвет по умолчанию).
export const isMulticolor = (colors) => new Set(colors.map(normColor)).size > 1;
