// Сведения об объектах для панели «Свойства»: габарит, площадь, периметр,
// вершины, углы между прямыми рёбрами и радиусы дуг. Объекты — как в рисунке:
// { points (с bulge), closed, ellipse }. Площадь — по вложенности: контур
// внутри контура — вырез.
import { objectPolyline } from "./drawObjects";
import { pointInPolygon } from "./dxfSplit";
import { unfilletAll } from "./drawShapes";

const shoelace = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
};
const r2 = (v) => Math.round(v * 100) / 100;

// Радиус дуги ребра a→b с изгибом bulge.
export function arcRadius(a, b) {
  const bulge = Math.abs(Number(a.bulge) || 0);
  if (!bulge) return 0;
  const c = Math.hypot(b.x - a.x, b.y - a.y);
  const theta = 4 * Math.atan(bulge);
  return c / (2 * Math.sin(theta / 2));
}

// Внутренние углы замкнутого контура в вершинах между двумя прямыми рёбрами.
export function ringAngles(points) {
  const pts = points || [];
  const n = pts.length;
  if (n < 3) return [];
  const orient = Math.sign(shoelace(pts)) || 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
    if (Number(prev.bulge) || Number(cur.bulge)) continue;
    const ux = cur.x - prev.x, uy = cur.y - prev.y, vx = next.x - cur.x, vy = next.y - cur.y;
    if (!Math.hypot(ux, uy) || !Math.hypot(vx, vy)) continue;
    const turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * orient; // поворот налево > 0
    const interior = 180 - (turn * 180) / Math.PI;
    // Почти прямой стык (точки плавной кривой: яйцо, эллипс из DXF) — не угол.
    if (Math.abs(interior - 180) < 5) continue;
    out.push(r2(interior));
  }
  return out;
}

export function objectsInfo(objects = []) {
  const objs = objects.filter((o) => o && !o.hidden && (o.points || []).length >= 2);
  if (!objs.length) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, perimeter = 0, vertices = 0, rounded = 0;
  const filletRadii = new Map();
  const rings = [];
  const angles = [];
  const radii = new Map();
  for (const o of objs) {
    const poly = objectPolyline(o);
    for (const p of poly) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    for (let i = 1; i < poly.length; i++) perimeter += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y);
    if (o.closed && poly.length > 2) {
      perimeter += Math.hypot(poly[0].x - poly[poly.length - 1].x, poly[0].y - poly[poly.length - 1].y);
      rings.push({ poly, area: Math.abs(shoelace(poly)) });
    }
    if (o.ellipse) continue;
    const pts = o.points;
    vertices += pts.length;
    if (o.closed) {
      // Углы считаются и скруглённые: скругление убирается, угол — между прямыми рёбрами.
      const base = unfilletAll(pts, true);
      angles.push(...ringAngles(base));
      rounded += pts.length - base.length;
      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
        if (!Number(cur.bulge) || Number(prev.bulge) || Number(next.bulge)) continue;
        const k = Math.round(arcRadius(cur, next) * 10) / 10;
        filletRadii.set(k, (filletRadii.get(k) || 0) + 1);
      }
    }
    const count = o.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const R = arcRadius(pts[i], pts[(i + 1) % pts.length]);
      if (R > 0) { const k = Math.round(R * 10) / 10; radii.set(k, (radii.get(k) || 0) + 1); }
    }
  }
  // Площадь материала: чётная вложенность — плюс, нечётная — вырез.
  rings.sort((a, b) => b.area - a.area);
  let area = 0, holes = 0;
  rings.forEach((r, i) => {
    let depth = 0;
    for (let j = 0; j < i; j++) if (pointInPolygon(r.poly[0], rings[j].poly)) depth++;
    if (depth % 2) { area -= r.area; holes++; } else area += r.area;
  });
  return {
    count: objs.length,
    closed: rings.length,
    holes,
    open: objs.length - rings.length,
    box: { minX, maxX, minY, maxY },
    width: r2(maxX - minX),
    height: r2(maxY - minY),
    cx: r2((minX + maxX) / 2),
    cy: r2((minY + maxY) / 2),
    area: Math.max(0, area),
    perimeter: r2(perimeter),
    vertices,
    corners: angles.length,
    rounded,
    // Радиус скругления углов (самый частый) — для правки.
    filletR: rounded ? [...filletRadii.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0 : 0,
    angles,
    radii: [...radii.entries()].sort((a, b) => a[0] - b[0]).map(([r, n]) => ({ r, n })),
  };
}

// Сводка углов: «90° ×4, 135° ×2».
export function summarizeAngles(angles = []) {
  const m = new Map();
  for (const a of angles) { const k = Math.round(a * 10) / 10; m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([a, n]) => (n > 1 ? `${a}° ×${n}` : `${a}°`)).join(", ");
}
