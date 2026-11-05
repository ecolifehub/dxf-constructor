import { segmentDistance } from '@/lib/polygonRegion';
import { tr } from "@/lib/i18n";

export function validateDxfRings(rings) {
  const edges = rings.flatMap((ring, ri) => ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return { a, b, ri, i, count: ring.length, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
  })).sort((a, b) => a.minX - b.minX);
  const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i];
    for (let j = i + 1; j < edges.length && edges[j].minX <= a.maxX + 1e-7; j++) {
      const b = edges[j];
      if (a.maxY < b.minY - 1e-7 || b.maxY < a.minY - 1e-7) continue;
      if (a.ri === b.ri && (Math.abs(a.i - b.i) === 1 || Math.abs(a.i - b.i) === a.count - 1)) continue;
      const crosses = side(a.a, a.b, b.a) * side(a.a, a.b, b.b) < 0 && side(b.a, b.b, a.a) * side(b.a, b.b, a.b) < 0;
      const touches = segmentDistance(a.a, b.a, b.b) < 1e-7 || segmentDistance(a.b, b.a, b.b) < 1e-7 || segmentDistance(b.a, a.a, a.b) < 1e-7 || segmentDistance(b.b, a.a, a.b) < 1e-7;
      if (crosses || touches) throw new Error(tr("Границы DXF пересекаются, дублируются или касаются друг друга. Объедините пересекающиеся области и удалите дубли в CAD перед импортом."));
    }
  }
}