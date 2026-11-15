// «Замкнуть и сгладить» для рисунка (и импорт DXF с незамкнутыми контурами):
//  - куски, концы которых сходятся в пределах допуска, сшиваются в один контур;
//  - контур замыкается (разрыв больше допуска закрывается прямым отрезком);
//  - прогоны мелких отрезков, лежащих на окружности, становятся одной дугой —
//    закругление цельное, без зазоров и множества точек.
// Точки: { x, y, bulge? } — bulge на начальной точке отрезка, как в DXF.
import { fitCurve } from "./fitCurve";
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
  const keep = pts.filter((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return true;
    const a = pts[(i - 1 + n) % n], c = pts[(i + 1) % n];
    if (a.bulge || p.bulge) return true;
    const cross = (p.x - a.x) * (c.y - a.y) - (p.y - a.y) * (c.x - a.x);
    const len = dist(a, c);
    return !(len > 0 && Math.abs(cross) / len < 0.005 && (p.x - a.x) * (c.x - p.x) + (p.y - a.y) * (c.y - p.y) > 0);
  });
  return keep.length >= (closed ? 3 : 2) ? keep : pts;
}

// Соседние дуги одной окружности сливаются в одну дугу; замкнутый контур из
// дуг одной окружности становится цельной окружностью (без лишних узлов).
export function mergeSameArcs(points, closed) {
  const n = points.length;
  if (n < 2) return points;
  const count = closed ? n : n - 1;
  const arcAt = (i) => (points[i].bulge ? arcFromBulge(points[i], points[(i + 1) % n], points[i].bulge) : null);
  const arcs = Array.from({ length: count }, (_, i) => arcAt(i));
  const same = (a, b) => a && b && Math.hypot(a.cx - b.cx, a.cy - b.cy) < 0.02 && Math.abs(a.r - b.r) < 0.02 && Math.sign(a.sweep) === Math.sign(b.sweep);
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

// Сглаживание: прямые прогоны из многих точек → несколько дуг (точность tol,
// мм), острые углы остаются. Готовые дуги (bulge) не трогаются.
export function smoothPoints(points, closed, tol = 0.05) {
  let pts = cleanPoints(points, closed);
  if (!pts.some((p) => p.bulge)) return mergeSameArcs(fitCurve(pts, { tol, closed }), closed);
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
      const fitted = seq.length >= 3 ? fitCurve(seq, { tol }) : seq;
      out.push(...(endPoint ? fitted.slice(0, -1) : fitted));
    }
    run = [];
  };
  for (const p of pts) {
    if (p.bulge) {
      flush(p);
      out.push(p);
    } else run.push(p);
  }
  flush(closed ? out[0] || null : null);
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
