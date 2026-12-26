import { figureRegions } from '@/lib/reverseContour';
import { contains, segmentDistance } from '@/lib/polygonRegion';
import { rasterBase, rasterCache, rasterPack } from '@/lib/rasterNest';
import { tr } from "@/lib/i18n";

const EPS = 1e-6;
// Рёбра, габарит и внутренняя точка контура считаются один раз на контур
// (контуры не меняются после создания): проверки соседей вызываются тысячи раз.
const edgeCache = new WeakMap();
const edges = (ring) => {
  let e = edgeCache.get(ring);
  if (!e) { e = ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length] })); edgeCache.set(ring, e); }
  return e;
};
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const intersects = (e1, e2) => cross(e1.a, e1.b, e2.a) * cross(e1.a, e1.b, e2.b) < -EPS && cross(e2.a, e2.b, e1.a) * cross(e2.a, e2.b, e1.b) < -EPS;
const onRing = (p, ring) => edges(ring).some((e) => segmentDistance(p, e.a, e.b) <= EPS);
const targetEdges = (regions) => regions.flatMap((r) => [r.outer, ...(r.holes || [])].flatMap(edges));
const rotate = (p, angle) => {
  const a = angle * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
};
const transformed = (regions, angle, x = 0, y = 0) => regions.map((r) => ({ outer: r.outer.map((p) => { const q = rotate(p, angle); return { x: q.x + x, y: q.y + y }; }) }));
const boxCache = new WeakMap();
const ringBox = (ring) => {
  let b = boxCache.get(ring);
  if (b) return b;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of ring) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  b = { minX, maxX, minY, maxY };
  boxCache.set(ring, b);
  return b;
};
const bounds = (regions) => {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const r of regions) {
    const b = ringBox(r.outer);
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, maxX, minY, maxY };
};
const inBox = (p, b) => p.x >= b.minX - EPS && p.x <= b.maxX + EPS && p.y >= b.minY - EPS && p.y <= b.maxY + EPS;

// Основа, подготовленная к быстрым проверкам: у вырезов (в т.ч. уже
// разложенных деталей) — габариты, рёбра — в сетке. При раскладке «по очереди»
// вырезов сотни, а проверять нужно только соседние.
export function prepTarget(regions) {
  const regs = regions.map((r) => ({
    outer: r.outer,
    box: ringBox(r.outer),
    holes: (r.holes || []).map((h) => ({ ring: h, box: ringBox(h) })),
  }));
  const all = targetEdges(regions);
  const tb = ringBox(regions.flatMap((r) => r.outer));
  const cell = Math.max((tb.maxX - tb.minX) / 64, (tb.maxY - tb.minY) / 64, 1);
  const grid = new Map();
  const keysOf = (b) => {
    const out = [];
    for (let i = Math.floor(b.minX / cell); i <= Math.floor(b.maxX / cell); i++) {
      for (let j = Math.floor(b.minY / cell); j <= Math.floor(b.maxY / cell); j++) out.push(`${i},${j}`);
    }
    return out;
  };
  for (const e of all) {
    const b = { minX: Math.min(e.a.x, e.b.x), maxX: Math.max(e.a.x, e.b.x), minY: Math.min(e.a.y, e.b.y), maxY: Math.max(e.a.y, e.b.y) };
    for (const k of keysOf(b)) (grid.get(k) || grid.set(k, []).get(k)).push(e);
  }
  // Прямоугольный лист: без вырезов рядом хватает сравнения габаритов.
  const o = regions.length === 1 ? regions[0].outer : [];
  const sheet = o.length === 4 && o.every((p) => (p.x === tb.minX || p.x === tb.maxX) && (p.y === tb.minY || p.y === tb.maxY)) && Math.abs(ringArea(o) - (tb.maxX - tb.minX) * (tb.maxY - tb.minY)) < 1e-6 * ringArea(o) ? tb : null;
  return {
    regions: regs,
    sheet,
    near(b) {
      const set = new Set();
      for (const k of keysOf(b)) for (const e of grid.get(k) || []) set.add(e);
      return set;
    },
  };
}
const inMaterialP = (p, prep) => prep.regions.some((r) => inBox(p, r.box) && (contains(p, r.outer) || onRing(p, r.outer))
  && !r.holes.some((h) => inBox(p, h.box) && contains(p, h.ring) && !onRing(p, h.ring)));

function fits(candidate, prep, gap = 0) {
  const cb = bounds(candidate);
  if (prep.sheet) {
    const t = prep.sheet, lim = gap > 0 ? gap - SLACK : -EPS;
    if (cb.minX < t.minX + lim || cb.maxX > t.maxX - lim || cb.minY < t.minY + lim || cb.maxY > t.maxY - lim) return false;
    if (!prep.regions[0].holes.some((h) => boxesMeet(cb, h.box, gap))) return true;
  }
  const nearEdges = [...prep.near(gap > 0 ? { minX: cb.minX - gap, maxX: cb.maxX + gap, minY: cb.minY - gap, maxY: cb.maxY + gap } : cb)];
  for (const region of candidate) {
    for (const p of region.outer) if (!inMaterialP(p, prep)) return false;
    for (const edge of edges(region.outer)) {
      const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 };
      if (!inMaterialP(mid, prep) || nearEdges.some((boundary) => intersects(edge, boundary))) return false;
    }
    // Зазор до краёв основы и вырезов (в т.ч. уже разложенных деталей).
    if (gap > 0) {
      const lim = gap - SLACK;
      for (const e of edges(region.outer)) for (const t of nearEdges) {
        if (!boxesMeet(edgeBox(e), edgeBox(t), gap)) continue;
        if (segmentDistance(e.a, t.a, t.b) < lim || segmentDistance(e.b, t.a, t.b) < lim
          || segmentDistance(t.a, e.a, e.b) < lim || segmentDistance(t.b, e.a, e.b) < lim) return false;
      }
    }
    // Вырез основы целиком внутри детали (рёбра не пересекаются) — тоже нельзя.
    for (const r of prep.regions) for (const h of r.holes) {
      if (!(gap > 0) && boxesMeet(cb, h.box, 0) && insideByParts(region.outer, h.ring)) return false;
      if (h.box.minX >= cb.minX && h.box.maxX <= cb.maxX && h.box.minY >= cb.minY && h.box.maxY <= cb.maxY && contains(h.ring[0], region.outer)) return false;
    }
  }
  return true;
}
// Уже размещённые детали: сетка по габаритам — проверка соседей, а не всех.
function makePlaced(cell) {
  const grid = new Map();
  const items = [];
  const keys = (b) => {
    const out = [];
    for (let i = Math.floor(b.minX / cell); i <= Math.floor(b.maxX / cell); i++) {
      for (let j = Math.floor(b.minY / cell); j <= Math.floor(b.maxY / cell); j++) out.push(`${i},${j}`);
    }
    return out;
  };
  return {
    items,
    add(item) {
      items.push(item);
      for (const k of keys(item.bounds)) (grid.get(k) || grid.set(k, []).get(k)).push(item);
    },
    near(b, pad) {
      const seen = new Set();
      for (const k of keys({ minX: b.minX - pad, maxX: b.maxX + pad, minY: b.minY - pad, maxY: b.maxY + pad })) {
        for (const it of grid.get(k) || []) seen.add(it);
      }
      return [...seen];
    },
  };
}

// Точка заведомо внутри контура. Среднее вершин у невыпуклых деталей
// (уголок, Г-профиль) лежит снаружи — тогда сосед, проходящий через этот
// пустой угол, ошибочно считался наложением, и плотная раскладка терялась.
const centerCache = new WeakMap();
function center(ring) {
  let c = centerCache.get(ring);
  if (!c) { c = centerOf(ring); centerCache.set(ring, c); }
  return c;
}
function centerOf(ring) {
  const avg = { x: ring.reduce((t, p) => t + p.x, 0) / ring.length, y: ring.reduce((t, p) => t + p.y, 0) / ring.length };
  if (contains(avg, ring) && !onRing(avg, ring)) return avg;
  let y0 = Infinity, y1 = -Infinity;
  for (const p of ring) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  for (const f of [0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875]) {
    const y = y0 + (y1 - y0) * f + 1e-7;
    const xs = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
    xs.sort((m, n) => m - n);
    let best = null;
    for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best.w) best = { w: xs[i + 1] - xs[i], x: (xs[i] + xs[i + 1]) / 2 };
    if (best && best.w > 1e-9) return { x: best.x, y };
  }
  return avg;
}
const edgeBox = (e) => ({ minX: Math.min(e.a.x, e.b.x), maxX: Math.max(e.a.x, e.b.x), minY: Math.min(e.a.y, e.b.y), maxY: Math.max(e.a.y, e.b.y) });
const boxesMeet = (a, b, pad) => !(a.maxX + pad < b.minX || b.maxX + pad < a.minX || a.maxY + pad < b.minY || b.maxY + pad < a.minY);
// Зазор: детали ближе на эту долю мм — уже касание (погрешность сдвигов).
const SLACK = 1e-4;
// Два контура не пересекаются, не вложены и (gap > 0) стоят не ближе gap.
// Проверяются только рёбра в зоне встречи — у соседей это одна сторона.
// Касание вплотную (зазор 0): рёбра могут пересекаться ровно в вершинах или
// идти по одной линии — ни пересечение рёбер, ни отдельные точки этого не
// ловят. Каждое ребро делится в точках встречи с другим контуром, середина
// каждого куска не должна лежать внутри него.
const TOUCH = 1e-3;
function insideByParts(A, B) {
  const ab = ringBox(A), bb = ringBox(B);
  const zone = { minX: Math.max(ab.minX, bb.minX), maxX: Math.min(ab.maxX, bb.maxX), minY: Math.max(ab.minY, bb.minY), maxY: Math.min(ab.maxY, bb.maxY) };
  if (zone.maxX - zone.minX < TOUCH || zone.maxY - zone.minY < TOUCH) return false;
  const deep = (p, ring) => contains(p, ring) && !edges(ring).some((e) => segmentDistance(p, e.a, e.b) <= TOUCH);
  for (const [X, Y] of [[A, B], [B, A]]) {
    const ys = edges(Y).filter((e) => boxesMeet(edgeBox(e), zone, TOUCH));
    for (const e of edges(X)) {
      const eb = edgeBox(e);
      if (!boxesMeet(eb, zone, 0)) continue;
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, len = Math.hypot(dx, dy);
      if (len < TOUCH) continue;
      const cuts = [0, 1];
      for (const f of ys) {
        if (!boxesMeet(eb, edgeBox(f), TOUCH)) continue;
        for (const p of [f.a, f.b]) {
          const t = ((p.x - e.a.x) * dx + (p.y - e.a.y) * dy) / (len * len);
          if (t > 0 && t < 1 && Math.hypot(p.x - e.a.x - dx * t, p.y - e.a.y - dy * t) <= TOUCH) cuts.push(t);
        }
        const fx = f.b.x - f.a.x, fy = f.b.y - f.a.y, det = dx * fy - dy * fx;
        if (Math.abs(det) > 1e-9) {
          const t = ((f.a.x - e.a.x) * fy - (f.a.y - e.a.y) * fx) / det;
          if (t > 0 && t < 1) cuts.push(t);
        }
      }
      cuts.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cuts.length; i++) {
        if ((cuts[i + 1] - cuts[i]) * len < 2 * TOUCH) continue;
        const t = (cuts[i] + cuts[i + 1]) / 2;
        const m = { x: e.a.x + dx * t, y: e.a.y + dy * t };
        if (m.x >= zone.minX && m.x <= zone.maxX && m.y >= zone.minY && m.y <= zone.maxY && deep(m, Y)) return true;
      }
    }
  }
  return false;
}
function ringsClear(A, B, gap) {
  const ab = ringBox(A), bb = ringBox(B);
  if (!boxesMeet(ab, bb, gap)) return true;
  const zone = { minX: Math.max(ab.minX, bb.minX) - gap, maxX: Math.min(ab.maxX, bb.maxX) + gap, minY: Math.max(ab.minY, bb.minY) - gap, maxY: Math.min(ab.maxY, bb.maxY) + gap };
  const ea = edges(A).filter((e) => boxesMeet(edgeBox(e), zone, gap));
  const eb = edges(B).filter((e) => boxesMeet(edgeBox(e), zone, gap));
  if (ea.some((x) => eb.some((y) => intersects(x, y)))) return false;
  if (contains(A[0], B) || contains(B[0], A)) return false;
  // Общие углы и рёбра (зазор 0): деталь внутри другой видна по центру.
  const ca = center(A), cb = center(B);
  if ((contains(ca, B) && !onRing(ca, B)) || (contains(cb, A) && !onRing(cb, A))) return false;
  // Совпадающие по линии стороны (квадраты, сдвинутые вдоль общей стороны): ни
  // рёбра, ни центры не выдают наложение — проверяются точки внутри общей зоны.
  const ix0 = Math.max(ab.minX, bb.minX), ix1 = Math.min(ab.maxX, bb.maxX), iy0 = Math.max(ab.minY, bb.minY), iy1 = Math.min(ab.maxY, bb.maxY);
  if (ix1 - ix0 > 1e-3 && iy1 - iy0 > 1e-3) {
    for (const fx of [0.5, 0.25, 0.75]) for (const fy of [0.5, 0.25, 0.75]) {
      const q = { x: ix0 + (ix1 - ix0) * fx, y: iy0 + (iy1 - iy0) * fy };
      if (contains(q, A) && !onRing(q, A) && contains(q, B) && !onRing(q, B)) return false;
    }
  }
  if (!(gap > 0)) return !insideByParts(A, B);
  if (gap > 0) {
    const lim = gap - SLACK;
    for (const x of ea) for (const y of eb) {
      if (!boxesMeet(edgeBox(x), edgeBox(y), gap)) continue;
      if (segmentDistance(x.a, y.a, y.b) < lim || segmentDistance(x.b, y.a, y.b) < lim
        || segmentDistance(y.a, x.a, x.b) < lim || segmentDistance(y.b, x.a, x.b) < lim) return false;
    }
  }
  return true;
}
function overlaps(candidate, placed, clearance) {
  const cb = bounds(candidate);
  return placed.near(cb, clearance).some((item) => {
    if (!boxesMeet(cb, item.bounds, clearance)) return false;
    return candidate.some((a) => item.regions.some((p) => !ringsClear(a.outer, p.outer, clearance)));
  });
}
const shiftRing = (ring, dx, dy) => ring.map((p) => ({ x: p.x + dx, y: p.y + dy }));
// Решётка для плотной раскладки (соты для шестигранника, «шахматка» для
// кругов): ряд с шагом dx, следующий ряд сдвинут на sx и поднят на dy.
// Ищется решётка с наименьшей площадью на деталь dx·dy.
const latticeCache = new WeakMap();
// Решётка зависит только от формы: та же деталь в новом запуске (новые
// массивы точек) берёт готовую — поиск решётки самый дорогой шаг.
const latticeByShape = new Map();
const shapeKeyCache = new WeakMap();
const shapeKey = (source) => { let k = shapeKeyCache.get(source); if (k === undefined) { k = shapeKeyRaw(source); shapeKeyCache.set(source, k); } return k; };
const shapeKeyRaw = (source) => source.map((r) => r.outer.map((p) => `${Math.round(p.x * 100)},${Math.round(p.y * 100)}`).join(";")).join("|");
// Общая решётка: векторы u и v произвольного направления, ячейка |u × v| не
// меньше площади детали. clearAt(dx, dy) — деталь и её копия со сдвигом не
// задевают друг друга. Направления перебираются через 15°, затем уточняются.
// Возвращает до двух решёток [{ ux, uy, vx, vy, cell }] с ячейкой < maxCell.
function generalLattices(clearAt, W, H, gap, partArea, maxCell) {
  const diag = Math.hypot(W, H) + gap;
  const rad = (d) => (d * Math.PI) / 180;
  // Кратчайший зазор по направлению: идём шагом, затем уточняем делением.
  const stepLen = Math.max(gap, diag / 70, 0.5);
  const shortest = (c, s) => {
    let prev = 0;
    for (let t = stepLen; t <= diag + stepLen; t += stepLen) {
      if (clearAt(c * t, s * t)) {
        let lo = prev, hi = t;
        for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (clearAt(c * m, s * m)) hi = m; else lo = m; }
        return hi + 1e-3;
      }
      prev = t;
    }
    return null;
  };
  // Все соседи решётки, до которых меньше диагонали, не задевают деталь.
  const latticeOk = (ux0, uy0, vx0, vy0) => {
    // Приведённый базис (Лагранж — Гаусс): самые короткие векторы решётки,
    // тогда всех близких соседей перекрывают малые a, b.
    let ux = ux0, uy = uy0, vx = vx0, vy = vy0;
    for (let g = 0; g < 40; g++) {
      if (vx * vx + vy * vy < ux * ux + uy * uy) { [ux, vx] = [vx, ux]; [uy, vy] = [vy, uy]; }
      const m = Math.round((ux * vx + uy * vy) / (ux * ux + uy * uy));
      if (!m) break;
      vx -= m * ux; vy -= m * uy;
    }
    for (let a = -4; a <= 4; a++) for (let b = 0; b <= 4; b++) {
      if (b === 0 && a <= 0) continue;
      const tx = a * ux + b * vx, ty = a * uy + b * vy;
      if (Math.abs(tx) >= W + gap || Math.abs(ty) >= H + gap) continue;
      if (!clearAt(tx, ty)) return false;
    }
    return true;
  };
  const results = [];
  let bestCell = maxCell;
  const tryPair = (di, dj, uLen) => {
    const ci = Math.cos(rad(di)), si = Math.sin(rad(di)), cj = Math.cos(rad(dj)), sj = Math.sin(rad(dj));
    const sinAng = Math.abs(ci * sj - si * cj);
    if (sinAng < 0.12) return;
    const ux = ci * uLen, uy = si * uLen;
    const sMin = partArea * 0.999 / (uLen * sinAng);
    const sMax = bestCell / (uLen * sinAng);
    if (!(sMin < sMax)) return;
    const step = Math.max(gap, (sMax - sMin) / 40, 0.5);
    for (let s = sMin; s <= sMax; s += step) {
      if (!latticeOk(ux, uy, cj * s, sj * s)) continue;
      // уточнение вниз
      let lo = Math.max(sMin, s - step), hi = s;
      for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (latticeOk(ux, uy, cj * m, sj * m)) hi = m; else lo = m; }
      const cell = uLen * hi * sinAng;
      if (cell < bestCell) { bestCell = cell; }
      results.push({ ux, uy, vx: cj * hi, vy: sj * hi, cell, di, dj });
      break;
    }
  };
  const K = 12;
  const lens = [];
  for (let k = 0; k < K; k++) lens.push(shortest(Math.cos(rad((180 * k) / K)), Math.sin(rad((180 * k) / K))));
  for (let i = 0; i < K; i++) {
    if (lens[i] == null) continue;
    for (let j = 0; j < K; j++) if (j !== i) tryPair((180 * i) / K, (180 * j) / K, lens[i]);
  }
  // Уточнение около лучшей пары.
  results.sort((a, b) => a.cell - b.cell);
  const top = results[0];
  if (top) {
    for (const di of [-7.5, -3.75, 0, 3.75, 7.5]) for (const dj of [-7.5, -3.75, 0, 3.75, 7.5]) {
      if (!di && !dj) continue;
      const a = top.di + di, c = top.dj + dj;
      const len = shortest(Math.cos(rad(a)), Math.sin(rad(a)));
      if (len != null) tryPair(a, c, len);
    }
  }
  results.sort((a, b) => a.cell - b.cell);
  const out = [];
  for (const l of results) {
    if (out.length >= 2) break;
    if (out.some((o) => Math.abs(o.cell - l.cell) < l.cell * 0.01)) continue;
    out.push({ ux: l.ux, uy: l.uy, vx: l.vx, vy: l.vy, cell: l.cell });
  }
  return out;
}

export function latticeFor(source, angle, gap) {
  let byKey = latticeCache.get(source);
  if (!byKey) {
    const sk = shapeKey(source);
    byKey = latticeByShape.get(sk);
    if (!byKey) {
      byKey = new Map();
      if (latticeByShape.size > 300) latticeByShape.delete(latticeByShape.keys().next().value);
      latticeByShape.set(sk, byKey);
    }
    latticeCache.set(source, byKey);
  }
  const key = `${angle}|${gap}`;
  if (byKey.has(key)) return byKey.get(key);
  const rings = transformed(source, angle).map((r) => r.outer);
  const b = bounds(transformed(source, angle));
  const W = b.maxX - b.minX, H = b.maxY - b.minY;
  const clearAt = (dx, dy) => rings.every((a) => rings.every((c) => ringsClear(a, shiftRing(c, dx, dy), gap)));
  // Проверяются все соседи, чьи габариты пересекаются (а не только ±2 ряда):
  // у длинных деталей (уголок, Г-профиль) полка задевает дальние ряды.
  const latticeClear = (dx, sx, dy) => {
    if (!(dx > 1e-9) || !(dy > 1e-9)) return false;
    const jMax = Math.min(400, Math.ceil((H + gap) / dy));
    for (let j = -jMax; j <= jMax; j++) {
      const oy = j * dy;
      if (Math.abs(oy) >= H + gap) continue;
      const k0 = Math.ceil((-(W + gap) - j * sx) / dx), k1 = Math.floor((W + gap - j * sx) / dx);
      for (let k = k0; k <= k1; k++) {
        if (j === 0 && k === 0) continue;
        const ox = k * dx + j * sx;
        if (Math.abs(ox) >= W + gap) continue;
        if (!clearAt(ox, oy)) return false;
      }
    }
    return true;
  };
  // Наименьшее t в [lo, hi], при котором ok(t) (hi — заведомо подходит).
  const least = (ok, lo, hi) => {
    if (ok(lo)) return lo;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
    return hi + 1e-3;
  };
  const grid = { dx: W + gap, sx: 0, dy: H + gap };
  let best = grid;
  const found = [];
  // Площадь детали: на одну деталь решётки нельзя дать меньше (иначе
  // совпадающие контуры при нулевом зазоре приняты бы за «касание»).
  const partArea = rings.reduce((s, r) => s + Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p.x * q.y - q.x * p.y; }, 0)) / 2, 0);
  const tryShift = (sx, need = 1) => {
    const dy = least((t) => clearAt(sx, t), 0, H + gap);
    if (!(dy > 1e-6)) return;
    // Шаг между столбцами ищется делением пополам (условие не монотонно),
    // поэтому от двух верхних границ: обычной (W + |sx|) и широкой — столбцы
    // расходятся настолько, что ни один из ⌈H/dy⌉ рядов не задевает соседний
    // (длинные уголки, Г-профиль). Берётся меньший подходящий шаг.
    const lo = Math.max(Math.abs(sx), dy > H + gap - 1e-6 ? 0 : Math.abs(sx));
    let dx = null;
    for (const hi of [Math.max(W + gap, Math.abs(sx) + W + gap), W + gap + (Math.ceil((H + gap) / dy) + 1) * Math.abs(sx)]) {
      if (!latticeClear(hi, sx, dy)) continue;
      const d = least((t) => latticeClear(t, sx, dy), lo, hi);
      if (!latticeClear(d, sx, dy) || d * dy < partArea * 0.999) continue;
      found.push({ dx: d, sx: ((sx % d) + d) % d, dy });
      if (dx == null || d < dx) dx = d;
    }
    if (dx == null) return;
    if (dx * dy < best.dx * best.dy * need - 1e-6) best = { dx, sx: ((sx % dx) + dx) % dx, dy };
  };
  const span = W + gap, N = 16;
  if (W > 0 && H > 0) {
    // Сдвиг ряда в обе стороны: у уголка «лесенка» после поворота идёт влево.
    let bestRaw = null;
    // Без сдвига — ровный столбец (дуги, уголки друг в друге строго по
    // вертикали): лесенка со сдвигом той же плотности уводит детали вбок и
    // теряет место у края листа.
    tryShift(0);
    // Сначала вправо; влево — только если заметно плотнее (симметричные
    // детали дают ту же решётку зеркально).
    for (const sg of [1, -1]) for (let i = 1; i < N; i++) {
      const before = best;
      tryShift((sg * span * i) / N, sg < 0 ? 0.99 : 1);
      if (best !== before) bestRaw = (sg * span * i) / N;
    }
    // Уточнение около лучшего сдвига.
    if (bestRaw != null) {
      const s0 = bestRaw;
      for (let i = -4; i <= 4; i++) if (i) { const sx = s0 + (span * i) / (N * 4); if (Math.abs(sx) > 1e-9 && Math.sign(sx) === Math.sign(s0)) tryShift(sx); }
    }
  }
  // До трёх разных решёток почти той же плотности (в пределах 5%): какая
  // лучше ляжет в границы листа, решает сама раскладка.
  const area = (l) => l.dx * l.dy;
  const out = [];
  for (const l of [best, ...found.sort((a, b) => area(a) - area(b))]) {
    if (out.length >= 3) break;
    if (!(area(l) < area(grid) * 0.995) || area(l) > area(best) * 1.05) continue;
    if (out.some((o) => Math.abs(o.dx - l.dx) < 0.5 && Math.abs(o.dy - l.dy) < 0.5 && Math.abs(o.sx - l.sx) < 0.5)) continue;
    out.push(l);
  }
  // Общий вид решётки: два вектора (u, v). Ряды «сдвиг по горизонтали» —
  // частный случай u = (dx, 0), v = (sx, dy).
  const lattices = out.map((l) => ({ ux: l.dx, uy: 0, vx: l.sx, vy: l.dy, cell: l.dx * l.dy }));
  // Решётка с произвольными векторами (дуги и серпы друг в друге по диагонали):
  // ряды с горизонтальным шагом её не выражают. Ищется, если лучшая решётка
  // рядов занимает меньше 90% ячейки.
  if (W > 0 && H > 0 && partArea / (best.dx * best.dy) < 0.9) {
    for (const g of generalLattices(clearAt, W, H, gap, partArea, Math.min(best.dx * best.dy, grid.dx * grid.dy) * 0.97)) lattices.unshift(g);
  }
  lattices.sort((a, b) => a.cell - b.cell);
  const fin = lattices.slice(0, 3);
  byKey.set(key, fin);
  return fin;
}
const latticeCount = (source, angles, gap) => Math.max(0, ...angles.map((a) => latticeFor(source, a, gap).length));
const hasLattice = (source, angles, gap) => latticeCount(source, angles, gap) > 0;
// Позиций-кандидатов не больше этого числа на одну деталь (защита от зависания).
const MAX_CANDIDATES = 400000;
const EXTRA_TRIES = 3000;
function candidatesFor(source, targetBounds, gap, angles, lattice = false, phase = null) {
  const candidates = [];
  for (const angle of angles) {
    const shape = transformed(source, angle), b = bounds(shape);
    const width = b.maxX - b.minX, height = b.maxY - b.minY;
    if (!(width > 0 && height > 0)) continue;
    // lattice — номер решётки (false — обычная сетка по габариту).
    const L = (lattice !== false && latticeFor(source, angle, gap)[lattice]) || { ux: width + gap, uy: 0, vx: 0, vy: height + gap };
    const x0 = targetBounds.minX - b.minX + gap, x1 = targetBounds.maxX - b.maxX - gap + EPS;
    const y0 = targetBounds.minY - b.minY + gap, y1 = targetBounds.maxY - b.maxY - gap + EPS;
    // Точки x0 + i·u + j·v внутри прямоугольника [x0, x1] × [y0, y1]: диапазон
    // (i, j) — по обратной матрице к углам прямоугольника.
    const det = L.ux * L.vy - L.uy * L.vx;
    if (!(Math.abs(det) > 1e-9)) continue;
    let iMin = Infinity, iMax = -Infinity, jMin = Infinity, jMax = -Infinity;
    // Фаза решётки: сдвиг начала на долю векторов — решает, как решётка ляжет у краёв.
    const ox = phase ? phase.a * L.ux + phase.b * L.vx : 0, oy = phase ? phase.a * L.uy + phase.b * L.vy : 0;
    for (const [cx, cy] of [[-ox, -oy], [x1 - x0 - ox, -oy], [-ox, y1 - y0 - oy], [x1 - x0 - ox, y1 - y0 - oy]]) {
      const i = (cx * L.vy - cy * L.vx) / det, j = (L.ux * cy - L.uy * cx) / det;
      iMin = Math.min(iMin, i); iMax = Math.max(iMax, i); jMin = Math.min(jMin, j); jMax = Math.max(jMax, j);
    }
    for (let j = Math.floor(jMin) - 1; j <= Math.ceil(jMax) + 1; j++) {
      for (let i = Math.floor(iMin) - 1; i <= Math.ceil(iMax) + 1; i++) {
        const x = x0 + ox + i * L.ux + j * L.vx, y = y0 + oy + i * L.uy + j * L.vy;
        if (x < x0 - EPS || x > x1 || y < y0 - EPS || y > y1) continue;
        if (candidates.length >= MAX_CANDIDATES) throw new Error(tr("Возможных позиций больше {0}. Увеличьте зазор или используйте более крупную фигуру.", MAX_CANDIDATES));
        candidates.push({ x, y, angle });
      }
    }
  }
  return candidates.sort((a, b) => a.y - b.y || a.x - b.x || a.angle - b.angle);
}
const cellFor = (source, gap) => {
  const b = bounds(source);
  return Math.max(b.maxX - b.minX, b.maxY - b.minY, 1) + gap;
};
// Сдвиг вниз, затем влево, пока можно (шаг не больше половины меньшей
// стороны — деталь не «перепрыгивает» через соседей).
function slideDownLeft(source, c, regions, ok, leftFirst = false) {
  const b0 = bounds(regions);
  const s0 = Math.max(Math.min(b0.maxX - b0.minX, b0.maxY - b0.minY) / 2, 0.1);
  let x = c.x, y = c.y;
  for (let round = 0; round < 8; round++) {
    let moved = false;
    for (const [dx, dy] of leftFirst ? [[-1, 0], [0, -1]] : [[0, -1], [-1, 0]]) {
      let s = s0;
      for (let guard = 0; guard < 400 && s >= 0.02; guard++) {
        const r = transformed(source, c.angle, x + dx * s, y + dy * s);
        if (ok(r)) { x += dx * s; y += dy * s; regions = r; moved = true; } else s /= 2;
      }
    }
    if (!moved) break;
  }
  return { x, y, regions };
}
// Опорные позиции у уже лежащих деталей и краёв основы: справа и сверху от
// каждой детали, у левого и нижнего края. Сетка по габариту детали у крупных
// деталей даёт 1–2 позиции на лист — остальным деталям некуда лечь.
function neighbourCandidates(source, tb, gap, angles, items) {
  const seen = new Set(), out = [];
  for (const angle of angles) {
    const b = bounds(transformed(source, angle));
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    if (!(w > 0 && h > 0)) continue;
    const add = (ax, ay) => {
      const x = ax - b.minX, y = ay - b.minY;
      if (ax < tb.minX + gap - EPS || ay < tb.minY + gap - EPS || ax + w > tb.maxX - gap + EPS || ay + h > tb.maxY - gap + EPS) return;
      const k = `${Math.round(x * 2)},${Math.round(y * 2)},${angle}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ x, y, angle: ((angle % 360) + 360) % 360 });
    };
    const x0 = tb.minX + gap, y0 = tb.minY + gap;
    add(x0, y0);
    // Сверху-справа: сползая влево, а затем вниз, деталь встаёт «лесенкой» вплотную
    // к уже лежащим (вложенные уголки).
    add(tb.maxX - gap - w, tb.maxY - gap - h);
    for (const it of items) {
      const pb = it.bounds;
      add(pb.maxX + gap, pb.minY); add(pb.maxX + gap, y0); add(pb.maxX + gap, pb.maxY - h);
      add(pb.minX, pb.maxY + gap); add(x0, pb.maxY + gap); add(pb.maxX - w, pb.maxY + gap);
      add(pb.minX - gap - w, pb.minY); add(pb.minX - gap - w, y0);
      add(tb.maxX - gap - w, pb.maxY + gap);
    }
  }
  return out.sort((p, q) => p.y - q.y || p.x - q.x || p.angle - q.angle);
}
const phaseCache = new WeakMap();
// Раскладка одной детали в основу; placed — общий список уже лежащих деталей.
function packInto(source, target, gap, angles, placed, limit = Infinity, prep = null, lattice = false, epOnly = false, deep = false, pick = "first") {
  const p = prep || prepTarget(target);
  const tb = bounds(target), out = [];
  const ok = (regions) => fits(regions, p, gap) && !overlaps(regions, placed, gap);
  // Решётка: из 16 сдвигов начала берётся тот, при котором в основу (без
  // учёта уже лежащих деталей) помещается больше всего деталей.
  let phase = null;
  if (lattice !== false) {
    // Результат не зависит от лежащих деталей — запоминается на основу и деталь.
    let byKey = phaseCache.get(p);
    if (!byKey) { byKey = new Map(); phaseCache.set(p, byKey); }
    const pk = `${shapeKey(source)}|${angles.join(",")}|${lattice}|${gap}`;
    if (byKey.has(pk)) phase = byKey.get(pk);
    else {
      const abounds = new Map();
      let bestCount = -1;
      for (let ia = 0; ia < 4; ia++) for (let ib = 0; ib < 4; ib++) {
        const ph = { a: ia / 4, b: ib / 4 };
        let n = 0;
        for (const c of candidatesFor(source, tb, gap, angles, lattice, ph)) {
          // Сначала дешёвая проверка габарита, потом точная.
          const ab = abounds.get(c.angle) || (abounds.set(c.angle, bounds(transformed(source, c.angle))), abounds.get(c.angle));
          if (c.x + ab.minX < tb.minX - EPS || c.x + ab.maxX > tb.maxX + EPS || c.y + ab.minY < tb.minY - EPS || c.y + ab.maxY > tb.maxY + EPS) continue;
          if (fits(transformed(source, c.angle, c.x, c.y), p, gap)) n++;
        }
        if (n > bestCount) { bestCount = n; phase = ph; }
      }
      byKey.set(pk, phase);
    }
  }
  for (const c of epOnly ? [] : candidatesFor(source, tb, gap, angles, lattice, phase)) {
    if (out.length >= limit) break;
    let regions = transformed(source, c.angle, c.x, c.y);
    if (ok(regions)) {
      // Деталь прижимается вниз и влево до упора: сетка позиций не совпадает
      // с краями уже лежащих деталей и вырезов — без этого остаются щели.
      // Решётку (соты) не трогаем — она уже плотная.
      if (lattice === false) {
        const pos = slideDownLeft(source, c, regions, ok);
        c.x = pos.x; c.y = pos.y; regions = pos.regions;
      }
      const item = { ...c, regions, bounds: bounds(regions) };
      placed.add(item);
      out.push(item);
    }
  }
  // Не всё легло по сетке: деталь пробуется рядом с уже лежащими (с запасом на
  // время — позиций проверяется не больше EXTRA_TRIES на вызов).
  if (lattice === false && out.length < limit && (deep || epOnly)) {
    let budget = EXTRA_TRIES;
    const angs = [...new Set([...angles, ...angles.map((a) => a + 180)])];
    while (out.length < limit && budget > 0) {
      // Из нескольких опорных позиций берётся та, где деталь после прижатия
      // оказывается ниже и левее всего.
      let hit = null, found = 0;
      for (const c of neighbourCandidates(source, tb, gap, angs, placed.items)) {
        if (budget-- <= 0 || found >= (pick === "best" ? 10 : 1)) break;
        const regions = transformed(source, c.angle, c.x, c.y);
        if (!ok(regions)) continue;
        found++;
        for (const leftFirst of pick === "best" ? [false, true] : [false]) {
          const pos = slideDownLeft(source, c, regions, ok, leftFirst);
          if (!hit || pos.y < hit.y - 0.5 || (Math.abs(pos.y - hit.y) <= 0.5 && pos.x < hit.x)) hit = { ...c, x: pos.x, y: pos.y, regions: pos.regions };
        }
      }
      if (!hit) break;
      const item = { ...hit, bounds: bounds(hit.regions) };
      placed.add(item);
      out.push(item);
    }
  }
  return out;
}
const toTransforms = (list) => list.map(({ x, y, angle }) => ({ offsetX: Math.round(x * 100) / 100, offsetY: Math.round(y * 100) / 100, angle }));
const sourceRegions = (figure) => figureRegions({ ...figure, transform: { offsetX: 0, offsetY: 0, angle: 0 } });
const areaOf = (regions) => { const b = bounds(regions); return (b.maxX - b.minX) * (b.maxY - b.minY); };

// Много деталей больше не запрещено — предупреждение показывает окно.
export const NEST_WARN_COUNT = 500;

export function autoNest(sourceFigure, targetFigure, gap = 2) {
  if (!sourceFigure || !targetFigure || sourceFigure.id === targetFigure.id) throw new Error(tr("Выберите разные фигуры."));
  const source = sourceRegions(sourceFigure);
  const target = figureRegions(targetFigure);
  if (!source.length || !target.length) throw new Error(tr("Для раскладки нужны замкнутые контуры."));
  const clearance = Math.max(0, Number(gap) || 0);
  const cell = cellFor(source, clearance);
  const prep = prepTarget(target);
  const variants = [];
  for (const angles of [[0], [90], [0, 90]]) {
    variants.push(packInto(source, target, clearance, angles, makePlaced(cell), Infinity, prep));
    for (let k = 0; k < latticeCount(source, angles, clearance); k++) variants.push(packInto(source, target, clearance, angles, makePlaced(cell), Infinity, prep, k));
  }
  const result = variants.sort((a, b) => b.length - a.length)[0];
  if (!result.length) throw new Error(tr("Выбранная фигура не помещается в доступную область основы."));
  return toTransforms(result);
}

const ringArea = (ring) => Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
const regionsArea = (regions) => regions.reduce((s, r) => s + ringArea(r.outer) - (r.holes || []).reduce((h, x) => h + ringArea(x), 0), 0);

// Общее ядро «Заполнить»: несколько макетов в несколько основ.
// items   — [{ key, regions, count }]: regions в своих координатах (копия =
//           поворот на angle вокруг 0,0 и сдвиг на x,y); count пусто — сколько поместится.
// targets — [{ key, regions }] в координатах листа; заполняются по очереди.
// Перебираются варианты (повороты 0°/90°, сетка или решётка-соты, порядок
// крупные/мелкие первыми),
// берётся тот, где занято больше площади.
// → { placements: [{ itemKey, targetKey, x, y, angle }], counts: { key: n } }
// opts.even — «Пропорционально»: всех деталей поровну (по N, N — наибольшее,
// что помещается; «Кол-во» детали ограничивает её долю).
// opts.interleave — детали кладутся по очереди, по одной (1-я, 2-я, …).
const ORDERS = ["big", "small", "long", "short"];
// Детерминированный генератор по зерну: одинаковое зерно — одинаковая раскладка.
function seededRandom(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Зеркало детали: x → −x (обход контура разворачивается).
export const flipRegions = (regions) => regions.map((r) => ({ outer: r.outer.map((p) => ({ x: -p.x, y: p.y })).reverse() }));
const ringPerim = (ring) => ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
const centroid = (ring) => {
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length], k = p.x * q.y - q.x * p.y; a += k; x += (p.x + q.x) * k; y += (p.y + q.y) * k; }
  return { x: x / (3 * a), y: y / (3 * a) };
};
// Поворот, при котором B совпадает с A: A = R(rot)·B + t. null — разные формы.
const SAME_TOL = 0.05;
export function sameShape(A, B) {
  const aa = ringArea(A), ba = ringArea(B);
  if (!(aa > 0) || Math.abs(aa - ba) > aa * 2e-3 || Math.abs(ringPerim(A) - ringPerim(B)) > ringPerim(A) * 2e-3) return null;
  const ca = centroid(A), cb = centroid(B);
  const far = (ring, c) => ring.reduce((m, p) => Math.max(m, Math.hypot(p.x - c.x, p.y - c.y)), 0);
  const fa = far(A, ca);
  if (Math.abs(fa - far(B, cb)) > SAME_TOL * 2) return null;
  const match = (rot) => {
    const q = rotate(cb, rot), t = { x: ca.x - q.x, y: ca.y - q.y };
    const near = (P, ring, f) => P.every((p) => { const m = f(p); return edges(ring).some((e) => segmentDistance(m, e.a, e.b) <= SAME_TOL); });
    return near(B, A, (p) => { const m = rotate(p, rot); return { x: m.x + t.x, y: m.y + t.y }; })
      && near(A, B, (p) => rotate({ x: p.x - t.x, y: p.y - t.y }, -rot)) ? { rot, t } : null;
  };
  for (const rot of [0, 90, 180, 270]) { const m = match(rot); if (m) return m; }
  const pa = A.find((p) => Math.hypot(p.x - ca.x, p.y - ca.y) > fa - 1e-6);
  const aAng = Math.atan2(pa.y - ca.y, pa.x - ca.x);
  let tries = 0;
  for (const p of B) {
    if (Math.hypot(p.x - cb.x, p.y - cb.y) < fa - SAME_TOL) continue;
    if (++tries > 24) break;
    const m = match(((aAng - Math.atan2(p.y - cb.y, p.x - cb.x)) * 180) / Math.PI);
    if (m) return m;
  }
  return null;
}
// Одинаковые детали (повёрнутые, а с зеркалом — и зеркальные) раскладываются
// как одна форма: ряды не прерываются на границе «кончились первые».
// → [{ key, regions, count, members: [{ it, rot, t, mirrored }] }]
function mergeSame(items, mirror) {
  const classes = [];
  for (const it of items) {
    const ring = it.regions.length === 1 && it.regions[0].outer.length <= 600 ? it.regions[0].outer : null;
    let home = null;
    if (ring) for (const c of classes) {
      if (!c.ring) continue;
      const m = sameShape(c.ring, ring);
      if (m) { home = { c, m: { it, ...m, mirrored: false } }; break; }
      if (!mirror) continue;
      const f = sameShape(c.ring, flipRegions(it.regions)[0].outer);
      if (f) { home = { c, m: { it, ...f, mirrored: true } }; break; }
    }
    if (home) home.c.members.push(home.m);
    else classes.push({ ring, key: `c${classes.length}`, regions: it.regions, members: [{ it, rot: 0, t: { x: 0, y: 0 }, mirrored: false }] });
  }
  return classes.map(({ ring: _r, ...c }) => ({ ...c, count: c.members.reduce((s, m) => s + (Number(m.it.count) > 0 ? Math.floor(Number(m.it.count)) : Infinity), 0) }));
}
// Места общей формы → места исходных деталей: сначала заданные количества
// (по очереди), остальное — деталям без количества.
function splitSame(classes, placements) {
  const out = [];
  for (const c of classes) {
    const mine = placements.filter((p) => p.itemKey === c.key);
    const left = c.members.map((m) => (Number(m.it.count) > 0 ? Math.floor(Number(m.it.count)) : Infinity));
    const finite = c.members.map((_, i) => i).filter((i) => Number.isFinite(left[i]));
    const open = c.members.map((_, i) => i).filter((i) => !Number.isFinite(left[i]));
    let k = 0, o = 0;
    for (const p of mine) {
      let i = -1;
      for (let g = 0; g < finite.length && i < 0; g++) { const n = finite[(k + g) % finite.length]; if (left[n] > 0) { i = n; k = (k + g + 1) % finite.length; } }
      if (i < 0) { if (!open.length) continue; i = open[o++ % open.length]; } else left[i] -= 1;
      const m = c.members[i];
      // Форма: q = R(rot)·p + t; на листе: R(angle)·q + (x, y).
      const flip = !!p.mirrored;
      // Зеркало формы целиком: M·q = R(−rot)·M·p + M·t.
      const rot = flip ? -m.rot : m.rot, t = flip ? { x: -m.t.x, y: m.t.y } : m.t;
      const d = rotate(t, p.angle);
      out.push({ itemKey: m.it.key, targetKey: p.targetKey, x: Math.round((p.x + d.x) * 1000) / 1000, y: Math.round((p.y + d.y) * 1000) / 1000, angle: (((p.angle + rot) % 360) + 360) % 360, ...(flip !== m.mirrored ? { mirrored: true } : {}) });
    }
  }
  return out;
}
const longSide = (it) => { const b = bounds(it.regions); return Math.max(b.maxX - b.minX, b.maxY - b.minY); };
function orderItems(list, v) {
  const out = [...list];
  if (v.shuffle) { const w = new Map(list.map((it, i) => [it.key, v.shuffle[i]])); return out.sort((a, b) => w.get(a.key) - w.get(b.key)); }
  if (v.order === "big") return out.sort((a, b) => b.area - a.area);
  if (v.order === "small") return out.sort((a, b) => a.area - b.area);
  if (v.order === "long") return out.sort((a, b) => longSide(b) - longSide(a));
  return out.sort((a, b) => longSide(a) - longSide(b));
}
// opts.mirror — детали можно переворачивать (placements[].mirrored).
// opts.thinkMs — сколько искать плотную раскладку «по карте мест», мс.
const better = (a, b) => (!!a.full && !b.full) || (!!a.full === !!b.full && (a.area > b.area + 1e-6 || (Math.abs(a.area - b.area) <= 1e-6 && a.spread < b.spread * 0.999)));
// Тяга вниз / влево против прилегания к соседям — от «ровными рядами» до «в карман».
const PULLS = [{ y: 0.5, x: 0.2 }, { y: 1, x: 0.3 }, { y: 0.2, x: 0.1 }, { y: 0.2, x: 0.8 }, { y: 0.08, x: 0.05 }, { y: 2, x: 0.5 }, { y: 1, x: 1 }, { y: 0.05, x: 0.3 }];
// Карты мест (rasterNest) живут в потоке: следующий лист той же раскладки
// и «Пересчитать» берут готовые.
export function nestRegions(items, targets, gap = 2, opts = {}) {
  if (opts.even && items.length > 1) return nestEqual(items, targets, gap, opts);
  const usable = items.filter((it) => it.regions && it.regions.length);
  if (!opts.merged && usable.length) {
    // Без зеркала и (если разрешено) с зеркалом: зеркало берётся, только когда с ним лучше.
    const runs = [];
    const think = Number(opts.thinkMs) || 5000;
    for (const mirror of opts.mirror ? [false, true] : [false]) {
      const classes = mergeSame(usable, mirror);
      runs.push({ classes, res: nestRegions(classes, targets, gap, { ...opts, merged: true, mirror, thinkMs: think * (!opts.mirror ? 1 : mirror ? 0.65 : 0.35) }) });
    }
    const pick = runs.length > 1 && better(runs[1].res, runs[0].res) ? runs[1] : runs[0];
    const placements = splitSame(pick.classes, pick.res.placements);
    const counts = {};
    for (const p of placements) counts[p.itemKey] = (counts[p.itemKey] || 0) + 1;
    return { placements, counts, full: pick.res.full, area: pick.res.area, spread: pick.res.spread };
  }
  const even = !!opts.interleave && items.length > 1;
  const clearance = Math.max(0, Number(gap) || 0);
  const seed = Math.floor(Number(opts.seed) || 0);
  const list = items.filter((it) => it.regions && it.regions.length).map((it) => ({ ...it, area: regionsArea(it.regions), limit: Number(it.count) > 0 ? Math.floor(Number(it.count)) : Infinity }));
  const bases = targets.filter((t) => t.regions && t.regions.length);
  const allFinite = list.every((it) => Number.isFinite(it.limit));
  if (!list.length || !bases.length) throw new Error(tr("Для раскладки нужны замкнутые контуры."));
  const cell = Math.max(...list.map((it) => cellFor(it.regions, clearance)));
  const variants = [];
  for (const angles of [[0, 90], [0], [90]]) {
    // Решётка (соты, шахматка) — если хоть одна деталь от неё выигрывает.
    const nLat = Math.max(0, ...list.map((it) => latticeCount(it.regions, angles, clearance)));
    for (const mode of [...(even ? [] : Array.from({ length: nLat }, (_, k) => k)), false]) {
      // Одна деталь — порядок не важен (вдвое меньше вариантов).
      for (const order of list.length > 1 ? ORDERS : ["big"]) variants.push({ angles, order, lattice: mode });
    }
  }
  const preps = new Map(bases.map((t) => [t.key, prepTarget(t.regions)]));
  let best = null;
  const deadline = opts.deadline || Date.now() + 10000 + (Number(opts.thinkMs) || 5000);
  for (const v of variants) {
    if (best && Date.now() > deadline) break;
    const left = new Map(list.map((it) => [it.key, it.limit]));
    const placements = [];
    let area = 0;
    let box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    const order = orderItems(list, v);
    const take = (it, t, got) => {
      area += got.length * it.area;
      for (const g of got) box = { minX: Math.min(box.minX, g.bounds.minX), maxX: Math.max(box.maxX, g.bounds.maxX), minY: Math.min(box.minY, g.bounds.minY), maxY: Math.max(box.maxY, g.bounds.maxY) };
      for (const g of got) placements.push({ itemKey: it.key, targetKey: t.key, x: Math.round(g.x * 100) / 100, y: Math.round(g.y * 100) / 100, angle: g.angle });
    };
    for (const t of bases) {
      const placed = makePlaced(cell);
      if (even) {
        const dead = new Set();
        for (let more = true; more;) {
          more = false;
          for (const it of order) {
            const limit = left.get(it.key);
            if (!(limit > 0) || dead.has(it.key)) continue;
            const got = packInto(it.regions, t.regions, clearance, v.angles, placed, 1, preps.get(t.key), false, false, true);
            if (!got.length) { dead.add(it.key); continue; }
            more = true;
            left.set(it.key, limit - got.length);
            take(it, t, got);
          }
        }
        continue;
      }
      for (const it of order) {
        const limit = left.get(it.key);
        if (!(limit > 0)) continue;
        const got = packInto(it.regions, t.regions, clearance, v.angles, placed, limit, preps.get(t.key), v.lattice);
        // После решётки — досыпка: края и щели заполняются обычными позициями
        // с прижатием вниз-влево.
        // Досыпке можно и перевернуть деталь (+180°): у краёв «лесенки»
        // перевёрнутые уголки заходят навстречу, как при ручной раскладке.
        if (v.lattice !== false && limit - got.length > 0) got.push(...packInto(it.regions, t.regions, clearance, [...v.angles, ...v.angles.map((a) => a + 180)], placed, limit - got.length, preps.get(t.key), false));
        left.set(it.key, limit - got.length);
        take(it, t, got);
      }
    }
    consider(placements, area, box);
    if (best.full && opts.firstFull) break;
    // Все варианты сравниваются: при одинаковом количестве важна компактность.
  }
  if (!even && !(best.full && opts.firstFull)) densePack();
  const counts = {};
  for (const p of best.placements) counts[p.itemKey] = (counts[p.itemKey] || 0) + 1;
  return { placements: best.placements, counts, full: best.full, area: best.area, spread: best.spread };

  // Больше площади — лучше; при равной — компактнее (меньше общий габарит).
  // full — заданное количество каждой детали легло целиком.
  function consider(placements, area, box) {
    const spread = placements.length ? (box.maxX - box.minX) * (box.maxY - box.minY) : 0;
    const full = allFinite && list.every((it) => (placements.filter((p) => p.itemKey === it.key).length) >= it.limit);
    const cand = { area, spread, placements, full };
    if (!best || better(cand, best)) { best = cand; return true; }
    return false;
  }
  // Раскладка «по карте мест»: перебираются порядок деталей и тяга, пока есть
  // время; без улучшений подряд — раньше.
  function densePack() {
    const free = bases.reduce((q, t) => q + regionsArea(t.regions), 0);
    // Решётка уже заняла почти всё (прямоугольники, шестигранники) — искать нечего.
    if (!best.full && best.area > free * 0.93) return;
    const variantsOf = (it) => [{ regions: it.regions, mirrored: false }, ...(opts.mirror ? [{ regions: flipRegions(it.regions), mirrored: true }] : [])];
    const caches = new Map();
    for (const t of bases) { const rb = rasterBase(t.regions, clearance, opts.mirror ? 8 : 4); if (rb) caches.set(t.key, rasterCache(rb)); }
    if (!caches.size) return;
    const until = Math.min(deadline, Date.now() + (Number(opts.thinkMs) || 5000));
    const rand = seededRandom(1000 + seed);
    const flips = new Map(list.map((it) => [it.key, variantsOf(it)]));
    const areaOfKey = new Map(list.map((it) => [it.key, it.area]));
    // Одна раскладка: start — детали, остающиеся на месте (по основам).
    const layout = (order, weights, noise, start = null) => {
      const left = new Map(list.map((it) => [it.key, it.limit]));
      const out = { byBase: new Map(), placements: [], area: 0, box: { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity } };
      const keep = (t) => (start?.get(t.key) || []).map((it) => ({ ...it, blocked: false }));
      for (const t of bases) for (const it of keep(t)) left.set(it.key, left.get(it.key) - 1);
      for (const t of bases) {
        const cache = caches.get(t.key);
        if (!cache) continue;
        const prep = preps.get(t.key), placed = makePlaced(cell);
        const laid = rasterPack(cache, order.filter((it) => left.get(it.key) > 0).map((it) => ({ key: it.key, variants: flips.get(it.key), limit: left.get(it.key) })), {
          weights, noise, start: keep(t),
          turned: transformed,
          place: (sh, x, y) => sh.local.map((ring) => ({ outer: ring.map((p) => ({ x: p.x + x, y: p.y + y })) })),
          ok: (regions) => fits(regions, prep, clearance) && !overlaps(regions, placed, clearance),
          onPlace: (it) => placed.add({ regions: it.regions, bounds: bounds(it.regions) }),
          stop: () => Date.now() > until + 1500,
        });
        out.byBase.set(t.key, laid);
        const kept = start?.get(t.key)?.length || 0;
        laid.forEach((it, i) => {
          if (i >= kept) left.set(it.key, left.get(it.key) - 1);
          out.area += areaOfKey.get(it.key);
          const b = bounds(it.regions);
          out.box = { minX: Math.min(out.box.minX, b.minX), maxX: Math.max(out.box.maxX, b.maxX), minY: Math.min(out.box.minY, b.minY), maxY: Math.max(out.box.maxY, b.maxY) };
          out.placements.push({ itemKey: it.key, targetKey: t.key, x: Math.round(it.x * 1000) / 1000, y: Math.round(it.y * 1000) / 1000, angle: it.angle, ...(it.mirrored ? { mirrored: true } : {}) });
        });
      }
      return out;
    };
    const spreadOf = (l) => (l.placements.length ? (l.box.maxX - l.box.minX) * (l.box.maxY - l.box.minY) : 0);
    // Сумма высот: из раскладок с тем же количеством лучше та, где детали ниже —
    // сверху остаётся место.
    const sink = (l) => { let q = 0; for (const laid of l.byBase.values()) for (const it of laid) { const b = bounds(it.regions); q += ((b.minY + b.maxY) / 2 + b.maxY) * areaOfKey.get(it.key); } return q; };
    let cur = null;
    const starts = opts.starts || 18;
    for (let n = 0; n < starts && Date.now() < until; n++) {
      const base = PULLS[(n + seed * 3) % PULLS.length];
      const wild = n >= PULLS.length || seed > 0;
      const weights = wild ? { y: base.y * (0.4 + 1.6 * rand()), x: base.x * (0.4 + 1.6 * rand()) } : base;
      const v = list.length === 1 ? { order: "big" } : wild && rand() < 0.7 ? { shuffle: list.map(() => rand()) } : { order: ORDERS[n % ORDERS.length] };
      const l = layout(orderItems(list, v), weights, wild ? () => rand() * 0.06 : null);
      consider(l.placements, l.area, l.box);
      if (!cur || l.area > cur.area + 1e-6 || (l.area > cur.area - 1e-6 && spreadOf(l) < spreadOf(cur))) cur = l;
      if (best.full && opts.firstFull) return;
    }
    if (!cur) return;
    // Дораскладка: из текущей раскладки вынимается часть деталей (соседние или
    // верхние) и укладывается заново; не хуже — остаётся.
    const b2y = (it) => bounds(it.regions).maxY;
    let idle = 0, curSink = sink(cur);
    const patience = opts.patience || 60;
    while (Date.now() < until && idle < patience) {
      const start = new Map();
      // Всё поместилось — опускаем верхние детали: сверху останется целый кусок.
      const near = best.full ? 0.25 : 0.55;
      const share = 0.15 + 0.45 * rand();
      for (const t of bases) {
        const laid = cur.byBase.get(t.key) || [];
        const mode = rand();
        const pivot = laid[Math.floor(rand() * laid.length)];
        const mid = (it) => { const b = bounds(it.regions); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };
        const c = pivot ? mid(pivot) : { x: 0, y: 0 };
        const rank = laid.map((it) => { const m = mid(it); return { it, d: mode < near ? Math.hypot(m.x - c.x, m.y - c.y) : mode < 0.85 ? -b2y(it) : rand() }; }).sort((p, q) => p.d - q.d);
        const drop = new Set(rank.slice(0, Math.max(1, Math.round(laid.length * share))).map((r) => r.it));
        start.set(t.key, laid.filter((it) => !drop.has(it)));
      }
      const base = PULLS[Math.floor(rand() * PULLS.length)];
      const weights = { y: Math.max(best.full ? 0.4 : 0, base.y) * (0.3 + 1.7 * rand()), x: base.x * (0.3 + 1.7 * rand()) };
      const l = layout(orderItems(list, list.length === 1 ? { order: "big" } : rand() < 0.5 ? { order: ORDERS[Math.floor(rand() * 4)] } : { shuffle: list.map(() => rand()) }), weights, () => rand() * 0.08, start);
      const s1 = sink(l);
      idle += 1;
      if (l.area > cur.area + 1e-6) idle = 0;
      if (l.area > cur.area + 1e-6 || (l.area > cur.area - 1e-6 && (s1 <= curSink || rand() < 0.15))) { cur = l; curSink = s1; }
      if (consider(l.placements, l.area, l.box)) idle = Math.min(idle, patience / 2);
      if (best.full && opts.firstFull) return;
    }
  }
}

// «Пропорционально»: наибольшее N, при котором помещается по N каждой детали.
// Начало — раскладка по очереди (её минимум точно помещается), дальше —
// двоичный поиск обычной раскладкой с лимитом N.
function nestEqual(items, targets, gap, opts = {}) {
  const lim = (it) => (Number(it.count) > 0 ? Math.floor(Number(it.count)) : Infinity);
  const need = (it, n) => Math.min(n, lim(it));
  const seed = opts.seed;
  const deadline = Date.now() + (Number(opts.timeBudget) || 15000);
  const run = (n, interleave, deep = true) => nestRegions(items.map((it) => ({ ...it, count: need(it, n) })), targets, gap, { interleave, seed, mirror: opts.mirror, thinkMs: deep ? 2500 : 1, deadline, firstFull: true });
  const ok = (res, n) => items.every((it) => (res.counts[it.key] || 0) >= need(it, n));
  const trim = (res, n) => {
    const left = new Map(items.map((it) => [it.key, need(it, n)]));
    const placements = res.placements.filter((p) => { const k = left.get(p.itemKey); if (!(k > 0)) return false; left.set(p.itemKey, k - 1); return true; });
    const counts = {};
    for (const p of placements) counts[p.itemKey] = (counts[p.itemKey] || 0) + 1;
    return { placements, counts };
  };
  const first = run(Infinity, true, false);
  const lo0 = Math.min(...items.map((it) => (Number.isFinite(lim(it)) ? Infinity : first.counts[it.key] || 0)));
  if (!Number.isFinite(lo0)) return trim(first, Infinity);
  const free = targets.reduce((sum, t) => sum + regionsArea(t.regions || []), 0);
  const per = items.reduce((sum, it) => sum + (Number.isFinite(lim(it)) ? 0 : regionsArea(it.regions || [])), 0);
  const hi = per > 0 ? Math.floor(free / per) : lo0;
  // Возможность N комплектов не монотонна (жадная раскладка): 1 комплект может не
  // лечь, а 2 — лечь. Поэтому проверяются все N от верхней границы вниз, берётся
  // наибольшее, которое легло; граница сверху — по площади.
  let best = lo0 > 0 ? trim(first, lo0) : { placements: [], counts: {} };
  let bestN = lo0;
  // Идём вверх от лучшего известного N: два промаха подряд — конец (допускается
  // один «провал» посередине). Время ограничено.
  let misses = 0;
  for (let n = bestN + 1; n <= hi && misses < 2 && Date.now() < deadline; n++) {
    let res = run(n, false);
    if (!ok(res, n)) res = run(n, true);
    if (ok(res, n)) { best = trim(res, n); bestN = n; misses = 0; } else misses++;
  }
  return best;
}

// Фигура модели → контуры в своих координатах (для копии нужен transform).
export const figureLocalRegions = (figure) => sourceRegions(figure);
