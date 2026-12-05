import { getContours, roundedContourPoints } from '@/lib/dxfHoles';
import { normalizeRing, contains, area } from '@/lib/polygonRegion';
import { subtractRegions } from '@/lib/polygonDifference';
import { tr } from "@/lib/i18n";
import { tessellateContour } from '@/lib/contourArcs';

export function figureRegions(figure) {
  const contours = getContours(figure.data);
  const points = (c) => c.kind === 'circle'
    ? Array.from({ length: 96 }, (_, i) => ({ x: c.cx + c.r * Math.cos(i * Math.PI / 48), y: c.cy + c.r * Math.sin(i * Math.PI / 48) }))
    : c.rounded ? roundedContourPoints(c.points, c.radius) : c.points;
  let regions;
  // Дуги (bulge) раскладываются в отрезки: иначе сегмент круга считался бы
  // трапецией по своим вершинам (подсветка, «Заполнить», «Реверс»).
  if (figure.data.construction_type === 'custom') {
    regions = (figure.data.custom_contour?.polygons || []).map((r) => ({
      outer: tessellateContour(r.outer || [], 3),
      holes: (r.holes || []).map((h) => tessellateContour(h, 3)),
    }));
  }
  else if (contours.some((c) => c.closed === false)) {
    const open = contours.filter((c) => c.closed === false);
    if (open.length < 2) throw new Error(tr("Для реверса нужна фигура с замкнутым контуром и ненулевой шириной."));
    regions = [{ outer: [...points(open[0]), ...points(open[1])], holes: [] }];
  } else {
    regions = contours.filter((c) => c.role !== 'inner').map((c) => ({ outer: points(c), holes: [] }));
    for (const c of contours.filter((c) => c.role === 'inner')) {
      const hole = points(c);
      const owner = regions.filter((r) => contains(hole[0], r.outer)).sort((a, b) => Math.abs(area(a.outer)) - Math.abs(area(b.outer)))[0];
      if (owner) owner.holes.push(hole);
    }
  }
  const t = figure.transform || {}, angle = (Number(t.angle) || 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const transform = (ring, ccw) => normalizeRing(ring.map((p) => ({ x: p.x * cos - p.y * sin + (Number(t.offsetX) || 0), y: p.x * sin + p.y * cos + (Number(t.offsetY) || 0) })), ccw);
  return regions.map((r) => ({ outer: transform(r.outer, true), holes: (r.holes || []).map((h) => transform(h, false)) })).filter((r) => r.outer.length >= 3);
}

export function createReverseContour(figures, workPlane) {
  const w = Number(workPlane.width), h = Number(workPlane.height);
  if (!(w > 0 && h > 0)) throw new Error(tr("Укажите положительные размеры рабочей плоскости."));
  const sheet = [{ outer: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }], holes: [] }];
  const polygons = subtractRegions(sheet, figures.flatMap(figureRegions));
  if (!polygons.length) throw new Error(tr("После вычитания фигур на площадке не осталось материала."));
  return { polygons };
}
// Фигура целиком на рабочей плоскости? Фигуры за краем (целиком или частью)
// «Реверс» оставляет как есть — негатив строится только из листа.
export function figureOnPlane(figure, workPlane) {
  const w = Number(workPlane?.width), h = Number(workPlane?.height);
  if (!(w > 0 && h > 0)) return true;
  let regions;
  try { regions = figureRegions(figure); } catch { return true; }
  if (!regions.length) return true;
  const eps = 1e-6;
  return regions.every((r) => r.outer.every((p) => Math.abs(p.x) <= w / 2 + eps && Math.abs(p.y) <= h / 2 + eps));
}

// Фигура целиком за листом (ни одна её точка не на рабочей плоскости):
// такие — «склад» рядом с листом, в DXF/PLT листа не выгружаются.
export function figureOffPlane(figure, workPlane) {
  const w = Number(workPlane?.width), h = Number(workPlane?.height);
  if (!(w > 0 && h > 0)) return false;
  let regions;
  try { regions = figureRegions(figure); } catch { return false; }
  if (!regions.length) return false;
  const pts = regions.flatMap((r) => r.outer);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const eps = 1e-6;
  return Math.min(...xs) >= w / 2 - eps || Math.max(...xs) <= -w / 2 + eps || Math.min(...ys) >= h / 2 - eps || Math.max(...ys) <= -h / 2 + eps;
}
