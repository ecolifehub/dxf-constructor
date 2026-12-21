import { ringEdges, regionRings, inRegion, segmentDistance, groupRings } from '@/lib/polygonRegion';
import { tr } from "@/lib/i18n";

const cross = (a, b) => a.x * b.y - a.y * b.x;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const key = (p) => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`;
function splitEdge(edge, all) {
  const d = sub(edge.b, edge.a), len2 = d.x * d.x + d.y * d.y;
  if (len2 < 1e-14) return [];
  const ts = [0, 1];
  const add = (t) => { if (t > 1e-9 && t < 1 - 1e-9) ts.push(t); };
  for (const other of all) {
    if (edge === other) continue;
    if (Math.max(edge.a.x, edge.b.x) + 1e-7 < Math.min(other.a.x, other.b.x) || Math.max(other.a.x, other.b.x) + 1e-7 < Math.min(edge.a.x, edge.b.x) || Math.max(edge.a.y, edge.b.y) + 1e-7 < Math.min(other.a.y, other.b.y) || Math.max(other.a.y, other.b.y) + 1e-7 < Math.min(edge.a.y, edge.b.y)) continue;
    const v = sub(other.b, other.a), delta = sub(other.a, edge.a), den = cross(d, v);
    if (Math.abs(den) > 1e-10) {
      const t = cross(delta, v) / den, u = cross(delta, d) / den;
      if (u >= -1e-9 && u <= 1 + 1e-9) add(t);
    } else {
      for (const p of [other.a, other.b]) if (segmentDistance(p, edge.a, edge.b) < 1e-7) add(((p.x - edge.a.x) * d.x + (p.y - edge.a.y) * d.y) / len2);
    }
  }
  ts.sort((a, b) => a - b);
  const unique = ts.filter((t, i) => !i || (t - ts[i - 1]) * Math.sqrt(len2) > 1e-6);
  const point = (t) => ({ x: edge.a.x + d.x * t, y: edge.a.y + d.y * t });
  return unique.slice(1).map((t, i) => ({ a: point(unique[i]), b: point(t) }));
}

// Boundary arrangement: keep only edges separating remaining material from void.
// Handles overlap, coincident edges, clipping at the sheet boundary and islands.
// material(p) says whether point p lies inside the result.
function booleanRegions(regions, material) {
  const all = ringEdges(regionRings(regions));
  const boundary = new Map();
  for (const edge of all) for (let { a, b } of splitEdge(edge, all)) {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 1e-6) continue;
    const eps = Math.min(0.00001, length * 0.001);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const left = material({ x: mid.x - dy / length * eps, y: mid.y + dx / length * eps });
    const right = material({ x: mid.x + dy / length * eps, y: mid.y - dx / length * eps });
    if (left === right) continue;
    if (!left) [a, b] = [b, a];
    boundary.set(`${key(a)}>${key(b)}`, { a, b, used: false });
  }
  const edges = [...boundary.values()], outgoing = new Map();
  for (const edge of edges) {
    const k = key(edge.a);
    if (!outgoing.has(k)) outgoing.set(k, []);
    outgoing.get(k).push(edge);
  }
  const rings = [];
  for (const start of edges) {
    if (start.used) continue;
    const ring = [];
    let edge = start, closed = false;
    for (let steps = 0; steps <= edges.length; steps++) {
      if (!edge || edge.used) break;
      edge.used = true;
      ring.push(edge.a);
      if (key(edge.b) === key(start.a)) { closed = true; break; }
      const reverse = Math.atan2(edge.a.y - edge.b.y, edge.a.x - edge.b.x);
      const clockwise = (next) => (reverse - Math.atan2(next.b.y - next.a.y, next.b.x - next.a.x) + Math.PI * 2) % (Math.PI * 2);
      edge = (outgoing.get(key(edge.b)) || []).filter((e) => !e.used).sort((a, b) => clockwise(a) - clockwise(b))[0];
    }
    if (!closed) throw new Error(tr("Не удалось замкнуть контур негатива. Проверьте соприкасающиеся границы фигур."));
    if (ring.length >= 3) rings.push(ring);
  }
  return groupRings(rings);
}

export function subtractRegions(sheet, cutters) {
  return booleanRegions([...sheet, ...cutters], (p) => inRegion(p, sheet) && !inRegion(p, cutters));
}

// Пересечение: область, лежащая сразу в обоих наборах областей.
export function intersectRegions(a, b) {
  return booleanRegions([...a, ...b], (p) => inRegion(p, a) && inRegion(p, b));
}

// Union: inner lines of overlapping regions disappear, only the common outline and real holes stay.
export function unionRegions(regions) {
  return booleanRegions(regions, (p) => inRegion(p, regions));
}