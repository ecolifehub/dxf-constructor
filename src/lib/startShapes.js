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
    // «Вписать в окружность»: вместо стороны — диаметр, сторона считается.
    canInscribe: true,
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

export const DEFAULT_SHAPE_OPTIONS = { fill: true, w: 50, round: false, radius: 50, chamfer: false, chamferSize: 30, starTips: false, trunc: false, part: "1/2", cap: false, inscribe: false, cd: 800 };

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

// Данные фигуры и название с вариантами: { fill, w, round, radius }.
export function buildShape(spec, values, options = {}) {
  const o = { ...DEFAULT_SHAPE_OPTIONS, ...options };
  // Многоугольник, вписанный в окружность: сторона из диаметра (сама окружность не создаётся).
  if (spec.canInscribe && o.inscribe && Number(o.cd) > 0) {
    values = { ...values, side: Math.round(inscribedSide(values.n, Number(o.cd)) * 1000) / 1000 };
  }
  const limit = spec.limit ? Math.max(0.5, spec.limit(values)) : Infinity;
  let data = spec.build(values);
  let name = spec.name(values);
  if (spec.canInscribe && o.inscribe && Number(o.cd) > 0) name += ` ${tr("в Ø{0}", o.cd)}`;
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
    if (!o.fill && o.w > 0) {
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
  const cornerMode = !trunc && spec.canRound
    ? (o.chamfer && Number(o.chamferSize) > 0 ? "chamfer" : o.round && Number(o.radius) < 0 ? "concave" : null)
    : null;
  if (cornerMode) {
    const outer = (getContours(data) || []).find((c) => c.role === "outer" && c.closed !== false);
    if (outer && outer.points?.length >= 3) {
      const size = cornerMode === "chamfer" ? Number(o.chamferSize) : Math.abs(Number(o.radius));
      const pts = cornerContour(outer.points, cornerMode, size);
      let custom = { construction_type: "custom", custom_contour: { polygons: [{ outer: pts, holes: [] }] }, side_lengths: [], angles: [], filled: true, width_mm: 0 };
      name += cornerMode === "chamfer" ? ` ${tr("скос")} ${o.chamferSize}` : ` R−${size}`;
      if (spec.canFrame && !o.fill && o.w > 0) {
        const res = setFigureFill(custom, false, Math.max(0.5, Math.min(o.w, limit)));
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
    if (frame) name += ` ${tr("рамка")} ${o.w}`;
  }
  // Усечённый круг: часть дуги (1/2, 180°…).
  const sweep = spec.canTrunc && o.trunc ? parseCirclePart(o.part) : null;
  if (sweep != null) {
    const R = (Number(data.ring_radius_mm) || 0);
    const w = Number(data.width_mm) || 0;
    // Дуга-кольцо: круглые концы (D = W) только по явному cap; иначе — радиус «Скруглить углы».
    const capRound = w > 0 && o.cap;
    data = truncatedCircle(R, sweep, w, capRound ? w / 2 : o.round ? Number(o.radius) || 0 : 0);
    name += ` ${String(o.part).includes("/") ? String(o.part).replace(/\s+/g, "") : `${Math.round(sweep * 100) / 100}°`}`;
    if (capRound) name += ` ${tr("круглые концы")}`;
    else if (o.round && Number(o.radius) > 0) name += ` R${o.radius}`;
  }
  return { data, name };
}
