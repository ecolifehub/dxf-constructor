// «Заполнить» (только модель / DXF): роли (что / куда) и количества →
// задание для nestRegions → новые копии.
import { nestRegions } from "@/lib/autoNest";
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
  // Деталь раскладывается в своём повороте (как она лежит на листе),
  // варианты — этот поворот и ещё на 90°.
  const baseAngle = new Map(sources.map((f) => [f.id, Number(f.transform?.angle) || 0]));
  const items = sources.map((f) => ({
    key: f.id,
    regions: figureRegions({ ...f, transform: { offsetX: 0, offsetY: 0, angle: baseAngle.get(f.id) } }),
    count: countOf(counts[f.id]),
  }));
  const bases = targets.map((t) => {
    const others = figures.filter((f) => f.id !== t.id).flatMap((f) => figureRegions(f).map((r) => r.outer));
    return { key: t.id, regions: withObstacles(figureRegions(t), others) };
  });
  const res = nestRegions(items, bases, gap);
  return {
    counts: res.counts,
    results: res.placements.map((p) => ({ sourceId: p.itemKey, targetId: p.targetKey, transform: { offsetX: p.x, offsetY: p.y, angle: (((baseAngle.get(p.itemKey) || 0) + p.angle) % 360 + 360) % 360 } })),
  };
}

// Центры отмеченных объектов — для голубых / фиолетовых кружков.
export function nestMarksFor(items, roles) {
  return items.filter((it) => roles[it.id]).map((it) => ({ ...it.center, kind: roles[it.id] }));
}
// Точка для метки — в материале фигуры, а не в вырезе: у негатива центр
// габарита часто попадает в пустоту. Берётся точка сетки, дальше всего от краёв.
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const inMaterial = (p, regions) => regions.some((r) => contains(p, r.outer) && !(r.holes || []).some((h) => contains(p, h)));
export function materialPoint(regions) {
  const all = regions.flatMap((r) => r.outer);
  if (!all.length) return { x: 0, y: 0 };
  const c = centerOf(all);
  const rings = regions.flatMap((r) => [r.outer, ...(r.holes || [])]);
  const edgeDist = (p) => Math.min(...rings.map((ring) => Math.min(...ring.map((q, i) => segDist(p, q, ring[(i + 1) % ring.length])))));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of all) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const span = Math.max(maxX - minX, maxY - minY);
  // Центр годится, если он в материале и не прижат к краю.
  if (inMaterial(c, regions) && edgeDist(c) > span * 0.08) return c;
  let best = null, bestD = -1;
  const N = 16;
  for (let i = 1; i < N; i++) {
    for (let j = 1; j < N; j++) {
      const p = { x: minX + ((maxX - minX) * i) / N, y: minY + ((maxY - minY) * j) / N };
      if (!inMaterial(p, regions)) continue;
      const d = edgeDist(p) - Math.hypot(p.x - c.x, p.y - c.y) * 0.05; // ближе к центру — при прочих равных
      if (d > bestD) { bestD = d; best = p; }
    }
  }
  return best || c;
}
export const figureCenter = (f) => materialPoint(figureRegions(f));
