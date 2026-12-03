import { area, inRegion, segmentDistance } from '@/lib/polygonRegion';
import { tessellateContour } from '@/lib/contourArcs';

// Больше отверстий на одну фигуру не ставим: защита от зависания, пока
// в поле набирается число (шаг «0,» → 0,1 мм, количество 1 → 10 → 100000).
export const MAX_HOLES = 3000;

// Отверстия вдоль произвольного контура (внутрь материала на offset).
// Дуги (bulge) разбиваются на отрезки по 0,5° — отверстия идут по дуге
// (допуск 3% на хорды, иначе у вогнутой дуги отверстия отбрасывались).
// params.want(role) — какие контуры: "outer" (внешние) / "inner" (вырезы);
// params.count > 0 — ровно столько на каждый контур (поровну), иначе шаг step.
// Шаг не меньше диаметра: отверстия не могут налезать друг на друга.
export function customContourHoles(contour, params) {
  const offset = Number(params.edgeOffset), r = Number(params.diameter) / 2;
  const step = Math.max(Number(params.step) || 0, 2 * r);
  const count = Math.max(0, Math.round(Number(params.count) || 0));
  const want = params.want || (() => true);
  if (!(offset > 0 && (Number(params.step) > 0 || count > 0) && r > 0)) return [];
  // Внешний контур — против часовой, вырезы — по часовой: нормаль слева
  // смотрит внутрь материала.
  const orient = (pts, ccw) => {
    const t = tessellateContour(pts || [], 0.5).map((p) => ({ x: p.x, y: p.y }));
    return (area(t) > 0) === ccw ? t : t.reverse();
  };
  const regions = (contour?.polygons || []).map((reg) => ({ outer: orient(reg.outer, true), holes: (reg.holes || []).map((h) => orient(h, false)) }));
  const roleRings = regions.flatMap((reg) => [{ ring: reg.outer, role: "outer" }, ...reg.holes.map((h) => ({ ring: h, role: "inner" }))]);
  const edges = roleRings.flatMap(({ ring }) => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length] })));
  const holes = [];
  // Сетка для быстрой проверки соседей (без перебора всех отверстий).
  const cell = Math.max(2 * r, 1), grid = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  const nearHole = (p) => {
    const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const h of grid.get(`${cx + i},${cy + j}`) || []) if (Math.hypot(h.cx - p.x, h.cy - p.y) < 2 * r) return true;
    }
    return false;
  };
  for (const { ring, role } of roleRings) {
    if (ring.length < 3 || !want(role)) continue;
    let perim = 0;
    for (let i = 0; i < ring.length; i++) perim += Math.hypot(ring[(i + 1) % ring.length].x - ring[i].x, ring[(i + 1) % ring.length].y - ring[i].y);
    const n = count > 0 ? Math.min(count, Math.floor(perim / (2 * r))) : 0;
    const st = count > 0 ? (n > 0 ? perim / n : 0) : step;
    if (!(st > 0)) continue;
    // Сдвиг вдоль контура: начало ряда переносится, ряд идёт по кругу.
    const shift = Number(params.shift) || 0;
    let distance = (((st / 2 + shift) % st) + st) % st, placed = 0;
    for (let i = 0; i < ring.length && holes.length < MAX_HOLES; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < 1e-7) continue;
      for (; distance < len; distance += st) {
        if ((count > 0 && placed >= n) || holes.length >= MAX_HOLES) break;
        placed++;
        const p = { x: a.x + dx * distance / len - dy * offset / len, y: a.y + dy * distance / len + dx * offset / len };
        if (!inRegion(p, regions)) continue;
        if (edges.some((e) => segmentDistance(p, e.a, e.b) < Math.max(r, offset) * 0.97 - 1e-5)) continue;
        if (nearHole(p)) continue;
        const h = { cx: p.x, cy: p.y, r };
        holes.push(h);
        const k = key(p.x, p.y);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(h);
      }
      distance -= len;
    }
  }
  return holes;
}
