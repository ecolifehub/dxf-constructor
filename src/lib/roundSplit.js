// Разделители, которые строятся по форме фигуры:
//  • gridCuts — N равных частей вдоль длинной стороны габарита (вертикальные
//    или горизонтальные линии), для «Симметрии» с числом, отличным от 2 и 4;
//  • roundCuts — отрезать скругления: на прямых рядом с каждой дугой
//    рез поперёк на расстоянии `straight` мм от точки сопряжения.
// Возвращают отрезки {a, b} в координатах контура (как getSplittablePolygon).

const bbox = (pts) => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
};

export function gridCuts(outer, n) {
  if (!outer || outer.length < 3 || !(n >= 2)) return [];
  const b = bbox(outer);
  const ext = Math.max(b.w, b.h) * 0.03 + 1;
  const out = [];
  for (let i = 1; i < n; i++) {
    if (b.w >= b.h) {
      const x = b.minX + (b.w * i) / n;
      out.push({ a: { x, y: b.minY - ext }, b: { x, y: b.maxY + ext } });
    } else {
      const y = b.minY + (b.h * i) / n;
      out.push({ a: { x: b.minX - ext, y }, b: { x: b.maxX + ext, y } });
    }
  }
  return out;
}

function pip(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], c = poly[j];
    if ((a.y > pt.y) !== (c.y > pt.y) && pt.x < ((c.x - a.x) * (pt.y - a.y)) / (c.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const turnAt = (p0, p1, p2) => {
  const a1 = Math.atan2(p1.y - p0.y, p1.x - p0.x);
  const a2 = Math.atan2(p2.y - p1.y, p2.x - p1.x);
  let d = a2 - a1;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

function circle3(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { x, y, r: Math.hypot(a.x - x, a.y - y) };
}

// Удалить подряд идущие совпадающие точки и замыкающий дубль.
function cleanRing(pts) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-6) out.push({ x: p.x, y: p.y });
  }
  if (out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-6) out.pop();
  return out;
}

// Дуги контура: участки, где соседние точки лежат на одной окружности с малым
// поворотом. Возвращает индексы вершин [s, e] (s и e — точки сопряжения).
export function contourArcs(ringIn) {
  const ring = cleanRing(ringIn);
  const n = ring.length;
  if (n < 4) return { ring, arcs: [] };
  const P = (i) => ring[((i % n) + n) % n];
  const circ = [], turn = [];
  for (let i = 0; i < n; i++) {
    turn[i] = turnAt(P(i - 1), P(i), P(i + 1));
    circ[i] = circle3(P(i - 1), P(i), P(i + 1));
  }
  const MAXT = (35 * Math.PI) / 180, MINT = (0.05 * Math.PI) / 180;
  const same = (i, j) => {
    const a = circ[i], b = circ[j];
    if (!a || !b) return false;
    const tol = Math.max(0.05, a.r * 0.01);
    return Math.sign(turn[i]) === Math.sign(turn[j]) && Math.hypot(a.x - b.x, a.y - b.y) < tol && Math.abs(a.r - b.r) < tol;
  };
  const cand = (i) => Math.abs(turn[i]) > MINT && Math.abs(turn[i]) < MAXT && circ[i];
  // Внутренняя точка дуги: малый поворот и равные соседние хорды (разбиение
  // дуги даёт равные хорды; у точки сопряжения с прямой хорды разные).
  const inner = [];
  for (let i = 0; i < n; i++) {
    if (!cand(i)) { inner[i] = false; continue; }
    const l1 = Math.hypot(P(i).x - P(i - 1).x, P(i).y - P(i - 1).y);
    const l2 = Math.hypot(P(i + 1).x - P(i).x, P(i + 1).y - P(i).y);
    inner[i] = Math.abs(l1 - l2) < Math.max(0.02, 0.03 * Math.max(l1, l2));
  }
  if (inner.every(Boolean)) return { ring, arcs: [], full: true };
  // Начать обход с вершины, которая не внутри дуги.
  let start = inner.findIndex((v) => !v);
  const arcs = [];
  let i = 0;
  while (i < n) {
    const k = (start + i) % n;
    if (!inner[k]) { i++; continue; }
    // начало серии
    let j = i;
    let prevK = k;
    while (j + 1 < n && inner[(start + j + 1) % n] && same(prevK, (start + j + 1) % n)) { j++; prevK = (start + j) % n; }
    arcs.push({ s: (start + i - 1 + n) % n, e: (start + j + 1) % n, c: circ[k] });
    i = j + 1;
  }
  // Дуги одной окружности, разделённые короткой прямой (< 5 мм — например,
  // R чуть меньше половины высоты), считаются одной дугой.
  const segLen = (from, to) => {
    let L = 0;
    for (let k = from; k !== to; k = (k + 1) % n) L += Math.hypot(P(k + 1).x - P(k).x, P(k + 1).y - P(k).y);
    return L;
  };
  for (let guard = 0; arcs.length > 1 && guard < 100; guard++) {
    let merged = false;
    for (let k = 0; k < arcs.length; k++) {
      const A = arcs[k], B = arcs[(k + 1) % arcs.length];
      if (A === B || !A.c || !B.c) continue;
      const close = Math.hypot(A.c.x - B.c.x, A.c.y - B.c.y) < Math.max(5, A.c.r * 0.02) && Math.abs(A.c.r - B.c.r) < Math.max(5, A.c.r * 0.02);
      if (close && segLen(A.e, B.s) < 5) {
        const m = { s: A.s, e: B.e, c: A.c };
        if (arcs.length === 2) return { ring, arcs: [], full: true };
        arcs.splice(k, 1, m);
        arcs.splice(arcs.indexOf(B), 1);
        merged = true;
        break;
      }
    }
    if (!merged) break;
  }
  return { ring, arcs };
}

// Острые углы (поворот > 35°) — есть ли у фигуры «углы» для «С углов».
export function sharpCorners(ringIn) {
  const ring = cleanRing(ringIn || []);
  const n = ring.length;
  let c = 0;
  for (let i = 0; i < n; i++) if (Math.abs(turnAt(ring[(i - 1 + n) % n], ring[i], ring[(i + 1) % n])) > (35 * Math.PI) / 180) c++;
  return c;
}

// Точка на ломаной ring, пройдя dist от вершины idx в направлении dir (+1/−1).
// Останавливается на остром углу (> 35°): возвращает null, если не хватило прямой.
function walk(ring, idx, dir, dist, stopAt) {
  const n = ring.length;
  let i = idx, left = dist;
  for (let guard = 0; guard < n; guard++) {
    const j = (i + dir + n) % n;
    const a = ring[i], b = ring[j];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= L + 1e-9) {
      const t = L > 0 ? left / L : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ux: (b.x - a.x) / (L || 1), uy: (b.y - a.y) / (L || 1) };
    }
    left -= L;
    if (j === stopAt) return null;
    const k = (j + dir + n) % n;
    if (Math.abs(turnAt(a, b, ring[k])) > (35 * Math.PI) / 180) return null;
    i = j;
  }
  return null;
}

// Луч от точки внутрь материала: до первого выхода из материала (+ запас).
function crossCut(P, nx, ny, rings, outer, ext) {
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ex = b.x - a.x, ey = b.y - a.y;
      const den = nx * ey - ny * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a.x - P.x) * ey - (a.y - P.y) * ex) / den;
      const u = ((a.x - P.x) * ny - (a.y - P.y) * nx) / den;
      if (t > 1e-3 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
  }
  if (!isFinite(best)) return null;
  void outer;
  return { a: { x: P.x - nx * ext, y: P.y - ny * ext }, b: { x: P.x + nx * (best + ext), y: P.y + ny * (best + ext) } };
}

export function roundCuts(outerIn, holes = [], straight = 0) {
  const { ring, arcs, full } = contourArcs(outerIn || []);
  if (full || !arcs.length) return [];
  const s = Math.max(0, Number(straight) || 0);
  const b = bbox(ring);
  const ext = Math.max(b.w, b.h) * 0.02 + 1;
  const rings = [ring, ...(holes || []).map(cleanRing).filter((h) => h.length >= 3)];
  const pts = [];
  arcs.forEach((arc, ai) => {
    const prevArc = arcs[(ai - 1 + arcs.length) % arcs.length];
    const nextArc = arcs[(ai + 1) % arcs.length];
    // назад от начала дуги, вперёд от конца — не заходя на соседнюю дугу
    const back = walk(ring, arc.s, -1, s, arcs.length > 1 || prevArc !== arc ? prevArc.e : -1);
    const fwd = walk(ring, arc.e, +1, s, arcs.length > 1 || nextArc !== arc ? nextArc.s : -1);
    if (back) pts.push({ ...back, ux: -back.ux, uy: -back.uy, key: `b${ai}` });
    if (fwd) pts.push({ ...fwd, key: `f${ai}` });
  });
  // Слишком близкие резы (короткая прямая между дугами) — один посередине.
  const merged = [];
  for (const p of pts) {
    const q = merged.find((m) => Math.hypot(m.x - p.x, m.y - p.y) < Math.max(1, s * 0.5) && Math.abs(m.ux * p.ux + m.uy * p.uy) > 0.99);
    if (q) { q.x = (q.x + p.x) / 2; q.y = (q.y + p.y) / 2; } else merged.push({ ...p });
  }
  const out = [];
  for (const p of merged) {
    let nx = -p.uy, ny = p.ux;
    if (!pip({ x: p.x + nx * 0.5, y: p.y + ny * 0.5 }, ring)) { nx = -nx; ny = -ny; }
    const seg = crossCut(p, nx, ny, rings, ring, ext);
    if (!seg) continue;
    // Сплошная фигура: рез сверху и снизу лежит на одной прямой — один рез.
    const dup = out.find((o) => {
      const ux = o.b.x - o.a.x, uy = o.b.y - o.a.y, L = Math.hypot(ux, uy) || 1;
      const cross = (q) => Math.abs(((q.x - o.a.x) * uy - (q.y - o.a.y) * ux) / L);
      const vx = seg.b.x - seg.a.x, vy = seg.b.y - seg.a.y;
      if (Math.abs(ux * vy - uy * vx) / (L * (Math.hypot(vx, vy) || 1)) > 1e-3 || cross(seg.a) > 0.5 || cross(seg.b) > 0.5) return false;
      const t = (q) => ((q.x - o.a.x) * ux + (q.y - o.a.y) * uy) / L;
      const s0 = Math.min(t(seg.a), t(seg.b)), s1 = Math.max(t(seg.a), t(seg.b));
      return s0 <= L + 0.5 && s1 >= -0.5;
    });
    if (!dup) { out.push(seg); continue; }
    const ux = dup.b.x - dup.a.x, uy = dup.b.y - dup.a.y, L = Math.hypot(ux, uy) || 1;
    const t = (q) => ((q.x - dup.a.x) * ux + (q.y - dup.a.y) * uy) / L;
    const at = (v) => ({ x: dup.a.x + (ux / L) * v, y: dup.a.y + (uy / L) * v });
    const lo = Math.min(0, t(seg.a), t(seg.b)), hi = Math.max(L, t(seg.a), t(seg.b));
    dup.a = at(lo); dup.b = at(hi);
  }
  return out;
}
