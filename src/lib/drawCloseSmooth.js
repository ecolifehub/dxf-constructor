// «Замкнуть и сгладить» для рисунка (и импорт DXF с незамкнутыми контурами):
//  - куски, концы которых сходятся в пределах допуска, сшиваются в один контур;
//  - контур замыкается (разрыв больше допуска закрывается прямым отрезком);
//  - прогоны мелких отрезков, лежащих на окружности, становятся одной дугой —
//    закругление цельное, без зазоров и множества точек.
// Точки: { x, y, bulge? } — bulge на начальной точке отрезка, как в DXF.
import { fitBiarcs } from "./fitBiarc";
import { arcFromBulge, circleContour } from "./contourArcs";

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pt = (p, bulge) => (bulge ? { x: p.x, y: p.y, bulge } : { x: p.x, y: p.y });

// Ломаная в обратную сторону: bulge отрезка переходит на его новый начальный
// конец и меняет знак.
export function reversePath(points) {
  const n = points.length;
  return points.map((_, i) => {
    const src = points[n - 1 - i];
    const seg = i < n - 1 ? points[n - 2 - i] : null;
    return pt(src, seg && seg.bulge ? -seg.bulge : 0);
  });
}

// Общая точка стыка: дуга не двигается (её радиус и центр точные), сдвигается
// прямой отрезок; две прямые или две дуги — середина.
function meet(a, aArc, b, bArc) {
  if (aArc && !bArc) return { x: a.x, y: a.y };
  if (bArc && !aArc) return { x: b.x, y: b.y };
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// Сшивка открытых кусков: [{ points }] → [{ points, closed }].
// Концы ближе tol считаются одной точкой; ветвления берутся по ближайшему концу.
export function joinPaths(paths, tol = 0.01) {
  const pool = paths.filter((p) => p.points.length >= 2).map((p) => p.points.map((q) => pt(q, q.bulge)));
  const out = [];
  while (pool.length) {
    let chain = pool.shift();
    for (let grew = true; grew;) {
      grew = false;
      if (dist(chain[0], chain.at(-1)) <= tol && chain.length > 2) break; // уже замкнулась
      let best = null;
      pool.forEach((p, i) => {
        const cands = [
          { d: dist(chain.at(-1), p[0]), end: "tail", rev: false },
          { d: dist(chain.at(-1), p.at(-1)), end: "tail", rev: true },
          { d: dist(chain[0], p.at(-1)), end: "head", rev: false },
          { d: dist(chain[0], p[0]), end: "head", rev: true },
        ];
        for (const c of cands) if (c.d <= tol && (!best || c.d < best.d)) best = { ...c, i };
      });
      if (!best) break;
      let next = pool.splice(best.i, 1)[0];
      if (best.rev) next = reversePath(next);
      if (best.end === "tail") {
        const m = meet(chain.at(-1), !!chain.at(-2)?.bulge, next[0], !!next[0].bulge);
        chain = [...chain.slice(0, -1), pt(m, next[0].bulge), ...next.slice(1)];
      } else {
        const m = meet(next.at(-1), !!next.at(-2)?.bulge, chain[0], !!chain[0].bulge);
        chain = [...next.slice(0, -1), pt(m, chain[0].bulge), ...chain.slice(1)];
      }
      grew = true;
    }
    const closed = chain.length > 2 && dist(chain[0], chain.at(-1)) <= tol;
    if (closed) {
      const m = meet(chain.at(-1), !!chain.at(-2)?.bulge, chain[0], !!chain[0].bulge);
      chain = chain.slice(0, -1);
      chain[0] = pt(m, chain[0].bulge);
    }
    out.push({ points: chain, closed });
  }
  return out;
}

// Убрать совпадающие точки и вершины посреди прямой.
function cleanPoints(points, closed) {
  let pts = [];
  for (const p of points) {
    const last = pts.at(-1);
    if (last && dist(last, p) < 0.01) {
      if (p.bulge && !last.bulge) pts[pts.length - 1] = pt(last, p.bulge);
      continue;
    }
    pts.push(pt(p, p.bulge));
  }
  if (closed && pts.length > 2 && dist(pts[0], pts.at(-1)) < 0.01) pts.pop();
  const n = pts.length;
  if (n < 3) return pts;
  // Точка посреди прямой убирается, только если вся выброшенная цепочка
  // (от последней оставленной точки) лежит на прямой — иначе плотная плавная
  // кривая, где каждая точка почти на прямой с соседями, схлопнулась бы в отрезок.
  const onChord = (a, c, q) => {
    const len = dist(a, c);
    if (!(len > 0)) return false;
    const cross = (q.x - a.x) * (c.y - a.y) - (q.y - a.y) * (c.x - a.x);
    return Math.abs(cross) / len < 0.005 && (q.x - a.x) * (c.x - q.x) + (q.y - a.y) * (c.y - q.y) >= 0;
  };
  const keep = [];
  let skipped = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = keep.at(-1);
    const c = i < n - 1 ? pts[i + 1] : closed ? (keep[0] || pts[0]) : null;
    const removable = a && c && (closed || i < n - 1) && !a.bulge && !p.bulge && onChord(a, c, p) && skipped.every((q) => onChord(a, c, q));
    if (removable) skipped.push(p);
    else { keep.push(p); skipped = []; }
  }
  return keep.length >= (closed ? 3 : 2) ? keep : pts;
}

// Соседние дуги одной окружности сливаются в одну дугу; замкнутый контур из
// дуг одной окружности становится цельной окружностью (без лишних узлов).
export function mergeSameArcs(points, closed, tol = 0.02) {
  const n = points.length;
  if (n < 2) return points;
  const count = closed ? n : n - 1;
  const arcAt = (i) => (points[i].bulge ? arcFromBulge(points[i], points[(i + 1) % n], points[i].bulge) : null);
  const arcs = Array.from({ length: count }, (_, i) => arcAt(i));
  const same = (a, b) => a && b && Math.hypot(a.cx - b.cx, a.cy - b.cy) < tol && Math.abs(a.r - b.r) < tol && Math.sign(a.sweep) === Math.sign(b.sweep);
  if (closed && arcs.every((a) => same(a, arcs[0]))) {
    const total = arcs.reduce((t, a) => t + a.sweep, 0);
    if (Math.abs(Math.abs(total) - 2 * Math.PI) < 1e-3) return circleContour(arcs[0].cx, arcs[0].cy, arcs[0].r);
  }
  const out = [];
  let i = 0;
  while (i < count) {
    const a = arcs[i];
    if (!a) { out.push(points[i]); i++; continue; }
    let sweep = a.sweep, j = i + 1;
    // Сливаем, пока дуга не больше 340° (дальше это уже окружность).
    while (j < count && same(arcs[j], a) && Math.abs(sweep + arcs[j].sweep) < (340 * Math.PI) / 180) { sweep += arcs[j].sweep; j++; }
    out.push({ ...points[i], bulge: Math.round(Math.tan(sweep / 4) * 1e9) / 1e9 });
    i = j;
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

// Окружность через три точки (null — точки на одной прямой).
function circle3(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { cx, cy, r: Math.hypot(a.x - cx, a.y - cy) };
}

// Дуга, раздробленная на куски с чуть разными радиусами (после переходов
// «Рисование» ↔ модель или импорта сплайна), — снова одна дуга: подряд идущие
// дуги одного направления заменяются одной, если её отклонение от всех узлов и
// середин кусков не больше tol (мм).
export function mergeNearArcs(points, closed, tol = 0.1) {
  const n = points.length;
  if (n < 3) return points;
  const count = closed ? n : n - 1;
  const P = (i) => points[((i % n) + n) % n];
  const arcs = Array.from({ length: count }, (_, i) => (Number(points[i].bulge) ? arcFromBulge(points[i], P(i + 1), points[i].bulge) : null));
  const arcMid = (a) => {
    const t = a.start + a.sweep / 2;
    return { x: a.cx + a.r * Math.cos(t), y: a.cy + a.r * Math.sin(t) };
  };
  // Проверка цепочки дуг i..j (включительно): одна дуга от P(i) до P(j+1).
  const fit = (i, j) => {
    let sweep = 0;
    for (let k = i; k <= j; k++) {
      const a = arcs[k];
      if (!a || Math.sign(a.sweep) !== Math.sign(arcs[i].sweep)) return null;
      sweep += a.sweep;
    }
    if (Math.abs(sweep) >= (340 * Math.PI) / 180) return null;
    const A = P(i), B = P(j + 1);
    const mids = [];
    for (let k = i; k <= j; k++) { if (k > i) mids.push(P(k)); mids.push(arcMid(arcs[k])); }
    const M = mids[Math.floor(mids.length / 2)];
    const c = circle3(A, M, B);
    if (!c) return null;
    if (mids.some((q) => Math.abs(Math.hypot(q.x - c.cx, q.y - c.cy) - c.r) > tol)) return null;
    let d = Math.atan2(B.y - c.cy, B.x - c.cx) - Math.atan2(A.y - c.cy, A.x - c.cx);
    if (sweep > 0) { while (d <= 0) d += 2 * Math.PI; } else { while (d >= 0) d -= 2 * Math.PI; }
    if (Math.abs(d - sweep) > 0.2) return null;
    return Math.tan(d / 4);
  };
  const out = [];
  let i = 0;
  while (i < count) {
    if (!arcs[i]) { out.push(points[i]); i++; continue; }
    let j = i, bulge = points[i].bulge;
    while (j + 1 < count) {
      const b = fit(i, j + 1);
      if (b == null) break;
      j += 1; bulge = b;
    }
    out.push(j > i ? { ...points[i], bulge: Math.round(bulge * 1e9) / 1e9 } : points[i]);
    i = j + 1;
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

// «Убрать лишние узлы»: форма не меняется — совпадающие точки и вершины посреди
// прямой убираются, соседние дуги одной окружности сливаются (замкнутый контур
// из таких дуг — цельная окружность без узлов). tol — допуск совпадения центра и
// радиуса, мм.
export function simplifyPoints(points, closed, tol = 0.05) {
  if (!points || points.length < 2) return points;
  const pts = cleanPoints(points, closed);
  // Сначала дуги одной окружности, затем раздробленные дуги с почти одинаковой
  // кривизной (отклонение ≤ 0,1 мм), затем ещё раз — шов замкнутого контура.
  const merged = mergeNearArcs(mergeSameArcs(pts, closed, tol), closed, 0.1);
  return mergeSameArcs(merged, closed, tol);
}

// Сглаживание: прямые прогоны из многих точек → несколько дуг (точность tol,
// мм), острые углы остаются. Большие готовые дуги (bulge) не трогаются, мелкие
// и пологие подгоняются заново вместе с соседями.
// Плавная подгонка для «Сгладить»: биарки без изломов на стыках; после
// подгонки лишние точки на прямых убираются.
function smoothFit(points, { tol, closed = false }) {
  const dense = points.map((p) => ({ x: p.x, y: p.y }));
  // Соседние дуги почти одной окружности (так выходит биарка на дуге) — одна дуга.
  return mergeSameArcs(cleanPoints(fitBiarcs(dense, { tol, closed }), closed), closed, Math.max(tol, 0.02));
}

// Дуги короче этого (хорда, мм) сглаживание переделывает вместе с соседями.
const SHORT_ARC_MM = 3;
// …и пологие дуги меньше 10° — их подгонка заново даёт ту же дугу в пределах точности.
const SHORT_ARC_RAD = (10 * Math.PI) / 180;

export function smoothPoints(points, closed, tol = 0.05) {
  let pts = cleanPoints(points, closed);
  if (!pts.some((p) => p.bulge)) return mergeSameArcs(smoothFit(pts, { tol, closed }), closed);
  // Замкнутый контур начинаем сразу после дуги — прямые прогоны не рвутся на шве.
  if (closed) {
    const k = pts.findIndex((p) => p.bulge);
    pts = [...pts.slice(k + 1), ...pts.slice(0, k + 1)];
  }
  const out = [];
  let run = [];
  const flush = (endPoint) => {
    if (run.length) {
      const seq = endPoint ? [...run, pt(endPoint)] : run;
      const fitted = seq.length >= 3 ? smoothFit(seq, { tol }) : seq;
      out.push(...(endPoint ? fitted.slice(0, -1) : fitted));
    }
    run = [];
  };
  const n = pts.length;
  pts.forEach((p, i) => {
    const next = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
    const arc = p.bulge && next ? arcFromBulge(p, next, p.bulge) : null;
    // Короткие дуги (цепочки из импорта, сплайны) сглаживаются вместе с
    // соседними отрезками: дуга раскладывается в точки и идёт в общий прогон.
    if (arc && (dist(p, next) < SHORT_ARC_MM || Math.abs(arc.sweep) < SHORT_ARC_RAD)) {
      const k = Math.max(2, Math.ceil(Math.abs(arc.sweep) / ((5 * Math.PI) / 180)));
      run.push(pt(p));
      for (let j = 1; j < k; j++) {
        const t = arc.start + (arc.sweep * j) / k;
        run.push({ x: arc.cx + arc.r * Math.cos(t), y: arc.cy + arc.r * Math.sin(t) });
      }
    } else if (p.bulge) {
      flush(p);
      out.push(p);
    } else run.push(p);
  });
  // Все дуги оказались короткими — весь контур сглаживается заново.
  if (!out.length) return mergeSameArcs(smoothFit(run, { tol, closed }), closed);
  flush(closed ? out[0] : null);
  return mergeSameArcs(out, closed);
}

// Объекты рисунка: target — открытые/выбранные. Возвращает новые наборы точек.
// opts: { tol — допуск стыковки, мм; close — замыкать оставшиеся разрывы }.
export function closeAndSmoothPaths(paths, { tol = 1, close = true, precision = 0.05 } = {}) {
  const open = paths.filter((p) => !p.closed);
  const closedOnes = paths.filter((p) => p.closed);
  // Сначала каждый кусок сглаживается: дуги из точек становятся дугами и при
  // стыковке остаются на месте, двигаются только прямые.
  const joined = joinPaths(open.map((p) => ({ points: smoothPoints(p.points, false, precision) })), tol);
  return [
    ...closedOnes.map((p) => ({ points: smoothPoints(p.points, true, precision), closed: true, joined: false })),
    ...joined.map((c) => {
      const isClosed = c.closed || (close && c.points.length > 2);
      return { points: smoothPoints(c.points, isClosed, precision), closed: isClosed, wasOpen: !c.closed };
    }),
  ];
}

// Точки разрыва: концы незамкнутых линий, которые ни с чем не соединены — ни с
// концом другой линии, ни с самой линией (T-стык) в пределах допуска. Для
// подсветки «где контур не замкнут». Не больше limit точек.
// Объекты с незамкнутыми концами (не входят в замкнутые области рисунка).
export function gapObjects(objects = [], tol = 0.05) {
  const set = new Set(openEnds(objects, tol, Infinity).map((g) => g.obj));
  return (objects || []).filter((o) => set.has(o));
}

export function openEnds(objects = [], tol = 0.05, limit = 3000) {
  const ends = [];
  const segs = [];
  for (const o of objects || []) {
    const pts = o && o.points;
    if (!pts || pts.length < 2 || o.ellipse) continue;
    for (let i = 0; i + 1 < pts.length; i++) segs.push({ o, a: pts[i], b: pts[i + 1] });
    if (o.closed) { segs.push({ o, a: pts[pts.length - 1], b: pts[0] }); continue; }
    const a = pts[0], b = pts[pts.length - 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) <= tol) continue;
    ends.push({ o, p: a, first: true }, { o, p: b, first: false });
  }
  if (!ends.length) return [];
  const cell = Math.max(tol * 4, 1e-6);
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  const grid = new Map();
  ends.forEach((e, i) => { const k = key(e.p.x, e.p.y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const near = (e, i) => {
    const cx = Math.floor(e.p.x / cell), cy = Math.floor(e.p.y / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of grid.get(`${cx + dx},${cy + dy}`) || []) {
        if (j === i) continue;
        const q = ends[j].p;
        if (Math.hypot(q.x - e.p.x, q.y - e.p.y) <= tol) return true;
      }
    }
    return false;
  };
  const distSeg = (p, a, b) => {
    const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2)) : 0;
    return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
  };
  const out = [];
  for (let i = 0; i < ends.length && out.length < limit; i++) {
    const e = ends[i];
    if (near(e, i)) continue;
    const own = e.o.points, n = own.length;
    let touch = false;
    for (const s of segs) {
      // Свой первый/последний отрезок касается конца всегда — его пропускаем.
      if (s.o === e.o && ((e.first && s.a === own[0]) || (!e.first && s.b === own[n - 1]))) continue;
      if (Math.min(s.a.x, s.b.x) - tol > e.p.x || Math.max(s.a.x, s.b.x) + tol < e.p.x) continue;
      if (Math.min(s.a.y, s.b.y) - tol > e.p.y || Math.max(s.a.y, s.b.y) + tol < e.p.y) continue;
      if (distSeg(e.p, s.a, s.b) <= tol) { touch = true; break; }
    }
    if (!touch) out.push({ x: e.p.x, y: e.p.y, obj: e.o });
  }
  return out;
}
