// Экспорт книги (или одного листа) в PDF и Excel.
// entries: [{ name, snap: { figures, activeIndex, viewMode, drawObjects } }] —
// снимки листов в том виде, в каком их хранит страница конструктора.
import { newPdfDoc, exportDimensionsPdfMulti, exportDrawObjectsPdf, TYPE_LABELS } from "./exportDimensionsPdf";
import { computeFigureExport, pieceBounds } from "./figureExport";
import { getContours, roundedContourPoints, holeMetrics } from "./dxfHoles";
import { objectMetrics, isCircleObject } from "./drawObjects";
import { tr } from "@/lib/i18n";
import { noteBlocks } from "./sheetNotes";
import { deliverFile } from "./fileOut";

const num = (v) => Number(v) || 0;
const r1 = (v) => Math.round(num(v) * 10) / 10;

const figureIsEmpty = (f) => !f?.data || (f.data.construction_type === "custom" && !(f.data.custom_contour?.polygons || []).length);
const visibleObjects = (snap) => (snap?.drawObjects || []).filter((o) => o && !o.hidden && (o.points || []).length >= 2);

// Что показывать для листа: рисунок, модель или ничего.
export function sheetKind(snap) {
  const figures = (snap?.figures || []).filter((f) => !figureIsEmpty(f));
  const objects = visibleObjects(snap);
  if (snap?.viewMode === "draw" && objects.length) return "draw";
  if (figures.length) return "model";
  if (objects.length) return "draw";
  // Лист только с примечаниями — страница с рамкой и примечаниями.
  if ((snap?.notes || []).some((n) => noteBlocks(n.html).length)) return "draw";
  return "empty";
}

const ringLength = (pts, closed = true) => {
  let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) s += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  if (closed && pts.length > 2) s += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  return s;
};
const ringArea = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
};

// Габарит, периметр, длина реза и площадь фигуры (без поворота на макете).
export function figureMetrics(data, holes = []) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let perimeter = 0, cut = 0, area = 0;
  for (const c of getContours(data)) {
    let len, a;
    if (c.kind === "circle") {
      minX = Math.min(minX, c.cx - c.r); maxX = Math.max(maxX, c.cx + c.r);
      minY = Math.min(minY, c.cy - c.r); maxY = Math.max(maxY, c.cy + c.r);
      len = 2 * Math.PI * c.r;
      a = Math.PI * c.r * c.r;
    } else {
      const pts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : (c.points || []);
      if (pts.length < 2) continue;
      for (const p of pts) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      len = ringLength(pts, c.closed !== false);
      a = c.closed !== false ? ringArea(pts) : 0;
    }
    cut += len;
    if (c.role === "inner") area -= a;
    else { area += a; perimeter += len; }
  }
  for (const h of holes) {
    const hm = holeMetrics(h);
    cut += hm.len;
    area -= hm.area;
  }
  if (!Number.isFinite(minX)) return { width: 0, height: 0, perimeter: 0, cut: 0, area: 0 };
  return { width: maxX - minX, height: maxY - minY, perimeter, cut, area: Math.max(area, 0) };
}

// Строки параметров фигуры (как в PDF «Параметры»).
function figureParams(data) {
  const type = data.construction_type || "linear";
  const rows = [[tr("Тип конструкции"), TYPE_LABELS[type] || type]];
  if (type !== "custom") {
    rows.push([tr("Ширина (W), мм"), num(data.width_mm)], [tr("Высота (H), мм"), num(data.height_mm)]);
  }
  if (type === "linear") rows.push([tr("Длина (L), мм"), num(data.length_mm)]);
  if (type === "circle" || type === "ring") rows.push([tr("Радиус (R), мм"), num(data.ring_radius_mm)]);
  if (type === "ellipse") rows.push([tr("Радиус X (Rx), мм"), num(data.ellipse_rx_mm)], [tr("Радиус Y (Ry), мм"), num(data.ellipse_ry_mm)]);
  if (!["linear", "circle", "ring", "custom", "ellipse"].includes(type)) {
    const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const angles = Array.isArray(data.angles) ? data.angles : [];
    if (sides.length) rows.push([tr("Стороны, мм"), sides.map((v) => r1(v)).join(" × ")]);
    if (angles.length) rows.push([tr("Углы, °"), angles.map((v) => r1(v)).join(" × ")]);
  }
  if (data.rounded_corners && num(data.corner_radius_mm) > 0) rows.push([tr("Радиус скругления, мм"), num(data.corner_radius_mm)]);
  return rows;
}

// Данные одной фигуры листа: метрики, отверстия, детали.
function figureRow(f, index) {
  const fe = computeFigureExport(f.data, f.exportState);
  const pieces = fe.pieces || [];
  const holes = pieces.length ? pieces.flatMap((p) => p.holes || []) : (fe.holes || []);
  const m = figureMetrics(f.data, fe.holes || []);
  return {
    index,
    type: TYPE_LABELS[f.data.construction_type || "linear"] || f.data.construction_type,
    m,
    holes: holes.length,
    holeD: holes.length ? r1(num(holes[0].r) * 2) : "",
    pieces,
    gap: pieces.length ? num(fe.gap) : "",
    params: figureParams(f.data),
  };
}

const objectType = (o) => (o.ellipse ? tr("Эллипс") : isCircleObject(o) ? tr("Окружность") : o.closed ? tr("Контур") : tr("Отрезок"));

// ---- PDF ----

export async function exportBookPdf(entries, { bookName = "", filename = "book.pdf" } = {}) {
  const pdf = await newPdfDoc();
  let pages = 0;
  for (const e of entries) {
    const kind = sheetKind(e.snap);
    if (kind === "empty") continue;
    const subtitle = bookName ? `${bookName} · ${e.name}` : e.name;
    const notes = e.snap.notes || [];
    if (kind === "draw") await exportDrawObjectsPdf(visibleObjects(e.snap), null, { pdf, subtitle, notes });
    else {
      const figures = e.snap.figures.filter((f) => !figureIsEmpty(f));
      await exportDimensionsPdfMulti(figures, [], -1, null, { pdf, subtitle, notes });
    }
    pages++;
  }
  if (!pages) throw new Error(tr("В книге нет листов с чертежами."));
  const total = pdf.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i);
    pdf.setFont("Roboto", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(120);
    pdf.text(`${i} / ${total}`, pdf.internal.pageSize.getWidth() - 10, pdf.internal.pageSize.getHeight() - 6, { align: "right" });
  }
  pdf.setTextColor(0);
  deliverFile(pdf.output("blob"), filename);
}

// ---- Excel ----

// Имя листа Excel: без []:*?/\, до 31 символа, без повторов.
export function excelSheetName(name, used) {
  const base = String(name || tr("Лист")).replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || tr("Лист");
  let out = base, n = 2;
  while (used.has(out.toLowerCase())) {
    const suffix = ` (${n++})`;
    out = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(out.toLowerCase());
  return out;
}

const SUMMARY_HEAD = () => [
  tr("Лист"), tr("Фигура"), tr("Тип"), tr("Ширина, мм"), tr("Высота, мм"), tr("Периметр, мм"),
  tr("Длина реза, мм"), tr("Площадь, м²"), tr("Отверстий"), tr("Ø отверстий, мм"), tr("Деталей"), tr("Зазор, мм"),
];

// Табличные данные книги: сводка и по листу на каждый лист книги.
export function bookTables(entries, { bookName = "" } = {}) {
  const summary = [SUMMARY_HEAD()];
  const sheets = [];
  for (const e of entries) {
    const kind = sheetKind(e.snap);
    const rows = [[tr("Книга"), bookName], [tr("Лист"), e.name], []];
    if (kind === "model") {
      const figs = e.snap.figures.filter((f) => !figureIsEmpty(f)).map((f, i) => figureRow(f, i + 1));
      rows.push(SUMMARY_HEAD().slice(1));
      for (const r of figs) {
        const line = [r.index, r.type, r1(r.m.width), r1(r.m.height), r1(r.m.perimeter), r1(r.m.cut),
          Math.round(r.m.area / 1e6 * 10000) / 10000, r.holes, r.holeD, r.pieces.length || "", r.gap];
        summary.push([e.name, ...line]);
        rows.push(line);
      }
      for (const r of figs) {
        rows.push([], [tr("Фигура {0}", r.index)], ...r.params);
        if (r.pieces.length) {
          rows.push([], [tr("Деталь"), tr("Ширина, мм"), tr("Высота, мм"), tr("Периметр, мм"), tr("Отверстий")]);
          r.pieces.forEach((p, i) => {
            const b = pieceBounds(p);
            rows.push([i + 1, b.w, b.h, b.perim, (p.holes || []).length]);
          });
        }
      }
    } else if (kind === "draw") {
      const objs = visibleObjects(e.snap);
      rows.push(["№", tr("Тип"), tr("Отрезков"), tr("Длина, мм"), tr("Ширина, мм"), tr("Высота, мм"), tr("Площадь, м²")]);
      objs.forEach((o, i) => {
        const m = objectMetrics(o);
        const area = o.closed || m.circle || m.ellipse ? Math.round(num(m.area) / 1e6 * 10000) / 10000 : "";
        const line = [i + 1, objectType(o), (o.ellipse || isCircleObject(o)) ? "" : m.segments, r1(m.total), r1(m.width), r1(m.height), area];
        rows.push(line);
        summary.push([e.name, i + 1, line[1], line[4], line[5], o.closed ? line[3] : "", line[3], area, "", "", "", ""]);
      });
    } else {
      rows.push([tr("Лист пуст.")]);
    }
    // Примечания листа: текст по строкам, таблицы — как есть.
    (e.snap.notes || []).forEach((n, i, all) => {
      const blocks = noteBlocks(n.html);
      if (!blocks.length) return;
      rows.push([], [all.length > 1 ? tr("Примечание {0}", i + 1) : tr("Примечание")]);
      for (const b of blocks) {
        if (b.type === "text") rows.push(...b.text.split("\n").map((line) => [line]));
        else rows.push(...b.rows.map((r) => r.map((c) => (/^-?\d+([.,]\d+)?$/.test(c) ? Number(c.replace(",", ".")) : c))));
      }
    });
    sheets.push({ name: e.name, rows });
  }
  return { summary, sheets };
}

export async function exportBookXlsx(entries, { bookName = "", filename = "book.xlsx" } = {}) {
  const XLSX = await import("xlsx");
  const { summary, sheets } = bookTables(entries, { bookName });
  const wb = XLSX.utils.book_new();
  const used = new Set();
  const widths = (rows) => {
    const w = [];
    for (const r of rows) r.forEach((v, i) => { w[i] = Math.min(Math.max(w[i] || 8, String(v ?? "").length + 2), 40); });
    return w.map((wch) => ({ wch }));
  };
  const add = (name, rows) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = widths(rows);
    XLSX.utils.book_append_sheet(wb, ws, excelSheetName(name, used));
  };
  add(tr("Сводка"), summary);
  for (const s of sheets) add(s.name, s.rows);
  deliverFile(new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
}
