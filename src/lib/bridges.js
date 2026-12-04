// Перемычки (микросоединения) на внешнем контуре детали: контур режется не
// целиком — остаются n промежутков шириной w, деталь держится в листе.
// Контур — кольцо точек { x, y, bulge } (bulge у начала ребра — дуга).
// Результат — открытые куски того же контура, дуги остаются дугами.

import { getContours, roundedContourPoints } from "./dxfHoles";
import { getFullCircle } from "./contourArcs";

const EPS = 1e-9;

// Ребро a→b: длина и точка на доле f (0…1), с учётом дуги.
function edgeOf(a, b) {
  const bulge = Number(a.bulge) || 0;
  const dx = b.x - a.x, dy = b.y - a.y, c = Math.hypot(dx, dy);
  if (!bulge || c < EPS) {
    return { a, b, bulge: 0, len: c, at: (f) => ({ x: a.x + dx * f, y: a.y + dy * f }) };
  }
  const theta = 4 * Math.atan(bulge);
  const R = c / (2 * Math.abs(Math.sin(theta / 2)));
  // Центр: от середины хорды по нормали; знак проверяется поворотом a → b.
  const k = (1 - bulge * bulge) / (4 * bulge);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const rot = (cx, cy, ang) => {
    const ux = a.x - cx, uy = a.y - cy, cs = Math.cos(ang), sn = Math.sin(ang);
    return { x: cx + ux * cs - uy * sn, y: cy + ux * sn + uy * cs };
  };
  let cx = mx - dy * k, cy = my + dx * k;
  const t = rot(cx, cy, theta);
  if (Math.hypot(t.x - b.x, t.y - b.y) > Math.max(1e-6, c * 1e-6)) { cx = mx + dy * k; cy = my - dx * k; }
  return { a, b, bulge, theta, len: Math.abs(theta) * R, at: (f) => rot(cx, cy, theta * f) };
}

// Кусок ребра e от доли f0 до f1 — начальная точка с bulge куска.
const piece = (e, f0, f1) => {
  const p = e.at(f0);
  return e.bulge ? { ...p, bulge: Math.tan((e.theta * (f1 - f0)) / 4) } : { ...p };
};

// Углы контура (поворот > 10° между рёбрами) — расстояния вдоль контура.
function cornerStops(edges) {
  const out = [];
  let s = 0;
  const dirIn = (e) => (e.bulge ? null : Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x));
  for (let i = 0; i < edges.length; i++) {
    const prev = edges[(i + edges.length - 1) % edges.length], cur = edges[i];
    const d0 = dirIn(prev), d1 = dirIn(cur);
    if (d0 == null || d1 == null) out.push(s); // стык с дугой — тоже считаем углом (осторожно)
    else {
      let d = Math.abs(d1 - d0) % (2 * Math.PI);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > (10 * Math.PI) / 180) out.push(s);
    }
    s += cur.len;
  }
  return out;
}

// Центры перемычек: n равных шагов, сдвиг подбирается так, чтобы перемычки
// стояли дальше от углов.
function bridgeCenters(edges, total, n) {
  const step = total / n;
  const corners = cornerStops(edges);
  const ringDist = (a, b) => { const d = Math.abs(a - b) % total; return Math.min(d, total - d); };
  let best = step / 2, bestScore = -Infinity;
  if (corners.length) {
    const tries = 64;
    for (let i = 0; i < tries; i++) {
      const off = (step * i) / tries;
      let score = Infinity;
      for (let k = 0; k < n; k++) for (const c of corners) score = Math.min(score, ringDist(off + k * step, c));
      if (score > bestScore + 1e-9) { bestScore = score; best = off; }
    }
  }
  return Array.from({ length: n }, (_, k) => best + k * step);
}

// ring — замкнутый контур, n — число перемычек, w — ширина, мм.
// → массив открытых кусков (каждый — точки, последняя без bulge) или null,
// если перемычек нет / они не помещаются.
export function bridgeRuns(ring, n, w) {
  n = Math.floor(Number(n) || 0); w = Number(w) || 0;
  if (!ring || ring.length < 2 || n < 1 || !(w > 0)) return null;
  const edges = ring.map((p, i) => edgeOf(p, ring[(i + 1) % ring.length])).filter((e) => e.len > EPS);
  const total = edges.reduce((s, e) => s + e.len, 0);
  if (!(total > n * w * 2)) return null;
  const starts = [];
  let acc = 0;
  for (const e of edges) { starts.push(acc); acc += e.len; }
  // Точка/кусок на отрезке пути [s0, s1] (s1 может уходить за total — по кругу).
  const pathBetween = (s0, s1) => {
    const pts = [];
    const m = edges.length;
    for (let lap = 0; lap < 2; lap++) {
      for (let i = 0; i < m; i++) {
        const e0 = starts[i] + lap * total, e1 = e0 + edges[i].len;
        if (e1 <= s0 + EPS || e0 >= s1 - EPS) continue;
        const f0 = Math.max(0, (s0 - e0) / edges[i].len), f1 = Math.min(1, (s1 - e0) / edges[i].len);
        if (f1 - f0 < EPS) continue;
        pts.push(piece(edges[i], f0, f1));
        if (e1 >= s1 - EPS) { const end = edges[i].at(f1); pts.push({ x: end.x, y: end.y }); return pts; }
      }
    }
    return pts;
  };
  const centers = bridgeCenters(edges, total, n);
  const runs = [];
  for (let k = 0; k < n; k++) {
    const s0 = centers[k] + w / 2;
    const s1 = centers[(k + 1) % n] + (k + 1 === n ? total : 0) - w / 2;
    const run = pathBetween(s0, s1);
    if (run.length >= 2) runs.push(run);
  }
  return runs.length ? runs : null;
}

// Где стоят перемычки (центры промежутков) — для показа на чертеже.
export function bridgePoints(ring, n, w) {
  n = Math.floor(Number(n) || 0); w = Number(w) || 0;
  if (!ring || ring.length < 2 || n < 1 || !(w > 0)) return [];
  const edges = ring.map((p, i) => edgeOf(p, ring[(i + 1) % ring.length])).filter((e) => e.len > EPS);
  const total = edges.reduce((s, e) => s + e.len, 0);
  if (!(total > n * w * 2)) return [];
  return bridgeCenters(edges, total, n).map((s) => {
    let d = ((s % total) + total) % total;
    for (const e of edges) { if (d <= e.len + EPS) return e.at(Math.min(1, d / e.len)); d -= e.len; }
    return edges[0].at(0);
  });
}

// Внешние контуры фигуры (локальные мм) — кольца, как их пишет DXF.
export function outerRings(data) {
  const out = [];
  for (const c of getContours(data, true)) {
    if (c.role === "inner") continue;
    if (c.kind === "circle") { out.push(circleRing(c.cx, c.cy, c.r)); continue; }
    if (!c.points || c.closed === false) continue;
    const pts = c.rounded && c.radius > 0 ? roundedContourPoints(c.points, c.radius) : c.points;
    const full = getFullCircle(pts);
    out.push(full ? circleRing(full.cx, full.cy, full.r) : pts);
  }
  return out;
}

// Кольцо окружности: две полуокружности против часовой стрелки.
export const circleRing = (cx, cy, r) => [{ x: cx + r, y: cy, bulge: 1 }, { x: cx - r, y: cy, bulge: 1 }];

// Перемычки фигуры: exportState.bridges = { count, width } (из «Заполнить»).
export function figureBridges(es) {
  const b = es && es.bridges;
  const count = Math.floor(Number(b?.count) || 0), width = Number(b?.width) || 0;
  return count > 0 && width > 0 ? { count, width } : null;
}
