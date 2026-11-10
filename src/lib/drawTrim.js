// «Обрезать» (CAD Trim): линии делятся в точках пересечения на отдельные куски,
// клик удаляет кликнутый кусок. Дуги остаются дугами.
import { arcFromBulge } from "./contourArcs";
import { ellipsePolyline } from "./drawEllipse";
import { makeDrawObject, reversePolyline } from "./drawObjects";

const EPS = 1e-7;
const TAU = Math.PI * 2;

// Объект → вершины и признак замкнутости. Эллипс режется как плотная ломаная.
function objectChain(obj) {
  if (obj.ellipse) return { pts: ellipsePolyline(obj.points, 360), closed: true };
  return { pts: obj.points || [], closed: !!obj.closed };
}

function chainEdges({ pts, closed }) {
  const n = pts.length;
  const count = closed ? n : n - 1;
  const edges = [];
  for (let i = 0; i < count; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const arc = Number(a.bulge) ? arcFromBulge(a, b, a.bulge) : null;
    edges.push({ a, b, arc });
  }
  return edges;
}

function pointAt(edge, t) {
  if (edge.arc) {
    const ang = edge.arc.start + edge.arc.sweep * t;
    return { x: edge.arc.cx + edge.arc.r * Math.cos(ang), y: edge.arc.cy + edge.arc.r * Math.sin(ang) };
  }
  return { x: edge.a.x + (edge.b.x - edge.a.x) * t, y: edge.a.y + (edge.b.y - edge.a.y) * t };
}

// Доля развёртки дуги до точки на её окружности (может выйти за 0..1).
function arcT(arc, p) {
  const ang = Math.atan2(p.y - arc.cy, p.x - arc.cx);
  const d = arc.sweep > 0 ? ang - arc.start : arc.start - ang;
  const delta = ((d % TAU) + TAU) % TAU;
  const t = delta / Math.abs(arc.sweep);
  // Точка чуть «до» начала дуги даёт delta около 2π — это t≈0, а не t≈2π/sweep.
  return TAU - delta < 1e-9 ? 0 : t;
}

function lineT(edge, p) {
  const dx = edge.b.x - edge.a.x, dy = edge.b.y - edge.a.y;
  const len2 = dx * dx + dy * dy;
  return len2 < 1e-18 ? 0 : ((p.x - edge.a.x) * dx + (p.y - edge.a.y) * dy) / len2;
}

const paramOf = (edge, p) => (edge.arc ? arcT(edge.arc, p) : lineT(edge, p));
const inRange = (t) => t >= -EPS && t <= 1 + EPS;

// Ближайшая точка ребра к p: параметр и расстояние.
function project(edge, p) {
  let t = paramOf(edge, p);
  if (!inRange(t)) {
    const da = Math.hypot(p.x - edge.a.x, p.y - edge.a.y);
    const db = Math.hypot(p.x - edge.b.x, p.y - edge.b.y);
    t = da <= db ? 0 : 1;
  }
  t = Math.min(1, Math.max(0, t));
  const q = pointAt(edge, t);
  return { t, d: Math.hypot(p.x - q.x, p.y - q.y) };
}

function circleOf(edge) {
  return edge.arc ? { cx: edge.arc.cx, cy: edge.arc.cy, r: edge.arc.r } : null;
}

// Точки пересечения бесконечных носителей (прямая/окружность).
function carrierHits(e1, e2) {
  const c1 = circleOf(e1), c2 = circleOf(e2);
  if (!c1 && !c2) {
    const rx = e1.b.x - e1.a.x, ry = e1.b.y - e1.a.y;
    const sx = e2.b.x - e2.a.x, sy = e2.b.y - e2.a.y;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) return [];
    const t = ((e2.a.x - e1.a.x) * sy - (e2.a.y - e1.a.y) * sx) / den;
    return [{ x: e1.a.x + rx * t, y: e1.a.y + ry * t }];
  }
  if (c1 && c2) {
    const dx = c2.cx - c1.cx, dy = c2.cy - c1.cy;
    const d = Math.hypot(dx, dy);
    if (d < 1e-9 || d > c1.r + c2.r + 1e-9 || d < Math.abs(c1.r - c2.r) - 1e-9) return [];
    const a = (c1.r * c1.r - c2.r * c2.r + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, c1.r * c1.r - a * a));
    const mx = c1.cx + (dx * a) / d, my = c1.cy + (dy * a) / d;
    if (h < 1e-9) return [{ x: mx, y: my }];
    return [
      { x: mx + (-dy * h) / d, y: my + (dx * h) / d },
      { x: mx - (-dy * h) / d, y: my - (dx * h) / d },
    ];
  }
  const line = c1 ? e2 : e1;
  const c = c1 || c2;
  const dx = line.b.x - line.a.x, dy = line.b.y - line.a.y;
  const fx = line.a.x - c.cx, fy = line.a.y - c.cy;
  const A = dx * dx + dy * dy;
  if (A < 1e-18) return [];
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - c.r * c.r;
  const disc = B * B - 4 * A * C;
  if (disc < -1e-9) return [];
  const s = Math.sqrt(Math.max(0, disc));
  const ts = s < 1e-12 ? [-B / (2 * A)] : [(-B - s) / (2 * A), (-B + s) / (2 * A)];
  return ts.map((t) => ({ x: line.a.x + dx * t, y: line.a.y + dy * t }));
}

// Параметры точек пересечения на e1 (только реальные, в пределах обоих рёбер).
export function edgeIntersections(e1, e2) {
  const out = [];
  for (const p of carrierHits(e1, e2)) {
    const t1 = paramOf(e1, p), t2 = paramOf(e2, p);
    if (inRange(t1) && inRange(t2)) out.push(Math.min(1, Math.max(0, t1)));
  }
  return out;
}

// Участок цепочки от параметра from до to (to может быть больше m — переход через шов).
function extract(chain, edges, from, to) {
  const m = edges.length;
  const out = [];
  let s = from;
  while (s < to - 1e-9) {
    const i = Math.floor(s + 1e-12) % m;
    const base = Math.floor(s + 1e-12);
    const u = s - base;
    const v = Math.min(1, to - base);
    const edge = edges[i];
    const start = pointAt(edge, u);
    const point = { x: start.x, y: start.y };
    if (edge.arc && v - u > 1e-12) point.bulge = Math.tan((edge.arc.sweep * (v - u)) / 4);
    out.push(point);
    s = base + v;
  }
  const endBase = Math.floor(to - 1e-12);
  const end = pointAt(edges[((endBase % m) + m) % m], to - endBase);
  out.push({ x: end.x, y: end.y });
  return out;
}

function chainLength(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const arc = Number(a.bulge) ? arcFromBulge(a, b, a.bulge) : null;
    len += arc ? Math.abs(arc.sweep) * arc.r : Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

// Объект и ребро под точкой (мм) в пределах tol.
export function pickEdge(objects, p, tol) {
  let best = null;
  for (const o of objects) {
    if (o.hidden || (o.points || []).length < 2) continue;
    const edges = chainEdges(objectChain(o));
    edges.forEach((edge, i) => {
      const { t, d } = project(edge, p);
      if (d <= tol && (!best || d < best.d - 1e-9)) best = { obj: o, edgeIndex: i, t, d };
    });
  }
  return best;
}

// Параметры точек пересечения цепочки с остальными видимыми объектами (по возрастанию,
// совпадающие точки склеены).
function cutParams(objects, target, chain, edges) {
  const m = edges.length;
  const params = [];
  for (const other of objects) {
    if (other === target || other.hidden || (other.points || []).length < 2) continue;
    const otherEdges = chainEdges(objectChain(other));
    edges.forEach((edge, i) => {
      for (const oe of otherEdges) for (const t of edgeIntersections(edge, oe)) params.push(i + t);
    });
  }
  const norm = (s) => (chain.closed ? ((s % m) + m) % m : s);
  const sorted = params.map(norm).sort((a, b) => a - b);
  const cuts = sorted.filter((s, i) => !i || s - sorted[i - 1] > 1e-6);
  if (chain.closed && cuts.length > 1 && cuts[0] + m - cuts[cuts.length - 1] < 1e-6) cuts.pop();
  return cuts;
}

// Цепочка → участки между соседними точками деления. Для замкнутой — по кругу.
// Каждый участок: { from, to } в параметрах цепочки.
function spans(chain, m, cuts) {
  if (!chain.closed) {
    const marks = [0, ...cuts.filter((s) => s > 1e-9 && s < m - 1e-9), m];
    return marks.slice(1).map((to, i) => ({ from: marks[i], to }));
  }
  if (cuts.length === 1) return [{ from: cuts[0], to: cuts[0] + m }];
  return cuts.map((from, i) => ({ from, to: i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + m }));
}

// Параметр точки p на цепочке, если она лежит на ней (иначе null).
function paramOnChain(edges, p, tol = 1e-4) {
  let best = null;
  edges.forEach((edge, i) => {
    const { t, d } = project(edge, p);
    if (d <= tol && (!best || d < best.d)) best = { s: i + t, d };
  });
  return best ? best.s : null;
}

// Главная функция (CAD Trim): все пересекающиеся линии делятся в точках
// пересечения на отдельные куски, кликнутый кусок удаляется. Например, два
// пересекающихся круга дают четыре дуги, и каждый следующий клик удаляет одну.
// Возвращает новый список объектов или null, если резать нечего.
export function trimAt(objects = [], p, tol = 2) {
  const hit = pickEdge(objects, p, tol);
  if (!hit) return null;
  const target = hit.obj;
  const chain = objectChain(target);
  const edges = chainEdges(chain);
  const m = edges.length;
  const click = hit.edgeIndex + hit.t;
  const cuts = cutParams(objects, target, chain, edges);

  const toObjects = (ch, eds, parts, color) => parts
    .map(({ from, to }) => extract(ch, eds, from, to))
    .filter((pts) => pts.length >= 2 && chainLength(pts) > 1e-3)
    .map((pts) => makeDrawObject(pts, { closed: false, color }));

  // Пересечений нет — объект удаляется целиком (как быстрый Trim в CAD).
  if (!cuts.length) return objects.filter((o) => o !== target);
  // Замкнутый контур с одной точкой касания не режется: непонятно, что убирать.
  if (chain.closed && cuts.length < 2) return null;

  const all = spans(chain, m, cuts);
  const inSpan = ({ from, to }) => {
    const c = chain.closed && click < from - 1e-9 ? click + m : click;
    return c >= from - 1e-9 && c <= to + 1e-9;
  };
  const removed = all.find(inSpan) || all[0];
  const kept = all.filter((sp) => sp !== removed);

  // Точки пересечения кликнутого объекта: по ним делятся и остальные объекты.
  const cutPoints = cuts.map((s) => {
    const base = Math.min(Math.floor(s + 1e-12), m - 1);
    return pointAt(edges[base], s - base);
  });

  const next = [];
  for (const o of objects) {
    if (o === target) {
      next.push(...toObjects(chain, edges, kept, target.color));
      continue;
    }
    if (o.hidden || (o.points || []).length < 2) { next.push(o); continue; }
    const oChain = objectChain(o);
    const oEdges = chainEdges(oChain);
    const om = oEdges.length;
    const raw = cutPoints.map((q) => paramOnChain(oEdges, q)).filter((s) => s !== null);
    const norm = (s) => (oChain.closed ? ((s % om) + om) % om : s);
    const sorted = raw.map(norm).sort((a, b) => a - b);
    let oc = sorted.filter((s, i) => !i || s - sorted[i - 1] > 1e-6);
    if (oChain.closed && oc.length > 1 && oc[0] + om - oc[oc.length - 1] < 1e-6) oc.pop();
    if (!oChain.closed) oc = oc.filter((s) => s > 1e-6 && s < om - 1e-6);
    if (!oc.length) { next.push(o); continue; }
    next.push(...toObjects(oChain, oEdges, spans(oChain, om, oc), o.color));
  }
  return closeLoops(next);
}

// Открытые куски, которые однозначно замыкаются в кольцо (в каждой точке стыка
// сходятся ровно два конца), снова становятся одним замкнутым контуром. Например,
// после обрезки внутренних дуг двух кругов остаётся один внешний контур.
export function closeLoops(objects, tol = 1e-3) {
  const open = objects.filter((o) => !o.closed && !o.hidden && !o.ellipse && (o.points || []).length >= 2);
  const nodes = [];
  const nodeOf = (p) => {
    let n = nodes.find((q) => Math.hypot(q.x - p.x, q.y - p.y) <= tol);
    if (!n) nodes.push((n = { x: p.x, y: p.y, ends: [] }));
    return n;
  };
  const ends = new Map();
  for (const o of open) {
    const s = nodeOf(o.points[0]);
    const e = nodeOf(o.points[o.points.length - 1]);
    s.ends.push({ obj: o, at: "s" });
    e.ends.push({ obj: o, at: "e" });
    ends.set(o, { s, e });
  }

  const used = new Set();
  const loops = [];
  for (const o of open) {
    if (used.has(o)) continue;
    const start = ends.get(o).s;
    if (start.ends.length !== 2) continue;
    const seq = [{ obj: o, rev: false }];
    const seen = new Set([o]);
    let node = ends.get(o).e;
    let closed = false;
    for (;;) {
      if (node === start) { closed = true; break; }
      if (node.ends.length !== 2) break;
      const last = seq[seq.length - 1];
      const exit = last.rev ? "s" : "e";
      const nxt = node.ends.find((en) => !(en.obj === last.obj && en.at === exit));
      if (!nxt || seen.has(nxt.obj)) break;
      seen.add(nxt.obj);
      const rev = nxt.at === "e";
      seq.push({ obj: nxt.obj, rev });
      node = rev ? ends.get(nxt.obj).s : ends.get(nxt.obj).e;
    }
    if (!closed) continue;
    const pts = [];
    seq.forEach(({ obj, rev }, i) => {
      const part = rev ? reversePolyline(obj.points) : obj.points.map((p) => ({ ...p }));
      // Стык: точка конца предыдущего куска заменяется началом следующего (с его дугой).
      if (i) pts.pop();
      pts.push(...part);
    });
    pts.pop();
    if (pts.length < 2) continue;
    for (const { obj } of seq) used.add(obj);
    loops.push({ seq, obj: makeDrawObject(pts, { closed: true, color: o.color }) });
  }
  if (!loops.length) return objects;

  const first = new Map(loops.map((l) => [l.seq[0].obj, l.obj]));
  const out = [];
  for (const o of objects) {
    if (first.has(o)) out.push(first.get(o));
    else if (!used.has(o)) out.push(o);
  }
  return out;
}

// Все видимые объекты делятся во всех точках взаимного пересечения (и касания
// концом). Возвращает куски: { points, closed, color }. Объект без пересечений
// остаётся как есть. Нужно, чтобы найти замкнутые области, которые образуют линии.
export function splitAtIntersections(objects = []) {
  const visible = objects.filter((o) => !o.hidden && (o.points || []).length >= 2);
  const out = [];
  for (const o of visible) {
    const chain = objectChain(o);
    const edges = chainEdges(chain);
    const m = edges.length;
    if (!m) continue;
    let cuts = cutParams(visible, o, chain, edges);
    if (!chain.closed) cuts = cuts.filter((s) => s > 1e-9 && s < m - 1e-9);
    if (!cuts.length) {
      out.push({ points: chain.pts.map((p) => ({ ...p })), closed: chain.closed, color: o.color || null });
      continue;
    }
    for (const { from, to } of spans(chain, m, cuts)) {
      const pts = extract(chain, edges, from, to);
      if (pts.length >= 2 && chainLength(pts) > 1e-3) out.push({ points: pts, closed: false, color: o.color || null });
    }
  }
  return out;
}
