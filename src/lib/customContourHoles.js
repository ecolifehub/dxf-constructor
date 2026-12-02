import { inRegion, regionRings, ringEdges, segmentDistance } from '@/lib/polygonRegion';

// Отверстия вдоль произвольного контура (внутрь материала на offset).
// params.want(role) — какие контуры: "outer" (внешние) / "inner" (вырезы);
// params.count > 0 — ровно столько на каждый контур (поровну), иначе шаг step.
export function customContourHoles(contour, params) {
  const offset = Number(params.edgeOffset), step = Number(params.step), r = Number(params.diameter) / 2;
  const count = Math.max(0, Math.round(Number(params.count) || 0));
  const want = params.want || (() => true);
  if (!(offset > 0 && (step > 0 || count > 0) && r > 0)) return [];
  const regions = contour?.polygons || [], rings = regionRings(regions), edges = ringEdges(rings), holes = [];
  const roleRings = regions.flatMap((reg) => [{ ring: reg.outer, role: "outer" }, ...(reg.holes || []).map((h) => ({ ring: h, role: "inner" }))]);
  for (const { ring, role } of roleRings) {
    if (!ring?.length || !want(role)) continue;
    let perim = 0;
    for (let i = 0; i < ring.length; i++) perim += Math.hypot(ring[(i + 1) % ring.length].x - ring[i].x, ring[(i + 1) % ring.length].y - ring[i].y);
    const st = count > 0 ? perim / count : step;
    if (!(st > 0)) continue;
    let distance = st / 2, placed = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < 1e-7) continue;
      for (; distance < len; distance += st) {
        if (count > 0 && placed >= count) break;
        placed++;
        const p = { x: a.x + dx * distance / len - dy * offset / len, y: a.y + dy * distance / len + dx * offset / len };
        if (!inRegion(p, regions)) continue;
        if (edges.some((e) => segmentDistance(p, e.a, e.b) < Math.max(r, offset) - 1e-5)) continue;
        if (holes.some((h) => Math.hypot(h.cx - p.x, h.cy - p.y) < 2 * r)) continue;
        holes.push({ cx: p.x, cy: p.y, r });
      }
      distance -= len;
    }
  }
  return holes;
}
