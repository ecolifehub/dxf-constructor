// Минимальный генератор DXF: план-контур конструкции в миллиметрах.
import { buildSnakePath, computeTruncationAngle, ellipsePolygon, ovoidPolygon } from "./construction";
import { buildSplitPieces } from "./dxfSplit";
import { transformPiece } from "./pieceTransform";
import { getContours, roundedContourPoints, holeOutline, holeShapeOf, keyholeArcs } from "./dxfHoles";
import { getFullCircle } from "./contourArcs";
import { ellipseAxes, ellipseAxisPoints, ellipsePolyline } from "./drawEllipse";
import { fitCurve } from "./fitCurve";
import { cutTool, cutToolLayer, figureTool, getToolPrefs, hasFigureTools, orderCutEntities, splitByTool } from "./cutTools";
import { computeFigurePieces } from "./figurePieces";
import { computeFigureExport } from "./figureExport";
import { colorLayer, isMulticolor } from "./colorLayers";
import { deliverFile } from "./fileOut";
import { bridgeLines, circleRing, computeBridges, joinBridged, ringRunsWithGaps } from "./bridges";
import { stencilTextPaths, digitHeight } from "./stencilDigits";

function transformPt(p, t) {
  if (!t) return { x: p.x, y: p.y };
  const ang = ((Number(t.angle) || 0) * Math.PI) / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const ox = Number(t.offsetX) || 0, oy = Number(t.offsetY) || 0;
  return { x: p.x * cos - p.y * sin + ox, y: p.x * sin + p.y * cos + oy };
}

function buildPath(sides, angles) {
  const pts = [];
  let x = 0, y = 0, dir = 0;
  pts.push({ x, y });
  for (let i = 0; i < sides.length; i++) {
    const len = Number(sides[i]) || 0;
    x += len * Math.cos(dir);
    y += len * Math.sin(dir);
    pts.push({ x, y });
    if (i < angles.length) dir += Math.PI - (Number(angles[i]) || 0) * Math.PI / 180;
  }
  return pts;
}

function centerPts(pts) {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return pts.map((p) => ({ x: p.x - cx, y: p.y - cy }));
}

function quadBezier(p0, p1, p2, steps) {
  const out = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push({ x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y });
  }
  return out;
}

function offsetPath(pts, dist) {
  const n = pts.length;
  if (n < 2) return pts;
  const out = [];
  for (let i = 0; i < n; i++) {
    let tx, ty;
    if (i === 0) { tx = pts[1].x - pts[0].x; ty = pts[1].y - pts[0].y; }
    else if (i === n - 1) { tx = pts[n - 1].x - pts[n - 2].x; ty = pts[n - 1].y - pts[n - 2].y; }
    else { tx = pts[i + 1].x - pts[i - 1].x; ty = pts[i + 1].y - pts[i - 1].y; }
    const tl = Math.hypot(tx, ty) || 1;
    out.push({ x: pts[i].x + (-(ty / tl)) * dist, y: pts[i].y + (tx / tl) * dist });
  }
  return out;
}

function offsetPolygon(verts, dist) {
  const n = verts.length;
  const cxC = verts.reduce((s, p) => s + p.x, 0) / n;
  const cyC = verts.reduce((s, p) => s + p.y, 0) / n;
  const out = [];
  for (let i = 0; i < n; i++) {
    const pPrev = verts[(i - 1 + n) % n], pCur = verts[i], pNext = verts[(i + 1) % n];
    const epx = pCur.x - pPrev.x, epy = pCur.y - pPrev.y;
    const enx = pNext.x - pCur.x, eny = pNext.y - pCur.y;
    const el1 = Math.hypot(epx, epy) || 1, el2 = Math.hypot(enx, eny) || 1;
    let bx = epx / el1 - enx / el2, by = epy / el1 - eny / el2;
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl; by /= bl;
    if ((pCur.x - cxC) * bx + (pCur.y - cyC) * by < 0) { bx = -bx; by = -by; }
    const v1x = pPrev.x - pCur.x, v1y = pPrev.y - pCur.y;
    const v2x = pNext.x - pCur.x, v2y = pNext.y - pCur.y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    let sh = 1;
    if (l1 > 1e-6 && l2 > 1e-6) {
      const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      sh = Math.sin(Math.acos(dot) / 2);
    }
    const s = Math.max(sh, 1e-6);
    out.push({ x: pCur.x + (dist * bx) / s, y: pCur.y + (dist * by) / s });
  }
  return out;
}

const num = (v) => Number(v) || 0;
const fmt = (n) => (Math.round(n * 1000) / 1000).toString();
// Bulge, nisbət və bucaq ölçüsüzdür: 3 rəqəm iri detalda onlarla mikron xəta verir.
const fmtExact = (n) => (Math.round(n * 1e9) / 1e9).toString();

// Формат R12 (AC1009): его читают и старые контроллеры режущих станков.
// Полилиния — POLYLINE + VERTEX (дуги — bulge, код 42) + SEQEND.
export const DXF_HEADER = `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n`;

// Таблица слоёв (TABLES → LTYPE, LAYER): все слои, на которые ссылаются объекты,
// с цветом (62) первого объекта слоя. Без неё FastView и другие просмотрщики
// не показывают слои (CUT, ENGRAVE, COL_…) в списке — AutoCAD создаёт их сам.
export function dxfLayerTable(entities) {
  const layers = new Map([["0", 7]]);
  const lines = String(entities).split("\n");
  let layer = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), value = lines[i + 1];
    if (code === "0") layer = null;
    else if (code === "8") { layer = value; if (!layers.has(value)) layers.set(value, null); }
    else if (code === "62" && layer != null && layers.get(layer) == null) layers.set(layer, Math.abs(parseInt(value, 10)) || 7);
  }
  return layers;
}

// Границы чертежа по объектам (для $EXTMIN/$EXTMAX): вершины, центры ± радиус.
// Точка самой POLYLINE (10/20 = 0,0 до вершин) не считается.
export function dxfExtents(entities) {
  const lines = String(entities).split("\n");
  let type = null, x = null, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, cx = 0, cy = 0;
  const add = (px, py, r = 0) => { minX = Math.min(minX, px - r); maxX = Math.max(maxX, px + r); minY = Math.min(minY, py - r); maxY = Math.max(maxY, py + r); };
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), v = lines[i + 1];
    if (code === "0") { type = v; x = null; continue; }
    if (type === "POLYLINE" || type === "SEQEND") continue;
    if (code === "10") x = parseFloat(v);
    else if (code === "20" && x != null) { const y = parseFloat(v); if (type === "CIRCLE" || type === "ARC") { cx = x; cy = y; } else add(x, y); x = null; }
    else if (code === "40" && (type === "CIRCLE" || type === "ARC")) add(cx, cy, Math.abs(parseFloat(v)) || 0);
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
}

const dxfNum = (v) => String(Math.round(v * 10000) / 10000);

// Готовый файл R12 в том виде, как его пишет AutoCAD R12: заголовок с границами
// чертежа, полный набор таблиц (VPORT, LTYPE, LAYER, STYLE, VIEW, UCS, APPID,
// DIMSTYLE), пустые блоки, объекты. Строгие программы резки (RDWorks и др.)
// не открывали файл с урезанной таблицей; FastView видит слои из LAYER.
export function dxfFile(entities) {
  const e = dxfExtents(entities);
  const w = Math.max(e.maxX - e.minX, 1), h = Math.max(e.maxY - e.minY, 1);
  const pt = (code, x, y) => `${code}\n${dxfNum(x)}\n${code + 10}\n${dxfNum(y)}\n`;
  let header = "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n";
  header += `9\n$INSBASE\n${pt(10, 0, 0)}30\n0.0\n`;
  header += `9\n$EXTMIN\n${pt(10, e.minX, e.minY)}30\n0.0\n`;
  header += `9\n$EXTMAX\n${pt(10, e.maxX, e.maxY)}30\n0.0\n`;
  header += `9\n$LIMMIN\n${pt(10, e.minX, e.minY)}`;
  header += `9\n$LIMMAX\n${pt(10, e.maxX, e.maxY)}`;
  header += "9\n$INSUNITS\n70\n4\n0\nENDSEC\n";
  const layers = dxfLayerTable(entities);
  let t = "0\nSECTION\n2\nTABLES\n";
  t += "0\nTABLE\n2\nVPORT\n70\n1\n0\nVPORT\n2\n*ACTIVE\n70\n0\n10\n0.0\n20\n0.0\n11\n1.0\n21\n1.0\n";
  t += `12\n${dxfNum((e.minX + e.maxX) / 2)}\n22\n${dxfNum((e.minY + e.maxY) / 2)}\n`;
  t += "13\n0.0\n23\n0.0\n14\n10.0\n24\n10.0\n15\n10.0\n25\n10.0\n16\n0.0\n26\n0.0\n36\n1.0\n17\n0.0\n27\n0.0\n37\n0.0\n";
  t += `40\n${dxfNum(h * 1.1)}\n41\n${dxfNum(w / h)}\n42\n50.0\n43\n0.0\n44\n0.0\n50\n0.0\n51\n0.0\n71\n0\n72\n100\n73\n1\n74\n3\n75\n0\n76\n0\n77\n0\n78\n0\n0\nENDTAB\n`;
  t += "0\nTABLE\n2\nLTYPE\n70\n1\n0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0.0\n0\nENDTAB\n";
  t += `0\nTABLE\n2\nLAYER\n70\n${layers.size}\n`;
  for (const [name, color] of layers) t += `0\nLAYER\n2\n${name}\n70\n0\n62\n${color || 7}\n6\nCONTINUOUS\n`;
  t += "0\nENDTAB\n";
  t += "0\nTABLE\n2\nSTYLE\n70\n1\n0\nSTYLE\n2\nSTANDARD\n70\n0\n40\n0.0\n41\n1.0\n50\n0.0\n71\n0\n42\n2.5\n3\ntxt\n4\n\n0\nENDTAB\n";
  t += "0\nTABLE\n2\nVIEW\n70\n0\n0\nENDTAB\n";
  t += "0\nTABLE\n2\nUCS\n70\n0\n0\nENDTAB\n";
  t += "0\nTABLE\n2\nAPPID\n70\n1\n0\nAPPID\n2\nACAD\n70\n0\n0\nENDTAB\n";
  t += "0\nTABLE\n2\nDIMSTYLE\n70\n0\n0\nENDTAB\n";
  t += "0\nENDSEC\n";
  const blocks = "0\nSECTION\n2\nBLOCKS\n0\nENDSEC\n";
  return header + t + blocks + `0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`;
}

// Прорезь нулевой ширины в замкнутом контуре (…P, T, P…: туда и обратно по
// одной линии) — отдельным отрезком P–T: лазер проходит её один раз.
export function splitSpikes(pts) {
  let ring = (pts || []).slice();
  const lines = [];
  const same = (a, b) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
  for (let guard = 0; guard < 10000 && ring.length > 3; guard++) {
    const n = ring.length;
    let hit = -1;
    for (let i = 0; i < n; i++) {
      const a = ring[(i + n - 1) % n], t = ring[i], b = ring[(i + 1) % n];
      if (!Number(a.bulge) && !Number(t.bulge) && same(a, b) && !same(a, t)) { hit = i; break; }
    }
    if (hit < 0) break;
    const a = ring[(hit + n - 1) % n];
    lines.push([{ x: a.x, y: a.y }, { x: ring[hit].x, y: ring[hit].y }]);
    // Убрать вершину T и повтор P после неё.
    const next = (hit + 1) % n;
    ring = ring.filter((_, i) => i !== hit && i !== next);
    if (next === 0) ring = ring.slice(); // повтор был в начале — порядок сохранён
  }
  return { ring, lines };
}

function polylineR12(pts, closed = true, layer = 0, color = null) {
  if (closed) {
    const { ring, lines } = splitSpikes(pts);
    if (lines.length) {
      const c = color ? `62\n${color}\n` : "";
      return polylineR12Raw(ring, true, layer, color) + lines.map(([a, b]) => `0\nLINE\n8\n${layer}\n${c}10\n${fmt(a.x)}\n20\n${fmt(a.y)}\n30\n0\n11\n${fmt(b.x)}\n21\n${fmt(b.y)}\n31\n0\n`).join("");
    }
  }
  return polylineR12Raw(pts, closed, layer, color);
}

function polylineR12Raw(pts, closed = true, layer = 0, color = null) {
  const c = color ? `62\n${color}\n` : "";
  let s = `0\nPOLYLINE\n8\n${layer}\n${c}66\n1\n10\n0\n20\n0\n30\n0\n70\n${closed ? 1 : 0}\n`;
  for (const p of pts) {
    s += `0\nVERTEX\n8\n${layer}\n10\n${fmt(p.x)}\n20\n${fmt(p.y)}\n30\n0\n`;
    const b = Number(p.bulge) || 0;
    if (b) s += `42\n${fmtExact(b)}\n`;
  }
  return s + `0\nSEQEND\n8\n${layer}\n`;
}

// Кривая из густых точек (яйцо, змейка) → дуги (bulge): в DXF и PLT линия гладкая,
// а не из отрезков. Точки должны лежать на кривой достаточно густо.
function arcPolyline(pts, closed = true, layer = 0) {
  const fit = fitCurve(pts, { tol: 0.01, cornerDeg: 20, closed });
  return polylineR12(fit.length >= 2 ? fit : pts, closed, layer);
}

function lwpolyline(pts, closed = true, layer = 0, color = null) {
  return polylineR12(pts.map((p) => ({ x: p.x, y: p.y })), closed, layer, color);
}

function roundedLwpolyline(verts, radius, layer = 0) {
  const n = verts.length;
  const r = Math.max(Number(radius) || 0, 0);
  if (r <= 0) return lwpolyline(verts, true, layer);
  const tin = [], tout = [], bulge = [];
  for (let i = 0; i < n; i++) {
    const p0 = verts[(i - 1 + n) % n], p1 = verts[i], p2 = verts[(i + 1) % n];
    const inx = p1.x - p0.x, iny = p1.y - p0.y;
    const outx = p2.x - p1.x, outy = p2.y - p1.y;
    const lenIn = Math.hypot(inx, iny) || 1, lenOut = Math.hypot(outx, outy) || 1;
    const dix = inx / lenIn, diy = iny / lenIn;
    const dox = outx / lenOut, doy = outy / lenOut;
    const cosPhi = (-dix) * dox + (-diy) * doy;
    const phi = Math.acos(Math.max(-1, Math.min(1, cosPhi)));
    const cross = dix * doy - diy * dox;
    const turn = Math.atan2(cross, dix * dox + diy * doy);
    const tanHalf = Math.tan(phi / 2);
    let t = tanHalf > 1e-6 ? r / tanHalf : r;
    const tMax = Math.min(lenIn, lenOut) / 2;
    if (t > tMax) t = tMax;
    tin.push({ x: p1.x - dix * t, y: p1.y - diy * t });
    tout.push({ x: p1.x + dox * t, y: p1.y + doy * t });
    bulge.push(Math.tan(turn / 4));
  }
  const pts = [], bulges = [];
  for (let i = 0; i < n; i++) {
    pts.push(tout[i]); bulges.push(0);
    const j = (i + 1) % n;
    pts.push(tin[j]); bulges.push(bulge[j]);
  }
  return polylineR12(pts.map((p, k) => ({ x: p.x, y: p.y, bulge: bulges[k] })), true, layer);
}

function circle(cx, cy, r, layer = 0, color = null) {
  return `0\nCIRCLE\n8\n${layer}\n${color ? `62\n${color}\n` : ""}10\n${fmt(cx)}\n20\n${fmt(cy)}\n40\n${fmt(r)}\n`;
}

// Отверстие: круг — CIRCLE, квадрат/шестигранник — замкнутая полилиния.
// map — перевод точки фигуры в координаты листа (сдвиг, поворот).
function holeEntity(h, layer = 0, color = null, map = null) {
  if (holeShapeOf(h.shape) === "circle") {
    const c = map ? map({ x: h.cx, y: h.cy }) : { x: h.cx, y: h.cy };
    return circle(c.x, c.y, h.r, layer, color);
  }
  // Подвес — дугами (bulge), чтобы станок резал ровные окружности.
  const arcs = h.shape === "keyhole" ? keyholeArcs(h) : null;
  if (arcs) return polylineR12Raw(arcs.map((p) => ({ ...(map ? map(p) : p), bulge: p.bulge })), true, layer, color);
  const pts = holeOutline(h);
  return lwpolyline(map ? pts.map(map) : pts, true, layer, color);
}

// Эллипса в R12 нет: он уходит цельной кривой из нескольких дуг (точность
// 0,01 мм), а не набором отрезков.
function ellipseEntity(points, layer = 0, color = null) {
  const dense = ellipsePolyline(points, 720);
  if (dense.length >= 8) return polylineR12(fitCurve(dense, { tol: 0.01, closed: true, cornerDeg: 179 }), true, layer, color);
  return ellipseEntityR2000(points, layer);
}

function ellipseEntityR2000(points, layer = 0) {
  const a = ellipseAxes(points);
  if (!a) return "";
  const uLen = Math.hypot(a.U.x, a.U.y);
  const vLen = Math.hypot(a.V.x, a.V.y);
  if (uLen < 1e-6 || vLen < 1e-6) return "";
  const majorU = uLen >= vLen;
  const M = majorU ? a.U : a.V;
  const ratio = (majorU ? vLen : uLen) / (majorU ? uLen : vLen);
  return `0\nELLIPSE\n8\n${layer}\n10\n${fmt(a.cx)}\n20\n${fmt(a.cy)}\n11\n${fmt(M.x)}\n21\n${fmt(M.y)}\n40\n${fmtExact(ratio)}\n41\n0\n42\n${fmtExact(2 * Math.PI)}\n`;
}

// Полилиния с дугами: код 42 хранит bulge у вершины.
function bulgeLwpolyline(pts, closed = true, layer = 0) {
  return polylineR12(pts, closed, layer);
}

// Контур произвольной формы: окружность уходит отдельной сущностью CIRCLE,
// дуги сохраняются как дуги, прямые рёбра — обычной полилинией.
function contourEntity(points, closed = true, layer = 0, color = null) {
  const pts = points || [];
  const full = closed ? getFullCircle(pts) : null;
  if (full) return circle(full.cx, full.cy, full.r, layer, color);
  return polylineR12(pts, closed, layer, color);
}

// splitOpts.color — цвет фигуры: покрашенная фигура уходит в свой слой (COL_…) с цветом.
export function buildDxf(data, holes = [], splitOpts = null) {
  const split = splitOpts && Array.isArray(splitOpts.cutLines) && splitOpts.cutLines.length;
  const color = splitOpts?.color || null;
  // Инструменты по контурам (режим DXF) или цвет фигуры: контуры — как на экране, слои и порядок резки.
  if (!split && (hasFigureTools(data) || color)) return buildDxfMulti([{ data, transform: {}, exportState: {}, color }], holes, 0);
  const colorLyr = color ? colorLayer(color) : null;
  if (split) {
    const allPieces = buildSplitPieces(data, splitOpts.cutLines, holes || [], Number(splitOpts.gap) || 0, splitOpts.jointOpts, splitOpts.optimizeOpts);
    if (allPieces && allPieces.length) {
      const transforms = Array.isArray(splitOpts.pieceTransforms) ? splitOpts.pieceTransforms : [];
      const selSet = Array.isArray(splitOpts.selectedIndices) && splitOpts.selectedIndices.length
        ? new Set(splitOpts.selectedIndices)
        : new Set(transforms.map((_, i) => i));
      const hidden = new Set(Array.isArray(splitOpts.hiddenPieces) ? splitOpts.hiddenPieces : []);
      const splitParts = [];
      const emitPiece = (piece, t) => {
        const tp = t ? transformPiece(piece, t) : piece;
        const pts = tp.points || tp.outer;
        if (!pts || pts.length < 3) return;
        const o = cutLayer(data, "outer", 0, colorLyr), n = cutLayer(data, "inner", 0, colorLyr), hl = cutLayer(data, "holes", 1);
        splitParts.push({ tool: o.tool, role: "outer", text: lwpolyline(pts, true, o.layer, o.color) });
        for (const ih of (tp.innerHoles || [])) splitParts.push({ tool: n.tool, role: "inner", text: lwpolyline(ih, true, n.layer, n.color) });
        for (const h of (tp.holes || [])) splitParts.push({ tool: hl.tool, role: "holes", text: holeEntity(h, hl.layer, hl.color) });
      };
      // base pieces
      for (let i = 0; i < allPieces.length; i++) {
        if (hidden.has(i) || !selSet.has(i)) continue;
        emitPiece(allPieces[i], transforms[i] || null);
      }
      // copies: transforms beyond base count with copyOf pointing to a valid base piece.
      // Copies are always exported (they show on screen regardless of the export toggle).
      for (let i = allPieces.length; i < transforms.length; i++) {
        const ct = transforms[i];
        if (!ct || ct.copyOf == null || ct.copyOf >= allPieces.length) continue;
        emitPiece(allPieces[ct.copyOf], ct);
      }
      return dxfFile(orderCutEntities(splitParts).map((e) => e.text).join(""));
    }
  }
  const type = data.construction_type || "linear";
  const w = num(data.width_mm);
  let entities = "";

  if (type === 'custom') {
    for (const c of getContours(data, true)) {
      const layer = c.role === 'inner' ? 2 : 0;
      if (c.kind === 'circle') { entities += circle(c.cx, c.cy, c.r, layer); continue; }
      entities += contourEntity(c.points, true, layer);
    }
  } else if (type === "linear") {
    const L = num(data.length_mm);
    const W = w;
    entities += lwpolyline([
      { x: -L / 2, y: -W / 2 },
      { x: L / 2, y: -W / 2 },
      { x: L / 2, y: W / 2 },
      { x: -L / 2, y: W / 2 },
    ]);
  } else if (type === "circle" || type === "ring") {
    const R = num(data.ring_radius_mm);
    const Ri = Math.max(R - w, 0.01);
    if (data.circle_truncated) {
      const theta = computeTruncationAngle(data);
      if (theta > 0.001 && theta < 2 * Math.PI - 0.001) {
        const startAng = theta / 2;
        const endAng = 2 * Math.PI - theta / 2;
        const span = endAng - startAng;
        const round = !!data.truncation_round;
        const capR = w / 2;
        const steps = 72;
        const capSteps = 24;
        const pts = [];
        if (round && capR > 0) {
          const midR = (R + Ri) / 2;
          for (let i = 0; i <= steps; i++) {
            const a = startAng + (endAng - startAng) * (i / steps);
            pts.push({ x: R * Math.cos(a), y: R * Math.sin(a) });
          }
          const cx = midR * Math.cos(endAng), cy = midR * Math.sin(endAng);
          for (let i = 1; i <= capSteps; i++) {
            const phi = Math.PI * (i / capSteps);
            const ax = Math.cos(phi) * Math.cos(endAng) - Math.sin(phi) * Math.sin(endAng);
            const ay = Math.cos(phi) * Math.sin(endAng) + Math.sin(phi) * Math.cos(endAng);
            pts.push({ x: cx + capR * ax, y: cy + capR * ay });
          }
          for (let i = 1; i <= steps; i++) {
            const a = endAng + (startAng - endAng) * (i / steps);
            pts.push({ x: Ri * Math.cos(a), y: Ri * Math.sin(a) });
          }
          const cx2 = midR * Math.cos(startAng), cy2 = midR * Math.sin(startAng);
          for (let i = 1; i <= capSteps; i++) {
            const phi = Math.PI * (i / capSteps);
            const ax = -Math.cos(phi) * Math.cos(startAng) + Math.sin(phi) * Math.sin(startAng);
            const ay = -Math.cos(phi) * Math.sin(startAng) - Math.sin(phi) * Math.cos(startAng);
            pts.push({ x: cx2 + capR * ax, y: cy2 + capR * ay });
          }
        } else {
          for (let i = 0; i <= steps; i++) {
            const a = startAng + (endAng - startAng) * (i / steps);
            pts.push({ x: R * Math.cos(a), y: R * Math.sin(a) });
          }
          for (let i = steps; i >= 0; i--) {
            const a = startAng + (endAng - startAng) * (i / steps);
            pts.push({ x: Ri * Math.cos(a), y: Ri * Math.sin(a) });
          }
        }
        entities += lwpolyline(pts, true);
      } else {
        entities += circle(0, 0, R);
        if (w > 0) entities += circle(0, 0, Ri);
      }
    } else {
      entities += circle(0, 0, R);
      if (w > 0) entities += circle(0, 0, Ri);
    }
  } else if (type === "ellipse") {
    const rx = num(data.ellipse_rx_mm);
    const ry = num(data.ellipse_ry_mm);
    if (rx > 0 && ry > 0) {
      entities += ellipseEntity(ellipseAxisPoints(0, 0, rx, ry));
      if (!data.filled && w > 0) {
        const irx = Math.max(rx - w, 0.5);
        const iry = Math.max(ry - w, 0.5);
        entities += ellipseEntity(ellipseAxisPoints(0, 0, irx, iry));
      }
    }
  } else if (type === "ovoid") {
    const W = num(data.egg_width_mm);
    const H = num(data.egg_height_mm);
    const K = num(data.egg_sharpness_k);
    if (W > 0 && H > 0) {
      // Густо (шаг ≈ 1 мм, не меньше 720 точек) → дуги.
      const eggSteps = (w0, h0) => Math.min(6000, Math.max(720, Math.ceil(Math.PI * (w0 + h0) / 2)));
      entities += arcPolyline(ovoidPolygon(W, H, K, eggSteps(W, H)));
      if (!data.filled && w > 0) {
        const innerW = Math.max(W - 2 * w, W * 0.15);
        const innerH = Math.max(H - 2 * w, H * 0.15);
        entities += arcPolyline(ovoidPolygon(innerW, innerH, K, eggSteps(innerW, innerH)));
      }
    }
  } else if (type === "snake" || type === "zigzag" || type === "double_sided") {
    let pts;
    if (type === "snake") {
      const radii = Array.isArray(data.side_lengths) ? data.side_lengths : [];
      const arcAngles = Array.isArray(data.angles) ? data.angles : [];
      pts = buildSnakePath(radii, arcAngles, 0.005).pts;
    } else {
      const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
      const angles = Array.isArray(data.angles) ? data.angles : [];
      pts = buildPath(sides, angles);
    }
    if (pts.length >= 2) {
      const centered = centerPts(pts);
      const halfW = w / 2;
      if (halfW > 0) {
        const outer = offsetPath(centered, halfW);
        const inner = offsetPath(centered, -halfW).reverse();
        entities += type === "snake" ? arcPolyline([...outer, ...inner], true) : lwpolyline([...outer, ...inner], true);
      } else {
        entities += type === "snake" ? arcPolyline(centered, false) : lwpolyline(centered, false);
      }
    }
  } else {
    const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const angles = Array.isArray(data.angles) ? data.angles : [];
    if (sides.length >= 3) {
      const raw = buildPath(sides, angles).slice(0, sides.length);
      const verts = centerPts(raw);
      const cr = num(data.corner_radius_mm);
      const rounded = !!data.rounded_corners && cr > 0;
      if (data.filled) {
        entities += rounded ? roundedLwpolyline(verts, cr) : lwpolyline(verts);
      } else {
        entities += rounded ? roundedLwpolyline(verts, cr) : lwpolyline(verts);
        const inner = offsetPolygon(verts, -w);
        const crI = rounded ? Math.max(cr - w, 0) : 0;
        entities += roundedLwpolyline(inner, crI);
      }
    }
  }

  if (holes && holes.length) {
    for (const h of holes) entities += holeEntity(h, HOLES_LAYER, HOLES_COLOR);
  }

  return dxfFile(entities);
}

export function getDxfBlob(data, holes = [], splitOpts = null, numbers = null) {
  const content = withNumbers(buildDxf(data, holes, splitOpts), numbers);
  return new Blob([content], { type: "application/dxf" });
}

export function exportDxf(data, filename = "datasheet.dxf", holes = [], splitOpts = null, numbers = null) {
  const blob = getDxfBlob(data, holes, splitOpts, numbers);
  deliverFile(blob, filename);
}

// Номера деталей для резки: трафаретные цифры (петли с перемычками) — свой
// слой NUMBERS и цвет 5 (как «Гравировка»; на станке слою назначается резка
// или гравировка). numbers — [{ text, x, y, size, angle?, mirror? }] в координатах чертежа.
export const NUMBERS_LAYER = "NUMBERS";
export const NUMBERS_COLOR = 5;
export function numberEntities(numbers = []) {
  let s = "";
  for (const n of numbers || []) {
    for (const p of stencilTextPaths(n.text, Number(n.x) || 0, Number(n.y) || 0, digitHeight(n.size), !!n.mirror, Number(n.angle) || 0)) {
      if (p.length >= 2) s += polylineR12Raw(p, false, NUMBERS_LAYER, NUMBERS_COLOR);
    }
  }
  return s;
}
// Добавить номера в готовый DXF: первыми (номера режутся/гравируются до
// контура, пока деталь держится в листе).
export function withNumbers(dxf, numbers) {
  const add = numberEntities(numbers);
  if (!add) return dxf;
  const key = "0\nSECTION\n2\nENTITIES\n";
  const i = dxf.indexOf(key);
  const j = i < 0 ? -1 : dxf.indexOf("0\nENDSEC\n", i + key.length);
  if (i < 0 || j < 0) return dxf;
  return dxfFile(add + dxf.slice(i + key.length, j));
}

function figureEntities(data, t, entities = "") {
  const contours = getContours(data);
  for (const c of contours) {
    if (c.kind === "circle") {
      const center = transformPt({ x: c.cx, y: c.cy }, t);
      entities += circle(center.x, center.y, c.r, 0);
    } else if (c.points) {
      const basePts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points;
      const pts = basePts.map((p) => transformPt(p, t));
      entities += lwpolyline(pts, c.closed !== false, 0);
    }
  }
  return entities;
}

// Слой и цвет контура фигуры: инструмент (режим DXF) или прежний слой.
// Отверстия, расставленные программой (вдоль контура, у линий реза), — свой слой
// и красный цвет, если им не назначен инструмент станка.
export const HOLES_LAYER = "HOLES";
export const HOLES_COLOR = 1;

// colorLyr — слой цвета фигуры (многоцветная модель): без инструмента контур идёт в него.
function cutLayer(data, role, baseLayer, colorLyr = null) {
  const tool = figureTool(data, role);
  if (!tool && role === "holes") return { tool: null, layer: HOLES_LAYER, color: HOLES_COLOR };
  if (!tool) return colorLyr ? { tool: null, layer: colorLyr.name, color: colorLyr.aci } : { tool: null, layer: baseLayer, color: null };
  return { tool, layer: cutToolLayer(tool, getToolPrefs().layers), color: cutTool(tool).aci };
}

export function buildDxfMulti(figures, activeHoles = [], activeIndex = 0) {
  // Записи собираются со своим инструментом: файл пишется в порядке резки.
  const parts = [];
  // Многоцветная модель или покрашенные фигуры: каждый цвет — свой слой (COL_…) и цвет 62.
  const multicolor = isMulticolor(figures.map((f) => f.color)) || figures.some((f) => f.color);
  let curColor = null;
  const push = (data, role, baseLayer, make) => {
    const c = cutLayer(data, role, baseLayer, curColor);
    parts.push({ tool: c.tool, role, text: make(c.layer, c.color) });
  };
  // Экран и DXF оба с осью Y вверх, поэтому координаты идут без переворота.
  // Поворот и перенос направление дуги не меняют.
  const dxfPt = (p, t) => {
    const out = transformPt(p, t);
    if (Number(p.bulge)) out.bulge = Number(p.bulge);
    return out;
  };
  // Перемычки между деталями (exportState.bridges): наружные контуры
  // разрываются, куски собираются, в конце сшиваются с отрезками перемычек
  // в общие контуры.
  const net = computeBridges(figures);
  let bridges = null, bridgeData = null, bridgeColor = null;
  const bridgeRunsAll = [];
  const pushBridged = (data, role, base, ring) => {
    // У основы («все + основа») разрываются и вырезы.
    const runs = bridges ? ringRunsWithGaps(ring, bridges) : null;
    if (!runs) return false;
    bridgeRunsAll.push(...runs);
    // Общий контур — в слое и цвете фигуры (её инструмент или цвет).
    if (!bridgeData) { bridgeData = data; bridgeColor = curColor; }
    return true;
  };
  const emitPiece = (data, pt, t) => {
    const pts = pt.points || pt.outer;
    if (!pts || pts.length < 3) return;
    const transformedPts = pts.map((p) => dxfPt(p, t));
    if (!pushBridged(data, "outer", 0, transformedPts)) push(data, "outer", 0, (layer, color) => lwpolyline(transformedPts, true, layer, color));
    for (const ih of (pt.innerHoles || [])) {
      const ring = ih.map((p) => dxfPt(p, t));
      push(data, "inner", 0, (layer, color) => lwpolyline(ring, true, layer, color));
    }
    for (const h of (pt.holes || [])) {
      push(data, "holes", 1, (layer, color) => holeEntity(h, layer, color, (p) => dxfPt(p, t)));
    }
  };
  for (let fi = 0; fi < figures.length; fi++) {
    const f = figures[fi];
    const data = f.data;
    const t = f.transform || {};
    const es = f.exportState || {};
    curColor = multicolor ? colorLayer(f.color) : null;
    bridges = net.gaps.get(fi) || null;

    const hasSplit = es.split && es.cutLines && es.cutLines.length > 0;
    let drawn = false;

    if (hasSplit) {
      const pieces = computeFigurePieces(data, es);
      if (pieces && pieces.length) {
        const transforms = es.pieceTransforms || [];
        const figHidden = new Set(es.hiddenPieces || []);
        for (let i = 0; i < pieces.length; i++) {
          if (figHidden.has(i)) continue;
          const pieceT = transforms[i] || null;
          emitPiece(data, pieceT ? transformPiece(pieces[i], pieceT) : pieces[i], t);
        }
        // copies: transforms beyond pieces.length with copyOf field
        for (let i = pieces.length; i < transforms.length; i++) {
          const ct = transforms[i];
          if (!ct || ct.copyOf == null || ct.copyOf >= pieces.length) continue;
          emitPiece(data, transformPiece(pieces[ct.copyOf], ct), t);
        }
        drawn = true;
      }
    }

    if (!drawn) {
      const contours = getContours(data, true, true);
      for (const c of contours) {
        const role = c.role === "inner" ? "inner" : "outer";
        const base = c.role === "inner" ? 2 : 0;
        if (c.kind === "circle") {
          const center = dxfPt({ x: c.cx, y: c.cy }, t);
          if (pushBridged(data, role, base, circleRing(center.x, center.y, c.r))) continue;
          push(data, role, base, (layer, color) => circle(center.x, center.y, c.r, layer, color));
        } else if (c.ellipse) {
          const axisPts = ellipseAxisPoints(0, 0, c.ellipse.rx, c.ellipse.ry).map((p) => dxfPt(p, t));
          if (bridges) {
            // Эллипс — дугами (как в ellipseEntity), чтобы разрыв лёг на кривую.
            const dense = ellipsePolyline(axisPts, 720);
            if (dense.length >= 8 && pushBridged(data, role, base, fitCurve(dense, { tol: 0.01, closed: true, cornerDeg: 179 }))) continue;
          }
          push(data, role, base, (layer, color) => ellipseEntity(axisPts, layer, color));
        } else if (c.points) {
          const basePts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points;
          if (basePts.some((p) => p && p.tool)) {
            // Рёбра со своими инструментами: каждый кусок — свой слой и цвет.
            for (const run of splitByTool({ points: basePts, closed: c.closed !== false })) {
              const pts = run.points.map((p) => dxfPt(p, t));
              if (!run.tool) { push(data, role, base, (layer, color) => contourEntity(pts, run.closed, layer, color)); continue; }
              parts.push({ tool: run.tool, role, text: contourEntity(pts, run.closed, cutToolLayer(run.tool, getToolPrefs().layers), cutTool(run.tool).aci) });
            }
          } else {
            const pts = basePts.map((p) => dxfPt(p, t));
            const full = c.closed !== false ? getFullCircle(pts) : null;
            if (c.closed !== false && pushBridged(data, role, base, full ? circleRing(full.cx, full.cy, full.r) : pts)) continue;
            push(data, role, base, (layer, color) => contourEntity(pts, c.closed !== false, layer, color));
          }
        }
      }
      // Активная фигура отдаёт отверстия из панели, остальные считаются по их настройкам.
      const figureHoles = fi === activeIndex ? activeHoles : computeFigureExport(data, es).holes;
      for (const h of figureHoles || []) {
        push(data, "holes", 1, (layer, color) => holeEntity(h, layer, color, (p) => dxfPt(p, t)));
      }
    }
  }
  if (bridgeRunsAll.length) {
    curColor = bridgeColor;
    for (const c of joinBridged(bridgeRunsAll, bridgeLines(bridgeRunsAll, net.list))) {
      push(bridgeData, "outer", 0, (layer, color) => polylineR12(c.points, c.closed, layer, color));
    }
  }
  const entities = orderCutEntities(parts).map((e) => e.text).join("");
  return dxfFile(entities);
}

// Режим рисования: DXF собирается из независимых контуров и отрезков — всё
// видимое как есть, независимо от того, из какого макета объект пришёл.
// layers — свои имена слоёв инструментов { t1: "LASER" }; без раскраски — слой 0.
export function buildDrawDxf(objects = [], { layers = {} } = {}) {
  let entities = "";
  // Разноцветные или покрашенные объекты без инструмента — по слоям цветов (COL_…).
  const multicolor = isMulticolor(objects.filter((o) => o && !o.hidden).map((o) => o.color)) || objects.some((o) => o && !o.hidden && o.color);
  let cl = null;
  const layerOf = (tool) => (tool ? cutToolLayer(tool, layers) : cl ? cl.name : 0);
  const colorOf = (tool) => (tool ? cutTool(tool)?.aci : cl ? cl.aci : null);
  for (const o of objects) {
    if (!o || o.hidden) continue;
    cl = multicolor ? colorLayer(o.color) : null;
    // Эллипс — несколько дуг; инструмент — как у первой точки.
    if (o.ellipse) {
      const tool = (o.points || [])[0]?.tool || null;
      entities += ellipseEntity(o.points || [], layerOf(tool), colorOf(tool));
      continue;
    }
    const pts = o.points || [];
    if (pts.length < 2) continue;
    // Рёбра разных инструментов — отдельными кусками в своих слоях.
    for (const run of splitByTool({ ...o, closed: o.closed !== false })) {
      entities += contourEntity(run.points, run.closed, layerOf(run.tool), colorOf(run.tool));
    }
  }
  return dxfFile(entities);
}

export function exportDrawObjects(objects = [], filename = "datasheet.dxf", opts = {}) {
  const blob = new Blob([buildDrawDxf(objects, opts)], { type: "application/dxf" });
  deliverFile(blob, filename);
}

// «DXF выбранной» и «Только детали» отдают активную фигуру, остальные виды — весь лист.
export function exportsAllFigures(viewMode, figureCount) {
  return figureCount > 1 && (viewMode === "model" || viewMode === "all");
}

export function exportDxfMulti(figures, filename = "datasheet.dxf", activeHoles = [], activeIndex = 0, numbers = null) {
  const blob = new Blob([withNumbers(buildDxfMulti(figures, activeHoles, activeIndex), numbers)], { type: "application/dxf" });
  deliverFile(blob, filename);
}