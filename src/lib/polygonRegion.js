import { tr } from "@/lib/i18n";
// Millimetre geometry. Rings omit the repeated closing vertex.
export const area = (ring) => ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p.x * q.y - q.x * p.y; }, 0) / 2;
export function contains(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export const inRegion = (p, regions) => regions.some((r) => contains(p, r.outer) && !(r.holes || []).some((h) => contains(p, h)));
export const regionRings = (regions) => regions.flatMap((r) => [r.outer, ...(r.holes || [])]);
export const ringEdges = (rings) => rings.flatMap((r) => r.map((a, i) => ({ a, b: r[(i + 1) % r.length] })));
export function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function normalizeRing(ring, ccw = true) {
  const result = ring.filter((p, i) => !i || Math.hypot(p.x - ring[i - 1].x, p.y - ring[i - 1].y) > 1e-7).map((p) => ({ x: p.x, y: p.y }));
  if (result.length > 1 && Math.hypot(result[0].x - result.at(-1).x, result[0].y - result.at(-1).y) < 1e-7) result.pop();
  return (area(result) > 0) === ccw ? result : result.reverse();
}
export function groupRings(rings) {
  const regions = rings.filter((r) => area(r) > 1e-7).map((outer) => ({ outer, holes: [] }));
  for (const hole of rings.filter((r) => area(r) < -1e-7)) {
    const owner = regions.filter((r) => contains(hole[0], r.outer)).sort((a, b) => area(a.outer) - area(b.outer))[0];
    if (!owner) throw new Error(tr("Не удалось собрать внутренний контур негатива."));
    owner.holes.push(hole);
  }
  return regions.sort((a, b) => area(b.outer) - area(a.outer));
}