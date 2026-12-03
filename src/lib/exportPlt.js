// Экспорт PLT (HPGL): тот же чертёж, что и DXF, записанный шагами плоттера.
// Стандарт HPGL — 1 единица = 0,025 мм (40 единиц на 1 мм).
import { COLOR_LAYER_PREFIX } from "./colorLayers";
import { buildDrawDxf, buildDxf, buildDxfMulti } from "./exportDxf";
import { CUT_TOOLS } from "./cutTools";

const UNITS_PER_MM = 40;
// Наибольшее отклонение хорды от кривой, мм.
const CHORD_TOLERANCE_MM = 0.02;
const MAX_STEP_RAD = (15 * Math.PI) / 180;

function curveSteps(radius, sweep) {
  const step = radius > CHORD_TOLERANCE_MM ? 2 * Math.acos(1 - CHORD_TOLERANCE_MM / radius) : MAX_STEP_RAD;
  return Math.max(2, Math.ceil(Math.abs(sweep) / Math.min(step, MAX_STEP_RAD)));
}

// --- Разбор DXF ------------------------------------------------------------

function parseDxfEntities(text) {
  const raw = String(text || "").split(/\r?\n/).map((s) => s.trim());
  const entities = [];
  let cur = null;
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const code = raw[i];
    const value = raw[i + 1];
    if (code === "0") {
      // R12 POLYLINE: вершины идут отдельными VERTEX до SEQEND.
      if (value === "VERTEX" && cur && cur.heavy) { cur.inVertex = true; continue; }
      if (value === "SEQEND" && cur && cur.heavy) { entities.push(cur); cur = null; continue; }
      if (cur) entities.push(cur);
      if (value === "POLYLINE") {
        cur = { type: "LWPOLYLINE", heavy: true, inVertex: false, layer: 0, pts: [], closed: false, r: 0, cx: 0, cy: 0, pendingX: 0 };
        continue;
      }
      // Отрезок (прорезь одной линией) — как незамкнутая ломаная из двух точек.
      if (value === "LINE") {
        cur = { type: "LWPOLYLINE", line: true, layer: 0, pts: [], closed: false, r: 0, cx: 0, cy: 0, pendingX: 0 };
        continue;
      }
      cur = value === "LWPOLYLINE" || value === "CIRCLE" || value === "ELLIPSE"
        ? { type: value, layer: 0, pts: [], closed: false, r: 0, cx: 0, cy: 0, pendingX: 0, majorX: 0, majorY: 0, start: 0, end: 2 * Math.PI }
        : null;
      continue;
    }
    if (!cur) continue;
    if (code === "62" && !cur.inVertex) { cur.color = parseInt(value, 10) || 0; continue; }
    if (cur.heavy && !cur.inVertex && code !== "8" && code !== "70") continue;
    if (code === "8") { if (!cur.inVertex) { cur.layer = parseInt(value, 10) || 0; cur.layerName = value; } }
    else if (code === "70") { if (!cur.inVertex) cur.closed = (parseInt(value, 10) & 1) === 1; }
    else if (code === "10") {
      cur.pendingX = parseFloat(value) || 0;
      if (cur.type !== "LWPOLYLINE") cur.cx = cur.pendingX;
    } else if (code === "20") {
      if (cur.type !== "LWPOLYLINE") cur.cy = parseFloat(value) || 0;
      else cur.pts.push({ x: cur.pendingX, y: parseFloat(value) || 0, bulge: 0 });
    } else if (cur.line && code === "11") {
      cur.pendingX = parseFloat(value) || 0;
    } else if (cur.line && code === "21") {
      cur.pts.push({ x: cur.pendingX, y: parseFloat(value) || 0, bulge: 0 });
    } else if (cur.type === "ELLIPSE" && code === "11") {
      cur.majorX = parseFloat(value) || 0;
    } else if (cur.type === "ELLIPSE" && code === "21") {
      cur.majorY = parseFloat(value) || 0;
    } else if (cur.type === "ELLIPSE" && code === "41") {
      cur.start = parseFloat(value) || 0;
    } else if (cur.type === "ELLIPSE" && code === "42") {
      cur.end = parseFloat(value) || 0;
    } else if (code === "42" && cur.pts.length) {
      cur.pts[cur.pts.length - 1].bulge = parseFloat(value) || 0;
    } else if (code === "40") {
      cur.r = parseFloat(value) || 0;
    }
  }
  if (cur) entities.push(cur);
  return entities;
}

// Дуга по bulge (DXF) разбивается на отрезки.
function arcPoints(p0, p1, bulge) {
  const theta = 4 * Math.atan(bulge);
  const dx = p1.x - p0.x, dy = p1.y - p0.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-9 || Math.abs(theta) < 1e-6) return [p1];
  const m = chord / 2 / Math.tan(theta / 2);
  const cx = (p0.x + p1.x) / 2 + (-dy / chord) * m;
  const cy = (p0.y + p1.y) / 2 + (dx / chord) * m;
  const r = Math.hypot(p0.x - cx, p0.y - cy);
  const a0 = Math.atan2(p0.y - cy, p0.x - cx);
  const steps = curveSteps(r, theta);
  const out = [];
  for (let i = 1; i <= steps; i++) {
    const a = a0 + theta * (i / steps);
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  out[out.length - 1] = { x: p1.x, y: p1.y };
  return out;
}

function expandPolyline(entity) {
  const pts = [];
  const n = entity.pts.length;
  for (let i = 0; i < n; i++) {
    const p = entity.pts[i];
    pts.push({ x: p.x, y: p.y });
    const last = i === n - 1;
    if (p.bulge && (!last || entity.closed)) {
      const next = entity.pts[(i + 1) % n];
      pts.push(...arcPoints(p, next, p.bulge));
    }
  }
  return pts;
}

function circlePoints(cx, cy, r) {
  if (!(r > 0)) return [];
  const steps = curveSteps(r, 2 * Math.PI);
  const out = [];
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return out;
}

// Кривизна эллипса наибольшая у концов большой оси: радиус там major * ratio².
function ellipsePoints(e) {
  const major = Math.hypot(e.majorX, e.majorY);
  if (!(major > 0) || !(e.r > 0)) return [];
  const steps = curveSteps(major * Math.min(e.r * e.r, 1), e.end - e.start);
  const out = [];
  for (let i = 0; i < steps; i++) {
    const a = e.start + ((e.end - e.start) * i) / steps;
    const cos = Math.cos(a), sin = Math.sin(a) * e.r;
    out.push({ x: e.cx + e.majorX * cos - e.majorY * sin, y: e.cy + e.majorY * cos + e.majorX * sin });
  }
  return out;
}

// Отрезок реза обрезается по габаритам деталей, чтобы не выходить за них.
function clipSegment(a, b, box) {
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = 0, t1 = 1;
  const tests = [
    [-dx, a.x - box.minX], [dx, box.maxX - a.x],
    [-dy, a.y - box.minY], [dy, box.maxY - a.y],
  ];
  for (const [p, q] of tests) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return { a: { x: a.x + t0 * dx, y: a.y + t0 * dy }, b: { x: a.x + t1 * dx, y: a.y + t1 * dy } };
}

// --- HPGL ------------------------------------------------------------------

function dxfToHpgl(dxfText, { pens = "flat", cutSegments = [], penOf = null } = {}) {
  const paths = [];
  const ents = parseDxfEntities(dxfText);
  // Слои цветов (COL_…, многоцветная модель) — своё перо на каждый цвет, по порядку;
  // если есть и инструменты станка — после их перьев.
  const colorPens = new Map();
  const isColor = (e) => String(e.layerName || "").startsWith(COLOR_LAYER_PREFIX);
  const toolPens = ents.filter((e) => !isColor(e) && e.color).map((e) => CUT_TOOLS.find((t) => t.aci === e.color)?.pen || 0);
  let nextPen = toolPens.length ? Math.max(...toolPens) + 1 : 1;
  for (const e of ents) if (isColor(e) && !colorPens.has(e.layerName)) colorPens.set(e.layerName, nextPen++);
  for (const e of ents) {
    // Контур с инструментом (цвет DXF) — перо инструмента; иначе как раньше.
    const toolPen = e.color ? CUT_TOOLS.find((t) => t.aci === e.color)?.pen : null;
    // Отверстия (слой HOLES, красные): перо 1, «перья» — 3, как раньше.
    const isHole = e.layerName === "HOLES";
    const pen = isColor(e) ? colorPens.get(e.layerName)
      : isHole ? (pens === "pens" ? 3 : 1)
      : penOf ? penOf(e) : (toolPen || (pens === "pens" && e.layer === 1 ? 3 : 1));
    if (e.type === "CIRCLE") {
      const pts = circlePoints(e.cx, e.cy, e.r);
      if (pts.length) paths.push({ pen, pts, closed: true });
    } else if (e.type === "ELLIPSE") {
      const pts = ellipsePoints(e);
      if (pts.length) paths.push({ pen, pts, closed: true });
    } else {
      const pts = expandPolyline(e);
      if (pts.length >= 2) paths.push({ pen, pts, closed: e.closed });
    }
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const path of paths) {
    for (const p of path.pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 0; maxY = 0; }

  if (pens === "pens" && cutSegments.length) {
    const box = { minX, minY, maxX, maxY };
    for (const s of cutSegments) {
      if (!s || !s.p1 || !s.p2) continue;
      const c = clipSegment(s.p1, s.p2, box);
      if (c) paths.push({ pen: 2, pts: [c.a, c.b], closed: false });
    }
  }

  const coord = (p) => `${Math.round((p.x - minX) * UNITS_PER_MM)},${Math.round((p.y - minY) * UNITS_PER_MM)}`;

  let out = "IN;";
  let currentPen = null;
  for (const path of paths) {
    if (path.pen !== currentPen) {
      out += `SP${path.pen};`;
      currentPen = path.pen;
    }
    const pts = path.closed ? [...path.pts, path.pts[0]] : path.pts;
    out += `PU${coord(pts[0])};`;
    const rest = pts.slice(1);
    // координаты идут порциями — у плоттеров ограничен буфер приёма
    for (let i = 0; i < rest.length; i += 8) {
      out += `PD${rest.slice(i, i + 8).map(coord).join(",")};`;
    }
    out += "\n";
  }
  return out + "SP0;PG;";
}

export function buildPlt(data, holes = [], splitOpts = null, opts = {}) {
  const dxf = buildDxf(data, holes, splitOpts);
  return dxfToHpgl(dxf, {
    pens: opts.pens,
    cutSegments: splitOpts && Array.isArray(splitOpts.cutLines) ? splitOpts.cutLines : [],
  });
}

export function buildPltMulti(figures, activeHoles = [], activeIndex = 0, opts = {}) {
  const dxf = buildDxfMulti(figures, activeHoles, activeIndex);
  return dxfToHpgl(dxf, { pens: opts.pens });
}

// Рисунок (режим «Рисование»): те же объекты, что уходят в DXF рисунка.
// Перо — по инструменту ребра (цвет DXF → номер пера), без раскраски — перо 1.
export function buildPltDraw(objects, opts = {}) {
  const penOf = (e) => CUT_TOOLS.find((t) => t.aci === e.color)?.pen || 1;
  return dxfToHpgl(buildDrawDxf(objects, { layers: opts.layers }), { pens: opts.pens, penOf });
}

export function savePltFile(content, filename = "datasheet.plt") {
  const blob = new Blob([content], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportPlt(data, filename = "datasheet.plt", holes = [], splitOpts = null, opts = {}) {
  savePltFile(buildPlt(data, holes, splitOpts, opts), filename);
}

export function exportPltMulti(figures, filename = "datasheet.plt", activeHoles = [], activeIndex = 0, opts = {}) {
  savePltFile(buildPltMulti(figures, activeHoles, activeIndex, opts), filename);
}