// Разбиение контура на части конечными отрезками реза.
// Контур может иметь отверстия: { outer, holes }.
// Отрезки реза — конечные сегменты { p1, p2 }; рез проходит только между концами.
import { getContours, roundedContourPoints, holeOutline, holeSecond, holeShapeOf, overlappingHoles, shapeReach } from "./dxfHoles";
import { tessellateContour } from "./contourArcs";

const num = (v) => Number(v) || 0;
const R = 1000; // округление для ключа вершины (0.001 мм)
const ARC_STEP_DEG = 1;
const key = (p) => `${Math.round(p.x * R)},${Math.round(p.y * R)}`;
const ptEq = (a, b) => key(a) === key(b);

function circleToPoly(cx, cy, r, steps = 96) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function contourToPts(c) {
  if (c.rounded && c.radius > 0) return roundedContourPoints(c.points, c.radius).map((p) => ({ x: p.x, y: p.y }));
  return (c.points || []).map((p) => ({ x: p.x, y: p.y }));
}

// Возвращает { outer, holes } для режущегося контура или null.
export function getSplittablePolygon(data) {
  if (data.construction_type === 'custom') {
    // Рез работает с ломаными: дуги разбиваются мелко, иначе ребро стало бы прямым.
    const regions = (data.custom_contour?.polygons || []).map((region) => ({
      ...region,
      outer: tessellateContour(region.outer, ARC_STEP_DEG),
      holes: (region.holes || []).map((ring) => tessellateContour(ring, ARC_STEP_DEG)),
    }));
    return regions.length ? { ...regions[0], regions } : null;
  }
  let contours;
  try {
    contours = getContours(data);
  } catch (e) {
    return null;
  }
  const closed = contours.filter((c) => c.closed !== false && c.kind !== "circle");
  const circles = contours.filter((c) => c.kind === "circle");

  if (closed.length >= 1 && circles.length === 0) {
    const outer = closed.find((c) => c.role !== "inner") || closed[0];
    const inners = closed.filter((c) => c !== outer && c.role === "inner");
    const outerPts = contourToPts(outer);
    if (!outerPts || outerPts.length < 3) return null;
    return { outer: outerPts, holes: inners.map(contourToPts).filter((h) => h.length >= 3) };
  }
  if (circles.length >= 1 && closed.length === 0) {
    const outer = circles.find((c) => c.role !== "inner") || circles[0];
    const inners = circles.filter((c) => c !== outer && c.role === "inner");
    return {
      outer: circleToPoly(outer.cx, outer.cy, outer.r),
      holes: inners.map((c) => circleToPoly(c.cx, c.cy, c.r)),
    };
  }
  return null;
}

function normAngle(a) {
  while (a < 0) a += 2 * Math.PI;
  while (a >= 2 * Math.PI) a -= 2 * Math.PI;
  return a;
}

// Пересечение двух отрезков (точка или null).
function segIntersect(a1, a2, b1, b2) {
  const d1x = a2.x - a1.x, d1y = a2.y - a1.y;
  const d2x = b2.x - b1.x, d2y = b2.y - b1.y;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-12) return null;
  const t = ((b1.x - a1.x) * d2y - (b1.y - a1.y) * d2x) / denom;
  const u = ((b1.x - a1.x) * d1y - (b1.y - a1.y) * d1x) / denom;
  if (t < -1e-7 || t > 1 + 1e-7 || u < -1e-7 || u > 1 + 1e-7) return null;
  return { x: a1.x + d1x * t, y: a1.y + d1y * t };
}

// Лежит ли точка p на отрезке [a,b] (с допуском).
function onSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-18) return Math.abs(p.x - a.x) < 1e-4 && Math.abs(p.y - a.y) < 1e-4;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  if (t < -1e-7 || t > 1 + 1e-7) return false;
  const px = a.x + t * dx, py = a.y + t * dy;
  return Math.abs(px - p.x) < 1e-4 && Math.abs(py - p.y) < 1e-4;
}

// Проекция точки p на отрезок [a,b] (ближайшая точка и расстояние).
function projectOnSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + t * dx, y = a.y + t * dy;
  return { point: { x, y }, dist: Math.hypot(p.x - x, p.y - y) };
}

function signedArea(poly) {
  let s = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

export function pointInPolygon(pt, poly) {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
      (pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// Внутренняя точка контура (чуть внутрь от середины первого ребра).
// Учитывает ориентацию: для CCW — левая нормаль, для CW — правая.
function interiorPoint(poly) {
  const sign = signedArea(poly) < 0 ? -1 : 1;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * sign, ny = (dx / len) * sign;
    return { x: mx + nx * 1e-3, y: my + ny * 1e-3 };
  }
  return { x: poly[0].x, y: poly[0].y };
}

// Пересечение луча (из p в направлении dir) с отрезком [a,b]. Возвращает {point, t} или null.
function raySegHit(p, dir, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const denom = dir.x * dy - dir.y * dx;
  if (Math.abs(denom) < 1e-12) return null;
  const t = ((a.x - p.x) * dy - (a.y - p.y) * dx) / denom;
  const u = ((a.x - p.x) * dir.y - (a.y - p.y) * dir.x) / denom;
  if (t < 1e-6 || u < -1e-7 || u > 1 + 1e-7) return null;
  return { point: { x: p.x + t * dir.x, y: p.y + t * dir.y }, t };
}

// Продление конца реза вдоль направления до пересечения с границей контура или другим резом.
function extendToEnd(p, dir, polyEdges, cutSegs, selfIdx) {
  let best = null, bestT = Infinity;
  for (const e of polyEdges) {
    const h = raySegHit(p, dir, e.a, e.b);
    if (h && h.t < bestT) { bestT = h.t; best = h.point; }
  }
  for (let k = 0; k < cutSegs.length; k++) {
    if (k === selfIdx) continue;
    const h = raySegHit(p, dir, cutSegs[k].p1, cutSegs[k].p2);
    if (h && h.t < bestT) { bestT = h.t; best = h.point; }
  }
  return best;
}

// Привязка концов отрезков реза к границе контура и другим резам (в пределах допуска),
// а для непривязанных концов — продление вдоль линии реза до пересечения с контуром/резом.
function snapSegments(segments, polyEdges, tol, shape = null) {
  const others = segments.slice();
  // Конец вне материала (снаружи фигуры или в вырезе) привязывается только
  // к контуру, не к соседним разделителям: иначе соседняя линия перекашивалась.
  const inMaterial = (p) => !shape || (pointInPolygon(p, shape.outer) && !(shape.holes || []).some((h) => pointInPolygon(p, h)));
  const snapped = segments.map((s, si) => {
    const snap = (p) => {
      let best = null, bestD = tol;
      for (const e of polyEdges) {
        const pr = projectOnSeg(p, e.a, e.b);
        if (pr.dist < bestD) { bestD = pr.dist; best = pr.point; }
      }
      if (!inMaterial(p)) return best || p;
      for (let k = 0; k < others.length; k++) {
        if (k === si) continue;
        const pr = projectOnSeg(p, others[k].p1, others[k].p2);
        if (pr.dist < bestD) { bestD = pr.dist; best = pr.point; }
      }
      return best || p;
    };
    return { p1: snap(s.p1), p2: snap(s.p2), orig1: s.p1, orig2: s.p2 };
  });
  // Продление непривязанных концов — луч в обе стороны, берётся ближайшее попадание.
  return snapped.map((s, si) => {
    const dir = { x: s.p2.x - s.p1.x, y: s.p2.y - s.p1.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    const ux = dir.x / len, uy = dir.y / len;
    const cutSegs = snapped.map((x) => ({ p1: x.p1, p2: x.p2 }));
    const fix = (p, orig) => {
      if (p !== orig) return p; // уже привязан
      const h1 = extendToEnd(p, { x: ux, y: uy }, polyEdges, cutSegs, si);
      const h2 = extendToEnd(p, { x: -ux, y: -uy }, polyEdges, cutSegs, si);
      const d1 = h1 ? Math.hypot(h1.x - p.x, h1.y - p.y) : Infinity;
      const d2 = h2 ? Math.hypot(h2.x - p.x, h2.y - p.y) : Infinity;
      if (d1 < d2) return h1;
      if (d2 < Infinity) return h2;
      return p;
    };
    return { p1: fix(s.p1, s.orig1), p2: fix(s.p2, s.orig2) };
  });
}

// Разрезает контур (с отверстиями) конечными отрезками.
// segments: [{ p1, p2 }] — концы линии реза.
// Возвращает [{ outer, holes }].
// Разделители на одной прямой, которые перекрываются (например, свободный
// поверх реза «Скруглений»), — один отрезок: иначе граф реза ломается.
export function mergeCollinear(segs) {
  const out = [];
  for (const s0 of segs) {
    const seg = { ...s0, p1: { ...s0.p1 }, p2: { ...s0.p2 } };
    let merged = true;
    while (merged) {
      merged = false;
      for (let k = 0; k < out.length; k++) {
        const o = out[k];
        const ux = o.p2.x - o.p1.x, uy = o.p2.y - o.p1.y, L = Math.hypot(ux, uy) || 1;
        const vx = seg.p2.x - seg.p1.x, vy = seg.p2.y - seg.p1.y, M = Math.hypot(vx, vy) || 1;
        if (Math.abs(ux * vy - uy * vx) / (L * M) > 1e-4) continue;
        const off = (q) => Math.abs(((q.x - o.p1.x) * uy - (q.y - o.p1.y) * ux) / L);
        if (off(seg.p1) > 0.05 || off(seg.p2) > 0.05) continue;
        const t = (q) => ((q.x - o.p1.x) * ux + (q.y - o.p1.y) * uy) / L;
        const lo = Math.min(t(seg.p1), t(seg.p2)), hi = Math.max(t(seg.p1), t(seg.p2));
        if (lo > L + 0.05 || hi < -0.05) continue;
        const at = (v) => ({ x: o.p1.x + (ux / L) * v, y: o.p1.y + (uy / L) * v });
        seg.p1 = at(Math.min(0, lo)); seg.p2 = at(Math.max(L, hi));
        out.splice(k, 1);
        merged = true;
        break;
      }
    }
    out.push(seg);
  }
  return out;
}

export function splitBySegments(shape, segments) {
  if (shape?.regions) return shape.regions.flatMap((region) => splitBySegments(region, segments));
  if (!shape || !shape.outer || shape.outer.length < 3) return [];
  let segs = mergeCollinear((segments || []).filter((s) => s && s.p1 && s.p2 && !ptEq(s.p1, s.p2)));
  if (!segs.length) return [{ outer: shape.outer, holes: shape.holes || [] }];

  // Допуск привязки — небольшой процент от габарита контура.
  const xs = shape.outer.map((p) => p.x), ys = shape.outer.map((p) => p.y);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const tol = Math.max(1, diag * 0.012);

  // Граничные рёбра контура (для привязки).
  const polyEdges = [];
  const addPoly = (pts) => {
    for (let i = 0; i < pts.length; i++)
      polyEdges.push({ a: pts[i], b: pts[(i + 1) % pts.length] });
  };
  addPoly(shape.outer);
  (shape.holes || []).forEach(addPoly);

  segs = snapSegments(segs, polyEdges, tol, shape);

  // 1. Все рёбра: граница контура + отрезки реза.
  const rawEdges = [];
  for (const e of polyEdges) rawEdges.push({ a: e.a, b: e.b, type: "bound" });
  segs.forEach((s) => rawEdges.push({ a: s.p1, b: s.p2, type: "cut" }));

  // 2. Разбить каждое ребро в точках пересечений и T-стыков.
  const splitEdge = (e) => {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
    const len2 = dx * dx + dy * dy || 1;
    const param = (p) => ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / len2;
    const pts = [{ p: e.a, t: 0 }, { p: e.b, t: 1 }];
    for (const o of rawEdges) {
      if (o === e) continue;
      const ip = segIntersect(e.a, e.b, o.a, o.b);
      if (ip) pts.push({ p: ip, t: param(ip) });
      if (onSeg(o.a, e.a, e.b) && !ptEq(o.a, e.a) && !ptEq(o.a, e.b)) pts.push({ p: o.a, t: param(o.a) });
      if (onSeg(o.b, e.a, e.b) && !ptEq(o.b, e.a) && !ptEq(o.b, e.b)) pts.push({ p: o.b, t: param(o.b) });
    }
    pts.sort((x, y) => x.t - y.t);
    const out = [];
    for (const s of pts) if (!out.length || !ptEq(out[out.length - 1].p, s.p)) out.push(s);
    const atomics = [];
    for (let i = 0; i < out.length - 1; i++)
      atomics.push({ a: out[i].p, b: out[i + 1].p, type: e.type });
    return atomics;
  };

  const atomic = [];
  for (const e of rawEdges) atomic.push(...splitEdge(e));

  // 3. Вершины.
  const vmap = new Map();
  const verts = [];
  const vidx = (p) => {
    const k = key(p);
    if (vmap.has(k)) return vmap.get(k);
    const i = verts.length;
    verts.push({ x: p.x, y: p.y });
    vmap.set(k, i);
    return i;
  };

  // 4. Полурёбра.
  const he = [];
  for (const e of atomic) {
    const o = vidx(e.a), d = vidx(e.b);
    const fi = he.length;
    he.push({ o, d, twin: fi + 1, angle: 0, next: -1, used: false });
    he.push({ o: d, d: o, twin: fi, angle: 0, next: -1, used: false });
  }
  for (const h of he) h.angle = Math.atan2(verts[h.d].y - verts[h.o].y, verts[h.d].x - verts[h.o].x);

  // 5. Степени вершин и удаление висящих рёбер (концы внутри контура).
  const incident = verts.map(() => []);
  atomic.forEach((e, i) => {
    const oa = vidx(e.a), ob = vidx(e.b);
    incident[oa].push(i);
    incident[ob].push(i);
  });
  const removed = new Array(atomic.length).fill(false);
  let changed = true;
  while (changed) {
    changed = false;
    for (let vi = 0; vi < verts.length; vi++) {
      const inc = incident[vi].filter((i) => !removed[i]);
      if (inc.length === 1) { removed[inc[0]] = true; changed = true; }
    }
  }
  const heRemoved = (i) => removed[Math.floor(i / 2)];

  // 6. Исходящие полурёбра по вершинам, отсортированные по углу.
  const outHE = verts.map(() => []);
  for (let i = 0; i < he.length; i++) if (!heRemoved(i)) outHE[he[i].o].push(i);
  outHE.forEach((arr) => arr.sort((a, b) => he[a].angle - he[b].angle));

  const findNext = (hi) => {
    const h = he[hi];
    const arr = outHE[h.d];
    // Индекс близнеца в угловом порядке; берём предыдущее полу-ребро (CCW),
    // чтобы обходить грани против часовой стрелки (детали = CCW).
    const twinIdx = arr.indexOf(h.twin);
    if (twinIdx === -1) return -1;
    return arr[(twinIdx - 1 + arr.length) % arr.length];
  };

  // 7. Обход граней.
  const loops = [];
  for (let i = 0; i < he.length; i++) {
    if (heRemoved(i) || he[i].used) continue;
    const loop = [];
    let cur = i;
    while (cur !== -1 && !he[cur].used) {
      he[cur].used = true;
      loop.push(verts[he[cur].o]);
      cur = findNext(cur);
    }
    if (cur === -1) continue;
    if (loop.length >= 3) loops.push(loop);
  }

  // 8. Классификация граней.
  // В принятой конвенции обхода (findNext = предыдущее полу-ребро в CCW-порядке)
  // все ограниченные грани обходятся против часовой стрелки (CCW, площадь > 0),
  // а внешняя (неограниченная) грань — по часовой стрелке (CW, площадь < 0).
  // Поэтому CW-циклы это внешняя грань, и их не нужно назначать деталям.
  // Ограниченные грани делим на материал (вне исходных отверстий) и полости
  // (внутри исходных отверстий) — полости становятся внутренними отверстиями деталей.
  const bounded = [];
  for (const loop of loops) {
    const a = signedArea(loop);
    if (a <= 1e-6) continue; // внешняя грань (CW) — пропускаем
    const ip = interiorPoint(loop);
    const inOuter = pointInPolygon(ip, shape.outer);
    let inHole = false;
    for (const h of (shape.holes || [])) { if (pointInPolygon(ip, h)) { inHole = true; break; } }
    bounded.push({ loop, ip, isHole: inHole || !inOuter });
  }

  const pieces = [];
  for (const b of bounded) {
    if (b.isHole) continue;
    const innerHoles = bounded
      .filter((h2) => h2.isHole && pointInPolygon(h2.ip, b.loop))
      .map((h2) => h2.loop);
    pieces.push({ outer: b.loop, holes: innerHoles });
  }
  return pieces;
}

// Аннотации для визуализации разделённых деталей (только для превью, не для DXF).
// segments — отрезки реза; рёбра детали, лежащие на отрезке реза, помечаются углом.
export function pieceAnnotations(pieces, segments) {
  const segs = (segments || []).filter((s) => s && s.p1 && s.p2);
  return (pieces || []).map((p) => {
    const outer = p.outer || p;
    if (!outer || outer.length < 3) return { w: 0, h: 0, minX: 0, maxX: 0, minY: 0, maxY: 0, cutEdges: [] };
    const xs = outer.map((pt) => pt.x), ys = outer.map((pt) => pt.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = maxX - minX, h = maxY - minY;
    const cutEdges = [];
    const n = outer.length;
    for (let i = 0; i < n; i++) {
      const a = outer[i], b = outer[(i + 1) % n];
      for (const s of segs) {
        const d1 = projectOnSeg(a, s.p1, s.p2).dist;
        const d2 = projectOnSeg(b, s.p1, s.p2).dist;
        if (d1 < 0.5 && d2 < 0.5) {
          const ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
          cutEdges.push({
            mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2,
            angleDeg: Math.round((ang + 360) % 360),
          });
          break;
        }
      }
    }
    return { w, h, minX, maxX, minY, maxY, cutEdges };
  });
}

export function polygonCentroid(poly) {
  let cx = 0, cy = 0, a = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p0 = poly[i], p1 = poly[(i + 1) % n];
    const cr = p0.x * p1.y - p1.x * p0.y;
    a += cr;
    cx += (p0.x + p1.x) * cr;
    cy += (p0.y + p1.y) * cr;
  }
  if (Math.abs(a) < 1e-6) {
    return {
      x: poly.reduce((s, p) => s + p.x, 0) / Math.max(n, 1),
      y: poly.reduce((s, p) => s + p.y, 0) / Math.max(n, 1),
    };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

// Шип-паз: на рёбрах детали, лежащих на отрезках реза, добавляет выступ («папа»)
// или выемку («мама») в форме усечённого круга. Роль определяется стороной линии
// реза, на которой находится центроид детали — у соседних деталей роли
// противоположны.
// R — номинальный радиус круга (size/2). ratio (0..1) — доля площади круга,
// которая остаётся в шипе/выемке: 0,5 = полукруг, 0,7 = 70% площади.
// Хорда лежит на ребре реза; центр круга смещён от ребра на h, подобранную так,
// чтобы площадь выступа = ratio·πR².
// jointOpts: { ratio, count }
function capAreaAbove(R, h) {
  if (h >= R) return Math.PI * R * R;
  if (h <= -R) return 0;
  return R * R * Math.acos(-h / R) + h * Math.sqrt(R * R - h * h);
}
function solveJointOffset(R, ratio) {
  const target = Math.max(0, Math.min(1, ratio)) * Math.PI * R * R;
  let lo = -R, hi = R;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (capAreaAbove(R, mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
function applyJointsToPieceOuter(outer, segments, R, jointOpts) {
  if (!outer || outer.length < 3 || R <= 0.01) return outer;
  const ratio = Math.max(0, Math.min(1, num(jointOpts && jointOpts.ratio)));
  const count = Math.max(1, Math.min(10, num(jointOpts && jointOpts.count)));
  if (ratio <= 0.001) return outer;
  const h = solveJointOffset(R, ratio);
  const tol = 0.5;
  const centroid = polygonCentroid(outer);
  const n = outer.length;
  const result = [];
  for (let i = 0; i < n; i++) {
    const a = outer[i], b = outer[(i + 1) % n];
    result.push(a);
    let cutSeg = null;
    for (const s of segments) {
      if (!s || !s.p1 || !s.p2) continue;
      const d1 = projectOnSeg(a, s.p1, s.p2).dist;
      const d2 = projectOnSeg(b, s.p1, s.p2).dist;
      if (d1 < tol && d2 < tol) { cutSeg = s; break; }
    }
    if (!cutSeg) continue;
    const edx = b.x - a.x, edy = b.y - a.y;
    const elen = Math.hypot(edx, edy) || 1;
    const eux = edx / elen, euy = edy / elen;
    const sdx = cutSeg.p2.x - cutSeg.p1.x, sdy = cutSeg.p2.y - cutSeg.p1.y;
    const slen = Math.hypot(sdx, sdy) || 1;
    const nx = sdy / slen, ny = -sdx / slen;
    const side = (centroid.x - cutSeg.p1.x) * nx + (centroid.y - cutSeg.p1.y) * ny;
    if (Math.abs(side) < 1e-6) continue;
    const sgn = Math.sign(side);
    const outX = -sgn * nx, outY = -sgn * ny;
    const isPapa = side > 0;
    // Убранные у этой детали соединения: папа (шип), мама (выемка) или все.
    const skip = jointOpts && jointOpts.skip;
    if (skip === "all" || (skip === "papa" && isPapa) || (skip === "mama" && !isPapa)) continue;
    const dir = isPapa ? 1 : -1;
    const ovx = outX * dir, ovy = outY * dir;

    for (let ji = 0; ji < count; ji++) {
      const mx = a.x + eux * elen * (ji + 0.5) / count;
      const my = a.y + euy * elen * (ji + 0.5) / count;
      let effR = R, effH = h;
      let halfChord = Math.sqrt(Math.max(0, effR * effR - effH * effH));
      const maxHalf = elen / (2 * count);
      if (halfChord > maxHalf && halfChord > 1e-6) {
        const s = maxHalf / halfChord;
        effR = R * s; effH = h * s; halfChord = maxHalf;
      }
      if (effR <= 0.01) continue;
      if (effH <= -effR + 1e-6) continue;
      const hClamped = Math.min(effH, effR * 0.9999);
      const cx = mx + ovx * hClamped;
      const cy = my + ovy * hClamped;
      const alpha = Math.asin(Math.max(-1, Math.min(1, hClamped / effR)));
      const thetaEnd = Math.PI + alpha;
      const thetaStart = -alpha;
      const steps = 24;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        const theta = thetaEnd + (thetaStart - thetaEnd) * t;
        const px = cx + (eux * Math.cos(theta) + ovx * Math.sin(theta)) * effR;
        const py = cy + (euy * Math.cos(theta) + ovy * Math.sin(theta)) * effR;
        result.push({ x: px, y: py });
      }
    }
  }
  return result;
}

// Минимальное расстояние от точки до рёбер многоугольника.
function distToPolyEdge(pt, poly) {
  let min = Infinity;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const d = projectOnSeg(pt, poly[i], poly[(i + 1) % n]).dist;
    if (d < min) min = d;
  }
  return min;
}

// Число из настройки: 0 — допустимое значение, пусто/мусор — значение по умолчанию.
const optNum = (v, def) => {
  const n = Number(v);
  return v === "" || v == null || !Number.isFinite(n) || n < 0 ? def : n;
};

// Участки контура детали, лежащие на линии реза s: [tFrom, tTo] вдоль s.
// Соседние рёбра склеиваются; разрывы (вогнутая деталь) дают разные участки.
function cutSpans(outer, s, tol = 0.5) {
  const sdx = s.p2.x - s.p1.x, sdy = s.p2.y - s.p1.y;
  const slen = Math.hypot(sdx, sdy) || 1;
  const ux = sdx / slen, uy = sdy / slen;
  const raw = [];
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const a = outer[i], b = outer[(i + 1) % n];
    if (projectOnSeg(a, s.p1, s.p2).dist >= tol || projectOnSeg(b, s.p1, s.p2).dist >= tol) continue;
    const ta = (a.x - s.p1.x) * ux + (a.y - s.p1.y) * uy;
    const tb = (b.x - s.p1.x) * ux + (b.y - s.p1.y) * uy;
    if (Math.abs(tb - ta) > 1e-6) raw.push([Math.min(ta, tb), Math.max(ta, tb)]);
  }
  raw.sort((x, y) => x[0] - y[0]);
  const spans = [];
  for (const r of raw) {
    const last = spans[spans.length - 1];
    if (last && r[0] <= last[1] + tol) last[1] = Math.max(last[1], r[1]);
    else spans.push([r[0], r[1]]);
  }
  return spans;
}

// Оптимизация отверстий детали после разделения:
//  - удаляет отверстия ближе edgeMargin (от края отверстия) к линии реза;
//    отверстия вдоль внешнего контура остаются;
//  - ставит ряды вдоль каждого участка реза (cutRows): тип, размер, отступ от
//    реза и от края, шаг или количество; по умолчанию 2 — у концов участка;
//  - новое отверстие не ставится, если рядом уже есть другое (угол двух резов,
//    отверстие контура рядом с резом) — двойных и слипшихся отверстий нет.
// optimizeOpts: { enabled, edgeMargin (мм, по умолч. 3), addInset (мм, по умолч. 4), holeDiameter (мм), …поля ряда, rows }
// Наименьший отступ отверстия у линии реза: край отверстия — не ближе
// зазора (минимум 1 мм) к резу и к краю детали.
export function cutHoleMinInset(r, edgeMargin) {
  return Math.round((r + Math.max(Number(edgeMargin) || 0, 1)) * 100) / 100;
}

export function optimizePieceHoles(piece, holes, segments, opts) {
  const outer = piece.outer;
  if (!outer || outer.length < 3) return holes;
  const edgeMargin = optNum(opts && opts.edgeMargin, 3);
  const segs = (segments || []).filter((s) => s && s.p1 && s.p2);
  const inside = (pt) => pointInPolygon(pt, outer) && !(piece.holes || []).some((ring) => pointInPolygon(pt, ring));

  // 1. Отверстия вне детали и слишком близко к резу убираются.
  const result = (holes || []).filter((h) => {
    const r = h.r || 0;
    if (!inside({ x: h.cx, y: h.cy })) return false;
    return !segs.some((s) => projectOnSeg({ x: h.cx, y: h.cy }, s.p1, s.p2).dist < edgeMargin + r - 1e-6 || crossesCut(h, s));
  });

  // 2. Ряды вдоль каждого участка реза.
  // Без зазора (edgeMargin 0) — отверстия лишь не пересекаются и не касаются.
  const pad = cutPad(edgeMargin);
  const rings = [outer, ...(piece.holes || [])];
  cutRows(opts).forEach((row, ri) => {
    const g = cutRowGeom(row, edgeMargin);
    if (!g) return;
    for (const sp of cutPieceSpans(piece, segs, inside)) {
      const mine = [];
      for (const t of rowStops(sp.tMin, sp.tMax, g, row, pad)) {
        const cx = sp.at(t).x + sp.n.x * g.inset, cy = sp.at(t).y + sp.n.y * g.inset;
        // Сторона квадрата, шестигранника, прямоугольника — вдоль реза; подвес — пазом вверх.
        const h = g.shape === "circle" ? { cx, cy, r: g.r0, cut: ri }
          : { cx, cy, r: g.r0, shape: g.shape, reach: g.R, ...(g.r2 ? { r2: g.r2 } : {}), angle: g.shape === "keyhole" ? 90 : sp.angle + (g.across ? 90 : 0), cut: ri };
        if (!inside({ x: cx, y: cy }) || !holeClear(h, rings, 0.5, g.R)) continue;
        // Заданный шаг ряда важнее зазора: свои соседи лишь не накладываются.
        if (result.some((o) => holesClash(o, h, mine.includes(o) || !(edgeMargin > 0) ? 0 : pad))) continue;
        result.push(h);
        mine.push(h);
      }
    }
  });
  return result;
}

const cutPad = (margin) => (margin > 0 ? Math.max(margin, 1) : 0.01);

// Фигурное отверстие (квадрат, прямоугольник, подвес…) заходит за линию реза.
function crossesCut(h, s) {
  if (!h.shape || h.shape === "circle") return false;
  const dx = s.p2.x - s.p1.x, dy = s.p2.y - s.p1.y, L2 = dx * dx + dy * dy || 1;
  const side = (p) => dx * (p.y - s.p1.y) - dy * (p.x - s.p1.x);
  const c = side({ x: h.cx, y: h.cy });
  return holeOutline(h, 32).some((q) => {
    const t = ((q.x - s.p1.x) * dx + (q.y - s.p1.y) * dy) / L2;
    return t >= 0 && t <= 1 && side(q) * c < 0;
  });
}

// Сколько отверстий ряда помещается на резе длиной span.
export const cutRowCount = (span, row, margin) => {
  const g = cutRowGeom(row, margin);
  return g && span > 0 ? rowStops(0, span, g, row, cutPad(optNum(margin, 3))).length : 0;
};

// Отверстия ряда накладываются друг на друга на резе длиной span? null — нет.
// Иначе — сколько встанет (fits) и что поменять: size — размер вдоль реза,
// end — «От края», step — «Шаг»; null — этим параметром не исправить.
export function cutRowAdvice(span, row, margin = 0) {
  const g = cutRowGeom(row, margin);
  if (!g || !(span > 0) || span < 2 * g.half) return null;
  const sizeKey = g.shape === "rect" && g.across ? "size2" : "diameter";
  const size0 = sizeKey === "size2" ? 2 * g.r2 : 2 * g.r0;
  // Наибольшее значение до top (по 0,1 мм), при котором ok ещё верно.
  const largest = (top, ok) => {
    let lo = 0, hi = Math.ceil(top * 10 - 1e-9) - 1;
    while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (ok(m / 10)) lo = m; else hi = m - 1; }
    return lo > 0 && ok(lo / 10) ? lo / 10 : null;
  };
  const resized = (v) => ({ ...row, end: optNum(row.end, optNum(row.inset, 4)), [sizeKey]: v });
  if (row.mode === "step") {
    const gapOk = (r) => {
      const q = cutRowGeom(r, margin), ts = q ? rowStops(0, span, q, r, 0) : [];
      return ts.every((t, i) => !i || t - ts[i - 1] >= 2 * q.half - 1e-6);
    };
    if (!(optNum(row.step, 0) > 0) || gapOk(row)) return null;
    const L = span - 2 * g.end, up = (v) => Math.ceil(v * 10 - 1e-6) / 10;
    const step = up(row.ends && L >= 2 * g.half ? L / Math.floor(L / (2 * g.half) + 1e-9) : 2 * g.half);
    return { mode: "step", step, sizeKey, size: largest(size0, (v) => gapOk(resized(v))) };
  }
  const want = Math.round(optNum(row.count, 2)), fits = cutRowCount(span, row, margin);
  if (!(want > 1) || want > 500 || fits >= want) return null;
  const minEnd = cutHoleMinInset(g.half, margin);
  const end = largest(g.end, (v) => v < minEnd || cutRowCount(span, { ...row, end: v }, margin) >= want);
  return {
    mode: "count", want, fits, sizeKey,
    size: largest(size0, (v) => cutRowCount(span, resized(v), margin) >= want),
    end: end >= minEnd ? end : null,
  };
}

// Ряды «У линий реза»: основной (поля самих настроек) и дополнительные.
function cutRows(opts) {
  if (!opts) return [];
  return [{ diameter: opts.holeDiameter, shape: opts.holeShape, size2: opts.size2, inset: opts.addInset, end: opts.end, mode: opts.mode, step: opts.step, count: opts.count, center: opts.center, ends: opts.ends, shift: opts.shift, across: opts.across }, ...(opts.rows || [])];
}

// Размеры отверстия ряда и отступы: от реза (inset) и от края детали вдоль
// реза (end; пусто — как от реза). Меньше размера + зазора — ставится на
// наименьший допустимый (min), иначе отверстие задело бы рез и выпало.
export function cutRowGeom(row, edgeMargin) {
  const D = optNum(row.diameter, 0);
  if (!(D > 0)) return null;
  const margin = optNum(edgeMargin, 3);
  const shape = holeShapeOf(row.shape);
  const r0 = D / 2, r2 = holeSecond(shape, D, row.size2);
  const R = r0 * shapeReach(shape, r0, r2);
  // Прямоугольник — длиной вдоль реза или поперёк (row.across).
  const across = shape === "rect" && !!row.across;
  // Квадрат стоит стороной вдоль реза: место — по стороне, а не по диагонали.
  const half = shape === "rect" ? (across ? r2 : r0) : shape === "square" ? r0 : R;
  const min = cutHoleMinInset(shape === "rect" ? (across ? r0 : r2) : shape === "square" ? r0 : R, margin);
  const want = optNum(row.inset, 4);
  const inset = Math.max(want, min);
  const minEnd = cutHoleMinInset(half, margin);
  const wantEnd = optNum(row.end, want);
  const end = Math.max(wantEnd, minEnd);
  return { shape, r0, r2, R, half, across, inset, end, tooClose: want < min - 1e-9, tooEnd: wantEnd < minEnd - 1e-9 };
}

// Участки реза у детали. Направление вдоль реза — слева направо (у
// вертикального — сверху вниз), одно для обеих деталей: отверстия напротив
// друг друга.
function cutPieceSpans(piece, segs, inside) {
  const outer = piece.outer;
  const centroid = polygonCentroid(outer);
  const out = [];
  for (const s0 of segs) {
    const dx0 = s0.p2.x - s0.p1.x, dy0 = s0.p2.y - s0.p1.y;
    const flip = Math.abs(dx0) > 1e-6 * Math.hypot(dx0, dy0) ? dx0 < 0 : dy0 > 0;
    const s = flip ? { p1: s0.p2, p2: s0.p1 } : s0;
    const dx = s.p2.x - s.p1.x, dy = s.p2.y - s.p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const u = { x: dx / len, y: dy / len };
    const at = (t) => ({ x: s.p1.x + u.x * t, y: s.p1.y + u.y * t });
    for (const [tMin, tMax] of cutSpans(outer, s)) {
      // Сторона детали — по точке чуть внутрь от середины участка.
      const m = at((tMin + tMax) / 2);
      let n = { x: u.y, y: -u.x };
      const probe = (k) => inside({ x: m.x + n.x * k, y: m.y + n.y * k });
      if (!probe(0.5)) {
        const side = (centroid.x - s.p1.x) * n.x + (centroid.y - s.p1.y) * n.y;
        if (probe(-0.5) || side < -1e-6) n = { x: -n.x, y: -n.y };
        else if (Math.abs(side) < 1e-6) continue;
      }
      out.push({ tMin, tMax, at, n, angle: (Math.atan2(dy, dx) * 180) / Math.PI });
    }
  }
  return out;
}

// Места центров вдоль участка [tMin, tMax]. count — N поровну от конца до
// конца (по умолчанию 2 — у концов; не помещаются — меньше, одно — в середине);
// step — по шагу от края или от середины; ends — у концов обязательно, шаг
// подгоняется, чтобы между ними было поровну.
function rowStops(tMin, tMax, g, row, pad) {
  const lo = tMin + g.end, hi = tMax - g.end, L = hi - lo, mid = (tMin + tMax) / 2;
  const shift = Number(row.shift) || 0;
  let ts;
  if (row.mode === "step") {
    const step = optNum(row.step, 0);
    if (!(step > 0)) return [];
    if (L < 0) ts = [mid];
    else if (row.ends) {
      const k = Math.min(500, Math.max(1, Math.round(L / step)));
      ts = L < 2 * g.half ? [mid] : Array.from({ length: k + 1 }, (_, i) => lo + (L * i) / k);
    } else if (row.center) {
      const k = Math.min(250, Math.floor(L / 2 / step + 1e-9));
      ts = Array.from({ length: 2 * k + 1 }, (_, i) => mid + (i - k) * step);
    } else ts = Array.from({ length: Math.min(500, Math.floor(L / step + 1e-9)) + 1 }, (_, i) => lo + i * step);
  } else {
    let k = Math.min(500, Math.max(0, Math.round(optNum(row.count, 2))));
    while (k > 1 && L / (k - 1) < 2 * g.half + pad - 1e-9) k -= 1;
    ts = k === 0 ? [] : k === 1 ? [mid] : Array.from({ length: k }, (_, i) => lo + (L * i) / (k - 1));
  }
  return shift ? ts.map((t) => t + shift) : ts;
}

const isLong = (h) => h.shape === "rect" || h.shape === "square";
const segClear = (P, Q) => {
  let m = Infinity;
  for (const p of P) m = Math.min(m, distToPolyEdge(p, Q));
  for (const q of Q) m = Math.min(m, distToPolyEdge(q, P));
  return m;
};
// Отверстие не ближе gap к краям rings. Прямоугольник и квадрат — по своему
// контуру, остальные — по окружности радиуса R.
function holeClear(h, rings, gap, R = h.r || 0) {
  if (!isLong(h)) return rings.every((ring) => distToPolyEdge({ x: h.cx, y: h.cy }, ring) >= R + gap);
  const P = holeOutline(h);
  return rings.every((ring, i) => segClear(P, ring) >= gap && !ring.some((q) => pointInPolygon(q, P)) && P.every((p) => pointInPolygon(p, ring) === (i === 0)));
}
// Ближе gap друг к другу (или накладываются).
function holesClash(a, b, gap) {
  const Ra = a.reach || a.r || 0, Rb = b.reach || b.r || 0;
  if (Math.hypot(a.cx - b.cx, a.cy - b.cy) >= Ra + Rb + gap - 1e-6) return false;
  if (!(gap > 0)) return overlappingHoles([a, b]).length > 0;
  if (!isLong(a) && !isLong(b)) return true;
  const P = holeOutline(a, 32), Q = holeOutline(b, 32);
  return pointInPolygon({ x: a.cx, y: a.cy }, Q) || pointInPolygon({ x: b.cx, y: b.cy }, P) || segClear(P, Q) < gap - 1e-6;
}

// Длины участков реза у деталей, мм (сколько места вдоль реза).
export function cutSpanLengths(pieces, segments) {
  const segs = (segments || []).filter((s) => s && s.p1 && s.p2);
  return (pieces || []).flatMap((piece) => {
    const inside = (pt) => pointInPolygon(pt, piece.outer) && !(piece.holes || []).some((ring) => pointInPolygon(pt, ring));
    return cutPieceSpans(piece, segs, inside).map((sp) => sp.tMax - sp.tMin);
  });
}

// Ключ линий реза: убранные соединения деталей (jointSkip) действуют, только
// пока линии те же — при новых линиях номера деталей другие.
export const cutLinesKey = (cutLines) => JSON.stringify((cutLines || []).map((l) => [l.id, l.axis, l.side, l.shiftInput, l.p1, l.p2, l.angle]));
// Карта «номер детали → что убрано» ("papa" | "mama" | "all") из настроек фигуры.
export function jointSkipMap(es) {
  const js = es && es.jointSkip;
  return js && js.key === cutLinesKey(es.cutLines) && js.map ? js.map : {};
}

// Разбивает контур, распределяет отверстия, разносит детали на зазор.
// segments: [{ p1, p2 }]. Возвращает [{ points, innerHoles, holes, dx, dy }] (со смещением).
export function buildSplitPieces(data, segments, holes, gap, jointOpts, optimizeOpts) {
  const shape = getSplittablePolygon(data);
  if (!shape) return null;
  const pieces = splitBySegments(shape, segments);
  if (!pieces.length) return null;
  const segs = (segments || []).filter((s) => s && s.p1 && s.p2);
  let jointR = 0;
  if (jointOpts && jointOpts.enabled && segs.length) {
    const size = Number(jointOpts.size) || 0;
    if (size > 0) jointR = size / 2;
  }
  const jointRatio = (jointOpts && jointOpts.ratio != null) ? Number(jointOpts.ratio) : 0.5;
  const withHoles = pieces.map((p, pieceIndex) => {
    const baseHoles = (holes || []).filter((h) => pointInPolygon({ x: h.cx, y: h.cy }, p.outer) && !(p.holes || []).some((ring) => pointInPolygon({ x: h.cx, y: h.cy }, ring)));
    const finalHoles = (optimizeOpts && optimizeOpts.enabled)
      ? optimizePieceHoles(p, baseHoles, segs, optimizeOpts)
      : baseHoles;
    const points = jointR > 0 ? applyJointsToPieceOuter(p.outer, segs, jointR, { ratio: jointRatio, count: jointOpts && jointOpts.count, skip: jointOpts && jointOpts.skip && jointOpts.skip[pieceIndex] }) : p.outer;
    // Все варианты соединений детали — чтобы у отдельной детали потом убрать
    // папу или маму («Шип-паз» для отдельной фигуры).
    const jointVariants = jointR > 0
      ? Object.fromEntries(["none", "papa", "mama", "all"].map((k) => [k, k === "all" ? p.outer : applyJointsToPieceOuter(p.outer, segs, jointR, { ratio: jointRatio, count: jointOpts && jointOpts.count, skip: k === "none" ? null : k })]))
      : null;
    const jointMode = jointR > 0 ? (jointOpts && jointOpts.skip && jointOpts.skip[pieceIndex]) || "none" : null;
    // Соединения меняют край у реза: отверстие не должно оказаться снаружи
    // или задевать край (стенка не тоньше 0,5 мм).
    const safeHoles = points === p.outer ? finalHoles : finalHoles.filter((h) =>
      pointInPolygon({ x: h.cx, y: h.cy }, points) && holeClear(h, [points], 0.5));
    return {
      points,
      innerHoles: p.holes,
      holes: safeHoles,
      ...(jointVariants ? { jointVariants, jointMode } : {}),
    };
  });
  const g = num(gap);
  if (withHoles.length <= 1 || g <= 0) {
    return withHoles.map((w) => ({ ...w, dx: 0, dy: 0 }));
  }
  // Отступ — ровно g между каждой парой соседних частей поперёк их общего
  // реза. Сдвиги ищутся сразу для всех частей (наименьшие квадраты):
  // раньше каждый рез сдвигал свои части на g/2 отдельно, и у части между
  // двумя параллельными резами сдвиги гасились — зазор пропадал.
  // Шип выходит за линию реза: отступ считается от его кончика, иначе шип
  // остаётся в пазу соседней детали.
  const tips = withHoles.map((w, i) => {
    if (w.points === pieces[i].outer) return [];
    const own = new Set(pieces[i].outer);
    return w.points.filter((p) => !own.has(p));
  });
  const shifts = gapShifts(pieces.map((p) => p.outer), mergeCollinear(segs), g, tips);
  return withHoles.map((w, i) => {
    const dx = shifts[i].x, dy = shifts[i].y;
    return {
      points: w.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      ...(w.jointVariants ? { jointVariants: Object.fromEntries(Object.entries(w.jointVariants).map(([k, pts]) => [k, pts.map((p) => ({ x: p.x + dx, y: p.y + dy }))])), jointMode: w.jointMode } : {}),
      innerHoles: (w.innerHoles || []).map((h) => h.map((p) => ({ x: p.x + dx, y: p.y + dy }))),
      holes: w.holes.map((h) => ({ ...h, cx: h.cx + dx, cy: h.cy + dy })),
      dx, dy,
    };
  });
}

// Сдвиги частей для отступа g: для каждой пары частей, касающихся одного
// реза с разных сторон (общий участок > 0,5 мм), требуется (s_i − s_j)·n = g +
// высота шипа (tips[i] — точки соединений детали i). Вдоль реза соседи слабо
// связаны (TIE): уходят вместе, шип остаётся напротив паза. Решение —
// сопряжённые градиенты; малый член EPS держит всё изделие на месте.
const TIE = 1e-3, EPS = 1e-7;
function gapShifts(rings, segs, g, tips = []) {
  const n = rings.length;
  const shifts = rings.map(() => ({ x: 0, y: 0 }));
  const cents = rings.map((r) => polygonCentroid(r));
  const cons = [];
  const seen = new Set();
  for (const s of segs) {
    const ex = s.p2.x - s.p1.x, ey = s.p2.y - s.p1.y;
    const len = Math.hypot(ex, ey);
    if (len < 1e-6) continue;
    const ux = ex / len, uy = ey / len, nx = -uy, ny = ux;
    const touch = [];
    rings.forEach((ring, i) => {
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < ring.length; k++) {
        const a = ring[k], b = ring[(k + 1) % ring.length];
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (distToSegPt(a, s) < 0.5 && distToSegPt(b, s) < 0.5 && distToSegPt(m, s) < 0.5) {
          const ta = (a.x - s.p1.x) * ux + (a.y - s.p1.y) * uy;
          const tb = (b.x - s.p1.x) * ux + (b.y - s.p1.y) * uy;
          lo = Math.min(lo, ta, tb); hi = Math.max(hi, ta, tb);
        }
      }
      if (hi - lo < 0.5) return;
      const side = (cents[i].x - s.p1.x) * nx + (cents[i].y - s.p1.y) * ny;
      if (Math.abs(side) < 1e-6) return;
      const sd = side > 0 ? 1 : -1;
      // Насколько соединения детали выходят на сторону соседа.
      let tip = 0;
      for (const p of tips[i] || []) {
        const t = (p.x - s.p1.x) * ux + (p.y - s.p1.y) * uy;
        if (t > lo - 0.5 && t < hi + 0.5) tip = Math.max(tip, -sd * ((p.x - s.p1.x) * nx + (p.y - s.p1.y) * ny));
      }
      touch.push({ i, lo, hi, side: sd, tip });
    });
    for (const p of touch) {
      if (p.side < 0) continue;
      for (const q of touch) {
        if (q.side > 0) continue;
        if (Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo) < 0.5) continue;
        const key = p.i < q.i ? p.i + ":" + q.i : q.i + ":" + p.i;
        if (seen.has(key)) continue;
        seen.add(key);
        cons.push({ i: p.i, j: q.i, nx, ny, g: g + Math.max(p.tip, q.tip) });
      }
    }
  }
  if (!cons.length) return shifts;
  // A·x = b, где A = Σ (n·nᵀ + TIE·u·uᵀ) по парам + EPS.
  const mul = (v) => {
    const out = v.map((q) => q * EPS);
    for (const c of cons) {
      const dx = v[2 * c.i] - v[2 * c.j], dy = v[2 * c.i + 1] - v[2 * c.j + 1];
      const a = dx * c.nx + dy * c.ny, t = TIE * (dx * c.ny - dy * c.nx);
      const fx = a * c.nx + t * c.ny, fy = a * c.ny - t * c.nx;
      out[2 * c.i] += fx; out[2 * c.i + 1] += fy; out[2 * c.j] -= fx; out[2 * c.j + 1] -= fy;
    }
    return out;
  };
  const dot = (p, q) => p.reduce((sum, v, k) => sum + v * q[k], 0);
  const x = new Array(2 * n).fill(0), r = new Array(2 * n).fill(0);
  for (const c of cons) { r[2 * c.i] += c.g * c.nx; r[2 * c.i + 1] += c.g * c.ny; r[2 * c.j] -= c.g * c.nx; r[2 * c.j + 1] -= c.g * c.ny; }
  let d = [...r], rr = dot(r, r);
  const stop = rr * 1e-20;
  for (let it = 0; it < 40 * n + 200 && rr > stop; it++) {
    const Ad = mul(d), k = rr / dot(d, Ad);
    for (let i = 0; i < 2 * n; i++) { x[i] += k * d[i]; r[i] -= k * Ad[i]; }
    const next = dot(r, r), beta = next / rr;
    d = r.map((v, i) => v + beta * d[i]);
    rr = next;
  }
  shifts.forEach((p, i) => { p.x = x[2 * i]; p.y = x[2 * i + 1]; });
  return shifts;
}

function distToSegPt(p, s) {
  const dx = s.p2.x - s.p1.x, dy = s.p2.y - s.p1.y;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - s.p1.x) * dx + (p.y - s.p1.y) * dy) / l2));
  return Math.hypot(p.x - (s.p1.x + t * dx), p.y - (s.p1.y + t * dy));
}