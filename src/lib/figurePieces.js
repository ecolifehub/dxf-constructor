import { getPreviewData, generateHoles, holeGuides, holeParams, cutHoleOpts, truncCutSegments } from "@/lib/dxfHoles";
import { getSplittablePolygon, splitBySegments, buildSplitPieces, cutRowGuides, jointSkipMap } from "@/lib/dxfSplit";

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

// Линии реза фигуры: отрезки { p1, p2 } в мм.
function splitSegments(es, bbox) {
  const midX = (bbox.minX + bbox.maxX) / 2;
  const midY = (bbox.minY + bbox.maxY) / 2;

  const lineValue = (l) => {
    const s = evalExpr(l.shiftInput);
    if (l.side === "left") return bbox.minX + s;
    if (l.side === "right") return bbox.maxX - s;
    if (l.side === "top") return bbox.maxY - s;
    if (l.side === "bottom") return bbox.minY + s;
    return (l.axis === "y" ? midY : midX) + s;
  };

  const lineGeom = (l) => {
    const val = lineValue(l);
    const ang = (Number(l.angle) || 0) * Math.PI / 180;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    let mx, my, d0x, d0y;
    if (l.axis === "y") { mx = midX; my = val; d0x = 1; d0y = 0; }
    else { mx = val; my = midY; d0x = 0; d0y = 1; }
    const dx = d0x * cos - d0y * sin;
    const dy = d0x * sin + d0y * cos;
    const e1 = evalExpr(l.end1), e2 = evalExpr(l.end2);
    const p1 = { x: mx + e1 * dx, y: my + e1 * dy };
    const p2 = { x: mx + e2 * dx, y: my + e2 * dy };
    return { p1, p2 };
  };

  return es.cutLines.map((l) => {
    if (l.symVertex && l.symCentroid) {
      return { p1: l.symVertex, p2: l.symCentroid };
    }
    return lineGeom(l);
  });
}

// Пунктирные линии рядов: вдоль контура (галочка у контура) и у линий реза —
// у каждого ряда своя (галочка «Линия ряда» в своём блоке).
export function figureGuides(data, es) {
  return [...(es?.holeGuide !== false ? holeGuides(data, holeParams(es)) : []), ...cutGuides(data, es)];
}
export function cutGuides(data, es) {
  const opts = es?.optGuide !== false ? cutHoleOpts(es) : null;
  const shape = opts ? getSplittablePolygon(data) : null;
  if (!shape) return [];
  const out = [];
  const trunc = truncCutSegments(data);
  if (trunc.length) out.push(...cutRowGuides([shape], trunc, opts));
  if (es.split && es.cutLines?.length) {
    const segs = splitSegments(es, getPreviewData(data, null).bbox);
    out.push(...cutRowGuides(splitBySegments(shape, segs), segs, opts));
  }
  return out;
}

/**
 * Computes split pieces for a figure given its data and export state.
 * Extracted from DxfExportPanel so it can be reused in ModelViewer3D for "all" mode.
 */
export function computeFigurePieces(data, exportState) {
  const es = {
    split: false,
    cutLines: [],
    gap: 20,
    addHoles: false,
    // Отверстия: по умолчанию всё 0 — пользователь задаёт сам.
    edgeOffset: 0,
    step: 0,
    diameter: 0,
    jointEnabled: false,
    jointShape: "circle",
    jointSize: 10,
    jointCount: 1,
    jointRatio: 0.5,
    ...(exportState || {}),
  };

  if (!es.split || !es.cutLines || !es.cutLines.length) return [];

  const params = holeParams(es);
  const preview = getPreviewData(data, params);
  const { bbox } = preview;
  const splittable = getSplittablePolygon(data);
  if (!splittable) return [];

  const segments = splitSegments(es, bbox);

  const hArr = generateHoles(data, holeParams(es));

  const optimizeOpts = cutHoleOpts(es);

  const built = buildSplitPieces(data, segments, hArr, 0, {
    enabled: es.jointEnabled, size: Number(es.jointSize) || 0, ratio: Number(es.jointRatio), count: Number(es.jointCount) || 1, skip: jointSkipMap(es),
  }, optimizeOpts);

  return built || [];
}