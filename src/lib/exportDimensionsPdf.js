// jsPDF (~330 KB, html2canvas və canvg ilə) yalnız PDF lazım olanda yüklənir.
const loadJsPdf = async () => (await import("jspdf")).jsPDF;
import { buildSplitPieces } from "./dxfSplit";
import { transformPiece } from "./pieceTransform";
import { registerFonts } from "./pdfFont";
import { getContours, roundedContourPoints, holeOutline, holeShapeOf } from "./dxfHoles";
import { computeFigureExport, pieceBounds } from "./figureExport";
import { objectPolyline, objectMetrics, isCircleObject } from "./drawObjects";
import { tr } from "@/lib/i18n";
import { NOTE_FONT_DEFAULT, clampNoteFont, noteBlocks } from "./sheetNotes";
import { deliverFile } from "./fileOut";
const fmtMm = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);

// Снятые измерения и включённые размеры — как на экране: пунктир с точками на
// концах и длина у середины. В DXF/PLT они не идут (станок резал бы их).
function measurePoints(opts) {
  const pts = [];
  for (const m of opts?.measurements || []) if (m?.p1 && m?.p2) pts.push(m.p1, m.p2);
  for (const l of opts?.dimLabels || []) pts.push({ x: l.x, y: l.y });
  return pts;
}

function withMeasureBounds(bounds, opts) {
  const pts = measurePoints(opts);
  if (!pts.length) return bounds;
  const b = { ...bounds };
  for (const p of pts) {
    b.minX = Math.min(b.minX, p.x); b.maxX = Math.max(b.maxX, p.x);
    b.minY = Math.min(b.minY, p.y); b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

function drawMeasures(pdf, opts, sx, sy) {
  const list = (opts?.measurements || []).filter((m) => m?.p1 && m?.p2);
  const labels = opts?.dimLabels || [];
  if (!list.length && !labels.length) return;
  pdf.setFontSize(7);
  for (const l of labels) {
    if (l.angle) pdf.setTextColor(124, 58, 237); else pdf.setTextColor(51, 65, 85);
    pdf.text(String(l.text), sx(l.x), sy(l.y) + 1, { align: "center" });
  }
  pdf.setDrawColor(13, 148, 136);
  pdf.setFillColor(13, 148, 136);
  pdf.setLineWidth(0.25);
  for (const m of list) {
    const x1 = sx(m.p1.x), y1 = sy(m.p1.y), x2 = sx(m.p2.x), y2 = sy(m.p2.y);
    if (pdf.setLineDashPattern) pdf.setLineDashPattern([1.2, 0.8], 0);
    pdf.line(x1, y1, x2, y2);
    if (pdf.setLineDashPattern) pdf.setLineDashPattern([], 0);
    pdf.circle(x1, y1, 0.5, "F");
    pdf.circle(x2, y2, 0.5, "F");
    pdf.setTextColor(13, 148, 136);
    pdf.text(tr("{0} мм", fmtMm(Math.hypot(m.p2.x - m.p1.x, m.p2.y - m.p1.y))), (x1 + x2) / 2, (y1 + y2) / 2 - 1, { align: "center" });
  }
  pdf.setTextColor(0);
  pdf.setDrawColor(0);
}

const num = (v) => Number(v) || 0;

// Новый документ A4 со шрифтами.
export async function newPdfDoc() {
  const pdf = new (await loadJsPdf())({ orientation: "portrait", unit: "mm", format: "a4" });
  await registerFonts(pdf);
  return pdf;
}

// Страница для экспорта: в переданном документе (книга) — следующая страница,
// иначе новый документ. subtitle — книга и лист мелко сверху.
async function openPage(opts) {
  let pdf = opts && opts.pdf;
  if (pdf) {
    if (pdf.__dxfPages) pdf.addPage("a4", "portrait");
    pdf.__dxfPages = (pdf.__dxfPages || 0) + 1;
  } else {
    pdf = await newPdfDoc();
  }
  if (opts && opts.subtitle) {
    pdf.setFont("Roboto", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(120);
    pdf.text(String(opts.subtitle), 10, 8);
    pdf.setTextColor(0);
  }
  return pdf;
}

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
      circles.push({ cx: center.x, cy: center.y, r: c.r, strokeColor, isHole: c.role === "inner" });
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

// Примечания листа в рамке чертежа: то же место от правого нижнего угла, что и
// на экране (в долях области чертежа). Высота — по содержимому.
const NOTE_FONT = 7, NOTE_LINE = 3; // при 12 px на экране
function drawNotes(pdf, notes, frame) {
  for (const note of notes || []) {
    const blocks = noteBlocks(note.html);
    if (!blocks.length) continue;
    // Шрифт пропорционально экранному размеру примечания.
    const k = clampNoteFont(note.fontSize) / NOTE_FONT_DEFAULT;
    const FONT = NOTE_FONT * k, LINE = NOTE_LINE * k;
    const cw = note.cw || 1000, ch = note.ch || 700;
    const w = Math.min(frame.w - 4, Math.max(50, (frame.w * note.w) / cw));
    const inner = w - 4;
    pdf.setFont("Roboto", "normal");
    pdf.setFontSize(FONT);
    // Сначала раскладка: строки текста и строки таблиц с высотой.
    const layout = [];
    let hNeed = 2;
    for (const b of blocks) {
      if (b.type === "text") {
        const lines = pdf.splitTextToSize(b.text, inner);
        layout.push({ type: "text", lines });
        hNeed += lines.length * LINE + 1;
      } else {
        const cols = b.rows[0]?.length || 1;
        const colW = inner / cols;
        const rows = b.rows.map((r) => {
          const cells = r.map((c) => pdf.splitTextToSize(String(c || ""), colW - 1.5));
          return { cells, h: Math.max(1, ...cells.map((c) => c.length)) * LINE + 1 };
        });
        layout.push({ type: "table", rows, colW });
        hNeed += rows.reduce((s, r) => s + r.h, 0) + 2;
      }
    }
    const h = Math.min(frame.h - 4, Math.max(hNeed, (frame.h * note.h) / ch));
    const right = Math.min((frame.w * note.right) / cw, frame.w - w - 2);
    const bottom = Math.min((frame.h * note.bottom) / ch, frame.h - h - 2);
    const x = frame.x + frame.w - Math.max(2, right) - w;
    const y = frame.y + frame.h - Math.max(2, bottom) - h;
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(150);
    pdf.setLineWidth(0.2);
    pdf.rect(x, y, w, h, "FD");
    pdf.setTextColor(30);
    let cy = y + 2;
    for (const item of layout) {
      if (cy > y + h - 1) break;
      if (item.type === "text") {
        for (const line of item.lines) {
          if (cy + LINE > y + h) break;
          pdf.text(line, x + 2, cy + LINE - 0.7);
          cy += LINE;
        }
        cy += 1;
      } else {
        cy += 0.5;
        for (const row of item.rows) {
          if (cy + row.h > y + h) break;
          row.cells.forEach((lines, ci) => {
            const cx = x + 2 + ci * item.colW;
            pdf.rect(cx, cy, item.colW, row.h);
            lines.forEach((line, li) => pdf.text(line, cx + 0.8, cy + (li + 1) * LINE - 0.4));
          });
          cy += row.h;
        }
        cy += 1.5;
      }
    }
    pdf.setTextColor(0);
  }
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
        for (const h of (tp.holes || [])) circles.push(holeMark(h));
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
        for (const h of (tp.holes || [])) circles.push(holeMark(h));
      }
      return { polylines, circles };
    }
  }

  // Те же контуры, что уходят в DXF: скругления углов, усечения, кольца.
  for (const c of getContours(data)) {
    if (c.kind === 'circle') { circles.push({ cx: c.cx, cy: c.cy, r: c.r }); continue; }
    if (!c.points || c.points.length < 2) continue;
    const pts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points;
    polylines.push({ pts, closed: c.closed !== false, isHole: c.role === 'inner' });
  }

  for (const h of (holes || [])) circles.push(holeMark(h));
  return { polylines, circles };
}

// Отверстие для PDF: круг — центр и радиус, квадрат/шестигранник — ещё и
// вершины (pts) в координатах страницы-чертежа.
function holeMark(h, map = null, extra = {}) {
  const m = map || ((p) => ({ x: p.x, y: p.y }));
  const c = m({ x: h.cx, y: h.cy });
  const out = { cx: c.x, cy: c.y, r: h.r, ...extra };
  if (holeShapeOf(h.shape) !== "circle") out.pts = holeOutline(h).map(m);
  return out;
}

export function drawHoleMark(pdf, c, sx, sy, scale) {
  if (c.pts && c.pts.length > 2) {
    for (let i = 0; i < c.pts.length; i++) {
      const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length];
      pdf.line(sx(a.x), sy(a.y), sx(b.x), sy(b.y));
    }
    return;
  }
  pdf.circle(sx(c.cx), sy(c.cy), Math.max(c.r * scale, 0.3));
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

// Реальные данные фигуры по её контурам в листе: габарит, площадь (внешние минус
// внутренние), длина реза (все контуры), круглые отверстия и вырезы (внутренние
// контуры другой формы). Параметры вроде width_mm у контура могут быть устаревшими.
function ringArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}
function ringLength(pts, closed) {
  let l = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    l += Math.hypot(q.x - p.x, q.y - p.y);
  }
  return l;
}
function figureStats(pls, circs, extraHoles) {
  let area = 0, perim = 0, holes = extraHoles || 0, cuts = 0;
  for (const pl of pls) {
    if (!pl.pts || pl.pts.length < 2) continue;
    perim += ringLength(pl.pts, pl.closed);
    if (pl.closed) {
      const a = ringArea(pl.pts);
      if (pl.isHole) { area -= a; cuts++; } else area += a;
    }
  }
  for (const c of circs) {
    perim += 2 * Math.PI * c.r;
    const a = Math.PI * c.r * c.r;
    if (c.isHole) { area -= a; holes++; } else area += a;
  }
  const b = getBounds(pls, circs);
  return { w: b.maxX - b.minX, h: b.maxY - b.minY, area: Math.max(area, 0), perim, holes, cuts };
}

export const TYPE_LABELS = {
  linear: tr("Линейный"), double_sided: tr("Двусторонний"), triangle: tr("Треугольник"),
  square: tr("Квадрат"), ring: tr("Кольцо"), zigzag: tr("Зигзаг"), snake: tr("Змейка"),
  polygon: tr("Многоугольник"), circle: tr("Окружность"), ellipse: tr("Эллипс"), custom: tr("Контур"),
};

const PROFILE_LABELS = {
  rectangular: tr("Прямоугольный"), rounded: tr("Скруглённый"), asymmetric: tr("Асимметричный"),
  recessed: tr("Встраиваемый"), pendant: tr("Подвесной"),
};

export async function exportDimensionsPdf(data, holes = [], splitOpts = null, filename = "datasheet.pdf", color = null, opts = null) {
  const { polylines, circles } = getContourData(data, holes, splitOpts);
  const bounds = withMeasureBounds(getBounds(polylines, circles), opts);
  const figStroke = color ? hexToRgb(color) : { r: 40, g: 40, b: 40 };

  const pdf = await openPage(opts);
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
    drawHoleMark(pdf, c, sx, sy, scale);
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
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area2 += a.x * b.y - b.x * a.y;
    }
    const ccw = area2 > 0 ? 1 : -1;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      // Наружу от контура на 3 мм страницы (с поправкой на высоту текста).
      const nx = (dy / len) * ccw, ny = (-dx / len) * ccw;
      const px = sx(mx) + nx * 3, py = sy(my) - ny * 3 + 1;
      pdf.text(`${Math.round(num(sides[i]))}`, px, py, { align: Math.abs(nx) > 0.7 ? (nx > 0 ? "left" : "right") : "center" });
    }
  }
  pdf.setTextColor(0);
  drawMeasures(pdf, opts, sx, sy);
  drawNotes(pdf, opts?.notes, { x: drawX, y: drawY, w: drawW, h: drawH });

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
    [tr("Габариты"), tr("{0} × {1} мм", geomW.toFixed(1), geomH.toFixed(1))],
  ];
  if (type === 'custom') {
    rows.splice(1, 2, [tr("Габариты"), tr("{0} × {1} мм", geomW.toFixed(1), geomH.toFixed(1))], [tr("Областей материала"), String(data.custom_contour?.polygons?.length || 0)]);
  }
  const stats = figureStats(polylines, circles, 0);
  rows.push([tr("Площадь"), tr("{0} м²", (stats.area / 1e6).toFixed(4))]);
  if (stats.cuts) rows.push([tr("Вырезов"), String(stats.cuts)]);
  rows.push([tr("Длина реза"), tr("{0} м", (stats.perim / 1000).toFixed(3))]);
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

  if (filename) deliverFile(pdf.output("blob"), filename);
  return pdf;
}

// Режим рисования: PDF со всеми видимыми контурами и отрезками и их размерами.
export async function exportDrawObjectsPdf(objects = [], filename = "datasheet.pdf", opts = null) {
  const visible = (objects || []).filter((o) => o && !o.hidden && (o.points || []).length >= 2);
  const polylines = visible.map((o) => ({
    pts: objectPolyline(o),
    closed: !!o.closed,
    strokeColor: o.color ? hexToRgb(o.color) : { r: 51, g: 51, b: 85 },
  }));
  const bounds = withMeasureBounds(getBounds(polylines, []), opts);

  const pdf = await openPage(opts);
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
  drawMeasures(pdf, opts, sx, sy);
  drawNotes(pdf, opts?.notes, { x: drawX, y: drawY, w: drawW, h: drawH });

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

  if (filename) deliverFile(pdf.output("blob"), filename);
  return pdf;
}

export async function getDimensionsPdfBlob(data, holes = [], splitOpts = null) {
  const pdf = await exportDimensionsPdf(data, holes, splitOpts, null);
  return pdf.output("blob");
}

export async function exportDimensionsPdfMulti(figures, activeHoles = [], activeIndex = 0, filename = "datasheet.pdf", opts = null) {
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
    const plFrom = polylines.length, cFrom = circles.length;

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
          circles.push(holeMark(h, (p) => pdfPt(p, t), { strokeColor }));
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
          circles.push(holeMark(h, (p) => pdfPt(p, t), { strokeColor }));
        }
      }
    } else {
      const fd = figureContourData(f.data, null, f.color);
      for (const pl of fd.polylines) {
        polylines.push({ ...pl, pts: pl.pts.map((p) => pdfPt(p, t)) });
      }
      for (const c of fd.circles) {
        const cc = pdfPt({ x: c.cx, y: c.cy }, t);
        circles.push({ cx: cc.x, cy: cc.y, r: c.r, strokeColor, isHole: c.isHole });
      }
    }
    const figStats = figureStats(polylines.slice(plFrom), circles.slice(cFrom), figHoles.length);
    if (!(fe.pieces && fe.pieces.length) && !(fi === activeIndex && activeHoles && activeHoles.length)) {
      for (const h of figHoles) {
        circles.push(holeMark(h, (p) => pdfPt(p, t), { strokeColor }));
      }
    }
    if (fi === activeIndex && activeHoles && activeHoles.length) {
      for (const h of activeHoles) {
        circles.push(holeMark(h, (p) => pdfPt(p, t), { strokeColor: { r: 220, g: 38, b: 38 } }));
      }
    }

    figureInfos.push({
      index: fi,
      data: f.data,
      color: f.color,
      holesCount: figStats.holes,
      stats: figStats,
      pieces: fe.pieces,
      pieceCount,
      gap: fe.gap,
      split: fe.split,
    });
  }

  const bounds = withMeasureBounds(getBounds(polylines, circles), opts);
  const pdf = await openPage(opts);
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
    drawHoleMark(pdf, c, sx, sy, scale);
  }

  drawMeasures(pdf, opts, sx, sy);
  drawNotes(pdf, opts?.notes, { x: drawX, y: drawY, w: drawW, h: drawH });

  // Таблица технических данных
  let tableY = drawY + drawH + 6;
  pdf.setFont("Roboto", "bold");
  pdf.setFontSize(10);
  pdf.text(tr("Технические данные моделей"), 10, tableY);
  tableY += 4;

  const colX = [12, 21, 46, 70, 96, 118, 132, 144, 156, 170, 186];
  const headers = [tr("Фиг."), tr("Тип"), "W×H, мм", tr("Размеры"), tr("Площадь, м²"), tr("Рез, м"), tr("Отв."), tr("Выр."), tr("Дет."), tr("Зазор"), tr("Цвет")];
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

  let sumArea = 0, sumPerim = 0, sumHoles = 0, sumCuts = 0;
  for (const info of figureInfos) {
    const d = info.data;
    const st = info.stats;
    const type = d.construction_type || "polygon";
    const wh = `${Math.round(st.w * 10) / 10}×${Math.round(st.h * 10) / 10}`;
    let sizes = "—";
    if (type === "circle" || type === "ring") sizes = `R=${num(d.ring_radius_mm)}`;
    else if (type === "ellipse") sizes = `${num(d.ellipse_rx_mm)}×${num(d.ellipse_ry_mm)}`;
    else if (type === "linear") sizes = `L=${num(d.length_mm)}`;
    else if (type !== "custom") {
      const sides = Array.isArray(d.side_lengths) ? d.side_lengths : [];
      if (sides.length) sizes = sides.map((s) => Math.round(num(s))).join("×");
    }
    sumArea += st.area; sumPerim += st.perim; sumHoles += st.holes; sumCuts += st.cuts;
    const row = [
      String(info.index + 1),
      TYPE_LABELS[type] || type,
      wh,
      sizes,
      (st.area / 1e6).toFixed(4),
      (st.perim / 1000).toFixed(3),
      info.holesCount ? `${info.holesCount}` : "—",
      st.cuts ? `${st.cuts}` : "—",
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
      pdf.rect(colX[10], tableY - 2.5, 4, 2.5, "F");
    }
    tableY += 5;
    if (tableY > pageH - 10) { pdf.addPage(); tableY = 20; }
  }
  if (figureInfos.length > 1) {
    pdf.setFont("Roboto", "bold");
    pdf.text(tr("Итого"), colX[0], tableY);
    pdf.text((sumArea / 1e6).toFixed(4), colX[4], tableY);
    pdf.text((sumPerim / 1000).toFixed(3), colX[5], tableY);
    pdf.text(sumHoles ? String(sumHoles) : "—", colX[6], tableY);
    pdf.text(sumCuts ? String(sumCuts) : "—", colX[7], tableY);
    pdf.setFont("Roboto", "normal");
    tableY += 5;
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

  if (filename) deliverFile(pdf.output("blob"), filename);
  return pdf;
}