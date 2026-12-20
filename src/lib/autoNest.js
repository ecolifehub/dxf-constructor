import { figureRegions } from '@/lib/reverseContour';
import { contains, segmentDistance } from '@/lib/polygonRegion';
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
  return {
    regions: regs,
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
function slideDownLeft(source, c, regions, ok) {
  const b0 = bounds(regions);
  const s0 = Math.max(Math.min(b0.maxX - b0.minX, b0.maxY - b0.minY) / 2, 0.1);
  let x = c.x, y = c.y;
  for (let round = 0; round < 8; round++) {
    let moved = false;
    for (const [dx, dy] of [[0, -1], [-1, 0]]) {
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
const phaseCache = new WeakMap();
// Раскладка одной детали в основу; placed — общий список уже лежащих деталей.
function packInto(source, target, gap, angles, placed, limit = Infinity, prep = null, lattice = false) {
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
  for (const c of candidatesFor(source, tb, gap, angles, lattice, phase)) {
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
export function nestRegions(items, targets, gap = 2, opts = {}) {
  if (opts.even && items.length > 1) return nestEqual(items, targets, gap);
  const even = !!opts.interleave && items.length > 1;
  const clearance = Math.max(0, Number(gap) || 0);
  const list = items.filter((it) => it.regions && it.regions.length).map((it) => ({ ...it, area: regionsArea(it.regions), limit: Number(it.count) > 0 ? Math.floor(Number(it.count)) : Infinity }));
  const bases = targets.filter((t) => t.regions && t.regions.length);
  if (!list.length || !bases.length) throw new Error(tr("Для раскладки нужны замкнутые контуры."));
  const cell = Math.max(...list.map((it) => cellFor(it.regions, clearance)));
  const variants = [];
  for (const angles of [[0, 90], [0], [90]]) {
    // Решётка (соты, шахматка) — если хоть одна деталь от неё выигрывает.
    const nLat = Math.max(0, ...list.map((it) => latticeCount(it.regions, angles, clearance)));
    for (const mode of [...(even ? [] : Array.from({ length: nLat }, (_, k) => k)), false]) {
      // Одна деталь — порядок не важен (вдвое меньше вариантов).
      for (const order of list.length > 1 ? ["big", "small"] : ["big"]) variants.push({ angles, order, lattice: mode });
    }
  }
  const preps = new Map(bases.map((t) => [t.key, prepTarget(t.regions)]));
  let best = null;
  for (const v of variants) {
    const left = new Map(list.map((it) => [it.key, it.limit]));
    const placements = [];
    let area = 0;
    let box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    const order = [...list].sort((a, b) => (v.order === "big" ? b.area - a.area : a.area - b.area));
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
            const got = packInto(it.regions, t.regions, clearance, v.angles, placed, 1, preps.get(t.key), false);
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
    // Больше площади — лучше; при равной — компактнее (меньше общий габарит).
    const spread = placements.length ? (box.maxX - box.minX) * (box.maxY - box.minY) : 0;
    if (!best || area > best.area + 1e-6 || (Math.abs(area - best.area) <= 1e-6 && spread < best.spread * 0.999)) best = { area, spread, placements };
    // Все варианты сравниваются: при одинаковом количестве важна компактность.
  }
  const counts = {};
  for (const p of best.placements) counts[p.itemKey] = (counts[p.itemKey] || 0) + 1;
  return { placements: best.placements, counts };
}

// «Пропорционально»: наибольшее N, при котором помещается по N каждой детали.
// Начало — раскладка по очереди (её минимум точно помещается), дальше —
// двоичный поиск обычной раскладкой с лимитом N.
function nestEqual(items, targets, gap) {
  const lim = (it) => (Number(it.count) > 0 ? Math.floor(Number(it.count)) : Infinity);
  const need = (it, n) => Math.min(n, lim(it));
  const run = (n, interleave) => nestRegions(items.map((it) => ({ ...it, count: need(it, n) })), targets, gap, { interleave });
  const ok = (res, n) => items.every((it) => (res.counts[it.key] || 0) >= need(it, n));
  const trim = (res, n) => {
    const left = new Map(items.map((it) => [it.key, need(it, n)]));
    const placements = res.placements.filter((p) => { const k = left.get(p.itemKey); if (!(k > 0)) return false; left.set(p.itemKey, k - 1); return true; });
    const counts = {};
    for (const p of placements) counts[p.itemKey] = (counts[p.itemKey] || 0) + 1;
    return { placements, counts };
  };
  const first = run(Infinity, true);
  let lo = Math.min(...items.map((it) => (Number.isFinite(lim(it)) ? Infinity : first.counts[it.key] || 0)));
  if (!Number.isFinite(lo)) return trim(first, Infinity);
  let best = trim(first, lo);
  const free = targets.reduce((sum, t) => sum + regionsArea(t.regions || []), 0);
  const per = items.reduce((sum, it) => sum + (Number.isFinite(lim(it)) ? 0 : regionsArea(it.regions || [])), 0);
  let hi = per > 0 ? Math.floor(free / per) : lo;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    let res = run(mid, false);
    if (!ok(res, mid)) res = run(mid, true);
    if (ok(res, mid)) { lo = mid; best = trim(res, mid); } else hi = mid - 1;
  }
  return best;
}

// Фигура модели → контуры в своих координатах (для копии нужен transform).
export const figureLocalRegions = (figure) => sourceRegions(figure);
