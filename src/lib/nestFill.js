// «Заполнить» (только модель / DXF): роли (что / куда) и количества →
// задание для nestRegions → новые копии.
import { nestRegions, figureLocalRegions } from "@/lib/autoNest";
import { figureRegions } from "@/lib/reverseContour";
import { contains } from "@/lib/polygonRegion";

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

// Центры отмеченных объектов — для голубых / фиолетовых кружков.
export function nestMarksFor(items, roles) {
  return items.filter((it) => roles[it.id]).map((it) => ({ ...it.center, kind: roles[it.id] }));
}
export const figureCenter = (f) => centerOf(figureRegions(f).flatMap((r) => r.outer));
