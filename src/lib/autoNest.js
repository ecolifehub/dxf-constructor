import { figureRegions } from '@/lib/reverseContour';
import { contains, segmentDistance } from '@/lib/polygonRegion';
import { tr } from "@/lib/i18n";

const EPS = 1e-6;
const edges = (ring) => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length] }));
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const intersects = (e1, e2) => cross(e1.a, e1.b, e2.a) * cross(e1.a, e1.b, e2.b) < -EPS && cross(e2.a, e2.b, e1.a) * cross(e2.a, e2.b, e1.b) < -EPS;
const onRing = (p, ring) => edges(ring).some((e) => segmentDistance(p, e.a, e.b) <= EPS);
const inMaterial = (p, regions) => regions.some((r) => (contains(p, r.outer) || onRing(p, r.outer)) && !(r.holes || []).some((h) => contains(p, h) && !onRing(p, h)));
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
function fits(candidate, target, boundaries) {
  for (const region of candidate) {
    for (const p of region.outer) if (!inMaterial(p, target)) return false;
    for (const edge of edges(region.outer)) {
      const mid = { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 };
      if (!inMaterial(mid, target) || boundaries.some((boundary) => intersects(edge, boundary))) return false;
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
function packInto(source, target, gap, angles, placed, limit = Infinity) {
  const boundary = targetEdges(target), tb = bounds(target), out = [];
  for (const c of candidatesFor(source, tb, gap, angles)) {
    if (out.length >= limit) break;
    const regions = transformed(source, c.angle, c.x, c.y);
    if (fits(regions, target, boundary) && !overlaps(regions, placed, gap)) {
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
  const variants = [[0], [90], [0, 90]].map((angles) => packInto(source, target, clearance, angles, makePlaced(cell)));
  const result = variants.sort((a, b) => b.length - a.length)[0];
  if (!result.length) throw new Error(tr("Выбранная фигура не помещается в доступную область основы."));
  return toTransforms(result);
}

// Несколько макетов в одну основу: items = [{ figure, count }] (count пусто —
// сколько поместится). Крупные детали раскладываются первыми.
// → [{ figure, transforms, wanted }]
export function autoNestMulti(items, targetFigure, gap = 2) {
  const target = figureRegions(targetFigure);
  if (!target.length) throw new Error(tr("Для раскладки нужны замкнутые контуры."));
  const clearance = Math.max(0, Number(gap) || 0);
  const list = items
    .filter((it) => it.figure && it.figure.id !== targetFigure.id)
    .map((it) => ({ ...it, regions: sourceRegions(it.figure) }))
    .filter((it) => it.regions.length);
  if (!list.length) throw new Error(tr("Для раскладки нужны замкнутые контуры."));
  const cell = Math.max(...list.map((it) => cellFor(it.regions, clearance)));
  const placed = makePlaced(cell);
  const order = [...list].sort((a, b) => areaOf(b.regions) - areaOf(a.regions));
  const done = new Map();
  for (const it of order) {
    const limit = Number(it.count) > 0 ? Math.floor(Number(it.count)) : Infinity;
    done.set(it, packInto(it.regions, target, clearance, [0, 90], placed, limit));
  }
  return list.map((it) => ({ figure: it.figure, transforms: toTransforms(done.get(it)), wanted: Number(it.count) > 0 ? Math.floor(Number(it.count)) : null }));
}
