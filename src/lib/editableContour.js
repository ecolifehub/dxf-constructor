import { getContours } from '@/lib/dxfHoles';
import { circleContour, copyContourPoint } from '@/lib/contourArcs';

// Контуры фигуры для режима рисования: внешний и внутренние (отверстия).
// У произвольной фигуры берём её контуры как есть, у остальных — контуры
// текущей конструкции, чтобы можно было рисовать поверх неё, ничего не меняя.
// Дуги сохраняются, окружность остаётся окружностью — без набора вершин.
export function getEditableContours(data) {
  const region = data?.custom_contour?.polygons?.[0];
  if (region?.outer?.length) {
    const parts = [{ label: 'Внешний', points: region.outer.map(copyContourPoint) }];
    (region.holes || []).forEach((h, i) => {
      if (h && h.length) parts.push({ label: `Внутр. ${i + 1}`, points: h.map(copyContourPoint) });
    });
    return parts;
  }
  let contours = [];
  try {
    contours = getContours(data, true);
  } catch (e) {
    return [];
  }
  const toPoints = (c) => (c.kind === 'circle' ? circleContour(c.cx, c.cy, c.r) : (c.points || [])).map(copyContourPoint);
  const outer = contours.find((c) => c.role !== 'inner') || contours[0];
  const parts = [];
  if (outer) parts.push({ label: 'Внешний', points: toPoints(outer) });
  contours
    .filter((c) => c.role === 'inner')
    .forEach((c, i) => parts.push({ label: `Внутр. ${i + 1}`, points: toPoints(c) }));
  return parts.filter((p) => p.points.length >= 2);
}

// Внешний контур — для совместимости.
export function getEditableContour(data) {
  return getEditableContours(data)[0]?.points || [];
}