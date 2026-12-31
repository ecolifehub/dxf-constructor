// Фигуры меню «С чего начать» и «+ Фигура»: поля размеров, построение данных
// фигуры и название. Значки — в StartShapes.jsx.
// Варианты фигуры задаются в окне размеров (как в левой панели):
//  - «Залить» — сплошная пластина; снять — рамка с кантом W внутрь;
//  - «Скруглить углы» — радиус углов (прямоугольник, треугольник, многоугольник);
//    отрицательный радиус — скругление внутрь (дуга с центром в вершине);
//  - «Скосить углы» — срез углов на заданное расстояние.
// Квадрат, скруглённый прямоугольник и рамка — это тот же прямоугольник,
// кольцо — круг без заливки.
import { tr } from "@/lib/i18n";
import { filletVertex } from "@/lib/drawShapes";
import { getContours } from "@/lib/dxfHoles";
import { setFigureFill } from "@/lib/figureFill";
import { gearOutline, rackOutline, circlePoints } from "@/lib/gears";
import { solveTriangle, triangleData, triangleInradius } from "@/lib/triangle";

const rect = (length, width) => ({
  construction_type: "polygon",
  faces: 4,
  equilateral: false,
  side_lengths: [length, width, length, width],
  angles: [90, 90, 90, 90],
});

const r2 = (v) => Math.round(v * 100) / 100;
// Стороны и углы треугольника по варианту (null — равнобедренный по основанию и высоте).
export function triangleOf(v, o = {}) {
  const kind = o.triKind || "iso";
  if (kind === "equi") return solveTriangle({ a: v.side, b: v.side, c: v.side }, ["a", "b", "c"]);
  if (kind === "scalene") return solveTriangle(v, ["a", "b", "c"]);
  if (kind === "free") return solveTriangle(v, o.triLocks || ["a", "b", "alpha"]);
  return null;
}

// Поля фигуры с учётом варианта (у треугольника — свои у каждого).
export function specFields(spec, o = {}) {
  if (!spec.kinds) return spec.fields;
  const k = spec.kinds.find((x) => x.id === (o.triKind || "iso")) || spec.kinds[0];
  return k.fields;
}

const customData = (outer, holes = []) => ({ construction_type: "custom", custom_contour: { polygons: [{ outer, holes }] }, side_lengths: [], angles: [], filled: true, width_mm: 0 });

export const START_SHAPE_SPECS = [
  {
    id: "triangle",
    label: "Треугольник",
    // Варианты (kind): равнобедренный — основание и высота; равносторонний —
    // сторона; разносторонний — три стороны; произвольный — любые 3
    // закреплённые величины (стороны и прилегающие углы), остальное считается.
    kinds: [
      { id: "iso", label: "Равнобедренный", fields: [["base", "Основание", 600], ["height", "Высота", 520]] },
      { id: "equi", label: "Равносторонний", fields: [["side", "Сторона", 600]] },
      { id: "scalene", label: "Разносторонний", fields: [["a", "Основание a", 600], ["b", "Левая сторона b", 450], ["c", "Правая сторона c", 500]] },
      {
        id: "free", label: "Произвольный", free: true,
        fields: [["a", "Основание a", 600], ["b", "Левая сторона b", 450], ["c", "Правая сторона c", 500], ["alpha", "Угол α (слева, a–b)", 60, { max: 179.9 }], ["beta", "Угол β (справа, a–c)", 50, { max: 179.9 }], ["gamma", "Угол γ (вверху, b–c)", 70, { max: 179.9 }]],
        locks: ["a", "b", "alpha"],
      },
    ],
    fields: [["base", "Основание", 600], ["height", "Высота", 520]],
    canFrame: true,
    canRound: true,
    limit: (v, o) => {
      const t = triangleOf(v, o);
      return t && !t.error ? triangleInradius(t) * 0.9 : Math.min(v.base || 0, v.height || 0) / 3;
    },
    build: (v, o) => {
      const t = triangleOf(v, o);
      if (t && !t.error) return triangleData(t);
      const { base, height } = v;
      const leg = Math.hypot(base / 2, height);
      const a = (Math.atan2(height, base / 2) * 180) / Math.PI;
      return { construction_type: "polygon", faces: 3, equilateral: false, side_lengths: [base, r2(leg), r2(leg)], angles: [r2(a), r2(180 - 2 * a), r2(a)] };
    },
    name: (v, o) => {
      const kind = (o && o.triKind) || "iso";
      const t = triangleOf(v, o);
      if (kind === "equi") return `${tr("Треугольник")} ${v.side}`;
      if (t && !t.error && kind !== "iso") return `${tr("Треугольник")} ${r2(t.a)}×${r2(t.b)}×${r2(t.c)}`;
      return `${tr("Треугольник")} ${v.base}×${v.height}`;
    },
  },
  {
    id: "rect",
    label: "Прямоугольник",
    fields: [["length", "Длина", 1000], ["height", "Высота", 500]],
    canFrame: true,
    canRound: true,
    limit: ({ length, height }) => Math.min(length, height) / 2 - 1,
    // «Вырезать углы»: прямоугольные вырезы по углам (развёртка коробки).
    canCornerCut: true,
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
    // «Вписать в окружность»: вместо стороны — диаметр, сторона считается.
    canInscribe: true,
    canCornerCut: (v) => Number(v.n) === 4,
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
    id: "star",
    label: "Звезда",
    fields: [["n", "Число лучей", 5, { min: 3, max: 50, integer: true }], ["d", "Диаметр по вершинам", 800], ["di", "Внутренний диаметр", 400]],
    canFrame: true,
    canRound: true,
    // Скругление/скос — всех углов или только наружных вершин (лучей).
    star: true,
    limit: ({ d, di }) => Math.min(d, di) / 6,
    build: ({ n, d, di }) => {
      const pts = [];
      for (let i = 0; i < 2 * n; i++) {
        const r = (i % 2 ? Math.min(di, d * 0.999) : d) / 2, a = Math.PI / 2 + (i * Math.PI) / n;
        pts.push({ x: Math.round(r * Math.cos(a) * 1e6) / 1e6, y: Math.round(r * Math.sin(a) * 1e6) / 1e6 });
      }
      return { construction_type: "custom", custom_contour: { polygons: [{ outer: pts, holes: [] }] }, side_lengths: [], angles: [], filled: true, width_mm: 0 };
    },
    name: (v) => `${tr("Звезда")} ${v.n}×Ø${v.d}`,
  },
  {
    id: "rack",
    label: "Зубчатая рейка",
    fields: [["m", "Модуль", 5, { min: 0.2, max: 100 }], ["n", "Число зубьев", 20, { min: 1, max: 1000, integer: true }], ["angle", "Угол зацепления", 20, { min: 10, max: 30 }], ["h", "Высота основания", 30]],
    build: ({ m, n, angle, h }) => customData(rackOutline({ m, n, angle, h }).outer),
    name: (v) => `${tr("Зубчатая рейка")} m${v.m} z${v.n}`,
  },
  {
    id: "gear",
    label: "Шестерня",
    fields: [["m", "Модуль", 5, { min: 0.2, max: 100 }], ["z", "Число зубьев", 24, { min: 6, max: 400, integer: true }], ["angle", "Угол зацепления", 20, { min: 10, max: 30 }], ["bore", "Отверстие Ø (0 — нет)", 20, { min: 0 }]],
    build: ({ m, z, angle, bore }) => {
      const g = gearOutline({ m, z, angle });
      const holes = bore > 0 && bore / 2 < g.rf - 0.5 ? [circlePoints(bore)] : [];
      return customData(g.outer, holes);
    },
    name: (v) => `${tr("Шестерня")} m${v.m} z${v.z}${v.bore > 0 ? ` Ø${v.bore}` : ""}`,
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

export const DEFAULT_SHAPE_OPTIONS = { fill: true, w: 50, round: false, radius: 50, chamfer: false, chamferSize: 30, starTips: false, innerChamfer: null, innerRadius: null, cornerCut: false, cutA: 100, cutB: 100, slot: 0, relief: [0, 0, 0, 0], trunc: false, part: "1/2", cap: false, inscribe: false, cd: 800 };

// Вырезы по углам четырёхугольника (развёртка коробки): у каждого угла
// вырезается прямоугольник cutA (вдоль горизонтальных сторон) × cutB (вдоль
// вертикальных). relief = [низ, право, верх, лево] — прорезь глубже выреза:
// разрез продолжается по линии сгиба этой стороны на заданную длину
// (щель шириной slot со стороны клапана), чтобы клапан гнулся чисто.
export function cornerCutContour(verts, { cutA, cutB, slot = 0, relief = [0, 0, 0, 0] }) {
  let pts = verts.map((p) => ({ x: p.x, y: p.y }));
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.y - b.x * a.y; }
  if (s < 0) pts = pts.reverse();
  const n = pts.length;
  const edges = pts.map((a, i) => {
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const horiz = Math.abs(dx) >= Math.abs(dy);
    // Сторона: низ (идёт вправо), право (вверх), верх (влево), лево (вниз).
    const side = horiz ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
    return { len, ux: dx / len, uy: dy / len, cut: horiz ? cutA : cutB, side };
  });
  // Ограничения: вырезы с двух концов стороны не сходятся.
  const cutOf = (e) => Math.max(0, Math.min(Number(e.cut) || 0, e.len / 2 - 0.5));
  const relOf = (e) => Math.max(0, Math.min(Number(relief[e.side]) || 0, e.len / 2 - cutOf(e) - 0.5));
  const out = [];
  const P = (p) => out.push({ x: Math.round(p.x * 1e6) / 1e6, y: Math.round(p.y * 1e6) / 1e6 });
  for (let i = 0; i < n; i++) {
    const V = pts[i];
    const ein = edges[(i + n - 1) % n], eout = edges[i];
    const dIn = cutOf(ein), dOut = cutOf(eout);
    if (dIn <= 0 || dOut <= 0) { P(V); continue; }
    const k = Math.max(0, Math.min(Number(slot) || 0, dIn - 0.01, dOut - 0.01));
    const add = (q, u, t) => ({ x: q.x + u.ux * t, y: q.y + u.uy * t });
    const A = add(V, ein, -dIn);
    const C = add(A, eout, dOut); // внутренний угол выреза
    const B = add(V, eout, dOut);
    const rIn = relOf(ein), rOut = relOf(eout);
    P(A);
    // Ширина 0 — прорезь одной линией (туда и обратно; в DXF — отдельный отрезок, один проход лазера).
    if (rIn > 0 && k === 0) { P(C); P(add(C, ein, -rIn)); }
    if (rIn > 0 && k > 0) {
      // Прорезь по линии сгиба входящей стороны — внутрь, к середине стороны.
      const c1 = add(C, eout, -k);
      P(c1); P(add(c1, ein, -rIn)); P(add(C, ein, -rIn));
    }
    P(C);
    if (rOut > 0 && k === 0) { P(add(C, eout, rOut)); P(C); }
    if (rOut > 0 && k > 0) {
      // Прорезь по линии сгиба выходящей стороны — продолжение разреза A→C.
      const c2 = add(C, eout, rOut);
      P(c2); P(add(c2, ein, k)); P(add(C, ein, k));
    }
    P(B);
  }
  return out.filter((p, i) => {
    const q = out[(i + out.length - 1) % out.length];
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6;
  });
}

// Углы замкнутого многоугольника: mode "concave" — скругление внутрь (дуга
// радиуса size с центром в вершине, «обратное» скругление), "chamfer" — скос
// (срез на size от вершины по обеим сторонам). → точки контура (дуги — bulge).
// which(i) — какие вершины менять (у звезды можно только наружные вершины).
export function cornerContour(verts, mode, size, which = () => true) {
  const n = verts.length;
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = verts[(i - 1 + n) % n], cur = verts[i], next = verts[(i + 1) % n];
    const l1 = Math.hypot(prev.x - cur.x, prev.y - cur.y), l2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    const u = { x: (prev.x - cur.x) / (l1 || 1), y: (prev.y - cur.y) / (l1 || 1) };
    const v = { x: (next.x - cur.x) / (l2 || 1), y: (next.y - cur.y) / (l2 || 1) };
    const theta = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
    // Отступ от вершины не больше половины ребра — соседние углы не сходятся.
    const t = Math.min(Math.abs(size), l1 * 0.499, l2 * 0.499);
    if (!which(i) || !(t > 0.01) || theta < 1e-3 || Math.PI - theta < 1e-3) { out.push({ x: r6(cur.x), y: r6(cur.y) }); continue; }
    const p1 = { x: r6(cur.x + u.x * t), y: r6(cur.y + u.y * t) };
    const p2 = { x: r6(cur.x + v.x * t), y: r6(cur.y + v.y * t) };
    if (mode === "concave") {
      // Дуга с центром в вершине выгибается внутрь фигуры — против поворота.
      const turn = -u.x * v.y + u.y * v.x;
      p1.bulge = r6(-Math.sign(turn) * Math.tan(theta / 4));
    }
    out.push(p1, p2);
  }
  return out;
}

// Сторона правильного n-угольника, вписанного в окружность диаметра d.
export const inscribedSide = (n, d) => d * Math.sin(Math.PI / Math.max(3, Math.round(n) || 3));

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
// round > 0 — скругление углов на концах (у кольца R ≥ W/2 — круглые торцы),
// у сектора — и угол в центре. Всё дугами, без мелких отрезков.
export function truncatedCircle(R, sweepDeg, w = 0, round = 0) {
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const a0 = ((90 - sweepDeg / 2) * Math.PI) / 180, a1 = ((90 + sweepDeg / 2) * Math.PI) / 180;
  const b = r6(Math.tan((sweepDeg * Math.PI) / 180 / 4));
  const P = (r, a) => ({ x: r6(r * Math.cos(a)), y: r6(r * Math.sin(a)) });
  const Ri = R - w;
  const ring = w > 0 && Ri > 0;
  const half = Math.abs(sweepDeg - 180) < 1e-9;
  const data = (outer) => ({ construction_type: "custom", custom_contour: { polygons: [{ outer, holes: [] }] }, side_lengths: [], angles: [], filled: true, width_mm: 0 });
  const r = Math.min(Number(round) || 0, ring ? w / 2 : R / 3);
  if (!(r > 0.01)) {
    if (ring) return data([{ ...P(R, a0), bulge: b }, P(R, a1), { ...P(Ri, a1), bulge: -b }, P(Ri, a0)]);
    if (half) return data([{ ...P(R, a0), bulge: b }, P(R, a1)]);
    return data([{ x: 0, y: 0 }, { ...P(R, a0), bulge: b }, P(R, a1)]);
  }
  // Скругление угла между концевой (радиальной) линией и дугой.
  const ang = (p) => Math.atan2(p.y, p.x);
  const norm = (a) => { let x = a % (2 * Math.PI); if (x <= 1e-12) x += 2 * Math.PI; return x; };
  const sweepAbout = (c, p, q) => {
    const u = { x: p.x - c.x, y: p.y - c.y }, v = { x: q.x - c.x, y: q.y - c.y };
    const s = Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y));
    return s > Math.PI - 1e-9 ? Math.PI : s;
  };
  const end = (a, side) => {
    const u = { x: Math.cos(a), y: Math.sin(a) };
    const n = side > 0 ? { x: -u.y, y: u.x } : { x: u.y, y: -u.x }; // внутрь фигуры
    const make = (dist, toArc) => {
      const t = Math.sqrt(Math.max(dist * dist - r * r, 0));
      const c = { x: t * u.x + r * n.x, y: t * u.y + r * n.y };
      const k = toArc / dist;
      return { c, line: { x: t * u.x, y: t * u.y }, arc: { x: c.x * k, y: c.y * k } };
    };
    return { outer: make(R - r, R), inner: ring ? make(Ri + r, Ri) : null };
  };
  const e0 = end(a0, 1), e1 = end(a1, -1);
  const pt = (p, bulge) => (bulge ? { x: r6(p.x), y: r6(p.y), bulge: r6(bulge) } : { x: r6(p.x), y: r6(p.y) });
  const fb = (c, p, q) => Math.tan(sweepAbout(c, p, q) / 4);
  const same = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
  const outerMain = Math.tan(norm(ang(e1.outer.arc) - ang(e0.outer.arc)) / 4);
  const out = [];
  if (ring) {
    const innerMain = -Math.tan(norm(ang(e1.inner.arc) - ang(e0.inner.arc)) / 4);
    // Конец a1: дуга → торец → внутренняя дуга (при R = W/2 — один полукруг).
    out.push(pt(e0.outer.arc, outerMain));
    if (same(e1.outer.line, e1.inner.line)) out.push(pt(e1.outer.arc, Math.tan((sweepAbout(e1.outer.c, e1.outer.arc, e1.outer.line) + sweepAbout(e1.inner.c, e1.inner.line, e1.inner.arc)) / 4)));
    else { out.push(pt(e1.outer.arc, fb(e1.outer.c, e1.outer.arc, e1.outer.line))); out.push(pt(e1.outer.line)); out.push(pt(e1.inner.line, fb(e1.inner.c, e1.inner.line, e1.inner.arc))); }
    out.push(pt(e1.inner.arc, innerMain));
    if (same(e0.inner.line, e0.outer.line)) out.push(pt(e0.inner.arc, Math.tan((sweepAbout(e0.inner.c, e0.inner.arc, e0.inner.line) + sweepAbout(e0.outer.c, e0.outer.line, e0.outer.arc)) / 4)));
    else { out.push(pt(e0.inner.arc, fb(e0.inner.c, e0.inner.arc, e0.inner.line))); out.push(pt(e0.inner.line)); out.push(pt(e0.outer.line, fb(e0.outer.c, e0.outer.line, e0.outer.arc))); }
    return data(out);
  }
  // Сектор / полукруг: центр (кроме половины) → линия → скругление → дуга → скругление → линия.
  if (!half) out.push({ x: 0, y: 0 });
  out.push(pt(e0.outer.line, fb(e0.outer.c, e0.outer.line, e0.outer.arc)));
  out.push(pt(e0.outer.arc, outerMain));
  out.push(pt(e1.outer.arc, fb(e1.outer.c, e1.outer.arc, e1.outer.line)));
  out.push(pt(e1.outer.line));
  // Угол в центре сектора — обычным скруглением между прямыми.
  return data(half ? out : filletVertex(out, true, 0, r) || out);
}

// Скос внутреннего контура рамки: null/пусто — как снаружи.
const innerChamferOf = (o) => {
  const v = o.innerChamfer;
  return v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? Number(o.chamferSize) || 0 : Math.max(0, Number(v));
};

// Радиус углов внутреннего контура рамки: null — авто (скругление наружу —
// R − W, концентрично; внутрь — тот же радиус).
const innerRadiusOf = (o, w) => {
  const v = o.innerRadius;
  if (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v))) return Number(v);
  const R = Number(o.radius) || 0;
  return R > 0 ? Math.max(0, Math.round((R - w) * 1000) / 1000) : R;
};

// Углы контура по значению: "chamfer" size>0 — скос; "radius" >0 —
// скругление дугами, <0 — внутрь, 0 — острые. which — какие вершины.
function shapeCorners(pts, kind, v, which = () => true) {
  if (kind === "chamfer") return v > 0 ? cornerContour(pts, "chamfer", v, which) : pts;
  if (v < 0) return cornerContour(pts, "concave", -v, which);
  if (v > 0) {
    let out = pts;
    for (let i = pts.length - 1; i >= 0; i--) if (which(i)) out = filletVertex(out, true, i, v) || out;
    return out;
  }
  return pts;
}

// Рамка: внешний контур custom (уже с углами), внутренний — острый контур
// sharpPts, сдвинутый внутрь на w, со своими углами (kind, v).
function cornerFrame(custom, sharpPts, w, kind, v, which = () => true) {
  const sharp = setFigureFill(customData(sharpPts.map((p) => ({ x: p.x, y: p.y }))), false, w);
  const hole = sharp.data?.custom_contour?.polygons?.[0]?.holes?.[0];
  if (!hole) return setFigureFill(custom, false, w);
  const sel = hole.length === sharpPts.length ? which : () => true;
  return { data: { ...custom, filled: false, frame_width_mm: w, custom_contour: { polygons: [{ outer: custom.custom_contour.polygons[0].outer, holes: [shapeCorners(hole, kind, v, sel)] }] } } };
}

// Источник фигуры: из чего построена (меню фигур) — для правки в «Свойствах».
// sig — подпись геометрии: контур изменили другим инструментом — источник
// больше не действует, и «Свойства» не перестроят фигуру по старым параметрам.
// Подпись — только по полям, которые построила фигура (keys): при добавлении
// фигуры на лист в данные дописываются поля по умолчанию, они не в счёт.
export function shapeSig(data, keys) {
  const str = JSON.stringify((keys || []).map((k) => [k, data[k] ?? null]));
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(36) + str.length.toString(36);
}

export function shapeSource(data) {
  const src = data && data.shape_src;
  if (!src || !Array.isArray(src.keys) || src.sig !== shapeSig(data, src.keys)) return null;
  const spec = START_SHAPE_SPECS.find((s) => s.id === src.id);
  return spec ? { spec, values: src.values || {}, opts: src.opts || {} } : null;
}

// Перестроить фигуру с изменёнными размерами/вариантами. → { data, name } | null
export function rebuildShape(data, patch = {}) {
  const src = shapeSource(data);
  if (!src) return null;
  const values = { ...src.values }, opts = { ...src.opts };
  for (const [k, v] of Object.entries(patch)) {
    if (specFields(src.spec, opts).some(([f]) => f === k)) values[k] = v; else opts[k] = v;
  }
  // Наружный угол изменили — внутренний снова считается автоматически.
  if ("radius" in patch && !("innerRadius" in patch)) opts.innerRadius = null;
  if ("chamferSize" in patch && !("innerChamfer" in patch)) opts.innerChamfer = null;
  if ("radius" in patch) { opts.round = Number(patch.radius) !== 0; if (opts.round) { opts.chamfer = false; opts.cornerCut = false; } }
  if ("chamferSize" in patch) { opts.chamfer = Number(patch.chamferSize) > 0; if (opts.chamfer) { opts.round = false; opts.cornerCut = false; } }
  // Усечённый круг: скругление концов не больше половины ширины кольца. Концы были
  // полностью круглыми (R = W/2) — при новой ширине остаются круглыми.
  if (src.spec.canTrunc && opts.trunc) {
    const was = truncRound(src), max = truncRoundMax({ values, opts });
    if ("radius" in patch) opts.cap = false;
    else if (was.r > 0 && ("w" in patch || "d" in patch || "fill" in patch)) {
      opts.cap = false;
      opts.radius = was.ring && was.r >= was.max - 1e-6 && opts.fill === false ? max : Math.min(was.r, max);
    }
  }
  const relief = [0, 1, 2, 3].map((i) => (`rel${i}` in patch ? Number(patch[`rel${i}`]) || 0 : (opts.relief || [])[i] || 0));
  opts.relief = relief;
  for (let i = 0; i < 4; i++) delete opts[`rel${i}`];
  return buildShape(src.spec, values, opts);
}

// Наибольшее скругление концов усечённого круга: у кольца — W/2 (круглые торцы),
// у сектора — треть радиуса. src — { values, opts }.
export function truncRoundMax({ values, opts }) {
  const R = (Number(values.d) || 0) / 2, w = opts.fill === false ? Number(opts.w) || 0 : 0;
  return Math.round((w > 0 && w < R ? w / 2 : R / 3) * 1000) / 1000;
}
// Скругление, которое действует на самом деле (заданное больше — уменьшается).
function truncRound({ values, opts }) {
  const max = truncRoundMax({ values, opts });
  const ring = opts.fill === false && Number(opts.w) > 0;
  return { ring, max, r: ring && opts.cap ? max : opts.round ? Math.min(Math.max(0, Number(opts.radius) || 0), max) : 0 };
}

// Поля «Параметры фигуры» в «Свойствах»: размеры фигуры и включённые варианты.
export function shapeEditFields(data) {
  const src = shapeSource(data);
  if (!src) return null;
  const { spec, values, opts } = src;
  const o = { ...DEFAULT_SHAPE_OPTIONS, ...opts };
  const kind = spec.kinds ? spec.kinds.find((x) => x.id === (o.triKind || "iso")) : null;
  const fields = specFields(spec, o)
    .filter(([k]) => !(spec.canInscribe && o.inscribe && k === "side"))
    .filter(([k]) => !(kind && kind.free) || (o.triLocks || kind.locks).includes(k))
    .map(([k, label, , f = {}]) => ({ key: k, label, value: values[k], integer: !!f.integer, allowZero: (f.min ?? 0.1) <= 0, unit: k === "n" || k === "z" || k === "m" ? "" : k === "angle" || k === "alpha" || k === "beta" || k === "gamma" ? "°" : "мм" }));
  if (spec.canInscribe && o.inscribe) fields.push({ key: "cd", label: "Диаметр окружности", value: o.cd, unit: "мм" });
  if (o.cornerCut && canCornerCut(spec, values)) {
    fields.push(
      { key: "cutA", label: "Вырез по длине", value: o.cutA, unit: "мм", allowZero: true },
      { key: "cutB", label: "Вырез по высоте", value: o.cutB, unit: "мм", allowZero: true },
      ...["низ", "право", "верх", "лево"].map((side, i) => ({ key: `rel${i}`, label: `Прорезь глубже: ${side}`, value: (o.relief || [])[i] || 0, unit: "мм", allowZero: true })),
      { key: "slot", label: "Ширина прорези (0 — одна линия)", value: o.slot, unit: "мм", allowZero: true },
    );
  }
  const frame = spec.canFrame && !o.fill && Number(o.w) > 0;
  if (spec.canRound && !o.cornerCut && o.round && Number(o.radius) !== 0 && frame) {
    fields.push({ key: "innerRadius", label: "Радиус внутри (− внутрь)", value: innerRadiusOf(o, Number(o.w)), unit: "мм", allowZero: true, signed: true });
  }
  if (spec.canRound && !o.cornerCut) {
    if (o.chamfer) {
      fields.push({ key: "chamferSize", label: "Скос углов", value: o.chamferSize, unit: "мм", allowZero: true });
      if (frame) fields.push({ key: "innerChamfer", label: "Скос внутри", value: innerChamferOf(o), unit: "мм", allowZero: true });
    } else {
      fields.push({ key: "chamferSize", label: "Скос углов", value: 0, unit: "мм", allowZero: true });
    }
  }
  // Усечённый круг / дуга-кольцо: скругление концов (только наружу, до max).
  if (spec.canTrunc && o.trunc) {
    const t = truncRound({ values, opts: o });
    return { title: spec.label, fields, round: t.r, roundMax: t.max, star: false };
  }
  return { title: kind ? `${spec.label} · ${kind.label}` : spec.label, fields, round: spec.canRound && !o.cornerCut ? (o.round ? Number(o.radius) || 0 : 0) : null, star: !!spec.star };
}

export const canCornerCut = (spec, values) => (typeof spec.canCornerCut === "function" ? spec.canCornerCut(values || {}) : !!spec.canCornerCut);

// Данные фигуры и название с вариантами: { fill, w, round, radius }.
export function buildShape(spec, values, options = {}) {
  const res = buildShapeRaw(spec, values, options);
  if (!res || !res.data) return res;
  const data = { ...res.data };
  delete data.shape_src;
  const keys = Object.keys(data).filter((k) => k !== "name" && k !== "model").sort();
  data.shape_src = { id: spec.id, values: { ...values }, opts: { ...options }, keys, sig: shapeSig(data, keys), name: res.name };
  return { ...res, data };
}

function buildShapeRaw(spec, values, options = {}) {
  const o = { ...DEFAULT_SHAPE_OPTIONS, ...options };
  // Многоугольник, вписанный в окружность: сторона из диаметра (сама окружность не создаётся).
  if (spec.canInscribe && o.inscribe && Number(o.cd) > 0) {
    values = { ...values, side: Math.round(inscribedSide(values.n, Number(o.cd)) * 1000) / 1000 };
  }
  const limit = spec.limit ? Math.max(0.5, spec.limit(values, o)) : Infinity;
  let data = spec.build(values, o);
  let name = spec.name(values, o);
  if (spec.canInscribe && o.inscribe && Number(o.cd) > 0) name += ` ${tr("в Ø{0}", o.cd)}`;
  // Вырезы по углам (коробка): только у четырёхугольника, без рамки и скруглений.
  if (o.cornerCut && canCornerCut(spec, values) && (Number(o.cutA) > 0 || Number(o.cutB) > 0)) {
    const outer = (getContours(data) || []).find((c) => c.role === "outer" && c.closed !== false);
    if (outer && outer.points?.length === 4) {
      const pts = cornerCutContour(outer.points, o);
      name += ` ${tr("вырез")} ${o.cutA}×${o.cutB}`;
      return { data: customData(pts), name };
    }
  }
  // Звезда: контур уже произвольный; скругление (наружу — дугами, внутрь —
  // минусом) или скос всех углов либо только вершин лучей (чётные точки).
  if (spec.star) {
    let pts = data.custom_contour.polygons[0].outer;
    const which = o.starTips ? (i) => i % 2 === 0 : () => true;
    const R = Number(o.radius) || 0;
    if (o.chamfer && Number(o.chamferSize) > 0) {
      pts = cornerContour(pts, "chamfer", Number(o.chamferSize), which);
      name += ` ${tr("скос")} ${o.chamferSize}`;
    } else if (o.round && R < 0) {
      pts = cornerContour(pts, "concave", -R, which);
      name += ` R−${-R}`;
    } else if (o.round && R > 0) {
      for (let i = pts.length - 1; i >= 0; i--) {
        if (!which(i)) continue;
        pts = filletVertex(pts, true, i, R) || pts; // ребро укорачивается — соседний угол не налезает
      }
      name += ` R${R}`;
    }
    if ((o.round || o.chamfer) && o.starTips) name += ` (${tr("вершины")})`;
    let custom = { ...data, custom_contour: { polygons: [{ outer: pts, holes: [] }] } };
    const starInner = o.chamfer && Number(o.chamferSize) > 0 ? ["chamfer", innerChamferOf(o)] : o.round && R !== 0 && o.innerRadius != null ? ["radius", innerRadiusOf(o, o.w)] : null;
    if (!o.fill && o.w > 0 && starInner) {
      const w = Math.max(0.5, o.w);
      const res = cornerFrame(custom, data.custom_contour.polygons[0].outer, w, starInner[0], starInner[1], which);
      if (res.data) { custom = res.data; name += ` ${tr("рамка")} ${o.w}`; }
    } else if (!o.fill && o.w > 0) {
      const w = Math.max(0.5, o.w);
      let res = setFigureFill(custom, false, w);
      // Рамка шире радиуса скругления: внутренний контур — от острой звезды
      // (как у скруглённого многоугольника: внутри углы острые).
      if (!res.data) {
        const sharp = setFigureFill(data, false, w);
        if (sharp.data) res = { data: { ...custom, frame_width_mm: w, custom_contour: { polygons: [{ outer: pts, holes: sharp.data.custom_contour.polygons[0].holes }] } } };
      }
      if (res.data) { custom = res.data; name += ` ${tr("рамка")} ${o.w}`; }
    }
    return { data: custom, name };
  }
  // Скос углов или скругление внутрь (отрицательный радиус): произвольный
  // контур с дугами; рамка — внутренний контур на W (setFigureFill).
  const trunc = spec.canTrunc && o.trunc;
  const frameOn = spec.canFrame && !o.fill && o.w > 0;
  const wFrame = Math.max(0.5, Math.min(Number(o.w) || 0, limit));
  // Свой радиус внутреннего контура (не R − W) — контур строится дугами.
  const ownInnerR = frameOn && o.round && Number(o.radius) > 0 && o.innerRadius != null && o.innerRadius !== ""
    && Math.abs(Number(o.innerRadius) - Math.max(0, Number(o.radius) - wFrame)) > 1e-6;
  const cornerMode = !trunc && spec.canRound
    ? (o.chamfer && Number(o.chamferSize) > 0 ? "chamfer" : o.round && Number(o.radius) < 0 ? "concave" : ownInnerR ? "round" : null)
    : null;
  if (cornerMode) {
    const outer = (getContours(data) || []).find((c) => c.role === "outer" && c.closed !== false);
    if (outer && outer.points?.length >= 3) {
      const kind = cornerMode === "chamfer" ? "chamfer" : "radius";
      const size = cornerMode === "chamfer" ? Number(o.chamferSize) : cornerMode === "round" ? Math.min(Number(o.radius), limit) : Number(o.radius);
      const pts = shapeCorners(outer.points, kind, size);
      let custom = customData(pts);
      name += cornerMode === "chamfer" ? ` ${tr("скос")} ${o.chamferSize}` : cornerMode === "round" ? ` R${o.radius}` : ` R−${-size}`;
      if (frameOn) {
        // Внутренний контур — от острого контура на W, со своими углами
        // (скос — как снаружи, радиус — R − W, внутрь — тот же; можно изменить).
        const v = kind === "chamfer" ? innerChamferOf(o) : innerRadiusOf(o, wFrame);
        const res = cornerFrame(custom, outer.points, wFrame, kind, v);
        if (res.data) { custom = res.data; name += ` ${tr("рамка")} ${o.w}`; }
      }
      return { data: custom, name };
    }
  }
  if (spec.canRound && o.round && o.radius > 0) {
    data = { ...data, rounded_corners: true, corner_radius_mm: Math.min(o.radius, limit) };
    name += ` R${o.radius}`;
  }
  if (spec.canFrame) {
    const frame = !o.fill && o.w > 0;
    const w = Math.max(0.5, Math.min(o.w, limit));
    if (spec.circle) data = { ...data, width_mm: frame ? w : 0 };
    else data = frame ? { ...data, filled: false, width_mm: w } : { ...data, filled: true };
    if (frame && spec.circle) name += ` / Ø${Math.round((Number(values.d) - 2 * w) * 100) / 100}`;
    else if (frame) name += ` ${tr("рамка")} ${o.w}`;
  }
  // Усечённый круг: часть дуги (1/2, 180°…).
  const sweep = spec.canTrunc && o.trunc ? parseCirclePart(o.part) : null;
  if (sweep != null) {
    const R = (Number(data.ring_radius_mm) || 0);
    const w = Number(data.width_mm) || 0;
    // Дуга-кольцо: круглые концы (D = W) только по явному cap; иначе — радиус «Скруглить углы».
    const capRound = w > 0 && o.cap;
    const ends = Math.min(Number(o.radius) || 0, w > 0 && w < R ? w / 2 : R / 3); // больше не помещается
    data = truncatedCircle(R, sweep, w, capRound ? w / 2 : o.round ? ends : 0);
    name += ` ${String(o.part).includes("/") ? String(o.part).replace(/\s+/g, "") : `${Math.round(sweep * 100) / 100}°`}`;
    if (capRound) name += ` ${tr("круглые концы")}`;
    else if (o.round && ends > 0) name += ` R${r2(ends)}`;
  }
  return { data, name };
}

// Круг из меню фигур: заливка и ширина кольца W для «Свойств». У усечённого
// круга контур произвольный, и по нему не видно, что это кольцо. Иначе null.
export function ringFillInfo(data) {
  const src = shapeSource(data);
  if (!src || src.spec.id !== "circle") return null;
  const d = Number(src.values.d) || 0, w = Number(src.opts.w) || 0;
  const ring = src.opts.fill === false && w > 0;
  // Залитый: W, который предлагается при снятии «Залить» (не помещается — четверть диаметра).
  return { supported: true, circle: true, filled: !ring, d, w: w > 0 && w < d / 2 ? w : Math.round((d / 4) * 10) / 10 };
}

// Усечённый круг (сектор / дуга-кольцо) из меню фигур: параметры дуги для
// «Свойств» — радиус, угол, длина дуги, хорда, высота и площадь сегмента,
// у кольца — то же для внутренней дуги, радиус скругления углов. Иначе null.
export function truncArcInfo(data) {
  const src = shapeSource(data);
  if (!src || src.spec.id !== "circle" || !src.opts.trunc) return null;
  const sweep = parseCirclePart(src.opts.part);
  const R = (Number(src.values.d) || 0) / 2;
  if (sweep == null || !(R > 0)) return null;
  const t = (sweep * Math.PI) / 180;
  const w = src.opts.fill === false ? Math.max(0, Math.min(Number(src.opts.w) || 0, R)) : 0;
  const arc = (r) => ({
    r, len: r * t, chord: 2 * r * Math.sin(t / 2), height: r * (1 - Math.cos(t / 2)),
    segArea: (r * r * (t - Math.sin(t))) / 2, sectorArea: (r * r * t) / 2,
  });
  const round = truncRound(src).r;
  return { sweep, outer: arc(R), inner: w > 0 && R - w > 0 ? arc(R - w) : null, w, round };
}
