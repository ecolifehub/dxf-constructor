import { inRegion, regionRings, ringEdges, segmentDistance } from '@/lib/polygonRegion';

export function customContourHoles(contour, params) {
  const offset = Number(params.edgeOffset), step = Number(params.step), r = Number(params.diameter) / 2;
  if (!(offset > 0 && step > 0 && r > 0)) return [];
  const regions = contour?.polygons || [], rings = regionRings(regions), edges = ringEdges(rings), holes = [];
  for (const ring of rings) {
    let distance = step / 2;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < 1e-7) continue;
      for (; distance < len; distance += step) {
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