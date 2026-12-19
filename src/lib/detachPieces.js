// Детали деления → отдельные фигуры. После «Разделить на части» каждая деталь
// (с шип-пазом, вырезами и отверстиями, в своём положении раскладки)
// становится самостоятельной фигурой с произвольным контуром: её можно
// двигать, выделять, экспортировать и группировать отдельно.
import { fitArcsInPolyline } from "./fitArcs";
import { holeOutline, holeShapeOf } from "./dxfHoles";

const round = (v) => Math.round(v * 1e4) / 1e4;

function sheetPt(p, t) {
  const ang = ((Number(t?.angle) || 0) * Math.PI) / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  return { x: p.x * cos - p.y * sin + (Number(t?.offsetX) || 0), y: p.x * sin + p.y * cos + (Number(t?.offsetY) || 0) };
}

// Отверстие (окружность) — контур из двух дуг.
const circleRing = (cx, cy, r) => [{ x: cx - r, y: cy, bulge: 1 }, { x: cx + r, y: cy, bulge: 1 }];

// pieces — детали в координатах фигуры ({ points, innerHoles, holes: [{cx, cy, r}] });
// transform — положение фигуры на листе. → [{ contour: {polygons}, transform }].
// opts.keepDrills — отверстия не вырезами контура, а списком drills (в
// координатах новой фигуры): они остаются отверстиями (слой HOLES, двигаются,
// удаляются), и «Вдоль контура» детали не ставит ряды вокруг них.
export function piecesToFigures(pieces = [], transform = null, opts = {}) {
  const tAng = Number(transform?.angle) || 0;
  const out = [];
  for (const pc of pieces) {
    const outer0 = (pc.points || pc.outer || []).map((p) => sheetPt(p, transform));
    if (outer0.length < 3) continue;
    const holes0 = (pc.innerHoles || []).map((h) => h.map((p) => sheetPt(p, transform)));
    const drills = (pc.holes || []).filter((h) => Number(h.r) > 0).map((h) => sheetPt({ x: h.cx, y: h.cy }, transform));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of outer0) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    const cx = round((minX + maxX) / 2), cy = round((minY + maxY) / 2);
    const loc = (pts) => fitArcsInPolyline(pts.map((p) => ({ x: round(p.x - cx), y: round(p.y - cy) })), { closed: true });
    const drillList = opts.keepDrills
      ? (pc.holes || []).filter((h) => Number(h.r) > 0).map((h, i) => {
        const o = { ...h, cx: round(drills[i].x - cx), cy: round(drills[i].y - cy) };
        delete o.deleted;
        if (holeShapeOf(h.shape) !== "circle") o.angle = (Number(h.angle) || 0) + tAng;
        return o;
      })
      : null;
    const holes = [
      ...holes0.filter((h) => h.length >= 3).map(loc),
      // Квадрат/шестигранник — своим контуром (вершины по листу), круг — кольцом.
      ...(drillList ? [] : (pc.holes || [])).filter((h) => Number(h.r) > 0).map((h, i) => (holeShapeOf(h.shape) !== "circle"
        ? holeOutline(h).map((p) => sheetPt(p, transform)).map((p) => ({ x: round(p.x - cx), y: round(p.y - cy) }))
        : circleRing(round(drills[i].x - cx), round(drills[i].y - cy), Number(h.r)))),
    ];
    // Варианты контура с разными соединениями шип-паз (папа/мама) — для
    // «Шип-паз» отдельной детали.
    const joints = pc.jointVariants
      ? { mode: pc.jointMode || "none", outers: Object.fromEntries(Object.entries(pc.jointVariants).map(([k, pts]) => [k, loc(pts.map((p) => sheetPt(p, transform)))])) }
      : null;
    out.push({ contour: { polygons: [{ outer: loc(outer0), holes }] }, transform: { offsetX: cx, offsetY: cy, angle: 0 }, ...(drillList ? { drills: drillList } : {}), ...(joints ? { joints } : {}) });
  }
  return out;
}
