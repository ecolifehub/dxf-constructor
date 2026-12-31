// Отверстия на краю детали: отверстие, задевающее контур, не остаётся окружностью
// поверх края — оно вырезает в контуре выемку, а само исчезает.
// Фигура хранит выемки в data.edge_notches ([{ cx, cy, r }] — круг, [{ pts }] —
// другой тип); getContours отдаёт уже вырезанный контур (с дугами), отверстия
// считаются по исходному контуру (plainData).
import { subtractRegions } from "./polygonDifference";
import { inRegion } from "./polygonRegion";
import { arcFromBulge, circleContour } from "./contourArcs";
import { denseRing, rebuildArcs, ringsToRegions } from "./shapeUnion";
import { filletRing, getContours, holeOutline } from "./dxfHoles";

// Данные фигуры без выемок — по ним ставятся отверстия.
export function plainData(data) {
  if (!data || !data.edge_notches) return data;
  const { edge_notches: _n, ...rest } = data;
  return rest;
}

// Контур (из getContours, raw + дуги) → плотная замкнутая ломаная.
// Многоугольник со скруглёнными углами — скругления дугами.
const contourPoints = (c) => (c.kind === "circle" ? circleContour(c.cx, c.cy, c.r)
  : c.rounded && c.radius > 0 ? filletRing(c.points || [], c.radius) : (c.points || []));
const contourRing = (c) => denseRing(contourPoints(c));

const regionsCache = new WeakMap();
// Области материала исходного контура (плотные кольца) и окружности его дуг.
function baseRegions(data) {
  if (regionsCache.has(data)) return regionsCache.get(data);
  let res = { regions: [], circles: [] };
  try {
    const cs = getContours(plainData(data), true, true).filter((c) => c.closed !== false);
    const circles = [];
    const addCircle = (cx, cy, r) => {
      if (r > 0 && !circles.some((q) => Math.hypot(q.cx - cx, q.cy - cy) < 1e-6 && Math.abs(q.r - r) < 1e-6)) circles.push({ cx, cy, r });
    };
    for (const c of cs) {
      if (c.kind === "circle") { addCircle(c.cx, c.cy, c.r); continue; }
      const pts = contourPoints(c);
      for (let i = 0; i < pts.length; i++) {
        if (!Number(pts[i].bulge)) continue;
        const arc = arcFromBulge(pts[i], pts[(i + 1) % pts.length], pts[i].bulge);
        if (arc) addCircle(arc.cx, arc.cy, arc.r);
      }
    }
    res = { regions: ringsToRegions(cs.map(contourRing).filter((r) => r.length >= 3)), circles };
  } catch {
    res = { regions: [], circles: [] };
  }
  regionsCache.set(data, res);
  return res;
}

// Отверстие задевает край: часть его контура в материале, часть — снаружи.
export function crossesEdge(data, h) {
  const { regions } = baseRegions(data);
  if (!regions.length || !h || !(Number(h.r) > 0)) return false;
  // Касание края — не пересечение: контур отверстия чуть меньше.
  const pts = holeOutline(h, 72, Number(h.r) - 1e-3);
  let inside = 0, outside = 0;
  for (const p of pts) {
    if (inRegion(p, regions)) inside++; else outside++;
    if (inside && outside) return true;
  }
  return false;
}

// Выемка, которую оставляет отверстие: круг — окружностью (дуга в DXF), иначе — контуром.
export function notchOf(h) {
  const round = (v) => Math.round(v * 1e4) / 1e4;
  if (!h.shape || h.shape === "circle") return { cx: round(h.cx), cy: round(h.cy), r: round(h.r) };
  return { pts: holeOutline(h, 48).map((p) => ({ x: round(p.x), y: round(p.y) })) };
}

const notchedCache = new WeakMap();
// Фигура с вырезанными выемками: произвольный контур (с дугами). Если вырезать
// не удалось — исходные данные.
export function notchedData(data) {
  if (!data || !Array.isArray(data.edge_notches) || !data.edge_notches.length) return data;
  if (notchedCache.has(data)) return notchedCache.get(data);
  let out = data;
  try {
    const plain = plainData(data);
    const { regions, circles } = baseRegions(plain);
    const cut = [];
    const cutCircles = [...circles];
    for (const n of data.edge_notches) {
      if (Array.isArray(n.pts) && n.pts.length >= 3) { cut.push(n.pts.map((p) => ({ x: p.x, y: p.y }))); continue; }
      if (!(Number(n.r) > 0)) continue;
      cut.push(denseRing(circleContour(n.cx, n.cy, n.r)));
      cutCircles.push({ cx: n.cx, cy: n.cy, r: n.r });
    }
    if (regions.length && cut.length) {
      const res = subtractRegions(regions, ringsToRegions(cut));
      if (res.length) {
        const rebuild = (ring) => rebuildArcs(ring, cutCircles);
        out = {
          ...plain,
          construction_type: "custom",
          filled: true,
          custom_contour: { ...(plain.custom_contour || {}), polygons: res.map((r) => ({ outer: rebuild(r.outer), holes: (r.holes || []).map(rebuild) })) },
          edge_notches: data.edge_notches,
          notched_from: plain.construction_type || "custom",
        };
      }
    }
  } catch {
    out = data;
  }
  notchedCache.set(data, out);
  return out;
}
