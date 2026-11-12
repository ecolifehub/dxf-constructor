import { getPreviewData, generateHoles } from "./dxfHoles";
import { getSplittablePolygon, buildSplitPieces } from "./dxfSplit";

const num = (v) => Number(v) || 0;

const DEFAULT_EXPORT_STATE = {
  addHoles: false,
  edgeOffset: 4,
  step: 50,
  diameter: 2,
  split: false,
  cutLines: [],
  gap: 20,
  jointEnabled: false,
  jointShape: "circle",
  jointSize: 10,
  jointHandle: 5,
  jointCount: 1,
  jointRatio: 0.5,
  useLayoutForExport: false,
};

function evalExpr(s) {
  const str = String(s ?? "").trim();
  if (!str) return 0;
  if (!/^[-+/*().\d\s]+$/.test(str)) {
    const n = Number(str);
    return isFinite(n) ? n : 0;
  }
  try {
    const v = Function('"use strict"; return (' + str + ')')();
    return isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

function lineGeom(l, bbox, midX, midY) {
  const val = (() => {
    const s = evalExpr(l.shiftInput);
    if (l.side === "left") return bbox.minX + s;
    if (l.side === "right") return bbox.maxX - s;
    if (l.side === "top") return bbox.maxY - s;
    if (l.side === "bottom") return bbox.minY + s;
    return (l.axis === "y" ? midY : midX) + s;
  })();
  const ang = (Number(l.angle) || 0) * Math.PI / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  let mx, my, d0x, d0y;
  if (l.axis === "y") { mx = midX; my = val; d0x = 1; d0y = 0; }
  else { mx = val; my = midY; d0x = 0; d0y = 1; }
  const dx = d0x * cos - d0y * sin;
  const dy = d0x * sin + d0y * cos;
  const e1 = evalExpr(l.end1), e2 = evalExpr(l.end2);
  return { p1: { x: mx + e1 * dx, y: my + e1 * dy }, p2: { x: mx + e2 * dx, y: my + e2 * dy } };
}

// Вычисляет отверстия и части разделения для фигуры по её exportState.
export function computeFigureExport(data, exportState) {
  const es = { ...DEFAULT_EXPORT_STATE, ...(exportState || {}) };
  const params = es.addHoles
    ? { edgeOffset: num(es.edgeOffset), step: num(es.step), diameter: num(es.diameter) }
    : null;
  const preview = getPreviewData(data, params);
  const holes = preview.holes;
  const bbox = preview.bbox;
  const midX = (bbox.minX + bbox.maxX) / 2;
  const midY = (bbox.minY + bbox.maxY) / 2;

  let pieces = null;
  let segments = [];
  if (es.split && es.cutLines && es.cutLines.length) {
    const splittable = getSplittablePolygon(data);
    if (splittable) {
      segments = es.cutLines.map((l) => {
        if (l.symVertex && l.symCentroid) return { p1: l.symVertex, p2: l.symCentroid };
        const g = lineGeom(l, bbox, midX, midY);
        return { p1: g.p1, p2: g.p2 };
      });
      const optimizeOpts = es.optimizeHoles
        ? { enabled: true, edgeMargin: es.optEdgeMargin, addInset: es.optAddInset, holeDiameter: num(es.diameter) }
        : null;
      pieces = buildSplitPieces(data, segments, holes, num(es.gap) || 20, {
        enabled: es.jointEnabled, size: num(es.jointSize), ratio: num(es.jointRatio), count: num(es.jointCount) || 1,
      }, optimizeOpts);
    }
  }
  return { holes, pieces, segments, bbox, split: !!es.split, gap: num(es.gap) };
}

export function pieceBounds(piece) {
  const pts = piece.points || piece.outer || [];
  if (!pts.length) return { w: 0, h: 0, perim: 0 };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let perim = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    const n = pts[(i + 1) % pts.length];
    perim += Math.hypot(n.x - p.x, n.y - p.y);
  }
  return { w: Math.round(maxX - minX), h: Math.round(maxY - minY), perim: Math.round(perim) };
}