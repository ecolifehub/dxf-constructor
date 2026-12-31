// Форма из панелей: набор параллельных рёбер (как параметрическая скамья).
// Поверхность top(x, u): x — вдоль ребра (0..L), u — вдоль набора (0..W).
// Каждое ребро — сечение этой поверхности: сплошное (до пола) или полоса
// шириной band вдоль верхней кривой. Чистая математика, без three.
import { tr } from "@/lib/i18n";
import { tessellateContour } from "@/lib/contourArcs";
import { meshBounds, sliceLoops, loopsToRegions } from "@/lib/meshSlice";
import { subtractRegions } from "@/lib/polygonDifference";

const r2 = (v) => Math.round(v * 100) / 100;
const smooth = (v) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

export const RIB_FORMS = [
  // Клетка, как перегородки в ящике для вина: две группы плоских деталей с пазами вполовину высоты,
  // детали входят друг в друга. Размеры считаются от ячеек: сколько ячеек и какого размера.
  { id: "crate", family: "crate", label: "Клетка (шип-паз)", fields: [["nx", "Ячеек вдоль", 4, { min: 1, max: 20, integer: true }], ["nz", "Ячеек поперёк", 3, { min: 1, max: 20, integer: true }], ["L", "Общая длина", 800], ["W", "Общая ширина", 600], ["H", "Высота", 300]] },
  // Своя 3D-модель из файла (STL / OBJ / 3MF): режется параллельными срезами (стоячие панели) или горизонтальными слоями.
  { id: "mesh", family: "mesh", label: "Своя 3D модель (STL/OBJ/3MF)", fields: [["S", "Размер по длинной стороне", 600], ["n", "Число срезов", 20, { min: 2, max: 200, integer: true }]] },
  // Шип-паз в перпендикулярных плоскостях: плита («мама», сквозные пазы) и рёбра («папа», шипы входят в пазы).
  { id: "tenon", family: "tenon", label: "Шип-паз: плита и рёбра", fields: [["n", "Рёбер (папа)", 3, { min: 1, max: 30, integer: true }], ["L", "Длина плиты (мама)", 600], ["W", "Ширина плиты", 300], ["H", "Высота рёбер над плитой", 200], ["k", "Шипов на ребре", 3, { min: 1, max: 8, integer: true }], ["wt", "Ширина шипа", 40]] },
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
  crate: { group: "Базовые конструкции", defaults: { t: 9, tw: 9 } },
  tenon: { group: "Базовые конструкции", defaults: { t: 9, tb: 9 } },
  mesh: { group: "Базовые конструкции", defaults: { t: 6, up: 3, dir: 1 } },
  rings: { group: "Светильники" }, drop: { group: "Светильники" }, bowl: { group: "Светильники" }, barrel: { group: "Светильники" },
  sphere: { group: "Светильники", defaults: { nCross: 5, gap: 40, t: 6 } },
  ceiling: { group: "Потолки", defaults: { t: 12 } },
  wave: { group: "Мебель и декор" }, bench: { group: "Мебель и декор" }, dome: { group: "Мебель и декор" },
};
for (const f of RIB_FORMS) Object.assign(f, FORM_META[f.id]);
export const RIB_GROUPS = ["Базовые конструкции", "Светильники", "Потолки", "Мебель и декор"];
export const MATERIAL_THICKNESS = [3, 4, 5, 6, 8, 9, 10, 12, 15, 16, 18, 20, 21, 24, 25, 30];

function RING_SHAPE_FIELDS() { return [["e", "Овальность (1 — круг)", 1, { min: 0.2, max: 1 }], ["tw", "Закрутка, ° (всего)", 0, { min: -720, max: 720, allowNegative: true }]]; }
export const RING_COMMON_FIELDS = [["t", "Толщина кольца", 6], ["gap", "Зазор между кольцами", 14], ["band", "Ширина кольца", 40], ["holes", "Отверстий под стяжки (шт)", 3, { min: 0, max: 12, integer: true }], ["holeD", "Диаметр отверстия", 6]];
export const CRATE_COMMON_FIELDS = [["cx", "Размер ячейки вдоль", 100], ["cz", "Размер ячейки поперёк", 100], ["t", "Толщина перегородок", 9], ["tw", "Толщина внешних стенок", 9, { min: 0 }], ["outer", "Внешние стенки (1 — да, 0 — нет)", 1, { min: 0, max: 1, integer: true }], ["fit", "Допуск паза (на посадку)", 0.3, { min: 0, max: 5 }]];
export const TENON_COMMON_FIELDS = [["t", "Толщина рёбер (папа)", 9], ["tb", "Толщина плиты (мама)", 9], ["fit", "Допуск паза (на посадку)", 0.3, { min: 0, max: 5 }]];
export const MESH_COMMON_FIELDS = [["t", "Толщина среза (материал)", 6], ["up", "Вертикаль модели (1 — X, 2 — Y, 3 — Z)", 3, { min: 1, max: 3, integer: true }], ["dir", "Срезы: 1, 2 — стоячие панели вдоль 1-й / 2-й оси, 0 — горизонтальные слои, 3 — вафельная сетка", 1, { min: 0, max: 3, integer: true }], ["nb", "Срезов поперёк (сетка)", 10, { min: 2, max: 200, integer: true }], ["fit", "Допуск паза (на посадку)", 0.3, { min: 0, max: 5 }]];
export const ribFields = (spec) => [...spec.fields, ...(spec.family === "mesh" ? MESH_COMMON_FIELDS : spec.family === "rings" ? RING_COMMON_FIELDS : spec.family === "crate" ? CRATE_COMMON_FIELDS : spec.family === "tenon" ? TENON_COMMON_FIELDS : RIB_COMMON_FIELDS)];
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

export function validateRibs(form, v, ctx = {}) {
  const spec = RIB_FORMS.find((f) => f.id === form);
  if (spec?.family === "mesh") {
    if (!ctx.mesh) return tr("Загрузите 3D-файл (STL, OBJ или 3MF)");
    if (![v.S, v.t].every((x) => x > 0)) return tr("Введите положительное число");
    if (!Number.isInteger(v.n) || v.n < 2 || v.n > 200) return tr("Целое число от {0} до {1}", 2, 200);
    if (!Number.isInteger(v.up) || v.up < 1 || v.up > 3 || !Number.isInteger(v.dir) || v.dir < 0 || v.dir > 3) return tr("Целое число от {0} до {1}", 0, 3);
    const m = meshDims(ctx.mesh, v);
    if (v.dir === 3) {
      if (!Number.isInteger(v.nb) || v.nb < 2 || v.nb > 200) return tr("Целое число от {0} до {1}", 2, 200);
      if (!(v.fit >= 0 && v.fit <= 5)) return tr("Введите положительное число");
      if (m.D / v.n < v.t + 1 || m.L / v.nb < v.t + 1) return tr("Срезы перекрываются: уменьшите число срезов или толщину");
      return "";
    }
    const span = v.dir === 0 ? m.H : m.D;
    if (span < v.t * 1.5) return tr("Модель слишком тонкая для такой толщины среза");
    if ((span - v.t) / (v.n - 1) < v.t) return tr("Срезы перекрываются: уменьшите число срезов или толщину");
    return "";
  }
  if (spec?.family === "tenon") {
    if (![v.L, v.W, v.H, v.wt, v.t, v.tb].every((x) => x > 0) || !(v.fit >= 0 && v.fit <= 5)) return tr("Введите положительное число");
    if (!Number.isInteger(v.n) || v.n < 1 || v.n > 30) return tr("Целое число от {0} до {1}", 1, 30);
    if (!Number.isInteger(v.k) || v.k < 1 || v.k > 8) return tr("Целое число от {0} до {1}", 1, 8);
    if ((v.L - v.n * v.t) / (v.n + 1) < 2) return tr("Рёбра не помещаются на плите: уменьшите число или толщину");
    if ((v.W - v.k * v.wt) / (v.k + 1) < 2) return tr("Шипы не помещаются на ребре: уменьшите число или ширину шипа");
    return "";
  }
  if (spec?.family === "crate") {
    if (![v.H, v.t].every((n) => n > 0) || !(v.fit >= 0 && v.fit <= 5)) return tr("Введите положительное число");
    if (![v.nx, v.nz].every((n) => Number.isInteger(n) && n >= 1 && n <= 20)) return tr("Целое число от {0} до {1}", 1, 20);
    if (Number.isFinite(v.tw) && v.tw < 0) return tr("Введите положительное число");
    if (v.outer === 0 && v.nx === 1 && v.nz === 1) return tr("Нужны внешние стенки или хотя бы две ячейки");
    const c = crateCells(v);
    if (!(c.cx > 0) || !(c.cz > 0)) return Number.isFinite(c.cx) && Number.isFinite(c.cz) ? tr("Общий размер слишком мал для такого числа ячеек и толщины") : tr("Введите положительное число");
    if (v.H < 4 * v.fit + 2) return tr("Высота слишком мала для пазов");
    return "";
  }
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

// ---------- Номера на деталях: 7-сегментные цифры, прорезаются сквозь деталь ----------
const GLYPH = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg", A: "abcefg", b: "cdefg" };
function digitRects(label, h) {
  const dw = 0.6 * h, s = 0.18 * h, g = 0.1 * h, sp = 0.3 * h;
  const seg = {
    a: [s + g, h - s, dw - s - g, h], b: [dw - s, h / 2 + g, dw, h - s - g], c: [dw - s, s + g, dw, h / 2 - g],
    d: [s + g, 0, dw - s - g, s], e: [0, s + g, s, h / 2 - g], f: [0, h / 2 + g, s, h - s - g], g: [s + g, h / 2 - s / 2, dw - s - g, h / 2 + s / 2],
  };
  const chars = [...String(label)].filter((c) => GLYPH[c]);
  const rects = [];
  chars.forEach((c, i) => { for (const k of GLYPH[c]) { const [x0, y0, x1, y1] = seg[k]; const dx = i * (dw + sp); rects.push([x0 + dx, y0, x1 + dx, y1]); } });
  return { rects, w: Math.max(0, chars.length * dw + (chars.length - 1) * sp) };
}
function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
// Ищет свободное место для номера (ближе к anchor): рамка цифр целиком внутри детали,
// вне отверстий, без вершин контуров внутри рамки. Возвращает кольца-прорези или [].
function numberHoles(outer, holes, label, h, anchor) {
  const { rects, w } = digitRects(label, h);
  if (!rects.length) return [];
  const pad = 2;
  const hw = w / 2 + pad, hh = h / 2 + pad;
  const xs = outer.map((p) => p.x), ys = outer.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const step = Math.max(2, h * 0.6);
  const cands = [];
  for (let y = y0 + hh; y <= y1 - hh; y += step) for (let x = x0 + hw; x <= x1 - hw; x += step) cands.push([x, y]);
  cands.sort((p, q) => Math.hypot(p[0] - anchor[0], p[1] - anchor[1]) - Math.hypot(q[0] - anchor[0], q[1] - anchor[1]));
  const allVerts = [...outer, ...holes.flat()];
  for (const [cx, cy] of cands.slice(0, 4000)) {
    const bx0 = cx - hw, bx1 = cx + hw, by0 = cy - hh, by1 = cy + hh;
    if (allVerts.some((p) => p.x > bx0 && p.x < bx1 && p.y > by0 && p.y < by1)) continue;
    const probes = [[cx, cy]];
    for (let i = 0; i <= 4; i++) { const fx = bx0 + ((bx1 - bx0) * i) / 4, fy = by0 + ((by1 - by0) * i) / 4; probes.push([fx, by0], [fx, by1], [bx0, fy], [bx1, fy]); }
    if (probes.every(([px, py]) => inPoly(outer, px, py) && !holes.some((hole) => inPoly(hole, px, py)))) {
      const ox = cx - w / 2, oy = cy - h / 2;
      return rects.map(([ax, ay, bx, by]) => [{ x: r2(ox + ax), y: r2(oy + ay) }, { x: r2(ox + bx), y: r2(oy + ay) }, { x: r2(ox + bx), y: r2(oy + by) }, { x: r2(ox + ax), y: r2(oy + by) }]);
    }
  }
  return [];
}

// ---------- Ярусы-кольца ----------
function buildRingStack(form, v, opts = {}) {
  const radius = RING_PROFILES[form](v);
  const n = ringCount(v);
  const rings = [];
  for (let i = 0; i < n; i++) {
    const y = i * (v.t + v.gap);
    const s = (y + v.t / 2) / v.H;
    const R = radius(s);
    if (R < v.band * 0.4 || R < 5) continue;
    rings.push({ y, s, a: R, b: R * v.e });
  }
  const ribs = [];
  const numH = Math.min(10, Math.max(5, v.band * 0.3));
  rings.forEach((ring, ri) => {
    const { a, b, y, s } = ring;
    const tw = (v.tw * s * Math.PI) / 180;
    const ia = a - v.band, ib = b - v.band;
    const hasInner = ia > 3 && ib > 3;
    const ma = a - v.band / 2, mb = b - v.band / 2;
    const holeAngles = Array.from({ length: v.holes }, (_, k) => (2 * Math.PI * k) / v.holes - tw);
    const tie = holeAngles.map((th) => {
      const cx = ma * Math.cos(th), cy = mb * Math.sin(th);
      return ellipsePoints(v.holeD / 2, v.holeD / 2, 20).map((p) => ({ x: r2(p.x + cx), y: r2(p.y + cy) }));
    });
    const outline = ellipsePoints(a, b, 96);
    const holes = [...(hasInner ? [ellipsePoints(ia, ib, 96)] : []), ...tie];
    const digits = opts.numbers ? numberHoles(outline, holes, String(ri + 1), numH, [0, -mb]) : [];
    ribs.push({ kind: "R", index: ri + 1, y, twist: tw, height: v.H, outline, holes: [...holes, ...digits], ellipse: { a, b, ia: hasInner ? ia : 0, ib: hasInner ? ib : 0 } });
  });
  return { ribs, total: rings.length, totalCross: 0 };
}

// Лишние точки на прямых кромках (шаг выборки) убираем: у клетки контур — чистый прямоугольник с пазами.
function dropCollinear(poly) {
  const out = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n];
    if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > 1e-9) out.push(b);
  }
  return out.length >= 3 ? out : poly;
}

// Номер на панели: продольные — цифры, поперечные — буква «b» и цифры. Ближе к середине детали.
function addPanelNumbers(ribs) {
  for (const rib of ribs) {
    const xs = rib.outline.map((p) => p.x), ys = rib.outline.map((p) => p.y);
    const hh = Math.min(10, Math.max(5, (Math.max(...ys) - Math.min(...ys)) * 0.12));
    const anchor = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    rib.holes = [...rib.holes, ...numberHoles(rib.outline, rib.holes, (rib.kind === "B" ? "b" : "") + rib.index, hh, anchor)];
  }
}

// Клетка — как перегородки в ящике для вина. Внешний контур (4 стенки) считается отдельно от внутренних
// перегородок: у стенок своя толщина (tw, пусто — как t) и свой раскрой — на листе они лежат отдельно.
// Размер ячейки в свету c, число ячеек n: общий размер = 2·стенка + n·c + (n−1)·перегородка.
export const CRATE_OUTER = "Внешний контур";
export const CRATE_INNER = "Внутренние перегородки";
// Толщина внешней стенки; 0 — стенок нет (outer = 0).
export const crateWall = (v) => (v.outer === 0 ? 0 : v.tw > 0 ? v.tw : v.t);
export const crateSpan = (n, c, v) => 2 * crateWall(v) + n * c + (n - 1) * v.t;
export const crateCellOf = (total, n, v) => (total - 2 * crateWall(v) - (n - 1) * v.t) / n;
// Размер ячейки в свету: задан cx/cz — берём его, иначе считаем из общей длины L / ширины W.
export function crateCells(v) {
  const cell = (c, total, n) => (c > 0 ? c : total > 0 && n > 0 ? crateCellOf(total, n, v) : NaN);
  return { cx: cell(v.cx, v.L, v.nx), cz: cell(v.cz, v.W, v.nz) };
}
export const crateDims = (v) => {
  const { cx, cz } = crateCells(v);
  return { L: crateSpan(v.nx, cx, v), W: crateSpan(v.nz, cz, v) };
};

// Детали одной оси по порядку: стенка, перегородки, стенка (pos — начало, thick — толщина).
function crateAxis(n, c, v) {
  const tw = crateWall(v), t = v.t;
  const parts = [];
  if (tw > 0) parts.push({ pos: 0, thick: tw, wall: true });
  for (let j = 1; j < n; j++) parts.push({ pos: tw + j * c + (j - 1) * t, thick: t, wall: false });
  if (tw > 0) parts.push({ pos: tw + n * c + (n - 1) * t, thick: tw, wall: true });
  return parts;
}

// Продольные детали (вдоль x, по оси z) и поперечные (вдоль z, по оси x). В каждом пересечении у продольной
// паз сверху до половины высоты, у поперечной — снизу до половины: детали входят друг в друга. Ширина паза =
// толщина пересекающей детали + допуск.
function buildCrate(rawV, opts = {}) {
  const { cx, cz } = crateCells(rawV);
  const v = { ...rawV, cx, cz };
  const { L, W } = crateDims(v);
  const fit = Math.max(0, v.fit || 0);
  const mid = v.H / 2;
  const top = () => v.H, bottom = () => 0;
  const slotsFor = (others, span) => others.map((q) => ({ s0: Math.max(0, q.pos - fit / 2), s1: Math.min(span, q.pos + q.thick + fit / 2), y: mid }));
  const xs = crateAxis(v.nx, cx, v), zs = crateAxis(v.nz, cz, v);
  const walls = (list) => list.filter((q) => q.wall).length;
  const ribs = [];
  const add = (kind, list, others, span, from, titleWall, titleInner) => {
    const count = { wall: walls(list), inner: list.length - walls(list) };
    const seen = { wall: 0, inner: 0 };
    list.forEach((q, i) => {
      const outline = ribOutline(top, bottom, span, slotsFor(others, span), from);
      if (!outline) return;
      const key = q.wall ? "wall" : "inner";
      seen[key] += 1;
      const title = q.wall ? titleWall : titleInner;
      ribs.push({
        kind, index: i + 1, [kind === "A" ? "z" : "x"]: q.pos, t: q.thick, title, group: q.wall ? CRATE_OUTER : CRATE_INNER,
        name: `${tr(title)} ${seen[key]}/${count[key]}`, outline: dropCollinear(outline), holes: [], height: v.H,
      });
    });
  };
  add("A", zs, xs, L, "top", "Стенка внешняя вдоль", "Перегородка вдоль");
  add("B", xs, zs, W, "bottom", "Стенка внешняя поперёк", "Перегородка поперёк");
  if (opts.numbers) addPanelNumbers(ribs);
  return { ribs, total: zs.length, totalCross: xs.length };
}

// ---------- Шип-паз: плита («мама») и рёбра («папа») ----------
export const TENON_PLATE = "Плита (мама)";
export const TENON_RIBS = "Рёбра (папа)";
// Плита L×W со сквозными пазами и n одинаковых рёбер W×H с k шипами на нижней кромке; шип длиной в толщину плиты
// проходит сквозь паз заподлицо. Рёбра стоят поперёк плиты (по оси x равномерно), шипы — по её ширине.
// Паз шире шипа на допуск fit. У плиты и рёбер своя толщина (tb, t) — могут быть из разных материалов, раскрой раздельный.
export const tenonLayout = (v) => {
  const g = (v.L - v.n * v.t) / (v.n + 1);
  const m = (v.W - v.k * v.wt) / (v.k + 1);
  return {
    xs: Array.from({ length: v.n }, (_, i) => g * (i + 1) + v.t * i),   // начало ребра по длине плиты
    us: Array.from({ length: v.k }, (_, j) => m * (j + 1) + v.wt * j),  // начало шипа вдоль ребра
  };
};
function buildTenon(v, opts = {}) {
  const fit = Math.max(0, v.fit || 0);
  const { xs, us } = tenonLayout(v);
  // Ребро (папа): прямоугольник W×H, шипы вниз на толщину плиты.
  const rib = [{ x: 0, y: 0 }];
  for (const u of us) rib.push({ x: r2(u), y: 0 }, { x: r2(u), y: -v.tb }, { x: r2(u + v.wt), y: -v.tb }, { x: r2(u + v.wt), y: 0 });
  rib.push({ x: v.W, y: 0 }, { x: v.W, y: v.H }, { x: 0, y: v.H });
  // Плита (мама): прямоугольник L×W, паз под каждый шип каждого ребра (ось y плиты — зеркало оси вдоль ребра).
  const holes = [];
  for (const x0 of xs) for (const u of us) {
    const xa = r2(x0 - fit / 2), xb = r2(x0 + v.t + fit / 2), ya = r2(v.W - u - v.wt - fit / 2), yb = r2(v.W - u + fit / 2);
    holes.push([{ x: xa, y: ya }, { x: xb, y: ya }, { x: xb, y: yb }, { x: xa, y: yb }]);
  }
  const ribs = [{ kind: "P", index: 1, t: v.tb, title: TENON_PLATE, group: TENON_PLATE, name: tr(TENON_PLATE), outline: [{ x: 0, y: 0 }, { x: v.L, y: 0 }, { x: v.L, y: v.W }, { x: 0, y: v.W }], holes, height: v.tb }];
  xs.forEach((x, i) => ribs.push({ kind: "B", index: i + 1, x: r2(x), y0: v.tb, t: v.t, title: TENON_RIBS, group: TENON_RIBS, name: `${tr("Ребро (папа)")} ${i + 1}/${v.n}`, outline: rib.map((p) => ({ ...p })), holes: [], height: v.tb + v.H }));
  if (opts.numbers) addPanelNumbers(ribs);
  return { ribs, total: 1, totalCross: v.n };
}

// Размеры модели в мм после масштаба (по длинной стороне S) и выбора осей.
export function meshDims(mesh, v) {
  const b = meshBounds(mesh);
  const k = v.S / (Math.max(...b.size) || 1);
  const up = v.up - 1;
  const hz = [0, 1, 2].filter((a) => a !== up);
  const dir = v.dir === 3 ? 1 : v.dir;                              // сетка: 1-е направление — как «панели вдоль 1-й оси»
  const slice = dir === 0 ? up : hz[dir - 1];
  const other = dir === 0 ? hz : [hz[dir === 1 ? 1 : 0]];
  return { k, b, up, hz, slice, other, H: b.size[up] * k, D: b.size[slice] * k, L: dir === 0 ? Math.max(b.size[hz[0]], b.size[hz[1]]) * k : b.size[other[0]] * k };
}

// Отрезки материала на вертикали x = X: [[y0, y1], …] (чётно-нечётное правило по всем контурам).
function verticalRuns(regions, X) {
  const ys = [];
  for (const r of regions) for (const ring of [r.outer, ...(r.holes || [])]) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if ((a.x > X) !== (b.x > X)) ys.push(a.y + ((X - a.x) * (b.y - a.y)) / (b.x - a.x));
    }
  }
  ys.sort((p, q) => p - q);
  const runs = [];
  for (let i = 0; i + 1 < ys.length; i += 2) runs.push([ys[i], ys[i + 1]]);
  return runs;
}

// Паз от y внутри материала до кромки: вверх (up) или вниз. Кромка ищется на оси паза и на его сторонах
// (кромка бывает наклонной), но не дальше соседнего куска материала — иначе паз прорезал бы его.
function slotRect(regions, X, w, y, up) {
  let edge = y, limit = up ? Infinity : -Infinity;
  for (const x of [X - w / 2, X, X + w / 2]) {
    const runs = verticalRuns(regions, x);
    const k = runs.findIndex(([a, b]) => a <= y && y <= b);
    if (k < 0) continue;
    if (up) { edge = Math.max(edge, runs[k][1]); if (runs[k + 1]) limit = Math.min(limit, runs[k + 1][0]); }
    else { edge = Math.min(edge, runs[k][0]); if (runs[k - 1]) limit = Math.max(limit, runs[k - 1][1]); }
  }
  const far = up ? Math.min(edge + 1, limit - 0.05) : Math.max(edge - 1, limit + 0.05);
  const [y0, y1] = up ? [y, far] : [far, y];
  const x0 = r2(X - w / 2), x1 = r2(X + w / 2);
  return { outer: [{ x: x0, y: r2(y0) }, { x: x1, y: r2(y0) }, { x: x1, y: r2(y1) }, { x: x0, y: r2(y1) }], holes: [] };
}

// Вафельная сетка из своей модели (как Waffle в Grasshopper): стоячие срезы в двух направлениях.
// На каждом пересечении общий отрезок материала делится пополам: у продольных паз сверху до середины,
// у поперечных — снизу до середины; ширина паза = толщина + допуск. Детали сцепляются без клея.
function buildMeshWaffle(v, opts) {
  const mesh = opts.mesh;
  const m = meshDims(mesh, v);
  const sA = m.slice, sB = m.other[0];
  const fit = Math.max(0, v.fit || 0), w = v.t + fit;
  const minRun = Math.max(3, 2 * fit + 2);
  const nudge = (ax) => m.b.size[ax] * 7.3e-6;
  // Срезы по середине своих шагов: края модели не дают обрезков.
  const cA = Array.from({ length: v.n }, (_, i) => (m.D * (i + 0.5)) / v.n);
  const cB = Array.from({ length: v.nb }, (_, j) => (m.L * (j + 0.5)) / v.nb);
  const cut = (sliceAx, alongAx, c) => {
    const loops = sliceLoops(mesh, sliceAx, m.b.min[sliceAx] + c / m.k + nudge(sliceAx));
    const P = (sliceAx + 1) % 3, Q = (sliceAx + 2) % 3;
    const map = (pt) => {
      const ax = { [P]: pt.x, [Q]: pt.y };
      return { x: r2((ax[alongAx] - m.b.min[alongAx]) * m.k), y: r2((ax[m.up] - m.b.min[m.up]) * m.k) };
    };
    return loopsToRegions(loops, 1 / (m.k * m.k)).map((r) => ({ outer: r.outer.map(map), holes: r.holes.map((h) => h.map(map)) })).filter((r) => r.outer.length >= 3);
  };
  const A = cA.map((c) => cut(sA, sB, c));                         // x вдоль 2-й оси (L), y — вверх
  const B = cB.map((c) => cut(sB, sA, c));                         // x вдоль 1-й оси (D), y — вверх
  const cutA = A.map(() => []), cutB = B.map(() => []);
  let slots = 0;
  A.forEach((ra, i) => B.forEach((rb, j) => {
    if (!ra.length || !rb.length) return;
    const runsA = verticalRuns(ra, cB[j]), runsB = verticalRuns(rb, cA[i]);
    for (const [a0, a1] of runsA) for (const [b0, b1] of runsB) {
      const y0 = Math.max(a0, b0), y1 = Math.min(a1, b1);
      if (y1 - y0 < minRun) continue;
      const mid = (y0 + y1) / 2;
      cutA[i].push(slotRect(ra, cB[j], w, mid, true));
      cutB[j].push(slotRect(rb, cA[i], w, mid, false));
      slots += 1;
    }
  }));
  let failed = 0;
  const notch = (regions, cutters) => {
    if (!cutters.length) return regions;
    try { return subtractRegions(regions, cutters).map((r) => ({ outer: r.outer.map((p) => ({ x: r2(p.x), y: r2(p.y) })), holes: (r.holes || []).map((h) => h.map((p) => ({ x: r2(p.x), y: r2(p.y) }))) })); } catch { failed += 1; return regions; }
  };
  const ribs = [];
  const push = (kind, regs, i, n, pos, label) => regs.forEach((reg, k) => {
    ribs.push({
      kind, index: ribs.filter((r) => r.kind === kind).length + 1, ...(kind === "A" ? { z: r2(pos) } : { x: r2(pos) }),
      outline: reg.outer, holes: reg.holes, name: `${tr(label)} ${i + 1}/${n}${regs.length > 1 ? `.${k + 1}` : ""}`,
      height: Math.max(...reg.outer.map((p) => p.y)),
    });
  });
  A.forEach((ra, i) => push("A", notch(ra, cutA[i]), i, v.n, cA[i] - v.t / 2, "Срез"));
  B.forEach((rb, j) => push("B", notch(rb, cutB[j]), j, v.nb, cB[j] - v.t / 2, "Поперечный срез"));
  const nA = ribs.filter((r) => r.kind === "A").length;
  return { ribs, total: nA, totalCross: ribs.length - nA, dims: { L: m.L, W: m.D }, slots, slotFailed: failed };
}

function buildMesh(v, opts) {
  if (v.dir === 3) return buildMeshWaffle(v, opts);
  const mesh = opts.mesh;
  const m = meshDims(mesh, v);
  const n = v.n;
  const span = v.dir === 0 ? m.H : m.D;
  const pitch = (span - v.t) / (n - 1);
  const ribs = [];
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const pos = i * pitch;                                        // низ среза (мм от края модели)
    // Плоскость чуть сдвигается (~0,01 мм): в CAD-моделях грани лежат на «круглых» координатах, и сечение точно по грани теряет контур.
    const d = m.b.min[m.slice] + (pos + v.t / 2) / m.k + m.b.size[m.slice] * 7.3e-6;           // плоскость сечения в единицах файла
    const loops = sliceLoops(mesh, m.slice, d);
    const A = (m.slice + 1) % 3, B = (m.slice + 2) % 3;           // оси петель
    const regions = loopsToRegions(loops, 1 / (m.k * m.k));
    regions.forEach((reg, j) => {
      // Петли даны в осях (A, B); панели: x — горизонталь, y — вертикаль (стоячие) или оба горизонтальны (слои).
      const map = (pt) => {
        const ax = { [A]: pt.x, [B]: pt.y };
        if (v.dir === 0) {
          const hx = m.hz[0], hy = m.hz[1];
          return { x: r2((ax[hx] - (m.b.min[hx] + m.b.max[hx]) / 2) * m.k), y: r2((ax[hy] - (m.b.min[hy] + m.b.max[hy]) / 2) * m.k) };
        }
        return { x: r2((ax[m.other[0]] - m.b.min[m.other[0]]) * m.k), y: r2((ax[m.up] - m.b.min[m.up]) * m.k) };
      };
      const outline = reg.outer.map(map);
      const holes = reg.holes.map((h) => h.map(map));
      if (outline.length < 3) return;
      idx += 1;
      const name = `${tr("Срез")} ${i + 1}/${n}${regions.length > 1 ? `.${j + 1}` : ""}`;
      const base = { index: idx, outline, holes, name, height: v.dir === 0 ? pos + v.t : Math.max(...outline.map((p) => p.y)) };
      ribs.push(v.dir === 0 ? { kind: "R", y: pos, twist: 0, ...base } : { kind: "A", z: pos, ...base });
    });
  }
  return { ribs, total: ribs.length, totalCross: 0, dims: v.dir === 0 ? { L: m.L, W: m.L } : { L: m.L, W: m.D } };
}

export function buildRibs(form, v, opts = {}) {
  if (RIB_FORMS.find((f) => f.id === form)?.family === "mesh") return buildMesh(v, opts);
  if (RIB_FORMS.find((f) => f.id === form)?.family === "crate") return buildCrate(v, opts);
  if (RIB_FORMS.find((f) => f.id === form)?.family === "tenon") return buildTenon(v, opts);
  if (RIB_FORMS.find((f) => f.id === form)?.family === "rings") return buildRingStack(form, v, opts);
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
    if (outline) ribs.push({ kind: "A", index: i + 1, z, outline, holes: [], height: Math.max(...outline.map((p) => p.y)) });
  });
  bX.forEach((x, j) => {
    const slots = [];
    for (const z of aZ) { const y = floor(x + v.t / 2, z + v.t / 2); if (y !== null) slots.push({ s0: z - fit / 2, s1: z + v.t + fit / 2, y }); }
    const outline = ribOutline((u) => top(x + v.t / 2, u), (u) => bottom(x + v.t / 2, u), aZ[n - 1] + v.t, slots, "bottom");
    if (outline) ribs.push({ kind: "B", index: j + 1, x, outline, holes: [], height: Math.max(...outline.map((p) => p.y)) });
  });
  if (opts.numbers) addPanelNumbers(ribs);
  return { ribs, total: n, totalCross: nCross };
}

// Контур для листа: центр охватывающего прямоугольника в (0,0).
export function ribContour(rib) {
  const xs = rib.outline.map((p) => p.x), ys = rib.outline.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const sh = (p) => ({ x: r2(p.x - cx), y: r2(p.y - cy) });
  return { outer: rib.outline.map(sh), holes: (rib.holes || []).map((h) => h.map(sh)), ellipse: rib.ellipse || null, group: rib.group || null };
}
export const ribName = (rib, total, totalCross = 0) => {
  if (rib.name) return rib.name;
  if (rib.kind === "R") return `${tr("Кольцо")} ${rib.index}/${total}`;
  if (rib.title) return `${tr(rib.title)} ${rib.index}/${rib.kind === "B" ? totalCross : total}`;
  return rib.kind === "B" ? `${tr("Поперечная")} ${rib.index}/${totalCross}` : `${tr("Панель")} ${rib.index}/${total}`;
};

// Раскладка: слева направо, сверху вниз; не влезло — следующий лист правее с зазором.
// nest: целые кольца (овалы) вкладываются соосно в пустую середину больших — цепочкой;
// вложенная деталь стоит в центре своей внешней и не занимает места на листе.
// Возвращает смещения центров деталей, число листов и число вложенных.
export function packRibs(contours, plane = { width: 1222, height: 2444 }, gap = 10, opts = {}) {
  const W = Number(plane.width) || 1222, H = Number(plane.height) || 2444;
  const NEST_MARGIN = 6;
  const bbox = (c) => {
    const xs = c.outer.map((p) => p.x), ys = c.outer.map((p) => p.y);
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  // Кто в кого вложен: жадно от крупных к мелким, в самое тесное подходящее окно.
  const parent = new Array(contours.length).fill(-1);
  if (opts.nest) {
    const order = contours.map((c, i) => i).filter((i) => contours[i].ellipse).sort((p, q) => contours[q].ellipse.a - contours[p].ellipse.a);
    const windows = [];
    for (const i of order) {
      const e = contours[i].ellipse;
      let best = -1;
      windows.forEach((w, k) => {
        if (w.ia - NEST_MARGIN >= e.a && w.ib - NEST_MARGIN >= e.b && (best < 0 || w.ia * w.ib < windows[best].ia * windows[best].ib)) best = k;
      });
      if (best >= 0) { parent[i] = windows[best].owner; windows.splice(best, 1); }
      if (e.ia > 0) windows.push({ owner: i, ia: e.ia, ib: e.ib });
    }
  }
  const root = (i) => { let r = i; while (parent[r] >= 0) r = parent[r]; return r; };
  const offsets = new Array(contours.length);
  let sheet = 0, x = 0, y = 0, rowH = 0, placed = false;
  // Группы (внешний контур / внутренние перегородки) — отдельный раскрой: каждая с нового листа.
  const groupOrder = [...new Set(contours.map((c) => c.group ?? ""))];
  for (const g of groupOrder) {
    if (placed) { sheet += 1; x = 0; y = 0; rowH = 0; placed = false; }
    contours.forEach((c, i) => {
      if ((c.group ?? "") !== g || parent[i] >= 0) return;
      const box = bbox(c);
      if (x > 0 && x + box.w > W) { x = 0; y += rowH + gap; rowH = 0; }
      if (y > 0 && y + box.h > H) { sheet += 1; x = 0; y = 0; rowH = 0; }
      offsets[i] = { offsetX: Math.round(sheet * (W + 200) - W / 2 + x + box.w / 2), offsetY: Math.round(H / 2 - y - box.h / 2) };
      x += box.w + gap;
      rowH = Math.max(rowH, box.h);
      placed = true;
    });
  }
  contours.forEach((_, i) => { if (parent[i] >= 0) offsets[i] = offsets[root(i)]; });
  return { offsets, sheets: sheet + 1, nested: parent.filter((p) => p >= 0).length };
}

// Спецификация (как в SolidWorks): число деталей, площадь материала, листы.
export function ribSummary(contours, plane, opts = {}) {
  const ringArea = (o) => {
    let a = 0;
    for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; a += p.x * q.y - q.x * p.y; }
    return Math.abs(a) / 2;
  };
  const areaOf = (list) => list.reduce((sum, c) => sum + ringArea(c.outer) - (c.holes || []).reduce((h, r) => h + ringArea(r), 0), 0);
  const packed = packRibs(contours, plane, 10, opts);
  const tooBig = contours.filter((c) => {
    const xs = c.outer.map((p) => p.x), ys = c.outer.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    return w > plane.width || h > plane.height;
  }).length;
  // Раскрой по группам (внешний контур отдельно): у каждой свои детали, площадь и листы.
  const names = [...new Set(contours.map((c) => c.group).filter(Boolean))];
  const groups = names.length > 1 ? names.map((g) => {
    const sub = contours.filter((c) => c.group === g);
    return { group: g, count: sub.length, areaM2: Math.round(areaOf(sub) / 1e4) / 100, sheets: packRibs(sub, plane, 10, opts).sheets };
  }) : [];
  return { count: contours.length, areaM2: Math.round(areaOf(contours) / 1e4) / 100, sheets: packed.sheets, nested: packed.nested, tooBig, groups };
}

// ---------- Правки отдельных деталей в готовом проекте ----------
// Деталь: удалить, скрыть, обрезать с торцов (панели продольные/поперечные). Ключ детали — вид+номер.
export const ribKey = (rib) => `${rib.kind}${rib.index}`;
export function ribBounds(rib) {
  const xs = rib.outline.map((p) => p.x), ys = rib.outline.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// Отсечение многоугольника вертикальной прямой (Sutherland–Hodgman): dir 1 — оставить x ≥ X, −1 — x ≤ X.
function clipX(poly, X, dir) {
  const inside = (p) => (dir > 0 ? p.x >= X : p.x <= X);
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i], prev = poly[(i + poly.length - 1) % poly.length];
    const cut = () => ({ x: X, y: r2(prev.y + ((cur.y - prev.y) * (X - prev.x)) / (cur.x - prev.x)) });
    if (inside(cur)) {
      if (!inside(prev)) out.push(cut());
      out.push(cur);
    } else if (inside(prev)) out.push(cut());
  }
  return out;
}

// Обрезка торцов детали: left/right — сколько отрезать слева/справа (мм вдоль детали). null — обрезка съедает деталь.
export function trimRib(rib, left = 0, right = 0) {
  if (!(left > 0) && !(right > 0)) return rib;
  const b = ribBounds(rib);
  const x0 = b.minX + Math.max(0, left), x1 = b.maxX - Math.max(0, right);
  if (x1 - x0 < 2) return null;
  let poly = clipX(rib.outline, x0, 1);
  poly = clipX(poly, x1, -1);
  poly = dropCollinear(poly.filter((p, i, a) => !(i && p.x === a[i - 1].x && p.y === a[i - 1].y)));
  if (poly.length < 3) return null;
  // Прорези номера остаются, только если целиком в оставшейся части.
  const holes = (rib.holes || []).filter((h) => h.every((p) => p.x > x0 + 0.5 && p.x < x1 - 0.5));
  return { ...rib, outline: poly, holes, trim: { left: Math.max(0, left), right: Math.max(0, right) } };
}

// Применить правки к списку деталей: удалённые убираются, обрезанные обрезаются, скрытые помечаются.
// overrides: { [ключ]: { deleted, hidden, trimL, trimR } }. Возвращает { ribs, deleted, errors }.
export function applyRibOverrides(ribs, overrides = {}) {
  const out = [];
  let deleted = 0;
  const errors = [];
  for (const rib of ribs) {
    const ov = overrides[ribKey(rib)];
    if (!ov) { out.push(rib); continue; }
    if (ov.deleted) { deleted += 1; continue; }
    let r = ov.outline ? { ...rib, outline: ov.outline, holes: ov.holes || [], edited: true } : rib;
    if (ov.trimL > 0 || ov.trimR > 0) {
      r = trimRib(r, ov.trimL, ov.trimR);
      if (!r) { errors.push(ribKey(rib)); r = rib; }
    }
    out.push(ov.hidden ? { ...r, hidden: true } : r);
  }
  return { ribs: out, deleted, errors };
}

// ---------- Синхронизация с листом ----------
// Детали на листе можно править в «Рисовании» и «2D модель» (удалить, обрезать, подвинуть, повернуть); при возврате
// в конструктор сопоставляем формы контуров на листе с деталями модели и переносим различия в правки.
// regions: [{ outer, holes, figId? }] — замкнутые области листа в координатах листа (могут быть повёрнуты на 90°·k).
// Возвращает { overrides, deleted, edited, extras, figIds }: figIds — фигуры листа, которые соответствуют деталям модели.
const SYNC_TOL = 0.35;
const gridKey = (x, y) => `${Math.round(x / SYNC_TOL)},${Math.round(y / SYNC_TOL)}`;
const flat = (pts) => tessellateContour(pts || [], 5).map((p) => ({ x: p.x, y: p.y }));
const rot90 = (p, k) => { let { x, y } = p; for (let i = 0; i < k; i++) [x, y] = [-y, x]; return { x, y }; };
const bboxOf = (pts) => {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};

// Лучшее совмещение контура листа с деталью: поворот на k·90° и сдвиг по краям/центру габарита.
function alignRegion(outline, region) {
  const rb = bboxOf(outline);
  const rset = new Set();
  for (const p of outline) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) rset.add(gridKey(p.x + dx * SYNC_TOL, p.y + dy * SYNC_TOL));
  let best = null;
  for (let k = 0; k < 4; k++) {
    const pts = region.map((p) => rot90(p, k));
    const b = bboxOf(pts);
    const xs = [[b.minX, rb.minX], [b.maxX, rb.maxX], [(b.minX + b.maxX) / 2, (rb.minX + rb.maxX) / 2]];
    const ys = [[b.minY, rb.minY], [b.maxY, rb.maxY], [(b.minY + b.maxY) / 2, (rb.minY + rb.maxY) / 2]];
    for (const [ax, tx] of xs) for (const [ay, ty] of ys) {
      const dx = tx - ax, dy = ty - ay;
      let hit = 0;
      for (const p of pts) if (rset.has(gridKey(p.x + dx, p.y + dy))) hit++;
      const score = hit / Math.max(outline.length, pts.length);
      if (!best || score > best.score) best = { score, k, dx, dy };
    }
  }
  return best;
}

export function syncRibsWithSheet(ribs, regions = []) {
  const prepped = regions.map((r) => ({ ...r, ring: flat(r.outer), holeRings: (r.holes || []).map(flat) })).filter((r) => r.ring.length >= 3);
  const area = (pts) => Math.abs(pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p.x * q.y - q.x * p.y; }, 0)) / 2;
  const usedRib = new Set(), usedReg = new Set();
  const overrides = {};
  const figIds = new Set();
  let edited = 0;
  const assign = (i, j, al) => {
    usedRib.add(i); usedReg.add(j);
    const rib = ribs[i], reg = prepped[j];
    if (reg.figId != null) figIds.add(reg.figId);
    if (!al) return;
    const same = al.score >= 0.98 && reg.ring.length === rib.outline.length;
    if (same) return;
    const map = (p) => { const q = rot90(p, al.k); return { x: r2(q.x + al.dx), y: r2(q.y + al.dy) }; };
    overrides[ribKey(rib)] = { outline: reg.ring.map(map), holes: reg.holeRings.map((h) => h.map(map)) };
    edited += 1;
  };
  // 1) Фигуры, помеченные ключом детали (ribKey): соответствие точное, даже у одинаковых деталей.
  prepped.forEach((reg, j) => {
    if (!reg.ribKey) return;
    const i = ribs.findIndex((r) => ribKey(r) === reg.ribKey);
    if (i < 0 || usedRib.has(i)) return;
    assign(i, j, alignRegion(ribs[i].outline, reg.ring));
  });
  // 2) Остальные — по форме (после «Применить к модели» метки теряются; одинаковые детали взаимозаменяемы).
  const pairs = [];
  ribs.forEach((rib, i) => {
    if (usedRib.has(i)) return;
    const rb = bboxOf(rib.outline);
    const rMax = Math.max(rb.maxX - rb.minX, rb.maxY - rb.minY), rA = area(rib.outline);
    prepped.forEach((reg, j) => {
      if (usedReg.has(j)) return;
      const gb = bboxOf(reg.ring);
      const gMax = Math.max(gb.maxX - gb.minX, gb.maxY - gb.minY);
      // Правка только уменьшает деталь: контур листа не крупнее детали и не мельче трети.
      if (gMax > rMax * 1.02 + 1 || gMax < rMax * 0.3 || area(reg.ring) > rA * 1.02 + 1) return;
      const al = alignRegion(rib.outline, reg.ring);
      if (al && al.score >= 0.34) pairs.push({ i, j, al });
    });
  });
  pairs.sort((a, b) => b.al.score - a.al.score);
  for (const pr of pairs) {
    if (usedRib.has(pr.i) || usedReg.has(pr.j)) continue;
    assign(pr.i, pr.j, pr.al);
  }
  let deleted = 0;
  ribs.forEach((rib, i) => { if (!usedRib.has(i)) { overrides[ribKey(rib)] = { deleted: true }; deleted += 1; } });
  return { overrides, deleted, edited, extras: prepped.length - usedReg.size, figIds: [...figIds] };
}

// ---------- Подпись детали ----------
// Номер детали — надпись листа («Текст»), закреплённая на фигуре: в DXF/PLT не попадает. Место подписи — точка внутри
// материала (вне отверстий и пазов) с наибольшим запасом до кромок: у кольца это середина обода, у плиты — между пазами.
// contour — { outer, holes } вокруг центра детали. Возвращает { x, y, clearance } в координатах детали.
export function labelSpot(contour) {
  const rings = [contour.outer, ...(contour.holes || [])];
  const b = bboxOf(contour.outer);
  const w = b.maxX - b.minX, h = b.maxY - b.minY;
  const step = Math.max(0.5, Math.min(w, h) / 28);
  const edgeDist = (px, py, a, c) => {
    const dx = c.x - a.x, dy = c.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0;
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  };
  let best = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, clearance: 0 };
  for (let y = b.minY + step / 2; y < b.maxY; y += step) {
    for (let x = b.minX + step / 2; x < b.maxX; x += step) {
      if (!inPoly(contour.outer, x, y) || (contour.holes || []).some((hole) => inPoly(hole, x, y))) continue;
      let d = Infinity;
      for (const ring of rings) for (let i = 0; i < ring.length; i++) d = Math.min(d, edgeDist(x, y, ring[i], ring[(i + 1) % ring.length]));
      if (d > best.clearance) best = { x: r2(x), y: r2(y), clearance: r2(d) };
    }
  }
  return best;
}

// Номера деталей после «Разделить»: каждый номер — в `edge` мм от края своей
// детали (текст размера size не ближе edge к контуру), а среди таких мест —
// как можно дальше от номеров соседних деталей, чтобы не налезали друг на друга.
// contours — [{ outer, holes }] в общих координатах. Возвращает
// [{ x, y, size, clearance }] в тех же координатах.
export function spreadLabelSpots(contours, edge = 10, scale = 1) {
  const e = Math.max(0, Number(edge) || 0);
  const k = Number(scale) > 0 ? Number(scale) : 1;
  const edgeDist = (px, py, a, c) => {
    const dx = c.x - a.x, dy = c.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0;
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  };
  const info = contours.map((ct) => {
    const outer = ct.outer || [];
    const holes = ct.holes || [];
    const rings = [outer, ...holes];
    const b = bboxOf(outer);
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    const step = Math.max(0.5, Math.min(Math.max(w, h) / 60, Math.max(Math.min(w, h) / 12, 0.5)));
    const pts = [];
    let best = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, clearance: 0 };
    for (let y = b.minY + step / 2; y < b.maxY; y += step) {
      for (let x = b.minX + step / 2; x < b.maxX; x += step) {
        if (!inPoly(outer, x, y) || holes.some((hole) => inPoly(hole, x, y))) continue;
        let d = Infinity;
        for (const ring of rings) for (let i = 0; i < ring.length; i++) d = Math.min(d, edgeDist(x, y, ring[i], ring[(i + 1) % ring.length]));
        pts.push({ x, y, clearance: d });
        if (d > best.clearance) best = { x, y, clearance: d };
      }
    }
    const maxC = best.clearance;
    // Высота цифры: не больше 40 мм, и чтобы с отступом e от края поместилась.
    let size = Math.min(40, Math.max(6, Math.floor(maxC * 1.2)));
    if (maxC - e > 3) size = Math.min(size, Math.max(6, Math.floor(2 * (maxC - e))));
    // «Масштаб номеров»: множитель к подобранной высоте.
    size = Math.max(1, Math.round(size * k * 10) / 10);
    const need = e + size / 2;
    let cands = pts.filter((p) => p.clearance >= need);
    if (!cands.length) cands = [best];
    else {
      const band = cands.filter((p) => p.clearance <= need + Math.max(step * 1.5, 2));
      if (band.length) cands = band;
    }
    return { cands, best, size };
  });
  const pos = info.map((it) => it.best);
  for (let pass = 0; pass < 3; pass++) {
    info.forEach((it, i) => {
      let pick = pos[i], score = -1;
      for (const c of it.cands) {
        let m = Infinity;
        for (let j = 0; j < pos.length; j++) if (j !== i) m = Math.min(m, Math.hypot(c.x - pos[j].x, c.y - pos[j].y));
        if (m === Infinity) m = c.clearance;
        if (m > score + 1e-6) { score = m; pick = c; }
      }
      pos[i] = pick;
    });
  }
  return pos.map((p, i) => ({ x: r2(p.x), y: r2(p.y), clearance: r2(p.clearance), size: info[i].size }));
}
