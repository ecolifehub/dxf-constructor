import { figureRegions } from '@/lib/reverseContour';
import { contains, segmentDistance } from '@/lib/polygonRegion';
import { tr } from "@/lib/i18n";

const EPS = 1e-6;
const edges = (ring) => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length] }));
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const intersects = (e1, e2) => cross(e1.a, e1.b, e2.a) * cross(e1.a, e1.b, e2.b) < -EPS && cross(e2.a, e2.b, e1.a) * cross(e2.a, e2.b, e1.b) < -EPS;
const onRing = (p, ring) => edges(ring).some((e) => segmentDistance(p, e.a, e.b) <= EPS);
const targetEdges = (regions) => regions.flatMap((r) => [r.outer, ...(r.holes || [])].flatMap(edges));
const rotate = (p, angle) => {
  const a = angle * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
};
const transformed = (regions, angle, x = 0, y = 0) => regions.map((r) => ({ outer: r.outer.map((p) => { const q = rotate(p, angle); return { x: q.x + x, y: q.y + y }; }) }));
const bounds = (regions) => {
  const points = regions.flatMap((r) => r.outer);
  return points.reduce((b, p) => ({ minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x), minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
};
const ringBox = (ring) => ring.reduce((b, p) => ({ minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x), minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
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

function fits(candidate, prep) {
  const cb = bounds(candidate);
  const nearEdges = [...prep.near(cb)];
  for (const region of candidate) {
    for (const p of region.outer) if (!inMaterialP(p, prep)) return false;
    for (const edge of edges(region.outer)) {
      const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 };
      if (!inMaterialP(mid, prep) || nearEdges.some((boundary) => intersects(edge, boundary))) return false;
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

const center = (ring) => ({ x: ring.reduce((t, p) => t + p.x, 0) / ring.length, y: ring.reduce((t, p) => t + p.y, 0) / ring.length });
function overlaps(candidate, placed, clearance) {
  const cb = bounds(candidate);
  return placed.near(cb, clearance).some((item) => {
    const b = item.bounds;
    if (cb.maxX + clearance <= b.minX || b.maxX + clearance <= cb.minX || cb.maxY + clearance <= b.minY || b.maxY + clearance <= cb.minY) return false;
    for (const a of candidate) for (const p of item.regions) {
      if (edges(a.outer).some((ea) => edges(p.outer).some((eb) => intersects(ea, eb)))) return true;
      if (contains(a.outer[0], p.outer) || contains(p.outer[0], a.outer)) return true;
      // Общие углы и рёбра (зазор 0): деталь внутри другой видна по центру.
      const ca = center(a.outer), cp = center(p.outer);
      if ((contains(ca, p.outer) && !onRing(ca, p.outer)) || (contains(cp, a.outer) && !onRing(cp, a.outer))) return true;
    }
    return clearance > 0;
  });
}
// Позиций-кандидатов не больше этого числа на одну деталь (защита от зависания).
const MAX_CANDIDATES = 400000;
function candidatesFor(source, targetBounds, gap, angles) {
  const candidates = [];
  for (const angle of angles) {
    const shape = transformed(source, angle), b = bounds(shape);
    const width = b.maxX - b.minX, height = b.maxY - b.minY;
    if (!(width > 0 && height > 0)) continue;
    const stepX = width + gap, stepY = height + gap;
    for (let y = targetBounds.minY - b.minY + gap; y <= targetBounds.maxY - b.maxY - gap + EPS; y += stepY) {
      for (let x = targetBounds.minX - b.minX + gap; x <= targetBounds.maxX - b.maxX - gap + EPS; x += stepX) {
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
// Раскладка одной детали в основу; placed — общий список уже лежащих деталей.
function packInto(source, target, gap, angles, placed, limit = Infinity, prep = null) {
  const p = prep || prepTarget(target);
  const tb = bounds(target), out = [];
  for (const c of candidatesFor(source, tb, gap, angles)) {
    if (out.length >= limit) break;
    const regions = transformed(source, c.angle, c.x, c.y);
    if (fits(regions, p) && !overlaps(regions, placed, gap)) {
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
  const variants = [[0], [90], [0, 90]].map((angles) => packInto(source, target, clearance, angles, makePlaced(cell), Infinity, prep));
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
// Перебираются варианты (повороты 0°/90°, порядок крупные/мелкие первыми),
// берётся тот, где занято больше площади.
// → { placements: [{ itemKey, targetKey, x, y, angle }], counts: { key: n } }
export function nestRegions(items, targets, gap = 2) {
  const clearance = Math.max(0, Number(gap) || 0);
  const list = items.filter((it) => it.regions && it.regions.length).map((it) => ({ ...it, area: regionsArea(it.regions), limit: Number(it.count) > 0 ? Math.floor(Number(it.count)) : Infinity }));
  const bases = targets.filter((t) => t.regions && t.regions.length);
  if (!list.length || !bases.length) throw new Error(tr("Для раскладки нужны замкнутые контуры."));
  const cell = Math.max(...list.map((it) => cellFor(it.regions, clearance)));
  const variants = [];
  for (const angles of [[0, 90], [0], [90]]) {
    for (const order of ["big", "small"]) variants.push({ angles, order });
  }
  const preps = new Map(bases.map((t) => [t.key, prepTarget(t.regions)]));
  let best = null;
  for (const v of variants) {
    const left = new Map(list.map((it) => [it.key, it.limit]));
    const placements = [];
    let area = 0;
    const order = [...list].sort((a, b) => (v.order === "big" ? b.area - a.area : a.area - b.area));
    for (const t of bases) {
      const placed = makePlaced(cell);
      for (const it of order) {
        const limit = left.get(it.key);
        if (!(limit > 0)) continue;
        const got = packInto(it.regions, t.regions, clearance, v.angles, placed, limit, preps.get(t.key));
        left.set(it.key, limit - got.length);
        area += got.length * it.area;
        for (const g of got) placements.push({ itemKey: it.key, targetKey: t.key, x: Math.round(g.x * 100) / 100, y: Math.round(g.y * 100) / 100, angle: g.angle });
      }
    }
    if (!best || area > best.area + 1e-6) best = { area, placements };
    // Все заказанные количества уже разложены — дальше искать незачем.
    if (list.every((it) => Number.isFinite(it.limit)) && [...left.values()].every((n) => n <= 0)) break;
  }
  const counts = {};
  for (const p of best.placements) counts[p.itemKey] = (counts[p.itemKey] || 0) + 1;
  return { placements: best.placements, counts };
}

// Фигура модели → контуры в своих координатах (для копии нужен transform).
export const figureLocalRegions = (figure) => sourceRegions(figure);
