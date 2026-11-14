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
  { id: "sphere", label: "Люстра-шар", fields: [["W", "Диаметр (длина набора)", 600], ["L", "Диаметр ребра", 600], ["H", "Высота", 600], ["p", "Форма (2 — шар, 1 — ромб, 4 — куб)", 2, { min: 0.5, max: 8 }]] },
  { id: "ceiling", label: "Подвесной потолок", fields: [["W", "Длина набора", 2400], ["L", "Ширина потолка", 1800], ["h0", "Мин. высота панели", 100], ["A", "Размах волны", 250], ["k", "Число волн", 1.5, { min: 0.5, max: 12 }]] },
  { id: "dome", label: "Купол", fields: [["W", "Длина набора", 1200], ["L", "Ширина ребра", 800], ["H", "Высота", 400]] },
  // Ярусы-кольца: стопка плоских колец (или овалов) разного размера по профилю тела вращения.
  { id: "rings", family: "rings", label: "Кольца: шар/диск", fields: [["D", "Диаметр", 500], ["H", "Высота", 500], ["p", "Форма (2 — шар, 1 — ромб, 4 — цилиндр)", 2, { min: 0.5, max: 8 }], ...RING_SHAPE_FIELDS()] },
  { id: "drop", family: "rings", label: "Кольца: капля", fields: [["D", "Диаметр", 400], ["H", "Высота", 700], ...RING_SHAPE_FIELDS()] },
  { id: "bowl", family: "rings", label: "Кольца: купол", fields: [["D", "Диаметр", 600], ["H", "Высота", 350], ...RING_SHAPE_FIELDS()] },
  { id: "barrel", family: "rings", label: "Кольца: бочка", fields: [["D", "Диаметр", 450], ["H", "Высота", 600], ["k", "Выпуклость (0 — цилиндр)", 0.45, { min: 0, max: 0.9 }], ...RING_SHAPE_FIELDS()] },
];
// Группы для выбора в окне и значения по умолчанию, при которых форма работает сразу.
const FORM_META = {
  rings: { group: "Светильники" }, drop: { group: "Светильники" }, bowl: { group: "Светильники" }, barrel: { group: "Светильники" },
  sphere: { group: "Светильники", defaults: { nCross: 5, gap: 40, t: 6 } },
  ceiling: { group: "Потолки", defaults: { t: 12 } },
  wave: { group: "Мебель и декор" }, bench: { group: "Мебель и декор" }, dome: { group: "Мебель и декор" },
};
for (const f of RIB_FORMS) Object.assign(f, FORM_META[f.id]);
export const RIB_GROUPS = ["Светильники", "Потолки", "Мебель и декор"];
export const MATERIAL_THICKNESS = [3, 6, 12, 18];

function RING_SHAPE_FIELDS() { return [["e", "Овальность (1 — круг)", 1, { min: 0.2, max: 1 }], ["tw", "Закрутка, ° (всего)", 0, { min: -720, max: 720, allowNegative: true }]]; }
export const RING_COMMON_FIELDS = [["t", "Толщина кольца", 6], ["gap", "Зазор между кольцами", 14], ["band", "Ширина кольца", 40], ["holes", "Отверстий под стяжки (шт)", 3, { min: 0, max: 12, integer: true }], ["holeD", "Диаметр отверстия", 6]];
export const ribFields = (spec) => [...spec.fields, ...(spec.family === "rings" ? RING_COMMON_FIELDS : RIB_COMMON_FIELDS)];
export const RIB_COMMON_FIELDS = [["t", "Толщина панели", 18], ["gap", "Зазор между панелями", 12], ["band", "Ширина полосы (0 — сплошное)", 0, { min: 0 }], ["nCross", "Поперечных панелей (0 — нет)", 0, { min: 0, max: 30, integer: true }], ["fit", "Допуск паза (на посадку)", 0.3, { min: 0, max: 5 }]];

// Поверхность: top(x, u) и bottom(x, u). Без своей нижней кривой — сплошное ребро
// до пола или полоса шириной band.
const lowerOf = (h, v) => (v.band > 0 ? Math.max(0, h - v.band) : 0);
const TOPS = {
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
const SURFACES = {
  bench: (v) => { const top = TOPS.bench(v); return { top, bottom: (x, u) => lowerOf(top(x, u), v) }; },
  wave: (v) => { const top = TOPS.wave(v); return { top, bottom: (x, u) => lowerOf(top(x, u), v) }; },
  dome: (v) => { const top = TOPS.dome(v); return { top, bottom: (x, u) => lowerOf(top(x, u), v) }; },
  // Люстра-шар: линзовидные рёбра, симметричные вокруг середины высоты (суперэллипсоид).
  sphere: (v) => {
    const c = v.H / 2;
    const half = (x, u) => {
      const a = Math.abs((2 * x) / v.L - 1), b = Math.abs((2 * u) / v.W - 1);
      const q = 1 - Math.pow(a, v.p) - Math.pow(b, v.p);
      return q > 0 ? (v.H / 2) * Math.pow(q, 1 / v.p) : 0;
    };
    return { top: (x, u) => c + half(x, u), bottom: (x, u) => c - half(x, u) };
  },
  // Подвесной потолок: верх плоский (подвес), низ — волна; панели висят вниз.
  ceiling: (v) => {
    const hMax = v.h0 + v.A;
    return { top: () => hMax, bottom: (x, u) => hMax - (v.h0 + (v.A * (1 - Math.cos((2 * Math.PI * v.k * u) / v.W))) / 2) };
  },
};

export const ringCount = (v) => Math.floor((v.H + v.gap) / (v.t + v.gap));
export const ribCount = (v) => Math.floor((v.W + v.gap) / (v.t + v.gap));

export function validateRibs(form, v) {
  const spec = RIB_FORMS.find((f) => f.id === form);
  if (spec?.family === "rings") {
    if (![v.D, v.H, v.t, v.band, v.holeD].every((n) => n > 0) || !(v.gap >= 0) || !(v.e >= 0.2 && v.e <= 1) || !Number.isFinite(v.tw)) return tr("Введите положительное число");
    if (form === "rings" && !(v.p >= 0.5 && v.p <= 8)) return tr("Введите положительное число");
    if (form === "barrel" && !(v.k >= 0 && v.k <= 0.9)) return tr("Введите положительное число");
    if (!Number.isInteger(v.holes) || v.holes < 0 || v.holes > 12) return tr("Целое число от {0} до {1}", 0, 12);
    if (v.holes > 0 && v.band < v.holeD + 6) return tr("Кольцо слишком узкое для отверстия под стяжку");
    const n = ringCount(v);
    if (n < 2) return tr("Высота слишком мала для такой толщины кольца");
    if (n > 200) return tr("Слишком много колец (больше 200): увеличьте толщину или зазор");
    return "";
  }
  const need = [v.W, v.L, v.t];
  if (need.some((n) => !(n > 0)) || !(v.gap >= 0) || !(v.band >= 0)) return tr("Введите положительное число");
  if (form === "dome" && !(v.H > 0)) return tr("Введите положительное число");
  if (form === "bench" && !(v.h0 > 0 && v.B >= 0)) return tr("Введите положительное число");
  if (form === "wave" && !(v.h0 >= 0 && v.A >= 0 && v.k >= 0.5)) return tr("Введите положительное число");
  if (form === "sphere" && !(v.H > 0 && v.p >= 0.5 && v.p <= 8)) return tr("Введите положительное число");
  if (form === "ceiling" && !(v.h0 > 0 && v.A >= 0 && v.k >= 0.5)) return tr("Введите положительное число");
  if (v.nCross > 0 && v.gap < v.t) return tr("С поперечными панелями зазор должен быть не меньше толщины панели");
  const n = ribCount(v);
  if (n < 2) return tr("Длина набора слишком мала для такой толщины панели");
  if (n > 200) return tr("Слишком много панелей (больше 200): увеличьте толщину или зазор");
  return "";
}

const STEPS = 48;

// Контур ребра вдоль своей оси s (0..S): top(s), bottom(s) — верхняя и нижняя кромки.
// slots: [{s0, s1, y}] — пазы в местах пересечения с рёбрами другого направления;
// from "top" — паз открыт сверху (дно на высоте y), "bottom" — открыт снизу (потолок на y).
function ribOutline(top, bottom, S, slots = [], from = "top") {
  const all = [];
  for (let i = 0; i <= STEPS; i++) all.push((S * i) / STEPS);
  const vis = all.filter((s) => top(s) - bottom(s) > 0.5);
  if (vis.length < 2) return null;
  const sa = vis[0], sb = vis[vis.length - 1];
  const inside = slots.filter((k) => k.s0 >= sa && k.s1 <= sb).sort((p, q) => p.s0 - q.s0);
  const edge = (heightOf, cuts) => {
    const pts = [];
    const queue = [...cuts];
    let skipUntil = -1;
    for (const s of vis) {
      while (queue.length && queue[0].s0 <= s) {
        const k = queue.shift();
        pts.push({ x: k.s0, y: heightOf(k.s0) }, { x: k.s0, y: k.y }, { x: k.s1, y: k.y }, { x: k.s1, y: heightOf(k.s1) });
        skipUntil = k.s1;
      }
      if (s > skipUntil) pts.push({ x: s, y: heightOf(s) });
    }
    return pts.map((p) => ({ x: r2(p.x), y: r2(p.y) }));
  };
  const upper = edge(top, from === "top" ? inside : []);
  const lower = edge(bottom, from === "bottom" ? inside : []).reverse();
  const out = [];
  for (const p of [...upper, ...lower]) {
    const last = out[out.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) out.push(p);
  }
  while (out.length > 2 && out[0].x === out[out.length - 1].x && out[0].y === out[out.length - 1].y) out.pop();
  return out.length >= 3 ? out : null;
}

// Продольные рёбра (kind "A", вдоль x) и поперечные (kind "B", вдоль u, nCross штук).
// В каждом пересечении оба ребра получают паз до общей высоты y — рёбра сцепляются.
// Ярусы-кольца: профиль r(s), s = высота/H (0 — низ). Каждое кольцо — овал a×b,
// внутренний овал на band меньше; отверстия под стяжки на середине ширины кольца,
// повёрнутые на -закрутку яруса, чтобы после поворота при сборке встать вертикально.
const RING_PROFILES = {
  rings: (v) => (s) => (v.D / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * s - 1), v.p)), 1 / v.p),
  drop: (v) => (s) => (v.D / 2) * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.6)), 0.85),
  bowl: (v) => (s) => (v.D / 2) * Math.sqrt(Math.max(0, 1 - s * s)),
  barrel: (v) => (s) => (v.D / 2) * (1 - v.k * (2 * s - 1) * (2 * s - 1)),
};
const ellipsePoints = (a, b, n, phase = 0) => Array.from({ length: n }, (_, i) => {
  const th = phase + (2 * Math.PI * i) / n;
  return { x: r2(a * Math.cos(th)), y: r2(b * Math.sin(th)) };
});

function buildRingStack(form, v) {
  const radius = RING_PROFILES[form](v);
  const n = ringCount(v);
  const ribs = [];
  for (let i = 0; i < n; i++) {
    const y = i * (v.t + v.gap);
    const s = (y + v.t / 2) / v.H;
    const R = radius(s);
    if (R < v.band * 0.4 || R < 5) continue;
    const a = R, b = R * v.e;
    const tw = (v.tw * s * Math.PI) / 180;
    const holes = [];
    const ia = a - v.band, ib = b - v.band;
    if (ia > 3 && ib > 3) holes.push(ellipsePoints(ia, ib, 96));
    if (v.holes > 0) {
      const ma = a - v.band / 2, mb = b - v.band / 2;
      for (let k = 0; k < v.holes; k++) {
        const th = (2 * Math.PI * k) / v.holes - tw;
        const cx = ma * Math.cos(th), cy = mb * Math.sin(th);
        holes.push(ellipsePoints(v.holeD / 2, v.holeD / 2, 20).map((p) => ({ x: r2(p.x + cx), y: r2(p.y + cy) })));
      }
    }
    ribs.push({ kind: "R", index: ribs.length + 1, y, twist: tw, outline: ellipsePoints(a, b, 96), holes, height: v.H });
  }
  return { ribs, total: ribs.length, totalCross: 0 };
}

export function buildRibs(form, v) {
  if (RIB_FORMS.find((f) => f.id === form)?.family === "rings") return buildRingStack(form, v);
  const { top, bottom } = SURFACES[form](v);
  const n = ribCount(v);
  const nCross = Math.max(0, Math.floor(v.nCross || 0));
  const fit = Math.max(0, v.fit || 0);
  const aZ = Array.from({ length: n }, (_, i) => i * (v.t + v.gap));
  const bX = Array.from({ length: nCross }, (_, j) => (v.L * (j + 1)) / (nCross + 1) - v.t / 2);
  const floor = (xc, zc) => {
    const h = top(xc, zc), l = bottom(xc, zc);
    return h - l < 1 ? null : (h + l) / 2;
  };
  const ribs = [];
  aZ.forEach((z, i) => {
    const slots = [];
    for (const x of bX) { const y = floor(x + v.t / 2, z + v.t / 2); if (y !== null) slots.push({ s0: x - fit / 2, s1: x + v.t + fit / 2, y }); }
    const outline = ribOutline((x) => top(x, z + v.t / 2), (x) => bottom(x, z + v.t / 2), v.L, slots, "top");
    if (outline) ribs.push({ kind: "A", index: i + 1, z, outline, height: Math.max(...outline.map((p) => p.y)) });
  });
  bX.forEach((x, j) => {
    const slots = [];
    for (const z of aZ) { const y = floor(x + v.t / 2, z + v.t / 2); if (y !== null) slots.push({ s0: z - fit / 2, s1: z + v.t + fit / 2, y }); }
    const outline = ribOutline((u) => top(x + v.t / 2, u), (u) => bottom(x + v.t / 2, u), aZ[n - 1] + v.t, slots, "bottom");
    if (outline) ribs.push({ kind: "B", index: j + 1, x, outline, height: Math.max(...outline.map((p) => p.y)) });
  });
  return { ribs, total: n, totalCross: nCross };
}

// Контур для листа: центр охватывающего прямоугольника в (0,0).
export function ribContour(rib) {
  const xs = rib.outline.map((p) => p.x), ys = rib.outline.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { outer: rib.outline.map((p) => ({ x: r2(p.x - cx), y: r2(p.y - cy) })), holes: (rib.holes || []).map((h) => h.map((p) => ({ x: r2(p.x - cx), y: r2(p.y - cy) }))) };
}
export const ribName = (rib, total, totalCross = 0) => (rib.kind === "R" ? `${tr("Кольцо")} ${rib.index}/${total}` : rib.kind === "B" ? `${tr("Поперечная")} ${rib.index}/${totalCross}` : `${tr("Панель")} ${rib.index}/${total}`);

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

// Спецификация (как в SolidWorks): число деталей, площадь материала, листы.
export function ribSummary(contours, plane) {
  const ringArea = (o) => {
    let a = 0;
    for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; a += p.x * q.y - q.x * p.y; }
    return Math.abs(a) / 2;
  };
  const area = contours.reduce((sum, c) => sum + ringArea(c.outer) - (c.holes || []).reduce((h, r) => h + ringArea(r), 0), 0);
  return { count: contours.length, areaM2: Math.round(area / 1e4) / 100, sheets: packRibs(contours, plane).sheets };
}
