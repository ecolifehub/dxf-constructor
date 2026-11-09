// jsPDF (~330 KB, html2canvas və canvg ilə) yalnız PDF lazım olanda yüklənir.
const loadJsPdf = async () => (await import("jspdf")).jsPDF;
import { buildSnakePath, computeTruncationAngle, ellipsePolygon } from "./construction";
import { buildSplitPieces } from "./dxfSplit";
import { transformPiece } from "./pieceTransform";
import { registerFonts } from "./pdfFont";
import { getContours, roundedContourPoints } from "./dxfHoles";
import { computeFigureExport, pieceBounds } from "./figureExport";
import { objectPolyline, objectMetrics, isCircleObject } from "./drawObjects";
import { tr } from "@/lib/i18n";

const num = (v) => Number(v) || 0;

function transformPt(p, t) {
  if (!t) return { x: p.x, y: p.y };
  const ang = ((Number(t.angle) || 0) * Math.PI) / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const ox = Number(t.offsetX) || 0, oy = Number(t.offsetY) || 0;
  return { x: p.x * cos - p.y * sin + ox, y: p.x * sin + p.y * cos + oy };
}

function figureContourData(data, t, color) {
  const polylines = [];
  const circles = [];
  const contours = getContours(data);
  const strokeColor = color ? hexToRgb(color) : null;
  for (const c of contours) {
    if (c.kind === "circle") {
      const center = transformPt({ x: c.cx, y: c.cy }, t);
      circles.push({ cx: center.x, cy: center.y, r: c.r, strokeColor });
    } else if (c.points) {
      const basePts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points;
      const pts = basePts.map((p) => transformPt(p, t));
      polylines.push({ pts, closed: c.closed !== false, strokeColor, isHole: c.role === "inner" });
    }
  }
  return { polylines, circles };
}

function hexToRgb(hex) {
  const h = (hex || "").replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16) || 0,
    g: parseInt(h.slice(2, 4), 16) || 0,
    b: parseInt(h.slice(4, 6), 16) || 0,
  };
}

function blendWithWhite(rgb, opacity) {
  return {
    r: Math.round(rgb.r * opacity + 255 * (1 - opacity)),
    g: Math.round(rgb.g * opacity + 255 * (1 - opacity)),
    b: Math.round(rgb.b * opacity + 255 * (1 - opacity)),
  };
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
    out.push({ x: pCur.x + (dist * bx) / Math.max(sh, 1e-6), y: pCur.y + (dist * by) / Math.max(sh, 1e-6) });
  }
  return out;
}

function getContourData(data, holes = [], splitOpts = null) {
  const polylines = [];
  const circles = [];

  if (splitOpts && Array.isArray(splitOpts.cutLines) && splitOpts.cutLines.length) {
    const allPieces = buildSplitPieces(data, splitOpts.cutLines, holes || [], num(splitOpts.gap), splitOpts.jointOpts);
    if (allPieces && allPieces.length) {
      const hidden = new Set(Array.isArray(splitOpts.hiddenPieces) ? splitOpts.hiddenPieces : []);
      const selSet = Array.isArray(splitOpts.selectedIndices) && splitOpts.selectedIndices.length
        ? new Set(splitOpts.selectedIndices)
        : new Set(allPieces.map((_, i) => i));
      for (let i = 0; i < allPieces.length; i++) {
        if (hidden.has(i) || !selSet.has(i)) continue;
        const piece = allPieces[i];
        const t = (Array.isArray(splitOpts.pieceTransforms) ? splitOpts.pieceTransforms[i] : null) || null;
        const tp = t ? transformPiece(piece, t) : piece;
        const pts = tp.points || tp.outer;
        if (!pts || pts.length < 3) continue;
        const fillColor = (splitOpts.pieceTransforms?.[i]?.color) || "#2563eb";
        polylines.push({ pts, closed: true, fillColor });
        for (const ih of (tp.innerHoles || [])) polylines.push({ pts: ih, closed: true, isHole: true });
        for (const h of (tp.holes || [])) circles.push({ cx: h.cx, cy: h.cy, r: h.r });
      }
      // copies: transforms beyond allPieces.length with copyOf field (always exported, matching screen)
      const transforms = Array.isArray(splitOpts.pieceTransforms) ? splitOpts.pieceTransforms : [];
      for (let i = allPieces.length; i < transforms.length; i++) {
        const ct = transforms[i];
        if (!ct || ct.copyOf == null || ct.copyOf >= allPieces.length) continue;
        const tp = transformPiece(allPieces[ct.copyOf], ct);
        const pts = tp.points || tp.outer;
        if (!pts || pts.length < 3) continue;
        const fillColor = ct.color || "#2563eb";
        polylines.push({ pts, closed: true, fillColor });
        for (const ih of (tp.innerHoles || [])) polylines.push({ pts: ih, closed: true, isHole: true });
        for (const h of (tp.holes || [])) circles.push({ cx: h.cx, cy: h.cy, r: h.r });
      }
      return { polylines, circles };
    }
  }

  const type = data.construction_type || "linear";
  const w = num(data.width_mm);

  if (type === 'custom') {
    for (const c of getContours(data)) {
      // Окружность уходит в PDF настоящей окружностью, а не ломаной.
      if (c.kind === 'circle') { circles.push({ cx: c.cx, cy: c.cy, r: c.r }); continue; }
      polylines.push({ pts: c.points, closed: true, isHole: c.role === 'inner' });
    }
  } else if (type === "linear") {
    const L = num(data.length_mm);
    polylines.push({ pts: [
      { x: -L / 2, y: -w / 2 }, { x: L / 2, y: -w / 2 },
      { x: L / 2, y: w / 2 }, { x: -L / 2, y: w / 2 },
    ], closed: true });
  } else if (type === "circle" || type === "ring") {
    const R = num(data.ring_radius_mm);
    circles.push({ cx: 0, cy: 0, r: R });
    if (w > 0) circles.push({ cx: 0, cy: 0, r: Math.max(R - w, 0.01) });
  } else if (type === "ellipse") {
    const rx = num(data.ellipse_rx_mm);
    const ry = num(data.ellipse_ry_mm);
    if (rx > 0 && ry > 0) {
      polylines.push({ pts: ellipsePolygon(rx, ry, 96), closed: true });
      if (!data.filled && w > 0) {
        const irx = Math.max(rx - w, 0.5);
        const iry = Math.max(ry - w, 0.5);
        polylines.push({ pts: ellipsePolygon(irx, iry, 96), closed: true, isHole: true });
      }
    }
  } else if (type === "snake" || type === "zigzag" || type === "double_sided") {
    let pts;
    if (type === "snake") {
      pts = buildSnakePath(
        Array.isArray(data.side_lengths) ? data.side_lengths : [],
        Array.isArray(data.angles) ? data.angles : []
      ).pts;
    } else {
      pts = buildPath(
        Array.isArray(data.side_lengths) ? data.side_lengths : [],
        Array.isArray(data.angles) ? data.angles : []
      );
    }
    if (pts.length >= 2) {
      const centered = centerPts(pts);
      const halfW = w / 2;
      if (halfW > 0) {
        const outer = offsetPath(centered, halfW);
        const inner = offsetPath(centered, -halfW).reverse();
        polylines.push({ pts: [...outer, ...inner], closed: true });
      } else {
        polylines.push({ pts: centered, closed: false });
      }
    }
  } else {
    const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const angles = Array.isArray(data.angles) ? data.angles : [];
    if (sides.length >= 3) {
      const raw = buildPath(sides, angles).slice(0, sides.length);
      const verts = centerPts(raw);
      polylines.push({ pts: verts, closed: true });
      if (!data.filled && w > 0) {
        const inner = offsetPolygon(verts, -w);
        polylines.push({ pts: inner, closed: true });
      }
    }
  }

  for (const h of (holes || [])) circles.push({ cx: h.cx, cy: h.cy, r: h.r });
  return { polylines, circles };
}

function getBounds(polylines, circles) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pl of polylines) {
    for (const p of pl.pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  for (const c of circles) {
    minX = Math.min(minX, c.cx - c.r); maxX = Math.max(maxX, c.cx + c.r);
    minY = Math.min(minY, c.cy - c.r); maxY = Math.max(maxY, c.cy + c.r);
  }
  if (!isFinite(minX)) { minX = 0; maxX = 1; minY = 0; maxY = 1; }
  return { minX, maxX, minY, maxY };
}

const TYPE_LABELS = {
  linear: tr("Линейный"), double_sided: tr("Двусторонний"), triangle: tr("Треугольник"),
  square: tr("Квадрат"), ring: tr("Кольцо"), zigzag: tr("Зигзаг"), snake: tr("Змейка"),
  polygon: tr("Многоугольник"), circle: tr("Окружность"), ellipse: tr("Эллипс"), custom: tr("Контур"),
};

const PROFILE_LABELS = {
  rectangular: tr("Прямоугольный"), rounded: tr("Скруглённый"), asymmetric: tr("Асимметричный"),
  recessed: tr("Встраиваемый"), pendant: tr("Подвесной"),
};

export async function exportDimensionsPdf(data, holes = [], splitOpts = null, filename = "datasheet.pdf", color = null) {
  const { polylines, circles } = getContourData(data, holes, splitOpts);
  const bounds = getBounds(polylines, circles);
  const figStroke = color ? hexToRgb(color) : { r: 40, g: 40, b: 40 };

  const pdf = new (await loadJsPdf())({ orientation: "portrait", unit: "mm", format: "a4" });
  await registerFonts(pdf);
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  pdf.setFontSize(14);
  pdf.setFont("Roboto", "bold");
  pdf.text(tr("Технические размеры"), pageW / 2, 15, { align: "center" });
  pdf.setFontSize(10);
  pdf.setFont("Roboto", "normal");
  pdf.text(tr("Модель: {0}", data.model || "—"), pageW / 2, 21, { align: "center" });

  const drawX = 10, drawY = 27, drawW = pageW - 20, drawH = 120;
  pdf.setDrawColor(210);
  pdf.setLineWidth(0.2);
  pdf.rect(drawX, drawY, drawW, drawH);

  const geomW = Math.max(bounds.maxX - bounds.minX, 1);
  const geomH = Math.max(bounds.maxY - bounds.minY, 1);
  const pad = 15;
  const scale = Math.min((drawW - 2 * pad) / geomW, (drawH - 2 * pad) / geomH);
  const ox = drawX + (drawW - geomW * scale) / 2 - bounds.minX * scale;
  const oy = drawY + (drawH - geomH * scale) / 2 + bounds.maxY * scale;
  const sx = (x) => ox + x * scale;
  const sy = (y) => oy - y * scale;

  for (const pl of polylines) {
    if (!pl.fillColor && !pl.isHole) continue;
    const fillRgb = pl.isHole
      ? { r: 255, g: 255, b: 255 }
      : blendWithWhite(hexToRgb(pl.fillColor), 0.15);
    pdf.setFillColor(fillRgb.r, fillRgb.g, fillRgb.b);
    const pts = pl.pts;
    if (pts.length < 2) continue;
    const deltas = [];
    for (let i = 1; i < pts.length; i++) {
      deltas.push([sx(pts[i].x) - sx(pts[i - 1].x), sy(pts[i].y) - sy(pts[i - 1].y)]);
    }
    if (pl.closed) {
      const last = pts[pts.length - 1], first = pts[0];
      deltas.push([sx(first.x) - sx(last.x), sy(first.y) - sy(last.y)]);
    }
    pdf.lines(deltas, sx(pts[0].x), sy(pts[0].y), [1, 1], "F", pl.closed);
  }

  pdf.setLineWidth(0.3);
  for (const pl of polylines) {
    const sc = pl.fillColor ? hexToRgb(pl.fillColor) : figStroke;
    pdf.setDrawColor(sc.r, sc.g, sc.b);
    for (let i = 0; i < pl.pts.length - 1; i++) {
      pdf.line(sx(pl.pts[i].x), sy(pl.pts[i].y), sx(pl.pts[i + 1].x), sy(pl.pts[i + 1].y));
    }
    if (pl.closed) {
      const last = pl.pts[pl.pts.length - 1], first = pl.pts[0];
      pdf.line(sx(last.x), sy(last.y), sx(first.x), sy(first.y));
    }
  }
  for (const c of circles) {
    pdf.setDrawColor(figStroke.r, figStroke.g, figStroke.b);
    pdf.circle(sx(c.cx), sy(c.cy), Math.max(c.r * scale, 0.3));
  }

  pdf.setFontSize(7);
  pdf.setTextColor(0, 100, 200);
  const type = data.construction_type || "linear";
  if (type === 'custom') {
    pdf.text(tr("{0} мм", geomW.toFixed(1)), sx((bounds.minX + bounds.maxX) / 2), sy(bounds.minY) + 5, { align: 'center' });
    pdf.text(tr("{0} мм", geomH.toFixed(1)), sx(bounds.minX) - 2, sy((bounds.minY + bounds.maxY) / 2), { angle: 90 });
  } else if (type === "linear") {
    pdf.text(tr("L={0} мм", Math.round(num(data.length_mm))), sx(0), sy(0) + 5, { align: "center" });
    pdf.text(tr("W={0} мм", Math.round(num(data.width_mm))), sx(num(data.length_mm) / 2) + 4, sy(0));
  } else if (type === "circle" || type === "ring") {
    pdf.text(tr("R={0} мм", Math.round(num(data.ring_radius_mm))), sx(0) + 4, sy(num(data.ring_radius_mm) * 0.7));
  } else if (type === "ellipse") {
    pdf.text(tr("Rx={0} мм", Math.round(num(data.ellipse_rx_mm))), sx(num(data.ellipse_rx_mm)) + 4, sy(0));
    pdf.text(tr("Ry={0} мм", Math.round(num(data.ellipse_ry_mm))), sx(0) + 4, sy(num(data.ellipse_ry_mm) * 0.7));
  } else if (type === "snake" || type === "zigzag" || type === "double_sided") {
    const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const pts = centerPts(buildPath(sides, Array.isArray(data.angles) ? data.angles : []));
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      pdf.text(`${Math.round(num(sides[i]))}`, sx(mx + (-dy / len) * 5), sy(my + (dx / len) * 5), { align: "center" });
    }
  } else {
    const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const pts = centerPts(buildPath(sides, Array.isArray(data.angles) ? data.angles : []).slice(0, sides.length));
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      pdf.text(`${Math.round(num(sides[i]))}`, sx(mx), sy(my) - 3, { align: "center" });
    }
  }
  pdf.setTextColor(0);

  let tableY = drawY + drawH + 8;
  pdf.setFontSize(10);
  pdf.setFont("Roboto", "bold");
  pdf.text(tr("Параметры"), 12, tableY);
  tableY += 5;
  pdf.setFont("Roboto", "normal");
  pdf.setFontSize(8);

  const rows = [
    [tr("Тип конструкции"), TYPE_LABELS[type] || type],
    [tr("Тип профиля"), PROFILE_LABELS[data.profile_type] || data.profile_type || "—"],
    [tr("Ширина (W)"), tr("{0} мм", num(data.width_mm))],
    [tr("Высота (H)"), tr("{0} мм", num(data.height_mm))],
  ];
  if (type === 'custom') {
    rows.splice(1, 3, [tr("Габариты"), tr("{0} × {1} мм", geomW.toFixed(1), geomH.toFixed(1))], [tr("Областей материала"), String(data.custom_contour?.polygons?.length || 0)]);
  }
  if (type === "linear") rows.push([tr("Длина (L)"), tr("{0} мм", num(data.length_mm))]);
  if (type === "circle" || type === "ring") rows.push([tr("Радиус (R)"), tr("{0} мм", num(data.ring_radius_mm))]);
  if (type === "ellipse") {
    rows.push([tr("Радиус X (Rx)"), tr("{0} мм", num(data.ellipse_rx_mm))]);
    rows.push([tr("Радиус Y (Ry)"), tr("{0} мм", num(data.ellipse_ry_mm))]);
  }
  if (type !== "linear" && type !== "circle" && type !== "ring") {
    const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const angles = Array.isArray(data.angles) ? data.angles : [];
    if (sides.length) rows.push([tr("Стороны, мм"), sides.map((s) => Math.round(num(s))).join(" × ")]);
    if (angles.length) rows.push([tr("Углы, °"), angles.map((a) => Math.round(num(a))).join(" × ")]);
  }
  if (holes && holes.length) {
    rows.push([tr("Отверстий"), tr("{0} шт", holes.length)]);
    if (holes[0]) rows.push([tr("Диаметр отверстий"), tr("{0} мм", Math.round(num(holes[0].r) * 2))]);
  }
  if (splitOpts) {
    rows.push([tr("Разделение"), tr("Да")]);
    rows.push([tr("Зазор"), tr("{0} мм", num(splitOpts.gap))]);
  }

  for (const [label, value] of rows) {
    pdf.text(label, 14, tableY);
    pdf.text(String(value), 70, tableY);
    tableY += 5;
  }

  if (filename) pdf.save(filename);
  return pdf;
}

// Режим рисования: PDF со всеми видимыми контурами и отрезками и их размерами.
export async function exportDrawObjectsPdf(objects = [], filename = "datasheet.pdf") {
  const visible = (objects || []).filter((o) => o && !o.hidden && (o.points || []).length >= 2);
  const polylines = visible.map((o) => ({
    pts: objectPolyline(o),
    closed: !!o.closed,
    strokeColor: o.color ? hexToRgb(o.color) : { r: 51, g: 51, b: 85 },
  }));
  const bounds = getBounds(polylines, []);

  const pdf = new (await loadJsPdf())({ orientation: "portrait", unit: "mm", format: "a4" });
  await registerFonts(pdf);
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  pdf.setFontSize(14);
  pdf.setFont("Roboto", "bold");
  pdf.text(tr("Контуры и отрезки"), pageW / 2, 15, { align: "center" });
  pdf.setFontSize(10);
  pdf.setFont("Roboto", "normal");
  pdf.text(tr("Объектов: {0}", visible.length), pageW / 2, 21, { align: "center" });

  const drawX = 10, drawY = 27, drawW = pageW - 20, drawH = 120;
  pdf.setDrawColor(210);
  pdf.setLineWidth(0.2);
  pdf.rect(drawX, drawY, drawW, drawH);

  const geomW = Math.max(bounds.maxX - bounds.minX, 1);
  const geomH = Math.max(bounds.maxY - bounds.minY, 1);
  const pad = 12;
  const scale = Math.min((drawW - 2 * pad) / geomW, (drawH - 2 * pad) / geomH);
  const ox = drawX + (drawW - geomW * scale) / 2 - bounds.minX * scale;
  const oy = drawY + (drawH - geomH * scale) / 2 + bounds.maxY * scale;
  const sx = (x) => ox + x * scale;
  const sy = (y) => oy - y * scale;

  pdf.setLineWidth(0.3);
  for (const pl of polylines) {
    const sc = pl.strokeColor;
    pdf.setDrawColor(sc.r, sc.g, sc.b);
    for (let i = 0; i < pl.pts.length - 1; i++) {
      pdf.line(sx(pl.pts[i].x), sy(pl.pts[i].y), sx(pl.pts[i + 1].x), sy(pl.pts[i + 1].y));
    }
    if (pl.closed && pl.pts.length > 2) {
      const last = pl.pts[pl.pts.length - 1], first = pl.pts[0];
      pdf.line(sx(last.x), sy(last.y), sx(first.x), sy(first.y));
    }
  }

  pdf.setFontSize(7);
  pdf.setTextColor(0, 100, 200);
  pdf.text(tr("{0} мм", geomW.toFixed(1)), sx((bounds.minX + bounds.maxX) / 2), sy(bounds.minY) + 5, { align: "center" });
  pdf.text(tr("{0} мм", geomH.toFixed(1)), sx(bounds.minX) - 2, sy((bounds.minY + bounds.maxY) / 2), { angle: 90 });
  pdf.setTextColor(0);

  let tableY = drawY + drawH + 8;
  pdf.setFontSize(10);
  pdf.setFont("Roboto", "bold");
  pdf.text(tr("Объекты"), 12, tableY);
  tableY += 5;
  pdf.setFontSize(8);
  const headers = ["№", tr("Тип"), tr("Отрезков"), tr("Длина, мм"), tr("Габарит, мм")];
  const colX = [14, 30, 70, 105, 145];
  pdf.setFillColor(240, 240, 240);
  pdf.rect(10, tableY - 4, 190, 5, "F");
  for (let i = 0; i < headers.length; i++) pdf.text(headers[i], colX[i], tableY);
  tableY += 5;
  pdf.setFont("Roboto", "normal");
  visible.forEach((o, i) => {
    const m = objectMetrics(o);
    const row = [
      String(i + 1),
      o.ellipse ? tr("Эллипс") : isCircleObject(o) ? tr("Окружность") : o.closed ? tr("Контур") : tr("Отрезок"),
      (o.ellipse || isCircleObject(o)) ? "—" : String(m.segments),
      m.total.toFixed(1),
      `${m.width.toFixed(0)}×${m.height.toFixed(0)}`,
    ];
    for (let c = 0; c < row.length; c++) pdf.text(row[c], colX[c], tableY);
    tableY += 5;
    if (tableY > pageH - 10) { pdf.addPage(); tableY = 20; }
  });

  if (filename) pdf.save(filename);
  return pdf;
}

export async function getDimensionsPdfBlob(data, holes = [], splitOpts = null) {
  const pdf = await exportDimensionsPdf(data, holes, splitOpts, null);
  return pdf.output("blob");
}

export async function exportDimensionsPdfMulti(figures, activeHoles = [], activeIndex = 0, filename = "datasheet.pdf") {
  const polylines = [];
  const circles = [];
  const figureInfos = [];

  // sy() сам переводит ось Y вверх в страницу PDF, поэтому координаты идут как на экране.
  const pdfPt = transformPt;
  for (let fi = 0; fi < figures.length; fi++) {
    const f = figures[fi];
    const t = f.transform || {};
    const fc = f.color ? hexToRgb(f.color) : null;
    const strokeColor = fc || { r: 51, g: 51, b: 85 };
    const fe = computeFigureExport(f.data, f.exportState);
    const figHoles = fe.holes || [];
    const es = f.exportState || {};

    let pieceCount = 0;
    if (fe.pieces && fe.pieces.length) {
      pieceCount = fe.pieces.length;
      // count copies too
      const allTransforms = es.pieceTransforms || [];
      for (let pi = fe.pieces.length; pi < allTransforms.length; pi++) {
        if (allTransforms[pi] && allTransforms[pi].copyOf != null) pieceCount++;
      }
      const transforms = es.pieceTransforms || [];
      const figHidden = new Set(es.hiddenPieces || []);
      for (let pi = 0; pi < fe.pieces.length; pi++) {
        if (figHidden.has(pi)) continue;
        const piece = fe.pieces[pi];
        const pieceT = transforms[pi] || null;
        const tp = pieceT ? transformPiece(piece, pieceT) : piece;
        const pts = tp.points || tp.outer;
        polylines.push({ pts: pts.map((p) => pdfPt(p, t)), closed: true, strokeColor, fillColor: f.color || "#64748b" });
        for (const ih of (tp.innerHoles || [])) polylines.push({ pts: ih.map((p) => pdfPt(p, t)), closed: true, isHole: true, strokeColor });
        for (const h of (tp.holes || [])) {
          const c = pdfPt({ x: h.cx, y: h.cy }, t);
          circles.push({ cx: c.x, cy: c.y, r: h.r, strokeColor });
        }
      }
      // copies: transforms beyond pieces.length with copyOf field
      for (let pi = fe.pieces.length; pi < transforms.length; pi++) {
        const ct = transforms[pi];
        if (!ct || ct.copyOf == null || ct.copyOf >= fe.pieces.length) continue;
        const tp = transformPiece(fe.pieces[ct.copyOf], ct);
        const pts = tp.points || tp.outer;
        polylines.push({ pts: pts.map((p) => pdfPt(p, t)), closed: true, strokeColor, fillColor: ct.color || f.color || "#64748b" });
        for (const ih of (tp.innerHoles || [])) polylines.push({ pts: ih.map((p) => pdfPt(p, t)), closed: true, isHole: true, strokeColor });
        for (const h of (tp.holes || [])) {
          const c = pdfPt({ x: h.cx, y: h.cy }, t);
          circles.push({ cx: c.x, cy: c.y, r: h.r, strokeColor });
        }
      }
    } else {
      const fd = figureContourData(f.data, null, f.color);
      for (const pl of fd.polylines) {
        polylines.push({ ...pl, pts: pl.pts.map((p) => pdfPt(p, t)) });
      }
      for (const c of fd.circles) {
        const cc = pdfPt({ x: c.cx, y: c.cy }, t);
        circles.push({ cx: cc.x, cy: cc.y, r: c.r, strokeColor });
      }
    }
    if (fi === activeIndex && activeHoles && activeHoles.length) {
      for (const h of activeHoles) {
        const center = pdfPt({ x: h.cx, y: h.cy }, t);
        circles.push({ cx: center.x, cy: center.y, r: h.r, strokeColor: { r: 220, g: 38, b: 38 } });
      }
    }

    figureInfos.push({
      index: fi,
      data: f.data,
      color: f.color,
      holesCount: figHoles.length,
      pieces: fe.pieces,
      pieceCount,
      gap: fe.gap,
      split: fe.split,
    });
  }

  const bounds = getBounds(polylines, circles);
  const pdf = new (await loadJsPdf())({ orientation: "portrait", unit: "mm", format: "a4" });
  await registerFonts(pdf);
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  pdf.setFontSize(14);
  pdf.setFont("Roboto", "bold");
  pdf.text(tr("Технические размеры"), pageW / 2, 15, { align: "center" });
  pdf.setFontSize(10);
  pdf.setFont("Roboto", "normal");
  pdf.text(tr("Макет: {0} фиг.", figures.length), pageW / 2, 21, { align: "center" });

  const drawX = 10, drawY = 27, drawW = pageW - 20, drawH = 120;
  pdf.setDrawColor(210);
  pdf.setLineWidth(0.2);
  pdf.rect(drawX, drawY, drawW, drawH);

  const geomW = Math.max(bounds.maxX - bounds.minX, 1);
  const geomH = Math.max(bounds.maxY - bounds.minY, 1);
  const pad = 12;
  const scale = Math.min((drawW - 2 * pad) / geomW, (drawH - 2 * pad) / geomH);
  const ox = drawX + (drawW - geomW * scale) / 2 - bounds.minX * scale;
  const oy = drawY + (drawH - geomH * scale) / 2 + bounds.maxY * scale;
  const sx = (x) => ox + x * scale;
  const sy = (y) => oy - y * scale;

  // Заливка деталей
  for (const pl of polylines) {
    if (!pl.fillColor || pl.isHole) continue;
    const fillRgb = blendWithWhite(hexToRgb(pl.fillColor), 0.15);
    pdf.setFillColor(fillRgb.r, fillRgb.g, fillRgb.b);
    const pts = pl.pts;
    if (pts.length < 2) continue;
    const deltas = [];
    for (let i = 1; i < pts.length; i++) {
      deltas.push([sx(pts[i].x) - sx(pts[i - 1].x), sy(pts[i].y) - sy(pts[i - 1].y)]);
    }
    if (pl.closed) {
      const last = pts[pts.length - 1], first = pts[0];
      deltas.push([sx(first.x) - sx(last.x), sy(first.y) - sy(last.y)]);
    }
    pdf.lines(deltas, sx(pts[0].x), sy(pts[0].y), [1, 1], "F", pl.closed);
  }

  // Контуры в цветах фигур
  pdf.setLineWidth(0.3);
  for (const pl of polylines) {
    const sc = pl.strokeColor || { r: 40, g: 40, b: 40 };
    pdf.setDrawColor(sc.r, sc.g, sc.b);
    for (let i = 0; i < pl.pts.length - 1; i++) {
      pdf.line(sx(pl.pts[i].x), sy(pl.pts[i].y), sx(pl.pts[i + 1].x), sy(pl.pts[i + 1].y));
    }
    if (pl.closed) {
      const last = pl.pts[pl.pts.length - 1], first = pl.pts[0];
      pdf.line(sx(last.x), sy(last.y), sx(first.x), sy(first.y));
    }
  }
  for (const c of circles) {
    const sc = c.strokeColor || { r: 40, g: 40, b: 40 };
    pdf.setDrawColor(sc.r, sc.g, sc.b);
    pdf.circle(sx(c.cx), sy(c.cy), Math.max(c.r * scale, 0.3));
  }

  // Таблица технических данных
  let tableY = drawY + drawH + 6;
  pdf.setFont("Roboto", "bold");
  pdf.setFontSize(10);
  pdf.text(tr("Технические данные моделей"), 10, tableY);
  tableY += 4;

  const colX = [12, 22, 50, 78, 108, 130, 150, 172];
  const colW = [10, 28, 28, 30, 22, 20, 22, 18];
  const headers = [tr("Фиг."), tr("Тип"), "W×H", tr("Размеры"), tr("Отв."), tr("Дет."), tr("Зазор"), tr("Цвет")];
  pdf.setFontSize(7);
  pdf.setFont("Roboto", "bold");
  pdf.setDrawColor(180);
  pdf.setFillColor(240, 240, 240);
  pdf.rect(10, tableY - 3, 190, 5, "F");
  for (let i = 0; i < headers.length; i++) {
    pdf.text(headers[i], colX[i], tableY);
  }
  tableY += 5;
  pdf.setFont("Roboto", "normal");

  for (const info of figureInfos) {
    const d = info.data;
    const type = d.construction_type || "polygon";
    const wh = `${num(d.width_mm)}×${num(d.height_mm)}`;
    let sizes = "";
    if (type === "circle" || type === "ring") sizes = `R=${num(d.ring_radius_mm)}`;
    else if (type === "ellipse") sizes = `${num(d.ellipse_rx_mm)}×${num(d.ellipse_ry_mm)}`;
    else if (type === "linear") sizes = `L=${num(d.length_mm)}`;
    else {
      const sides = Array.isArray(d.side_lengths) ? d.side_lengths : [];
      sizes = sides.length ? sides.map((s) => Math.round(num(s))).join("×") : "—";
    }
    const row = [
      String(info.index + 1),
      TYPE_LABELS[type] || type,
      wh,
      sizes,
      info.holesCount ? `${info.holesCount}` : "—",
      info.pieceCount ? `${info.pieceCount}` : "—",
      info.split ? `${info.gap}` : "—",
      "",
    ];
    for (let i = 0; i < row.length; i++) {
      pdf.text(String(row[i]), colX[i], tableY);
    }
    // цветовой маркер
    if (info.color) {
      const rgb = hexToRgb(info.color);
      pdf.setFillColor(rgb.r, rgb.g, rgb.b);
      pdf.rect(colX[7], tableY - 2.5, 4, 2.5, "F");
    }
    tableY += 5;
    if (tableY > pageH - 10) { pdf.addPage(); tableY = 20; }
  }

  // Детали разделения
  const splitFigures = figureInfos.filter((f) => f.pieces && f.pieces.length);
  if (splitFigures.length) {
    tableY += 4;
    pdf.setFont("Roboto", "bold");
    pdf.setFontSize(10);
    pdf.text(tr("Детали разделения"), 10, tableY);
    tableY += 4;
    pdf.setFontSize(7);
    pdf.setFillColor(240, 240, 240);
    pdf.rect(10, tableY - 3, 190, 5, "F");
    const pHeaders = [tr("Фиг."), tr("Деталь"), tr("W×H, мм"), tr("Периметр, мм"), tr("Отверстий")];
    const pColX = [12, 22, 40, 80, 120];
    for (let i = 0; i < pHeaders.length; i++) pdf.text(pHeaders[i], pColX[i], tableY);
    tableY += 5;
    pdf.setFont("Roboto", "normal");
    for (const info of splitFigures) {
      for (let pi = 0; pi < info.pieces.length; pi++) {
        const piece = info.pieces[pi];
        const b = pieceBounds(piece);
        const pHoles = (piece.holes || []).length;
        const pRow = [String(info.index + 1), `№${pi + 1}`, `${b.w}×${b.h}`, `${b.perim}`, `${pHoles || "—"}`];
        for (let i = 0; i < pRow.length; i++) pdf.text(String(pRow[i]), pColX[i], tableY);
        tableY += 5;
        if (tableY > pageH - 10) { pdf.addPage(); tableY = 20; }
      }
    }
  }

  if (filename) pdf.save(filename);
  return pdf;
}