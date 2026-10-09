// Открытые отрезки рисунка живут в шаблоне отдельным списком ломаных: так
// сохраняется всё, что есть в рисовании, — и контуры, и отдельные отрезки.
import { makeDrawObject } from "./drawObjects";
import { copyContourPoint } from "./contourArcs";

export function segmentsToObjects(segments = []) {
  return (segments || [])
    .filter((pts) => Array.isArray(pts) && pts.length >= 2)
    .map((pts) => makeDrawObject(pts.map(copyContourPoint), { closed: false }));
}

export function objectsToSegments(objects = []) {
  return (objects || [])
    .filter((o) => !o.hidden && !o.closed && (o.points || []).length >= 2)
    .map((o) => o.points.map(copyContourPoint));
}