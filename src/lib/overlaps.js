// Проверка наложений зеркальных фигур: где они пересекаются с другими фигурами
// (область пересечения закрашивается) и где ближе заданного зазора (отмечается
// линией между ближайшими точками). Проверяются пары, где хотя бы одна фигура
// зеркальная.
import { figureRegions } from "./reverseContour";
import { intersectRegions } from "./polygonDifference";

const regionsCache = new WeakMap();
function regionsOf(f) {
  if (regionsCache.has(f)) return regionsCache.get(f);
  let r = [];
  try { r = figureRegions(f); } catch { r = []; }
  regionsCache.set(f, r);
  return r;
}

const boxOf = (regions) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of regions) for (const p of r.outer) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return { x0, y0, x1, y1 };
};

// Ближайшие точки двух замкнутых контуров: { d, a, b }.
function ringsNearest(r1, r2) {
  let best = { d: Infinity, a: null, b: null };
  const seg = (p, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    return { q, d: Math.hypot(p.x - q.x, p.y - q.y) };
  };
  for (let i = 0; i < r1.length; i++) {
    const p = r1[i];
    for (let j = 0; j < r2.length; j++) {
      const { q, d } = seg(p, r2[j], r2[(j + 1) % r2.length]);
      if (d < best.d) best = { d, a: p, b: q };
    }
  }
  for (let j = 0; j < r2.length; j++) {
    const p = r2[j];
    for (let i = 0; i < r1.length; i++) {
      const { q, d } = seg(p, r1[i], r1[(i + 1) % r1.length]);
      if (d < best.d) best = { d, a: q, b: p };
    }
  }
  return best;
}

// → null (нет зеркальных фигур) или { zones: [регион], near: [{a, b, d}], overlapPairs, nearPairs }.
const ringArea = (ring) => Math.abs(ring.reduce((t, p, i) => { const q = ring[(i + 1) % ring.length]; return t + p.x * q.y - q.x * p.y; }, 0)) / 2;
export function figureOverlaps(figures = [], gap = 0) {
  if (!figures.some((f) => f.mirrored)) return null;
  const g = Math.max(0, Number(gap) || 0);
  const items = figures.map((f) => { const regions = regionsOf(f); return { f, regions, box: boxOf(regions) }; }).filter((it) => it.regions.length);
  const zones = [], near = [];
  let overlapPairs = 0, nearPairs = 0;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const A = items[i], B = items[j];
      if (!A.f.mirrored && !B.f.mirrored) continue;
      if (A.box.x1 + g < B.box.x0 || B.box.x1 + g < A.box.x0 || A.box.y1 + g < B.box.y0 || B.box.y1 + g < A.box.y0) continue;
      let hit = [];
      try { hit = intersectRegions(A.regions, B.regions); } catch { hit = []; }
      // Детали вплотную (зазор 0): полоска в сотые доли мм — это касание.
      hit = hit.filter((r) => r.outer && r.outer.length >= 3 && ringArea(r.outer) > 0.5);
      if (hit.length) { zones.push(...hit); overlapPairs++; continue; }
      if (g > 0) {
        let best = { d: Infinity };
        for (const ra of A.regions) for (const rb of B.regions) {
          const n = ringsNearest(ra.outer, rb.outer);
          if (n.d < best.d) best = n;
        }
        if (best.d < g - 0.01) { near.push(best); nearPairs++; }
      }
    }
  }
  return { zones, near, overlapPairs, nearPairs };
}
