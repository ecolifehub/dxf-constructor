// «Заполнить» для модели и для рисунка: роли (что / куда) и количества →
// задание для nestRegions → новые копии.
import { nestRegions, figureLocalRegions } from "@/lib/autoNest";
import { figureRegions } from "@/lib/reverseContour";
import { contains } from "@/lib/polygonRegion";
import { objectBounds, objectPolyline } from "@/lib/drawObjects";

const centerOf = (ring) => {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of ring) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
};
const countOf = (v) => (Number(v) > 0 ? Math.floor(Number(v)) : null);

// Контуры, лежащие внутри основы, — препятствия (вырезы основы).
function withObstacles(regions, obstacleRings) {
  return regions.map((r) => ({
    outer: r.outer,
    holes: [...(r.holes || []), ...obstacleRings.filter((ring) => contains(centerOf(ring), r.outer))],
  }));
}

// Модель: фигуры. roles { id: "source" | "target" }, counts { id: n }.
// → { results: [{ sourceId, targetId, transform }], counts }
export function modelNestJob(figures, roles, counts, gap) {
  const sources = figures.filter((f) => roles[f.id] === "source");
  const targets = figures.filter((f) => roles[f.id] === "target");
  const items = sources.map((f) => ({ key: f.id, regions: figureLocalRegions(f), count: countOf(counts[f.id]) }));
  const bases = targets.map((t) => {
    const others = figures.filter((f) => f.id !== t.id).flatMap((f) => figureRegions(f).map((r) => r.outer));
    return { key: t.id, regions: withObstacles(figureRegions(t), others) };
  });
  const res = nestRegions(items, bases, gap);
  return {
    counts: res.counts,
    results: res.placements.map((p) => ({ sourceId: p.itemKey, targetId: p.targetKey, transform: { offsetX: p.x, offsetY: p.y, angle: p.angle } })),
  };
}

const ringOf = (o) => objectPolyline(o);
const insideObject = (inner, outer) => {
  if (inner.id === outer.id) return false;
  const ring = ringOf(outer);
  const pts = objectPolyline(inner);
  return pts.length > 0 && pts.every((p) => contains(p, ring));
};

// Рисунок: объекты. Деталь — контур вместе с тем, что лежит внутри него
// (вырезы, надписи). → { copies: [{ object, points }], counts }, где points —
// новые точки копии объекта object.
export function drawNestJob(objects, roles, counts, gap) {
  const visible = objects.filter((o) => !o.hidden && (o.points || []).length >= 2);
  const closed = visible.filter((o) => o.closed || o.ellipse);
  const sources = closed.filter((o) => roles[o.id] === "source");
  const targets = closed.filter((o) => roles[o.id] === "target");
  const groups = new Map(sources.map((o) => [o.id, [o, ...visible.filter((x) => insideObject(x, o))]]));
  const centers = new Map(sources.map((o) => {
    const b = objectBounds(o);
    return [o.id, { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }];
  }));
  const items = sources.map((o) => {
    const c = centers.get(o.id);
    return { key: o.id, regions: [{ outer: ringOf(o).map((p) => ({ x: p.x - c.x, y: p.y - c.y })), holes: [] }], count: countOf(counts[o.id]) };
  });
  const bases = targets.map((t) => {
    const others = closed.filter((o) => o.id !== t.id && !insideObject(t, o)).map(ringOf);
    return { key: t.id, regions: withObstacles([{ outer: ringOf(t), holes: [] }], others) };
  });
  const res = nestRegions(items, bases, gap);
  const copies = [];
  for (const p of res.placements) {
    const c = centers.get(p.itemKey);
    const a = (p.angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    for (const obj of groups.get(p.itemKey)) {
      copies.push({
        object: obj,
        points: obj.points.map((q) => {
          const dx = q.x - c.x, dy = q.y - c.y;
          return { ...q, x: Math.round((dx * cos - dy * sin + p.x) * 1000) / 1000, y: Math.round((dx * sin + dy * cos + p.y) * 1000) / 1000 };
        }),
      });
    }
  }
  return { copies, counts: res.counts };
}

// Центры отмеченных объектов — для голубых / фиолетовых кружков.
export function nestMarksFor(items, roles) {
  return items.filter((it) => roles[it.id]).map((it) => ({ ...it.center, kind: roles[it.id] }));
}
export const figureCenter = (f) => centerOf(figureRegions(f).flatMap((r) => r.outer));
export const objectCenter = (o) => { const b = objectBounds(o); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };
