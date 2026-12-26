// SPLINE из DXF / DWG → гладкая линия из нескольких дуг (bulge) и прямых:
// кривая считается точно (NURBS), затем подбираются дуги с допуском 0,02 мм.
import { numberField as n } from "@/lib/dxfDocument";
import { fitCurve } from "@/lib/fitCurve";

const TOL_MM = 0.02;
// Точек на пролёт: коротких кривых — чаще, в длинных (сотни пролётов) — реже.
const stepsFor = (spans) => Math.max(8, Math.min(128, Math.ceil(6000 / Math.max(1, spans))));

function vertices(e, codeX) {
  const out = [];
  for (const [code, value] of e.values) {
    if (code === codeX) out.push({ x: Number(value), y: 0 });
    else if (code === codeX + 10 && out.length) out.at(-1).y = Number(value);
  }
  return out;
}

// Точка NURBS (алгоритм де Бура в однородных координатах); k — номер пролёта.
function deBoor(k, t, degree, knots, pts) {
  const d = [];
  for (let j = 0; j <= degree; j++) d.push([...pts[j + k - degree]]);
  for (let r = 1; r <= degree; r++) {
    for (let j = degree; j >= r; j--) {
      const lo = knots[j + k - degree], hi = knots[j + 1 + k - r];
      const a = hi - lo > 1e-14 ? (t - lo) / (hi - lo) : 0;
      for (let c = 0; c < 3; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
    }
  }
  const [x, y, w] = d[degree];
  return { x: x / w, y: y / w };
}

// Кривая задана точками, через которые проходит (AutoCAD 2013+): кубический
// сплайн C2. Параметр — длина хорды (0), корень из неё (1) или равномерный (2);
// касательная на конце — производная кривой, нет касательной — свободный конец,
// замкнутая без касательных — периодическая.
function solve3(lo, di, up, rhs) {
  const n1 = di.length, c = [], d = [];
  for (let i = 0; i < n1; i++) {
    const m = di[i] - (i ? lo[i] * c[i - 1] : 0);
    c.push(up[i] / m);
    d.push((rhs[i] - (i ? lo[i] * d[i - 1] : 0)) / m);
  }
  for (let i = n1 - 2; i >= 0; i--) d[i] -= c[i] * d[i + 1];
  return d;
}
function throughPoints(list, { param = 0, start = null, end = null, periodic = false } = {}) {
  let pts = list.filter((p, i) => i === 0 || Math.hypot(p.x - list[i - 1].x, p.y - list[i - 1].y) > 1e-9);
  // Периодическая: по три пролёта с каждой стороны — шов гладкий.
  const wrap = periodic && pts.length > 2 ? Math.min(6, pts.length) : 0;
  if (wrap) pts = [...pts.slice(-wrap), ...pts, ...pts.slice(0, wrap + 1)];
  const m = pts.length;
  if (m < 2) return pts;
  const h = [];
  for (let i = 0; i + 1 < m; i++) { const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); h.push(param === 2 ? 1 : param === 1 ? Math.sqrt(l) : l); }
  // Вторые производные в узлах.
  const second = (k) => {
    const lo = [0], di = [1], up = [0], rhs = [0];
    if (start) { di[0] = 2 * h[0]; up[0] = h[0]; rhs[0] = 6 * ((pts[1][k] - pts[0][k]) / h[0] - start[k]); }
    for (let i = 1; i < m - 1; i++) {
      lo.push(h[i - 1]); di.push(2 * (h[i - 1] + h[i])); up.push(h[i]);
      rhs.push(6 * ((pts[i + 1][k] - pts[i][k]) / h[i] - (pts[i][k] - pts[i - 1][k]) / h[i - 1]));
    }
    if (end) { lo.push(h[m - 2]); di.push(2 * h[m - 2]); up.push(0); rhs.push(6 * (end[k] - (pts[m - 1][k] - pts[m - 2][k]) / h[m - 2])); } else { lo.push(0); di.push(1); up.push(0); rhs.push(0); }
    return solve3(lo, di, up, rhs);
  };
  const M = { x: second("x"), y: second("y") };
  const out = [];
  const from = wrap, to = wrap ? m - 1 - wrap : m - 1;
  const steps = stepsFor(to - from);
  const at = (i, u, k) => {
    const v = h[i] - u;
    return (M[k][i] * v ** 3 + M[k][i + 1] * u ** 3) / (6 * h[i]) + (pts[i][k] / h[i] - (M[k][i] * h[i]) / 6) * v + (pts[i + 1][k] / h[i] - (M[k][i + 1] * h[i]) / 6) * u;
  };
  for (let i = from; i < to; i++) for (let s = 0; s < steps; s++) { const u = (h[i] * s) / steps; out.push({ x: at(i, u, "x"), y: at(i, u, "y") }); }
  out.push({ x: pts[to].x, y: pts[to].y });
  return out;
}

export function splineSamples(e) {
  const degree = Math.round(n(e, 71, 3)), flags = n(e, 70);
  const ctrl = vertices(e, 10), fit = vertices(e, 11);
  const knots = e.values.filter(([c]) => c === 40).map(([, v]) => Number(v));
  const weights = e.values.filter(([c]) => c === 41).map(([, v]) => Number(v));
  if (degree >= 1 && ctrl.length > degree && knots.length === ctrl.length + degree + 1) {
    const pts = ctrl.map((p, i) => { const w = weights.length === ctrl.length && weights[i] > 0 ? weights[i] : 1; return [p.x * w, p.y * w, w]; });
    const spans = [];
    for (let k = degree; k < ctrl.length; k++) if (knots[k + 1] - knots[k] > 1e-12) spans.push(k);
    const steps = degree === 1 ? 1 : stepsFor(spans.length);
    const out = [];
    for (const k of spans) for (let s = 0; s < steps; s++) out.push(deBoor(k, knots[k] + ((knots[k + 1] - knots[k]) * s) / steps, degree, knots, pts));
    if (spans.length) { const k = spans.at(-1); out.push(deBoor(k, knots[k + 1], degree, knots, pts)); }
    if (out.length > 1 && out.every((p) => Number.isFinite(p.x + p.y))) return { points: out, closed: isLoop(out) };
  }
  if (fit.length > 1) {
    const closed = !!(flags & 1) || (fit.length > 2 && isLoop(fit));
    const pts = closed && isLoop(fit) ? fit.slice(0, -1) : fit;
    const tangent = (code) => { const t = { x: n(e, code), y: n(e, code + 10) }; return Math.hypot(t.x, t.y) > 1e-9 ? t : null; };
    const start = tangent(12), end = tangent(13), periodic = closed && !start && !end;
    const line = closed && !periodic ? [...pts, pts[0]] : pts;
    return { points: throughPoints(line, { param: n(e, "knotParam"), start, end, periodic }), closed };
  }
  return null;
}
function isLoop(p) {
  const a = p[0], b = p.at(-1);
  const size = Math.max(...p.map((q) => Math.abs(q.x - a.x) + Math.abs(q.y - a.y)));
  return p.length > 2 && Math.hypot(a.x - b.x, a.y - b.y) <= size * 1e-7;
}

// scale — мм в единице чертежа. → { points: [{x, y, bulge?}], closed } | null
export function splinePath(e, scale = 1) {
  const s = splineSamples(e);
  if (!s) return null;
  // Концы стыкуются с соседними линиями — остаются точными.
  const points = fitCurve(s.points, { tol: TOL_MM / (scale || 1), closed: s.closed });
  return points.length > 1 ? { points, closed: s.closed } : null;
}
