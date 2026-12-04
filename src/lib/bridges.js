// Перемычки между деталями раскладки: полоска шириной w через зазор между
// соседними деталями. Контуры обеих деталей в этом месте разрываются на w и
// соединяются двумя отрезками — детали вместе с перемычками режутся одним
// общим контуром и при резке не проваливаются.
// exportState.bridges = { count, width, gap }: count — перемычек на каждую
// пару соседей, gap — зазор раскладки (соседи — детали не дальше него).
// Контур — кольцо точек { x, y, bulge } (bulge у начала ребра — дуга).
import { getContours, roundedContourPoints } from "./dxfHoles";
import { getFullCircle } from "./contourArcs";
import { joinPaths } from "./drawCloseSmooth";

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

// Кольцо → рёбра, общая длина и мелкие отрезки (дуги по 1°) с положением s.
function ringInfo(ring) {
  const edges = ring.map((p, i) => edgeOf(p, ring[(i + 1) % ring.length])).filter((e) => e.len > EPS);
  const starts = [];
  let total = 0;
  for (const e of edges) { starts.push(total); total += e.len; }
  const flat = [];
  edges.forEach((e, i) => {
    const n = e.bulge ? Math.max(1, Math.ceil(Math.abs(e.theta) / (Math.PI / 180))) : 1;
    let prev = e.at(0);
    for (let k = 1; k <= n; k++) {
      const q = e.at(k / n);
      flat.push({ p: prev, q, s0: starts[i] + (e.len * (k - 1)) / n, s1: starts[i] + (e.len * k) / n });
      prev = q;
    }
  });
  for (const f of flat) {
    f.box = { minX: Math.min(f.p.x, f.q.x), maxX: Math.max(f.p.x, f.q.x), minY: Math.min(f.p.y, f.q.y), maxY: Math.max(f.p.y, f.q.y) };
  }
  // Направление обхода (по мелким отрезкам) — чтобы знать, где «наружу».
  let area2 = 0;
  for (const f of flat) area2 += f.p.x * f.q.y - f.q.x * f.p.y;
  return { ring, edges, starts, total, flat, ccw: area2 > 0 };
}
const pointAt = (info, s) => {
  let d = ((s % info.total) + info.total) % info.total;
  for (let i = 0; i < info.edges.length; i++) {
    const e = info.edges[i];
    if (d <= e.len + EPS) return e.at(Math.min(1, d / e.len));
    d -= e.len;
  }
  return info.edges[0].at(0);
};
// Ближайшая точка контура: { s, d }.
function nearestOn(info, p) {
  let best = { s: 0, d: Infinity };
  for (const f of info.flat) {
    const dx = f.q.x - f.p.x, dy = f.q.y - f.p.y, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - f.p.x) * dx + (p.y - f.p.y) * dy) / l2)) : 0;
    const d = Math.hypot(f.p.x + dx * t - p.x, f.p.y + dy * t - p.y);
    if (d < best.d) best = { s: f.s0 + (f.s1 - f.s0) * t, d };
  }
  return best;
}

// Кусок ребра e от доли f0 до f1 — начальная точка с bulge куска.
const piece = (e, f0, f1) => {
  const p = e.at(f0);
  return e.bulge ? { ...p, bulge: Math.tan((e.theta * (f1 - f0)) / 4) } : { ...p };
};
// Путь вдоль контура от s0 до s1 (s1 может уходить за total — по кругу).
function pathBetween(info, s0, s1) {
  const pts = [];
  const { edges, starts, total } = info;
  for (let lap = 0; lap < 3; lap++) {
    for (let i = 0; i < edges.length; i++) {
      const e0 = starts[i] + lap * total, e1 = e0 + edges[i].len;
      if (e1 <= s0 + EPS || e0 >= s1 - EPS) continue;
      const f0 = Math.max(0, (s0 - e0) / edges[i].len), f1 = Math.min(1, (s1 - e0) / edges[i].len);
      if (f1 - f0 < EPS) continue;
      pts.push(piece(edges[i], f0, f1));
      if (e1 >= s1 - EPS) { const end = edges[i].at(f1); pts.push({ x: end.x, y: end.y }); return pts; }
    }
  }
  return pts;
}

// Кольцо окружности: две полуокружности против часовой стрелки.
export const circleRing = (cx, cy, r) => [{ x: cx + r, y: cy, bulge: 1 }, { x: cx - r, y: cy, bulge: 1 }];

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

// Все контуры основы (наружный и вырезы) — за них держатся детали.
export function frameRings(data) {
  const out = [];
  for (const c of getContours(data, true)) {
    if (c.kind === "circle") { out.push(circleRing(c.cx, c.cy, c.r)); continue; }
    if (!c.points || c.closed === false) continue;
    const pts = c.rounded && c.radius > 0 ? roundedContourPoints(c.points, c.radius) : c.points;
    const full = getFullCircle(pts);
    out.push(full ? circleRing(full.cx, full.cy, full.r) : pts);
  }
  return out;
}

// Локальные мм фигуры ↔ координаты листа (как в DXF: поворот, затем сдвиг).
export function toSheet(p, t) {
  const ang = ((Number(t?.angle) || 0) * Math.PI) / 180, c = Math.cos(ang), s = Math.sin(ang);
  const out = { x: p.x * c - p.y * s + (Number(t?.offsetX) || 0), y: p.x * s + p.y * c + (Number(t?.offsetY) || 0) };
  if (Number(p.bulge)) out.bulge = Number(p.bulge);
  return out;
}
export function toLocal(p, t) {
  const ang = ((Number(t?.angle) || 0) * Math.PI) / 180, c = Math.cos(ang), s = Math.sin(ang);
  const x = p.x - (Number(t?.offsetX) || 0), y = p.y - (Number(t?.offsetY) || 0);
  return { x: x * c + y * s, y: -x * s + y * c };
}

// Настройки перемычек фигуры (из «Заполнить» или панели «Инструменты»).
export function figureBridges(es) {
  const b = es && es.bridges;
  const count = Math.floor(Number(b?.count) || 0), width = Number(b?.width) || 0;
  const gap = Number(b?.gap);
  return count > 0 && width > 0 ? { count, width, gap: Number.isFinite(gap) && gap > 0 ? gap : 2, frame: !!b.frame } : null;
}

const boxOf = (pts) => pts.reduce((b, p) => ({ minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x), minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
const boxesNear = (a, b, pad) => !(a.maxX + pad < b.minX || b.maxX + pad < a.minX || a.maxY + pad < b.minY || b.maxY + pad < a.minY);

// Участки контура A (интервалы s), где контур B напротив — не дальше maxGap.
function facingRuns(A, B, maxGap) {
  const cosTol = Math.cos((20 * Math.PI) / 180);
  const iv = [];
  for (const a of A.flat) {
    const ax = a.q.x - a.p.x, ay = a.q.y - a.p.y, la = Math.hypot(ax, ay);
    if (la < EPS) continue;
    const ux = ax / la, uy = ay / la;
    for (const b of B.flat) {
      if (!boxesNear(a.box, b.box, maxGap)) continue;
      const bx = b.q.x - b.p.x, by = b.q.y - b.p.y, lb = Math.hypot(bx, by);
      if (lb < EPS || Math.abs((ux * bx + uy * by) / lb) < cosTol) continue; // стороны почти параллельны
      // Проекция b на прямую a.
      const t1 = (b.p.x - a.p.x) * ux + (b.p.y - a.p.y) * uy, t2 = (b.q.x - a.p.x) * ux + (b.q.y - a.p.y) * uy;
      const t0 = Math.max(0, Math.min(t1, t2)), tEnd = Math.min(la, Math.max(t1, t2));
      if (tEnd - t0 < EPS) continue;
      const near = (t) => {
        const p = { x: a.p.x + ux * t, y: a.p.y + uy * t };
        const l2 = lb * lb, tt = Math.max(0, Math.min(1, ((p.x - b.p.x) * bx + (p.y - b.p.y) * by) / l2));
        return Math.hypot(b.p.x + bx * tt - p.x, b.p.y + by * tt - p.y) <= maxGap;
      };
      if (!near(t0) || !near(tEnd)) continue;
      iv.push([a.s0 + ((a.s1 - a.s0) * t0) / la, a.s0 + ((a.s1 - a.s0) * tEnd) / la]);
    }
  }
  iv.sort((x, y) => x[0] - y[0]);
  const runs = [];
  for (const [s0, s1] of iv) {
    const last = runs[runs.length - 1];
    if (last && s0 <= last[1] + 0.05) last[1] = Math.max(last[1], s1);
    else runs.push([s0, s1]);
  }
  // Участок через начало контура.
  if (runs.length > 1 && runs[0][0] <= 0.05 && runs[runs.length - 1][1] >= A.total - 0.05) {
    const tail = runs.pop();
    runs[0] = [tail[0] - A.total, runs[0][1]];
  }
  return runs;
}


// Наружу от контура в точке s (единичный вектор).
function outwardAt(info, s) {
  const a = pointAt(info, s - 0.05), b = pointAt(info, s + 0.05);
  const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
  return info.ccw ? { x: ty / l, y: -tx / l } : { x: -ty / l, y: tx / l };
}
const angleBetween = (u, v) => Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));

// Все перемычки листа. figures — фигуры модели (transform в мм листа).
// count — перемычек на каждую деталь, по разным сторонам. Сначала детали
// связываются в одно целое (по самым длинным общим сторонам), потом каждая
// добирает недостающие — со сторон, где перемычек ещё нет. Фигура с
// bridges.frame (основа «Куда») держит соседние детали за свои контуры.
// → { list: [{ ia, ib, w, quad: [a1, b1, b2, a2] }], gaps: Map(индекс → [{ p, w }]) }
export function computeBridges(figures) {
  const parts = [];
  (figures || []).forEach((f, i) => {
    const b = figureBridges(f.exportState);
    if (!b) return;
    const es = f.exportState || {};
    if (es.split && es.cutLines && es.cutLines.length) return;
    const rings = b.frame ? frameRings(f.data || {}) : outerRings(f.data || {});
    for (const ring of rings) {
      const sheet = ring.map((p) => toSheet(p, f.transform));
      if (sheet.length < 2) continue;
      const info = ringInfo(sheet);
      if (!(info.total > 0)) continue;
      parts.push({ i, b, frame: !!b.frame, info, box: boxOf(info.flat.flatMap((x) => [x.p, x.q])) });
    }
  });
  // Кандидаты: середина каждого участка, где две детали смотрят друг на
  // друга; на длинных участках — ещё два места (запасные).
  const cands = [];
  for (let x = 0; x < parts.length; x++) {
    for (let y = x + 1; y < parts.length; y++) {
      let A = parts[x], B = parts[y];
      if (A.i === B.i || (A.frame && B.frame)) continue;
      if (A.frame) [A, B] = [B, A]; // участок всегда считается по детали
      const w = Math.min(A.b.width, B.b.width);
      const maxGap = Math.max(A.b.gap, B.b.gap) * 1.5 + 0.5;
      if (!boxesNear(A.box, B.box, maxGap)) continue;
      for (const [r0, r1] of facingRuns(A.info, B.info, maxGap)) {
        const a = r0 + w * 1.5, b = r1 - w * 1.5;
        if (b - a < 0) continue;
        const len = r1 - r0;
        const spots = [[(a + b) / 2, 0]];
        if (b - a > w * 12) spots.push([a + (b - a) / 4, 1], [a + (3 * (b - a)) / 4, 1]);
        for (const [sA, rank] of spots) {
          const pa = pointAt(A.info, sA);
          const { s: sB, d } = nearestOn(B.info, pa);
          if (!(d <= maxGap) || d < 1e-3) continue;
          cands.push({ A, B, w, sA, sB, len, rank, nA: outwardAt(A.info, sA), nB: outwardAt(B.info, sB) });
        }
      }
    }
  }
  // Узлы — фигуры (кольца одной фигуры — один узел).
  const root = new Map();
  const find = (k) => { while (root.get(k) !== k) { root.set(k, root.get(root.get(k))); k = root.get(k); } return k; };
  for (const p of parts) root.set(p.i, p.i);
  const chosen = new Set();
  const normals = new Map(); // фигура → направления её перемычек
  const take = (c) => {
    chosen.add(c);
    for (const [part, n] of [[c.A, c.nA], [c.B, c.nB]]) {
      if (!normals.has(part.i)) normals.set(part.i, []);
      normals.get(part.i).push(n);
    }
  };
  // 1) Связать всё в одно целое: самые длинные общие стороны первыми.
  for (const c of [...cands].filter((c) => c.rank === 0).sort((a, b) => b.len - a.len)) {
    const ra = find(c.A.i), rb = find(c.B.i);
    if (ra === rb) continue;
    root.set(ra, rb);
    take(c);
  }
  // 2) Добрать до count на деталь — со сторон, где перемычек ещё нет.
  const ids = [...new Set(parts.filter((p) => !p.frame).map((p) => p.i))];
  for (const id of ids) {
    const need = parts.find((p) => p.i === id).b.count;
    for (let guard = 0; guard < 32 && (normals.get(id) || []).length < need; guard++) {
      let best = null, bestScore = -Infinity;
      for (const c of cands) {
        if (chosen.has(c) || (c.A.i !== id && c.B.i !== id)) continue;
        const n = c.A.i === id ? c.nA : c.nB;
        const spread = Math.min(Math.PI, ...(normals.get(id) || []).map((m) => angleBetween(n, m)));
        // Уже занятое место рядом — не годится.
        const near = [...chosen].some((o) => (o.A === c.A && Math.abs(o.sA - c.sA) < c.w * 4) || (o.B === c.B && Math.abs(o.sB - c.sB) < c.w * 4));
        if (near) continue;
        const score = spread * 1000 - c.rank * 100 + Math.min(c.len, 99);
        if (score > bestScore) { bestScore = score; best = c; }
      }
      if (!best) break;
      take(best);
    }
  }
  const list = [], gaps = new Map();
  const addGap = (i, p, w) => { if (!gaps.has(i)) gaps.set(i, []); gaps.get(i).push({ p, w }); };
  for (const c of chosen) {
    const { A, B, w, sA, sB } = c;
    const a1 = pointAt(A.info, sA - w / 2), a2 = pointAt(A.info, sA + w / 2);
    let b1 = pointAt(B.info, sB - w / 2), b2 = pointAt(B.info, sB + w / 2);
    // Конец A соединяется с ближним концом B.
    if (Math.hypot(a1.x - b1.x, a1.y - b1.y) > Math.hypot(a1.x - b2.x, a1.y - b2.y)) [b1, b2] = [b2, b1];
    list.push({ ia: A.i, ib: B.i, w, quad: [a1, b1, b2, a2] });
    addGap(A.i, pointAt(A.info, sA), w);
    addGap(B.i, pointAt(B.info, sB), w);
  }
  return { list, gaps };
}

// Контур (координаты листа) с разрывами в местах перемычек → открытые куски
// или null, если на этом контуре перемычек нет.
export function ringRunsWithGaps(ring, gaps, tol = 0.6) {
  if (!gaps || !gaps.length || !ring || ring.length < 2) return null;
  const info = ringInfo(ring);
  if (!(info.total > 0)) return null;
  const cuts = [];
  for (const g of gaps) {
    const { s, d } = nearestOn(info, g.p);
    if (d <= tol) cuts.push([s - g.w / 2, s + g.w / 2]);
  }
  if (!cuts.length) return null;
  cuts.sort((a, b) => a[0] - b[0]);
  const runs = [];
  for (let k = 0; k < cuts.length; k++) {
    const s0 = cuts[k][1];
    const s1 = k + 1 < cuts.length ? cuts[k + 1][0] : cuts[0][0] + info.total;
    if (s1 - s0 > EPS) { const run = pathBetween(info, s0, s1); if (run.length >= 2) runs.push(run); }
  }
  return runs;
}

// Отрезки перемычек: концы берутся с настоящих разорванных контуров (у
// эллипса и сглаженных фигур они чуть отличаются от расчётных).
export function bridgeLines(runs, list) {
  const ends = runs.flatMap((r) => [r[0], r[r.length - 1]]);
  const closest = (p) => ends.reduce((best, e) => (Math.hypot(e.x - p.x, e.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y) ? e : best), ends[0] || p);
  const lines = [];
  for (const br of list) {
    const [a1, b1, b2, a2] = br.quad.map(closest);
    lines.push([{ x: a1.x, y: a1.y }, { x: b1.x, y: b1.y }], [{ x: a2.x, y: a2.y }, { x: b2.x, y: b2.y }]);
  }
  return lines;
}

// Куски контуров + перемычки → общие контуры (замкнутые, где сошлись).
export function joinBridged(runs, lines) {
  return joinPaths([...runs, ...lines].map((points) => ({ points })), 0.02);
}
