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
function overlaps(candidate, placed, clearance) {
  const cb = bounds(candidate);
  return placed.some((item) => {
    const b = item.bounds;
    if (cb.maxX + clearance <= b.minX || b.maxX + clearance <= cb.minX || cb.maxY + clearance <= b.minY || b.maxY + clearance <= cb.minY) return false;
    for (const a of candidate) for (const p of item.regions) {
      if (edges(a.outer).some((ea) => edges(p.outer).some((eb) => intersects(ea, eb)))) return true;
      if (contains(a.outer[0], p.outer) || contains(p.outer[0], a.outer)) return true;
    }
    return clearance > 0;
  });
}
function candidatesFor(source, targetBounds, gap, angles) {
  const candidates = [];
  for (const angle of angles) {
    const shape = transformed(source, angle), b = bounds(shape);
    const width = b.maxX - b.minX, height = b.maxY - b.minY;
    if (!(width > 0 && height > 0)) continue;
    const stepX = width + gap, stepY = height + gap;
    for (let y = targetBounds.minY - b.minY + gap; y <= targetBounds.maxY - b.maxY - gap + EPS; y += stepY) {
      for (let x = targetBounds.minX - b.minX + gap; x <= targetBounds.maxX - b.maxX - gap + EPS; x += stepX) {
        if (candidates.length >= 10000) throw new Error(tr("Возможных позиций больше 10 000. Увеличьте зазор или используйте более крупную фигуру."));
        candidates.push({ x, y, angle, regions: transformed(source, angle, x, y) });
      }
    }
  }
  return candidates.sort((a, b) => a.y - b.y || a.x - b.x || a.angle - b.angle);
}
function pack(source, target, gap, angles) {
  const boundary = targetEdges(target), tb = bounds(target), placed = [];
  for (const candidate of candidatesFor(source, tb, gap, angles)) {
    if (fits(candidate.regions, target, boundary) && !overlaps(candidate.regions, placed, gap)) placed.push({ ...candidate, bounds: bounds(candidate.regions) });
  }
  return placed;
}
export function autoNest(sourceFigure, targetFigure, gap = 2) {
  if (!sourceFigure || !targetFigure || sourceFigure.id === targetFigure.id) throw new Error(tr("Выберите разные фигуры."));
  const source = figureRegions({ ...sourceFigure, transform: { offsetX: 0, offsetY: 0, angle: 0 } });
  const target = figureRegions(targetFigure);
  if (!source.length || !target.length) throw new Error(tr("Для раскладки нужны замкнутые контуры."));
  const clearance = Math.max(0, Number(gap) || 0);
  const variants = [pack(source, target, clearance, [0]), pack(source, target, clearance, [90]), pack(source, target, clearance, [0, 90])];
  const result = variants.sort((a, b) => b.length - a.length)[0];
  if (result.length > 500) throw new Error(tr("Найдено {0} деталей. Для стабильной работы увеличьте зазор, чтобы разместить не более 500.", result.length));
  if (!result.length) throw new Error(tr("Выбранная фигура не помещается в доступную область основы."));
  return result.map(({ x, y, angle }) => ({ offsetX: Math.round(x * 100) / 100, offsetY: Math.round(y * 100) / 100, angle }));
}