// Геометрия контуров и генерация отверстий для DXF-экспорта.
import { buildSnakePath, computeTruncationAngle, ellipsePolygon, ovoidPolygon } from "./construction";
import { customContourHoles, offsetRing } from '@/lib/customContourHoles';
import { detectCircle, tessellateContour } from '@/lib/contourArcs';
import { fitCurve } from '@/lib/fitCurve';
import { crossesEdge, notchedData, plainData } from '@/lib/edgeNotches';
import { getSplittablePolygon, optimizePieceHoles } from '@/lib/dxfSplit';
// Густая ломаная по кривой → дуги (bulge), отклонение ≤ 0,01 мм.
const arcFit = (pts, closed) => { const f = fitCurve(pts, { tol: 0.01, cornerDeg: 20, closed }); return f.length >= 2 ? f : pts; };
const eggSteps = (w0, h0) => Math.min(6000, Math.max(720, Math.ceil((Math.PI * (w0 + h0)) / 2)));

const num = (v) => Number(v) || 0;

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
    const s = Math.max(sh, 1e-6);
    out.push({ x: pCur.x + (dist * bx) / s, y: pCur.y + (dist * by) / s });
  }
  return out;
}

function getTruncatedCirclePoints(data, R, Ri) {
  const theta = computeTruncationAngle(data);
  if (theta <= 0.001 || theta >= 2 * Math.PI - 0.001) return null;
  const startAng = theta / 2;
  const endAng = 2 * Math.PI - theta / 2;
  const round = !!data.truncation_round;
  const w = num(data.width_mm);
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
  return pts;
}

// Возвращает массив контуров конструкции.
// raw=true — произвольный контур как он есть (с дугами), по умолчанию дуги
// разбиваются на короткие отрезки для отображения и расчётов.
// arcs — для экспорта: яйцо и змейка отдаются дугами (bulge), а не ломаной.
export function getContours(data, raw = false, arcs = false) {
  // Отверстия на краю вырезали выемки — контур уже с ними.
  if (data && Array.isArray(data.edge_notches) && data.edge_notches.length && !data.notched_from) {
    const nd = notchedData(data);
    if (nd !== data) return getContours(nd, raw, arcs);
  }
  if (data.construction_type === 'custom') {
    // Кольцо контура: окружность, пришедшая ломаной, отдаётся настоящей
    // окружностью — и в 3D-модели, и в рисовании, и в экспорте она остаётся
    // одной сплошной линией без вершин и отрезков.
    const ring = (points, role, regionIndex) => {
      // Покрашенные рёбра (свои инструменты) — контуром, иначе цвет потерялся бы.
      const circle = (points || []).some((q) => q && q.tool) ? null : detectCircle(points);
      if (circle) return { kind: 'circle', cx: circle.cx, cy: circle.cy, r: circle.r, closed: true, role, regionIndex };
      return { kind: 'polyline', points: raw ? (points || []) : tessellateContour(points || []), closed: true, role, regionIndex };
    };
    return (data.custom_contour?.polygons || []).flatMap((p, regionIndex) => [
      ring(p.outer, 'outer', regionIndex),
      ...(p.holes || []).map((points) => ring(points, 'inner', regionIndex)),
    ]);
  }
  const type = data.construction_type || "linear";
  const w = num(data.width_mm);
  const contours = [];

  if (type === "linear") {
    const L = num(data.length_mm);
    contours.push({
      kind: "polyline",
      points: [
        { x: -L / 2, y: -w / 2 },
        { x: L / 2, y: -w / 2 },
        { x: L / 2, y: w / 2 },
        { x: -L / 2, y: w / 2 },
      ],
      closed: true,
      role: "outer",
      filled: true,
    });
  } else if (type === "circle" || type === "ring") {
    const R = num(data.ring_radius_mm);
    const Ri = Math.max(R - w, 0.01);
    if (data.circle_truncated) {
      const pts = getTruncatedCirclePoints(data, R, Ri);
      if (pts) {
        contours.push({ kind: "polyline", points: pts, closed: true, role: "outer", filled: false, truncated: true });
      } else {
        contours.push({ kind: "circle", cx: 0, cy: 0, r: R, role: "outer", filled: false });
        if (w > 0) contours.push({ kind: "circle", cx: 0, cy: 0, r: Ri, role: "inner", filled: false });
      }
    } else {
      contours.push({ kind: "circle", cx: 0, cy: 0, r: R, role: "outer", filled: false });
      if (w > 0) contours.push({ kind: "circle", cx: 0, cy: 0, r: Ri, role: "inner", filled: false });
    }
  } else if (type === "ellipse") {
    const rx = num(data.ellipse_rx_mm);
    const ry = num(data.ellipse_ry_mm);
    if (rx > 0 && ry > 0) {
      contours.push({ kind: "polyline", points: ellipsePolygon(rx, ry, 96), closed: true, role: "outer", filled: !!data.filled, ellipse: { rx, ry } });
      if (!data.filled && w > 0) {
        const irx = Math.max(rx - w, 0.5);
        const iry = Math.max(ry - w, 0.5);
        contours.push({ kind: "polyline", points: ellipsePolygon(irx, iry, 96), closed: true, role: "inner", filled: false, ellipse: { rx: irx, ry: iry } });
      }
    }
  } else if (type === "ovoid") {
    const W = num(data.egg_width_mm);
    const H = num(data.egg_height_mm);
    const K = num(data.egg_sharpness_k);
    if (W > 0 && H > 0) {
      const egg = (w0, h0) => (arcs ? arcFit(ovoidPolygon(w0, h0, K, eggSteps(w0, h0)), true) : ovoidPolygon(w0, h0, K, 128));
      contours.push({ kind: "polyline", points: egg(W, H), closed: true, role: "outer", filled: !!data.filled });
      if (!data.filled && w > 0) {
        const innerW = Math.max(W - 2 * w, W * 0.15);
        const innerH = Math.max(H - 2 * w, H * 0.15);
        contours.push({ kind: "polyline", points: egg(innerW, innerH), closed: true, role: "inner", filled: false });
      }
    }
  } else if (type === "snake" || type === "zigzag" || type === "double_sided") {
    let pts;
    if (type === "snake") {
      const radii = Array.isArray(data.side_lengths) ? data.side_lengths : [];
      const arcAngles = Array.isArray(data.angles) ? data.angles : [];
      pts = buildSnakePath(radii, arcAngles, arcs ? 0.005 : 0.1).pts;
    } else {
      const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
      const angles = Array.isArray(data.angles) ? data.angles : [];
      pts = buildPath(sides, angles);
    }
    if (pts.length >= 2) {
      const centered = centerPts(pts);
      const halfW = w / 2;
      const sm = (q) => (arcs && type === "snake" ? arcFit(q, false) : q);
      if (halfW > 0) {
        const outer = offsetPath(centered, halfW);
        const inner = offsetPath(centered, -halfW).reverse();
        contours.push({ kind: "polyline", points: sm(outer), closed: false, role: "outer", filled: false, centerline: centered });
        contours.push({ kind: "polyline", points: sm(inner), closed: false, role: "inner", filled: false, centerline: centered });
      } else {
        contours.push({ kind: "polyline", points: sm(centered), closed: false, role: "outer", filled: true, centerline: centered });
      }
    }
  } else {
    const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const angles = Array.isArray(data.angles) ? data.angles : [];
    if (sides.length >= 3) {
      const raw = buildPath(sides, angles).slice(0, sides.length);
      const verts = centerPts(raw);
      const filled = !!data.filled;
      const cr = num(data.corner_radius_mm);
      const rounded = !!data.rounded_corners && cr > 0;
      contours.push({ kind: "polyline", points: verts, closed: true, role: "outer", filled, rounded, radius: cr });
      if (!filled) {
        const inner = offsetPolygon(verts, -w);
        const crI = rounded ? Math.max(cr - w, 0) : 0;
        contours.push({ kind: "polyline", points: inner, closed: true, role: "inner", filled: false, rounded: crI > 0, radius: crI });
      }
    }
  }
  return contours;
}

// Расстояния вдоль пути длиной total: ровно count отверстий поровну
// (полшага от концов) или с шагом step (полшага от концов).
// shift — сдвиг всех отверстий вдоль пути: на замкнутом пути по кругу,
// на открытом вышедшие за концы отбрасываются.
// shiftDeg — сдвиг в градусах: 360° — полный обход (доля длины).
export function alongDistances(total, step, count, shift = 0, closed = false, shiftDeg = 0) {
  if (!(total > 0)) return [];
  if (shiftDeg) shift = (Number(shift) || 0) + (shiftDeg / 360) * total;
  let out;
  if (count > 0) {
    const s = total / count;
    out = Array.from({ length: count }, (_, i) => (i + 0.5) * s);
  } else {
    const margin = step / 2;
    if (!(step > 0) || total < 2 * margin + step) return [];
    out = [];
    for (let d = margin; d <= total - margin + 0.001; d += step) out.push(d);
  }
  if (!shift) return out;
  return closed
    ? out.map((d) => (((d + shift) % total) + total) % total).sort((a, b) => a - b)
    : out.map((d) => d + shift).filter((d) => d >= -1e-6 && d <= total + 1e-6);
}

// Размещение точек вдоль полилинии: шаг или количество.
function holesAlongPolyline(pts, step, closed, count = 0, shift = 0, shiftDeg = 0) {
  const holes = [];
  const n = pts.length;
  if (n < 2) return holes;
  const segs = [];
  let total = 0;
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 1e-6) {
      segs.push({ a, b, len });
      total += len;
    }
  }
  for (const d of alongDistances(total, step, count, shift, closed, shiftDeg)) {
    let acc = 0;
    for (const seg of segs) {
      if (acc + seg.len >= d - 1e-6) {
        const t = (d - acc) / seg.len;
        holes.push({
          x: seg.a.x + (seg.b.x - seg.a.x) * t,
          y: seg.a.y + (seg.b.y - seg.a.y) * t,
        });
        break;
      }
      acc += seg.len;
    }
  }
  return holes;
}

// Параметры отверстий из настроек фигуры (exportState) или null.
// holeSide: "both" (стандарт) | "outer" | "inner"; holeMode: "step" | "count";
// holeRows — дополнительные ряды, отступ от внешнего края.
export function holeParams(es) {
  const p = holeParamsBase(es);
  // Отверстия, унаследованные деталью от целой фигуры при делении (fixedHoles,
  // в координатах детали): стоят как были, к ним добавляются новые.
  const fixed = Array.isArray(es?.fixedHoles) ? es.fixedHoles : [];
  if (!fixed.length) return p;
  return { ...(p || { edgeOffset: 0, step: 0, diameter: 0, count: 0, rows: [], cutOnly: true }), fixed };
}

function holeParamsBase(es) {
  // «У линий реза» без отверстий вдоль контура — только для резов усечённой
  // фигуры (её прямые края); у разделённой фигуры этим займётся раскрой.
  if (!es?.addHoles) return es?.optimizeHoles ? { edgeOffset: 0, step: 0, diameter: 0, count: 0, rows: [], cutOnly: true, cutOpts: cutHoleOpts(es) } : null;
  const n = (v) => Number(v) || 0;
  const cnt = (mode, c) => (mode === "count" ? Math.max(0, Math.round(n(c))) : 0);
  return {
    edgeOffset: n(es.edgeOffset), step: n(es.step), diameter: n(es.diameter),
    side: es.holeSide || "both", count: cnt(es.holeMode, es.holeCount),
    // Сдвиг по контуру: мм или градусы (es.holeShiftUnit = "deg").
    shift: es.holeShiftUnit === "deg" ? 0 : n(es.holeShift), shiftDeg: es.holeShiftUnit === "deg" ? n(es.holeShift) : 0,
    corners: !!es.holeCorners, fromCenter: es.holeFrom === "center", fromMid: es.holeFrom === "mid",
    shape: holeShapeOf(es.holeShape), size2: n(es.holeSize2),
    rows: (Array.isArray(es.holeRows) ? es.holeRows : []).map((r) => ({
      edgeOffset: n(r.edgeOffset), step: n(r.step), diameter: r.diameter == null || r.diameter === "" ? n(es.diameter) : n(r.diameter),
      side: "outer", count: cnt(r.mode, r.count), shift: r.shiftUnit === "deg" ? 0 : n(r.shift), shiftDeg: r.shiftUnit === "deg" ? n(r.shift) : 0, fromCenter: r.from === "center", fromMid: r.from === "mid",
      shape: holeShapeOf(r.shape || es.holeShape),
      size2: r.size2 == null || r.size2 === "" ? n(es.holeSize2) : n(r.size2),
    })),
    // «Двигать по контуру» (по умолчанию): отверстие скользит по линии своего ряда.
    edits: es.holeEdits ? { ...es.holeEdits, along: es.holeAlong !== false } : null,
    // Только когда включено: иначе ключ ручных правок (holeEditsKey) не меняется.
    ...(es.optimizeHoles ? { cutOpts: cutHoleOpts(es) } : {}),
  };
}

// Прямые края усечённого круга (сектор, дуга-кольцо) — это линии реза:
// фигура — часть целого круга. «У линий реза» работает и без «Разделить».
export function truncCutSegments(data) {
  data = plainData(data);
  if (!data) return [];
  const src = data.shape_src;
  if (data.construction_type === "custom" && src && src.id === "circle" && src.opts && src.opts.trunc) {
    const out = [];
    for (const reg of data.custom_contour?.polygons || []) {
      const o = reg.outer || [];
      for (let i = 0; i < o.length; i++) {
        const a = o[i], b = o[(i + 1) % o.length];
        if (Math.abs(Number(a.bulge) || 0) > 1e-9) continue;
        if (Math.hypot(b.x - a.x, b.y - a.y) > 1) out.push({ p1: { x: a.x, y: a.y }, p2: { x: b.x, y: b.y } });
      }
    }
    return out;
  }
  if ((data.construction_type === "circle" || data.construction_type === "ring") && data.circle_truncated) {
    const th = computeTruncationAngle(data);
    if (!(th > 0.001 && th < 2 * Math.PI - 0.001)) return [];
    const R = num(data.ring_radius_mm), w = num(data.width_mm), Ri = w > 0 && w < R ? R - w : 0;
    return [1, -1].map((sg) => {
      const c = Math.cos(th / 2), s2 = sg * Math.sin(th / 2);
      return { p1: { x: Ri * c, y: Ri * s2 }, p2: { x: R * c, y: R * s2 } };
    });
  }
  return [];
}

// Тип отверстия: круг (по умолчанию), квадрат (сторона = Ø) или шестигранник
// (размер «под ключ» = Ø, вершины слева и справа). Стороны — по осям фигуры.
// Прямоугольник: длина (вдоль контура) = Ø, ширина — второй размер (пусто — половина длины).
// «Подвес» (замочная скважина для вешания рамки): круглая головка Ø и паз шириной Ø/2
// вверх; второй размер — длина паза от центра головки до центра его конца (пусто — Ø).
export const HOLE_SHAPES = ["circle", "square", "hex", "rect", "keyhole"];
export function holeShapeOf(v) { return HOLE_SHAPES.includes(v) ? v : "circle"; }
// Второй размер отверстия (половина ширины прямоугольника / длина паза подвеса), мм.
export function holeSecond(shape, diameter, size2) {
  const D = Number(diameter) || 0, s = Number(size2) || 0;
  if (shape === "rect") return (s > 0 ? s : D / 2) / 2;
  if (shape === "keyhole") return s > 0 ? s : D;
  return 0;
}
// Во сколько раз описанная окружность больше половины основного размера.
export function shapeReach(shape, r, r2) {
  if (shape === "rect") return r > 0 ? Math.hypot(r, r2) / r : 1;
  if (shape === "keyhole") return r > 0 ? Math.max(1, (r2 + r / 2) / r) : 1;
  return holeReach(shape);
}
// Радиус описанной окружности к половине размера: по нему отверстие ставится
// (не задевает край, вырез и соседей).
export function holeReach(shape) { return shape === "square" ? Math.SQRT2 : shape === "hex" ? 2 / Math.sqrt(3) : 1; }

// Подвес для DXF: 4 вершины с дугами (bulge) — головка и конец паза ровными дугами.
export function keyholeArcs(h) {
  const R = Number(h.r) || 0, L = Number(h.r2) || 2 * R, s = R / 2;
  const x0 = Math.sqrt(Math.max(R * R - s * s, 0)), a0 = Math.asin(s / R);
  const t = ((Number(h.angle) || 0) * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t);
  const at = (x, y, bulge = 0) => ({ x: h.cx + x * c - y * sn, y: h.cy + x * sn + y * c, bulge });
  const big = -Math.tan((2 * Math.PI - 2 * a0) / 4);
  if (!(L > x0)) return null;
  return [at(x0, s), at(L, s, -1), at(L, -s), at(x0, -s, big)];
}

// Контур «подвеса» в собственных координатах: головка R в (0,0), паз полушириной R/2
// вдоль +x до L (конец — полукруг).
function keyholeLocal(R, L, n = 48) {
  const s = R / 2, x0 = Math.sqrt(Math.max(R * R - s * s, 0)), a0 = Math.asin(s / R);
  const out = [{ x: x0, y: s }];
  if (L > x0) {
    out.push({ x: L, y: s });
    const m = Math.max(8, Math.round(n / 4));
    for (let i = 1; i < m; i++) { const a = Math.PI / 2 - (Math.PI * i) / m; out.push({ x: L + s * Math.cos(a), y: s * Math.sin(a) }); }
    out.push({ x: L, y: -s });
  }
  out.push({ x: x0, y: -s });
  const k = Math.max(12, Math.round(n * 0.85));
  for (let i = 1; i < k; i++) { const a = -a0 - ((2 * Math.PI - 2 * a0) * i) / k; out.push({ x: R * Math.cos(a), y: R * Math.sin(a) }); }
  return out;
}

// Контур отверстия в координатах фигуры: квадрат/шестигранник — вершины,
// круг — ломаная из n точек.
export function holeOutline(h, n = 48, r = h.r) {
  const shape = holeShapeOf(h.shape);
  // h.angle (°) — поворот квадрата/шестигранника (у стороны — направление ребра).
  const t = shape === "circle" ? 0 : ((Number(h.angle) || 0) * Math.PI) / 180;
  const c = Math.cos(t), s = Math.sin(t);
  const at = (x, y) => ({ x: h.cx + x * c - y * s, y: h.cy + x * s + y * c });
  if (shape === "square") return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => at(x * r, y * r));
  if (shape === "rect") { const b = Number(h.r2) || r / 2; return [[-r, -b], [r, -b], [r, b], [-r, b]].map(([x, y]) => at(x, y)); }
  if (shape === "keyhole") return keyholeLocal(r, Number(h.r2) || 2 * r, n).map((q) => at(q.x, q.y));
  const R = shape === "hex" ? r * holeReach("hex") : r;
  const k = shape === "hex" ? 6 : n;
  return Array.from({ length: k }, (_, i) => {
    const a = (2 * Math.PI * i) / k;
    return at(R * Math.cos(a), R * Math.sin(a));
  });
}

// Отверстия «У линий реза»: своя форма и размер (пусто — как у отверстий
// вдоль контура).
export function cutHoleOpts(es) {
  if (!es?.optimizeHoles) return null;
  const n = (v) => Number(v) || 0;
  const own = es.optDiameter != null && String(es.optDiameter).trim() !== "";
  return {
    // Настройки «Зазор» нет: отверстия просто не пересекаются — ни с резом, ни между собой.
    enabled: true, edgeMargin: 0, addInset: es.optAddInset,
    holeDiameter: own ? n(es.optDiameter) : n(es.diameter),
    // Свой тип не выбран — как вдоль контура (прямоугольник и подвес — круг).
    holeShape: es.optHoleShape ? holeShapeOf(es.optHoleShape) : ["square", "hex"].includes(holeShapeOf(es.holeShape)) ? holeShapeOf(es.holeShape) : "circle",
    // Не заданное — undefined: ключ ручных правок (holeEditsKey) не меняется.
    size2: es.optSize2, end: es.optEnd, mode: es.optMode, step: es.optStep, count: es.optCount,
    center: es.optStart === "center" || undefined, ends: es.optEnds || undefined, shift: es.optShift, across: es.optAcross || undefined,
    rows: Array.isArray(es.optRows) && es.optRows.length ? es.optRows.map((r) => ({ ...r, center: r.start === "center" })) : undefined,
  };
}

// Ручка поворота выделенного отверстия: точка по направлению его угла,
// чуть дальше описанной окружности.
export function holeHandlePos(h) {
  const t = ((Number(h.angle) || 0) * Math.PI) / 180;
  const L = (Number(h.reach) || (Number(h.r) || 0) * holeReach(holeShapeOf(h.shape))) + Math.max(Number(h.r) || 0, 1.5);
  return { x: h.cx + L * Math.cos(t), y: h.cy + L * Math.sin(t) };
}

// Периметр и площадь отверстия (для сводок).
export function holeMetrics(h) {
  const r = Number(h.r) || 0, shape = holeShapeOf(h.shape);
  if (shape === "square") return { len: 8 * r, area: 4 * r * r };
  if (shape === "hex") return { len: 6 * r * holeReach("hex"), area: 2 * Math.sqrt(3) * r * r };
  if (shape === "rect" || shape === "keyhole") {
    const P = holeOutline(h, 96);
    let len = 0, a = 0;
    P.forEach((p, i) => { const q = P[(i + 1) % P.length]; len += Math.hypot(q.x - p.x, q.y - p.y); a += p.x * q.y - q.x * p.y; });
    return { len, area: Math.abs(a) / 2 };
  }
  return { len: 2 * Math.PI * r, area: Math.PI * r * r };
}

// Ручные сдвиги отверстий действуют, пока параметры те же (иначе номера
// отверстий другие). Ключ — параметры без самих правок.
export const holeEditsKey = (params) => JSON.stringify({ ...(params || {}), edits: undefined, keepDeleted: undefined });

// Отверстия без ручных сдвигов (для перетаскивания: от них считается сдвиг).
export function baseHoles(data, params) {
  return params ? generateHoles(data, { ...params, edits: null }) : [];
}

// Генерация отверстий по параметрам: основной ряд + дополнительные ряды
// (rows, от внешнего края). Отверстие, задевающее уже поставленное, не ставится.
// Отверстия фигуры. Отверстие, задевающее край, становится выемкой контура
// (data.edge_notches) и в списке не остаётся; keepEdge — оставить их (для
// подсчёта и для поиска выемок); с keepDeleted они помечены deleted, чтобы
// номера отверстий совпадали с правками.
export function generateHoles(data, params) {
  if (!params) return [];
  const base = plainData(data);
  const holes = generateHolesBase(base, params);
  if (params.keepEdge || !holes.length) return holes;
  if (params.keepDeleted) return holes.map((h) => (!h.deleted && crossesEdge(base, h) ? { ...h, deleted: true, notch: true } : h));
  return holes.filter((h) => !crossesEdge(base, h));
}

// Отверстия, которые задевают край, — будущие выемки контура.
export function edgeNotchHoles(data, params) {
  if (!params) return [];
  const base = plainData(data);
  return generateHolesBase(base, params).filter((h) => crossesEdge(base, h));
}

function generateHolesBase(data, params) {
  if (!params) return [];
  // row — номер ряда (0 — основной): по нему фаска ряда.
  // Квадрат и шестигранник ставятся по описанной окружности, потом r — половина
  // размера (сторона / «под ключ»).
  const shaped = (p0, row) => {
    // «Равноудалённо» — посередине материала между внешним и внутренним краем.
    const p = resolveMid(data, p0);
    const shape = holeShapeOf(p.shape);
    const r0 = (Number(p.diameter) || 0) / 2, r2 = holeSecond(shape, p.diameter, p.size2);
    const k = shapeReach(shape, r0, r2);
    const list = generateRow(data, shape === "circle" ? p : { ...p, diameter: (Number(p.diameter) || 0) * k });
    return list.map((h) => (shape === "circle" ? { ...h, row } : {
      ...h, r: h.r / k, shape, reach: h.r, row,
      ...(r2 ? { r2 } : {}),
      // Подвес смотрит пазом вверх (по оси Y листа), повернуть — за синюю точку.
      ...(shape === "keyhole" ? { angle: 90 } : {}),
    }));
  };
  const reach = (h) => h.reach || h.r;
  // Отверстия, которые наложились бы на уже поставленные (в углах, на стыке
  // контура, между рядами), не ставятся. keepOverlaps — без этой чистки (для
  // подсчёта, сколько убрано).
  const raw = params.cutOnly ? [] : [...shaped(params, 0)];
  (params.rows || []).forEach((row, ri) => raw.push(...shaped(row, ri + 1)));
  let holes = raw;
  if (!params.keepOverlaps && raw.length > 1) {
    if (raw.some((h) => h.shape)) orientHoles(data, raw);
    const drop = new Set();
    const bad = overlappingHoles(raw);
    if (bad.length) {
      // Жадно: идём по порядку, отверстие остаётся, если не задевает оставленные.
      const badSet = new Set(bad);
      const kept = [];
      raw.forEach((h, i) => {
        if (!badSet.has(i)) { kept.push(h); return; }
        const clash = kept.some((o) => Math.hypot(o.cx - h.cx, o.cy - h.cy) < reach(o) + reach(h) - 1e-3
          && overlappingHoles([o, h]).length);
        if (clash) drop.add(i); else kept.push(h);
      });
      holes = raw.filter((_, i) => !drop.has(i));
    }
  }
  // «У линий реза» у усечённой фигуры: её прямые края — резы.
  if (params.cutOpts) {
    const segs = truncCutSegments(data);
    const piece = segs.length ? getSplittablePolygon(data) : null;
    if (piece) holes = optimizePieceHoles(piece, holes, segs, params.cutOpts);
  }
  // Ручные сдвиги отдельных отверстий: { key, count, moves: { номер: { dx, dy } } }.
  // Квадрат и шестигранник смотрят вдоль контура: сторона параллельна
  // ближайшему ребру (на дуге — касательной, радиус идёт через середину стороны).
  if (holes.some((h) => h.shape)) orientHoles(data, holes);
  // Унаследованные при делении — как были (без новой ориентации), в конце
  // списка: их тоже можно двигать, поворачивать и удалять.
  if (Array.isArray(params.fixed) && params.fixed.length) holes = [...holes, ...params.fixed.map((h) => ({ ...h, fixed: true }))];
  // Ручные сдвиги ({ dx, dy }) и повороты (градусы к автоматическому углу).
  const ed = params.edits;
  if (ed && (ed.moves || ed.rots || ed.dels || ed.shapes) && ed.count === holes.length && ed.key === holeEditsKey(params)) {
    // Тип отдельного отверстия (правый щелчок): размер — тот же основной размер.
    if (ed.shapes) {
      const changed = [];
      holes = holes.map((h, i) => {
        const shape = ed.shapes[i] ? holeShapeOf(ed.shapes[i]) : null;
        if (!shape || shape === holeShapeOf(h.shape)) return h;
        const r0 = Number(h.r) || 0;
        const base = { cx: h.cx, cy: h.cy, r: r0, ...(h.row != null ? { row: h.row } : {}) };
        if (shape === "circle") return base;
        const r2 = holeSecond(shape, 2 * r0, 0);
        const nh = { ...base, shape, reach: r0 * shapeReach(shape, r0, r2), ...(r2 ? { r2 } : {}), angle: shape === "keyhole" ? 90 : 0 };
        changed.push(nh);
        return nh;
      });
      orientHoles(data, changed);
    }
    const out = holes.map((h, i) => {
      const m = ed.moves?.[i];
      return m ? { ...h, cx: h.cx + m.dx, cy: h.cy + m.dy } : h;
    });
    // Сдвинутый по контуру квадрат/шестигранник снова смотрит вдоль контура.
    if (ed.along) orientHoles(data, out.filter((h, i) => h.shape && ed.moves?.[i]));
    const res = out.map((h, i) => {
      const r = Number(ed.rots?.[i]) || 0;
      const t = r && h.shape ? { ...h, angle: (h.angle || 0) + r } : h;
      return ed.dels?.[i] ? { ...t, deleted: true } : t;
    });
    // Удалённые вручную (Delete): не ставятся; keepDeleted — с пометкой, чтобы
    // номера отверстий совпадали с автоматическими (для перетаскивания).
    return params.keepDeleted ? res : res.filter((h) => !h.deleted);
  }
  return holes;
}

// Ломаные контуров фигуры (с дугами) — для направления отверстий.
function contourRings(data) {
  if (data.construction_type === "custom") {
    const out = [];
    for (const reg of data.custom_contour?.polygons || []) {
      if (reg.outer?.length >= 2) out.push(tessellateContour(reg.outer, 0.2));
      for (const h of reg.holes || []) if (h?.length >= 2) out.push(tessellateContour(h, 0.2));
    }
    return { rings: out, circles: [] };
  }
  let cs = [];
  try { cs = getContours(data); } catch { cs = []; }
  const rings = [], circles = [];
  for (const c of cs) {
    if (c.kind === "circle") { circles.push(c); continue; }
    if (!c.points || c.points.length < 2) continue;
    rings.push((c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points);
  }
  return { rings, circles };
}

// «Равноудалённо»: половина ширины материала между внешним контуром и
// ближайшим внутренним (рамка, кольцо) — ряд идёт посередине полосы, на равном
// расстоянии от обоих краёв. Нет внутреннего контура — null.
// Круглая фигура (круг, кольцо): «От центра» — это радиус ряда.
export function isRoundFigure(data) {
  try {
    const { rings, circles } = contourRings(data);
    return circles.length > 0 && !rings.some((p) => p && p.length >= 3);
  } catch { return false; }
}

export function bandHalfWidth(data) {
  data = plainData(data);
  let rc;
  try { rc = contourRings(data); } catch { return null; }
  const { rings, circles } = rc;
  if (circles.length >= 2) {
    const rs = circles.map((c) => c.r).sort((a, b) => b - a);
    const c0 = circles.find((c) => c.r === rs[0]);
    const inner = circles.filter((c) => c !== c0 && Math.hypot(c.cx - c0.cx, c.cy - c0.cy) < 1e-3);
    if (inner.length) return (c0.r - Math.max(...inner.map((c) => c.r))) / 2;
  }
  const area = (p) => Math.abs(p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q.x * n.y - n.x * q.y; }, 0) / 2);
  const list = rings.filter((p) => p && p.length >= 3).map((p) => ({ p, a: area(p) })).sort((x, y) => y.a - x.a);
  if (list.length < 2) return null;
  const outer = list[0].p;
  const inside = (pt, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  const segDist = (pt, poly) => {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L2)) : 0;
      best = Math.min(best, Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy)));
    }
    return best;
  };
  let best = Infinity;
  for (const { p } of list.slice(1)) {
    if (!inside(p[0], outer)) continue;
    const stepI = Math.max(1, Math.floor(p.length / 400));
    for (let i = 0; i < p.length; i += stepI) best = Math.min(best, segDist(p[i], outer));
  }
  return Number.isFinite(best) && best > 0 ? best / 2 : null;
}

export function orientHoles(data, holes) {
  const { rings, circles } = contourRings(data);
  const norm = (deg) => { let a = deg % 90; if (a < 0) a += 90; return Math.round(a * 1e6) / 1e6; };
  for (const h of holes) {
    // Отверстия у резов уже стоят стороной вдоль реза.
    if (!h.shape || h.shape === "keyhole" || h.cut != null) continue;
    let best = Infinity, ang = 0;
    for (const c of circles) {
      const d = Math.abs(Math.hypot(h.cx - c.cx, h.cy - c.cy) - c.r);
      if (d < best) { best = d; ang = (Math.atan2(h.cy - c.cy, h.cx - c.cx) * 180) / Math.PI + 90; }
    }
    for (const pts of rings) {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
        if (L2 < 1e-12) continue;
        const t = Math.max(0, Math.min(1, ((h.cx - a.x) * dx + (h.cy - a.y) * dy) / L2));
        const d = Math.hypot(h.cx - (a.x + t * dx), h.cy - (a.y + t * dy));
        if (d < best - 1e-9) { best = d; ang = (Math.atan2(dy, dx) * 180) / Math.PI; }
      }
    }
    // Квадрат симметричен через 90°, шестигранник — через 60°.
    h.angle = h.shape === "hex" ? ((ang % 60) + 60) % 60 : h.shape === "rect" ? ((ang % 180) + 180) % 180 : norm(ang);
  }
  return holes;
}

// Точка в вырезе (пустая середина рамки, кольца и т. п.)?
function inCutout(data, p) {
  const inPoly = (pts) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  if (data.construction_type === "custom") {
    return (data.custom_contour?.polygons || []).some((reg) => (reg.holes || []).some((h) => h?.length >= 3 && inPoly(tessellateContour(h, 0.5))));
  }
  let cs = [];
  try { cs = getContours(data); } catch { cs = []; }
  return cs.some((c) => c.role === "inner" && (c.kind === "circle" ? Math.hypot(p.x - c.cx, p.y - c.cy) < c.r : c.points?.length >= 3 && inPoly(c.points)));
}

// Центр габарита внешних контуров фигуры.
function figureCenter(data) {
  let pts = [];
  if (data.construction_type === "custom") {
    for (const reg of data.custom_contour?.polygons || []) pts.push(...tessellateContour(reg.outer || [], 0.5));
  } else {
    let cs = [];
    try { cs = getContours(data); } catch { cs = []; }
    for (const c of cs) {
      if (c.kind === "circle") pts.push({ x: c.cx - c.r, y: c.cy - c.r }, { x: c.cx + c.r, y: c.cy + c.r });
      else if (c.role !== "inner" && c.points?.length) pts.push(...c.points);
    }
  }
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

// Линии, на которых сидят ряды отверстий (основной + доп. ряды): контур,
// смещённый внутрь на отступ (или окружность «от центра»). Для показа пунктиром.
// → [{ pts: [{x,y}], closed }]
// Ряд задан: есть размер и шаг или количество (пустой ряд — все 0 — не рисуется).
export const rowFilled = (p) => !!p && Number(p.diameter) > 0 && (Number(p.step) > 0 || Number(p.count) > 0);

// «Равноудалённо» → отступ = половина ширины материала (рамка, кольцо).
function resolveMid(data, p) {
  if (!p.fromMid) return p;
  const half = bandHalfWidth(data);
  return half ? { ...p, edgeOffset: half, side: "outer", fromCenter: false } : { ...p, fromCenter: false };
}

// Линия ряда, по которой идёт отверстие h (ближайшая из линий его ряда), и
// ближайшая к p точка на ней — для «Двигать по контуру». Линии нет — null.
export function projectOnHoleRow(data, params, h, p) {
  if (!params || !h) return null;
  const rp = (h.row || 0) === 0 ? params : (params.rows || [])[h.row - 1];
  if (!rp) return null;
  let guides = [];
  try { guides = rowGuides(data, resolveMid(data, rp)).filter((g) => g.pts.length > 1); } catch { guides = []; }
  if (!guides.length) return null;
  const near = (g, q) => {
    let best = null, bd = Infinity;
    const n = g.pts.length, m = g.closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const a = g.pts[i], b = g.pts[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
      const t = L2 > 1e-12 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L2)) : 0;
      const x = a.x + t * dx, y = a.y + t * dy, d = Math.hypot(q.x - x, q.y - y);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return { pt: best, d: bd };
  };
  const own = guides.reduce((acc, g) => { const r = near(g, { x: h.cx, y: h.cy }); return !acc || r.d < acc.d ? { g, d: r.d } : acc; }, null);
  return near(own.g, p).pt;
}

export function holeGuides(data, params) {
  data = plainData(data);
  if (!params || params.cutOnly) return [];
  const out = [];
  [params, ...(params.rows || [])].forEach((p) => {
    if (!rowFilled(p)) return;
    try { out.push(...rowGuides(data, resolveMid(data, p))); } catch { /* пропуск */ }
  });
  return out.filter((g) => g.pts.length > 1);
}

function circlePts(cx, cy, r, a0 = 0, a1 = 2 * Math.PI) {
  const n = Math.max(24, Math.min(360, Math.ceil(Math.abs(a1 - a0) * 40)));
  return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }; });
}

function rowGuides(data, params) {
  const want = (role) => !params.side || params.side === "both" || params.side === role;
  const off0 = Number(params.edgeOffset) || 0;
  const type = data.construction_type || "linear";
  const w = num(data.width_mm);
  if (!(off0 > 0) && !params.fromCenter) return [];
  if (type === "linear") {
    if (params.fromCenter) return [];
    const L = num(data.length_mm), y = w / 2 - off0, g = [];
    if (y > 0 && want("outer")) g.push({ pts: [{ x: -L / 2, y }, { x: L / 2, y }], closed: false });
    if (y > 0 && want("inner")) g.push({ pts: [{ x: -L / 2, y: -y }, { x: L / 2, y: -y }], closed: false });
    return g;
  }
  if (type === "snake" || type === "zigzag" || type === "double_sided") {
    if (params.fromCenter) return [];
    const c = getContours(data).find((cc) => cc.centerline);
    const o = w / 2 - off0, g = [];
    if (c && o > 0) {
      if (want("outer")) g.push({ pts: offsetPath(c.centerline, o), closed: false });
      if (want("inner")) g.push({ pts: offsetPath(c.centerline, -o), closed: false });
    }
    return g;
  }
  if ((type === "circle" || type === "ring") && !params.corners) {
    const R = num(data.ring_radius_mm), Ri = w > 0 && w < R ? R - w : 0;
    if (params.fromCenter) return off0 > 0 && want("outer") ? [{ pts: circlePts(0, 0, off0), closed: true }] : [];
    if (data.circle_truncated) {
      const th = computeTruncationAngle(data), g = [];
      if (!(th > 0.001 && th < 2 * Math.PI - 0.001)) return [];
      const rOut = R - off0, rIn = Math.max(R - w, 0.01) + off0;
      if (rOut > 0 && want("outer")) g.push({ pts: circlePts(0, 0, rOut, th / 2, 2 * Math.PI - th / 2), closed: false });
      if (w > 0 && rIn < rOut && want("inner")) g.push({ pts: circlePts(0, 0, rIn, th / 2, 2 * Math.PI - th / 2), closed: false });
      return g;
    }
    const g = [];
    if (R - off0 > 0 && want("outer")) g.push({ pts: circlePts(0, 0, R - off0), closed: true });
    if (Ri > 0 && Ri + off0 < R - off0 && want("inner")) g.push({ pts: circlePts(0, 0, Ri + off0), closed: true });
    return g;
  }
  // Многоугольники и произвольный контур: кольца, смещённые внутрь материала.
  const all = getContours(data);
  const filled = all.some((c) => c.filled);
  const rings = [];
  for (const c of all) {
    if (c.closed === false) continue;
    const role = c.role === "inner" ? "inner" : "outer";
    if (role === "inner" && filled) continue;
    let pts;
    if (c.kind === "circle") pts = circlePts(c.cx, c.cy, c.r).slice(0, -1);
    else if (c.kind === "polyline" && c.points?.length > 2) pts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points.map((q) => ({ x: q.x, y: q.y }));
    else continue;
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
    // Материал слева: внешний — против часовой, вырез — по часовой.
    if ((a > 0) !== (role === "outer")) pts = pts.slice().reverse();
    rings.push({ pts, role });
  }
  let off = off0;
  if (params.fromCenter) {
    const c = figureCenter(data);
    if (!c) return [];
    let dmin = Infinity;
    for (const r of rings) if (r.role === "outer") for (let i = 0; i < r.pts.length; i++) {
      const p = r.pts[i], q = r.pts[(i + 1) % r.pts.length], dx = q.x - p.x, dy = q.y - p.y, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((c.x - p.x) * dx + (c.y - p.y) * dy) / L2));
      dmin = Math.min(dmin, Math.hypot(p.x + dx * t - c.x, p.y + dy * t - c.y));
    }
    off = dmin - off0;
    if (!(off > 0)) return [];
    return rings.filter((r) => r.role === "outer").map((r) => ({ pts: offsetRing(r.pts, off), closed: true }));
  }
  return rings.filter((r) => want(r.role)).map((r) => ({ pts: offsetRing(r.pts, off), closed: true }));
}

// Один ряд отверстий.
// edgeOffset — перпендикулярный отступ от контура (от края материала внутрь).
// step — шаг между отверстиями вдоль пути; count > 0 — ровно столько на контур.
// side — какие контуры: оба, только внешний или только внутренний
// (у ленты: внешний — первый край, внутренний — второй).
function generateRow(data, params) {
  const want = (role) => !params.side || params.side === "both" || params.side === role;
  // «От центра» = 0 — одно отверстие в центре фигуры (центр габарита внешнего контура).
  if (params.fromCenter && !(Number(params.edgeOffset) > 0) && Number(params.diameter) > 0
    && !["linear", "snake", "zigzag", "double_sided"].includes(data.construction_type || "linear")) {
    const c = figureCenter(data);
    return c && !inCutout(data, c) ? [{ cx: c.x, cy: c.y, r: Number(params.diameter) / 2 }] : [];
  }
  if (data.construction_type === 'custom') return customContourHoles(data.custom_contour, { ...params, want });
  const { edgeOffset, step, diameter } = params;
  const count = Math.max(0, Math.round(Number(params.count) || 0));
  const shift = Number(params.shift) || 0;
  const shiftDeg = Number(params.shiftDeg) || 0, shiftRad = (shiftDeg * Math.PI) / 180;
  if (!(edgeOffset >= 0) || !(step || count) || !diameter) return [];
  const r = diameter / 2;
  const type = data.construction_type || "linear";
  const w = num(data.width_mm);
  const holes = [];

  // «В углах» / «От центра»: контур фигуры как набор колец с дугами — та же
  // расстановка, что у произвольного контура.
  // По количеству — тоже по контуру с дугами: ряд симметричен (от середины низа).
  const fullCircle = (type === "circle" || type === "ring") && !data.circle_truncated;
  if ((params.corners || params.fromCenter || (count > 0 && !fullCircle)) && !["linear", "snake", "zigzag", "double_sided"].includes(type)) {
    if ((type === "circle" || type === "ring") && !data.circle_truncated) {
      const R = num(data.ring_radius_mm);
      const rad = R - edgeOffset;
      if (params.fromCenter) {
        // Окружность радиусом «от центра».
        const rr = edgeOffset;
        // Только по металлу: у кольца (W) — между внутренним и внешним краем.
        const Ri = w > 0 && w < R ? R - w : 0;
        if (!(rr > 0 && rr + r <= R + 1e-9 && rr - r >= Ri - 1e-9) || !want("outer")) return [];
        const n = count || Math.max(1, Math.floor((2 * Math.PI * rr) / Math.max(step, diameter)));
        return Array.from({ length: n }, (_, i) => {
          const a = (2 * Math.PI * i) / n + shift / rr + shiftRad;
          return { cx: rr * Math.cos(a), cy: rr * Math.sin(a), r };
        });
      }
      if (rad > 0) return generateRow(data, { ...params, corners: false });
    }
    const all = getContours(data);
    const filledAll = all.some((c) => c.filled);
    const ring = (c) => (c.rounded && c.radius > 0 ? filletRing(c.points, c.radius) : c.points.map((q) => ({ x: q.x, y: q.y })));
    const outer = all.find((c) => c.kind === "polyline" && c.role === "outer" && c.closed !== false);
    if (outer) {
      const inner = filledAll ? [] : all.filter((c) => c.kind === "polyline" && c.role === "inner");
      return customContourHoles({ polygons: [{ outer: ring(outer), holes: inner.map(ring) }] }, { ...params, want });
    }
  }

  if (type === "linear") {
    const L = num(data.length_mm);
    const yTop = w / 2 - edgeOffset;
    const yBot = -w / 2 + edgeOffset;
    for (const d of alongDistances(L, step, count, shift, false, shiftDeg)) {
      const x = -L / 2 + d;
      if (yTop > 0 && want("outer")) holes.push({ cx: x, cy: yTop, r });
      if (yBot < 0 && want("inner")) holes.push({ cx: x, cy: yBot, r });
    }
    return holes;
  }

  if (type === "circle" || type === "ring") {
    const R = num(data.ring_radius_mm);
    const Ri = Math.max(R - w, 0.01);
    if (data.circle_truncated) {
      const theta = computeTruncationAngle(data);
      if (theta > 0.001 && theta < 2 * Math.PI - 0.001) {
        const startAng = theta / 2;
        const endAng = 2 * Math.PI - theta / 2;
        const rOut = R - edgeOffset;
        const rIn = Ri + edgeOffset;
        const placeAlongArc = (radius) => {
          if (radius <= 0) return;
          for (const d of alongDistances((endAng - startAng) * radius, step, count, shift, false, shiftDeg)) {
            const a = startAng + d / radius;
            holes.push({ cx: radius * Math.cos(a), cy: radius * Math.sin(a), r });
          }
        };
        if (rOut > 0 && rOut >= rIn && want("outer")) placeAlongArc(rOut);
        if (rIn > 0 && rIn < rOut && want("inner")) placeAlongArc(rIn);
      }
    } else {
      const ring = (radius) => {
        const n = count || Math.max(1, Math.floor((2 * Math.PI * radius) / step));
        for (let i = 0; i < n; i++) {
          const a = (2 * Math.PI * i) / n + shift / radius + shiftRad;
          holes.push({ cx: radius * Math.cos(a), cy: radius * Math.sin(a), r });
        }
      };
      const rOut = R - edgeOffset;
      if (rOut > 0 && want("outer")) ring(rOut);
      if (w > 0) {
        const rIn = Ri + edgeOffset;
        if (rIn > 0 && rIn < rOut && want("inner")) ring(rIn);
      }
    }
    return holes;
  }

  if (type === "snake" || type === "zigzag" || type === "double_sided") {
    const contours = getContours(data);
    const c = contours.find((cc) => cc.centerline);
    if (c && c.centerline) {
      const halfW = w / 2;
      const off = halfW - edgeOffset;
      if (off > 0) {
        if (want("outer")) for (const p of holesAlongPolyline(offsetPath(c.centerline, off), step, false, count, shift, shiftDeg)) holes.push({ cx: p.x, cy: p.y, r });
        if (want("inner")) for (const p of holesAlongPolyline(offsetPath(c.centerline, -off), step, false, count, shift, shiftDeg)) holes.push({ cx: p.x, cy: p.y, r });
      }
    }
    return holes;
  }

  // Polygon
  const contours = getContours(data);
  const filled = contours.some((c) => c.filled);
  for (const c of contours) {
    if (c.role === "inner" && filled) continue;
    if (!want(c.role === "inner" ? "inner" : "outer")) continue;
    if (c.kind === "polyline") {
      const basePts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points;
      const offsetPts = c.role === "outer"
        ? offsetPolygon(basePts, -edgeOffset)
        : offsetPolygon(basePts, edgeOffset);
      for (const p of holesAlongPolyline(offsetPts, step, c.closed, count, shift, shiftDeg)) {
        holes.push({ cx: p.x, cy: p.y, r });
      }
    }
  }
  return holes;
}

// Точки скруглённого контура: прямые рёбра + дуги в углах.
export function roundedContourPoints(points, radius) {
  const n = points.length;
  if (n < 3 || !radius || radius <= 0) return points;
  const result = [];
  const arcSteps = 16;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const v1x = p0.x - p1.x, v1y = p0.y - p1.y;
    const v2x = p2.x - p1.x, v2y = p2.y - p1.y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) { result.push({ x: p1.x, y: p1.y }); continue; }
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const angle = Math.acos(dot);
    if (angle < 1e-6 || Math.abs(angle - Math.PI) < 1e-6) { result.push({ x: p1.x, y: p1.y }); continue; }
    const rr = Math.min(radius, l1 / 2, l2 / 2);
    const tan = rr / Math.tan(angle / 2);
    const t1x = p1.x + (v1x / l1) * tan, t1y = p1.y + (v1y / l1) * tan;
    const t2x = p1.x + (v2x / l2) * tan, t2y = p1.y + (v2y / l2) * tan;
    const bx = v1x / l1 + v2x / l2, by = v1y / l1 + v2y / l2;
    const bl = Math.hypot(bx, by) || 1;
    const dist = rr / Math.sin(angle / 2);
    const cx = p1.x + (bx / bl) * dist, cy = p1.y + (by / bl) * dist;
    const startAng = Math.atan2(t1y - cy, t1x - cx);
    const endAng = Math.atan2(t2y - cy, t2x - cx);
    let dAng = endAng - startAng;
    while (dAng > Math.PI) dAng -= 2 * Math.PI;
    while (dAng < -Math.PI) dAng += 2 * Math.PI;
    result.push({ x: t1x, y: t1y });
    for (let s = 1; s < arcSteps; s++) {
      const a = startAng + dAng * (s / arcSteps);
      result.push({ x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a) });
    }
    result.push({ x: t2x, y: t2y });
  }
  return result;
}

// SVG-путь со скруглёнными углами для замкнутого многоугольника.
export function roundedClosedPath(points, r) {
  const n = points.length;
  if (n < 3 || !r || r <= 0) {
    return "M " + points.map((p) => `${p.x},${p.y}`).join(" L ") + " Z";
  }
  let d = "";
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const v1x = p0.x - p1.x, v1y = p0.y - p1.y;
    const v2x = p2.x - p1.x, v2y = p2.y - p1.y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) {
      if (i === 0) d += `M ${p1.x},${p1.y}`;
      else d += ` L ${p1.x},${p1.y}`;
      continue;
    }
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    const angle = Math.acos(dot);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const tan = rr / Math.tan(angle / 2);
    const t1x = p1.x + (v1x / l1) * tan, t1y = p1.y + (v1y / l1) * tan;
    const t2x = p1.x + (v2x / l2) * tan, t2y = p1.y + (v2y / l2) * tan;
    const sweep = (v1x * v2y - v1y * v2x) < 0 ? 1 : 0;
    if (i === 0) d += `M ${t1x},${t1y}`;
    else d += ` L ${t1x},${t1y}`;
    d += ` A ${rr} ${rr} 0 0 ${sweep} ${t2x},${t2y}`;
  }
  d += " Z";
  return d;
}

// Данные для SVG-превью: контуры + отверстия + bbox.
export function getPreviewData(data, params) {
  const contours = getContours(data);
  const holes = params ? generateHoles(data, params) : [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const expand = (x, y) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  // Габарит — по исходному контуру (выемки на краю его не меняют).
  for (const c of (data && data.edge_notches ? getContours(plainData(data)) : contours)) {
    if (c.kind === "circle") {
      expand(c.cx - c.r, c.cy - c.r);
      expand(c.cx + c.r, c.cy + c.r);
    } else {
      for (const p of c.points) expand(p.x, p.y);
    }
  }
  for (const h of holes) {
    expand(h.cx - h.r, h.cy - h.r);
    expand(h.cx + h.r, h.cy + h.r);
  }
  if (!isFinite(minX)) { minX = 0; maxX = 1; minY = 0; maxY = 1; }
  return { contours, holes, bbox: { minX, maxX, minY, maxY } };
}
// Многоугольник со скруглёнными углами — вершины с дугами (bulge), чтобы
// скругление осталось углом при расстановке «в углах».
export function filletRing(points, radius) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n];
    const ax = p1.x - p0.x, ay = p1.y - p0.y, bx = p2.x - p1.x, by = p2.y - p1.y;
    const l1 = Math.hypot(ax, ay), l2 = Math.hypot(bx, by);
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    if (l1 < 1e-6 || l2 < 1e-6 || Math.abs(turn) < 1e-6) { out.push({ x: p1.x, y: p1.y, bulge: 0 }); continue; }
    const rr = Math.min(radius, (Math.min(l1, l2) / 2) / Math.tan(Math.abs(turn) / 2));
    const t = rr * Math.tan(Math.abs(turn) / 2);
    out.push({ x: p1.x - (ax / l1) * t, y: p1.y - (ay / l1) * t, bulge: Math.tan(turn / 4) });
    out.push({ x: p1.x + (bx / l2) * t, y: p1.y + (by / l2) * t, bulge: 0 });
  }
  return out;
}

// Отверстия, которые накладываются (касаются или пересекаются) друг на друга:
// возвращает индексы таких отверстий. Сортировка по X + проход окном.
export function overlappingHoles(holes, tol = 1e-3) {
  const list = (holes || []).map((h, i) => ({ i, x: h.cx, y: h.cy, R: Number(h.reach) || Number(h.r) || 0 }))
    .filter((q) => q.R > 0).sort((a, b) => a.x - b.x);
  const maxR = list.reduce((m, q) => Math.max(m, q.R), 0);
  const bad = new Set();
  for (let a = 0; a < list.length; a++) {
    const p = list[a];
    for (let b = a + 1; b < list.length; b++) {
      const q = list[b];
      if (q.x - p.x > p.R + maxR) break;
      if (Math.hypot(q.x - p.x, q.y - p.y) >= p.R + q.R - tol) continue;
      const hp = holes[p.i], hq = holes[q.i];
      // Квадрат/шестигранник: описанные окружности пересекаются — проверяем сами многоугольники.
      if ((hp.shape || hq.shape) && !convexOverlap(holeOutline(hp, 32), holeOutline(hq, 32), tol)) continue;
      bad.add(p.i); bad.add(q.i);
    }
  }
  return [...bad];
}

// Пересечение двух выпуклых многоугольников (теорема о разделяющей оси).
function convexOverlap(A, B, tol) {
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const nx = -(b.y - a.y), ny = b.x - a.x, L = Math.hypot(nx, ny) || 1;
      const proj = (Q) => { let lo = Infinity, hi = -Infinity; for (const q of Q) { const d = (q.x * nx + q.y * ny) / L; lo = Math.min(lo, d); hi = Math.max(hi, d); } return [lo, hi]; };
      const [a0, a1] = proj(A), [b0, b1] = proj(B);
      if (a1 - tol <= b0 || b1 - tol <= a0) return false;
    }
  }
  return true;
}
