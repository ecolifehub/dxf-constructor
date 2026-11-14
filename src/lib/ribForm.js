// Форма из панелей: набор параллельных рёбер (как параметрическая скамья).
// Поверхность top(x, u): x — вдоль ребра (0..L), u — вдоль набора (0..W).
// Каждое ребро — сечение этой поверхности: сплошное (до пола) или полоса
// шириной band вдоль верхней кривой. Чистая математика, без three.
import { tr } from "@/lib/i18n";

const r2 = (v) => Math.round(v * 100) / 100;
const smooth = (v) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

export const RIB_FORMS = [
  { id: "bench", label: "Скамья-волна", fields: [["W", "Длина набора", 1800], ["L", "Глубина ребра", 700], ["h0", "Высота сиденья", 420], ["B", "Высота спинки", 480]] },
  { id: "wave", label: "Волна", fields: [["W", "Длина набора", 1800], ["L", "Глубина ребра", 500], ["h0", "Мин. высота", 120], ["A", "Размах волны", 300], ["k", "Число волн", 2, { min: 0.5, max: 12 }]] },
  { id: "dome", label: "Купол", fields: [["W", "Длина набора", 1200], ["L", "Ширина ребра", 800], ["H", "Высота", 400]] },
];
export const RIB_COMMON_FIELDS = [["t", "Толщина панели", 18], ["gap", "Зазор между панелями", 12], ["band", "Ширина полосы (0 — сплошное)", 0, { min: 0 }]];

const SURFACES = {
  bench: (v) => (x, u) => {
    const s = u / v.W;
    const back = v.B * Math.sin(Math.PI * Math.pow(s, 0.75));
    return v.h0 + back * smooth((x - 0.55 * v.L) / (0.45 * v.L));
  },
  wave: (v) => (x, u) => v.h0 + (v.A * (1 - Math.cos((2 * Math.PI * v.k * u) / v.W))) / 2,
  dome: (v) => (x, u) => {
    const a = (2 * x) / v.L - 1, b = (2 * u) / v.W - 1;
    return v.H * Math.sqrt(Math.max(0, 1 - a * a - b * b));
  },
};

export const ribCount = (v) => Math.floor((v.W + v.gap) / (v.t + v.gap));

export function validateRibs(form, v) {
  const need = [v.W, v.L, v.t];
  if (need.some((n) => !(n > 0)) || !(v.gap >= 0) || !(v.band >= 0)) return tr("Введите положительное число");
  if (form === "dome" && !(v.H > 0)) return tr("Введите положительное число");
  if (form === "bench" && !(v.h0 > 0 && v.B >= 0)) return tr("Введите положительное число");
  if (form === "wave" && !(v.h0 >= 0 && v.A >= 0 && v.k >= 0.5)) return tr("Введите положительное число");
  const n = ribCount(v);
  if (n < 2) return tr("Длина набора слишком мала для такой толщины панели");
  if (n > 200) return tr("Слишком много панелей (больше 200): увеличьте толщину или зазор");
  return "";
}

const STEPS = 48;

// Контур одного ребра в координатах (x вдоль, y вверх), левый нижний угол — в (0,0).
function ribOutline(top, u, v) {
  const pts = [];
  for (let i = 0; i <= STEPS; i++) {
    const x = (v.L * i) / STEPS;
    const h = top(x, u);
    if (h > 0.5) pts.push({ x, h });
  }
  if (pts.length < 2) return null;
  const upper = pts.map((p) => ({ x: r2(p.x), y: r2(p.h) }));
  const lowerOf = (p) => (v.band > 0 ? Math.max(0, p.h - v.band) : 0);
  const lower = pts.map((p) => ({ x: r2(p.x), y: r2(lowerOf(p)) })).reverse();
  const out = [];
  for (const p of [...upper, ...lower]) {
    const last = out[out.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) out.push(p);
  }
  while (out.length > 2 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
  return out.length >= 3 ? out : null;
}

export function buildRibs(form, v) {
  const top = SURFACES[form](v);
  const n = ribCount(v);
  const ribs = [];
  for (let i = 0; i < n; i++) {
    const z = i * (v.t + v.gap);
    const outline = ribOutline(top, z + v.t / 2, v);
    if (!outline) continue;
    ribs.push({ index: i + 1, z, outline, height: Math.max(...outline.map((p) => p.y)) });
  }
  return { ribs, total: n };
}

// Контур для листа: центр охватывающего прямоугольника в (0,0).
export function ribContour(rib) {
  const xs = rib.outline.map((p) => p.x), ys = rib.outline.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { outer: rib.outline.map((p) => ({ x: r2(p.x - cx), y: r2(p.y - cy) })), holes: [] };
}
export const ribName = (rib, total) => `${tr("Панель")} ${rib.index}/${total}`;

// Раскладка панелей рядами по листам (как нестинг в Grasshopper/Fusion):
// слева направо, сверху вниз; не влезло — следующий лист правее с зазором.
// Возвращает смещения центров панелей и число листов.
export function packRibs(contours, plane = { width: 1222, height: 2444 }, gap = 10) {
  const W = Number(plane.width) || 1222, H = Number(plane.height) || 2444;
  const boxOf = (c) => {
    const xs = c.outer.map((p) => p.x), ys = c.outer.map((p) => p.y);
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const offsets = [];
  let sheet = 0, x = 0, y = 0, rowH = 0;
  const place = (box) => {
    if (x > 0 && x + box.w > W) { x = 0; y += rowH + gap; rowH = 0; }
    if (y > 0 && y + box.h > H) { sheet += 1; x = 0; y = 0; rowH = 0; }
    const cx = sheet * (W + 200) - W / 2 + x + box.w / 2;
    const cy = H / 2 - y - box.h / 2;
    x += box.w + gap;
    rowH = Math.max(rowH, box.h);
    return { offsetX: Math.round(cx), offsetY: Math.round(cy) };
  };
  for (const c of contours) offsets.push(place(boxOf(c)));
  return { offsets, sheets: sheet + 1 };
}
