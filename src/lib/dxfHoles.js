// Геометрия контуров и генерация отверстий для DXF-экспорта.
import { buildSnakePath, computeTruncationAngle, ellipsePolygon, ovoidPolygon } from "./construction";
import { customContourHoles } from '@/lib/customContourHoles';
import { detectCircle, tessellateContour } from '@/lib/contourArcs';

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
export function getContours(data, raw = false) {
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
      contours.push({ kind: "polyline", points: ovoidPolygon(W, H, K, 128), closed: true, role: "outer", filled: !!data.filled });
      if (!data.filled && w > 0) {
        const innerW = Math.max(W - 2 * w, W * 0.15);
        const innerH = Math.max(H - 2 * w, H * 0.15);
        contours.push({ kind: "polyline", points: ovoidPolygon(innerW, innerH, K, 128), closed: true, role: "inner", filled: false });
      }
    }
  } else if (type === "snake" || type === "zigzag" || type === "double_sided") {
    let pts;
    if (type === "snake") {
      const radii = Array.isArray(data.side_lengths) ? data.side_lengths : [];
      const arcAngles = Array.isArray(data.angles) ? data.angles : [];
      pts = buildSnakePath(radii, arcAngles).pts;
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
        contours.push({ kind: "polyline", points: outer, closed: false, role: "outer", filled: false, centerline: centered });
        contours.push({ kind: "polyline", points: inner, closed: false, role: "inner", filled: false, centerline: centered });
      } else {
        contours.push({ kind: "polyline", points: centered, closed: false, role: "outer", filled: true, centerline: centered });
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

// Размещение точек вдоль полилинии с заданным шагом.
function holesAlongPolyline(pts, step, startMargin, closed) {
  const holes = [];
  const n = pts.length;
  if (n < 2) return holes;
  const segs = [];
  let total = 0;
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 1e-6) {
      segs.push({ a, b, len });
      total += len;
    }
  }
  if (total < 2 * startMargin + step) return holes;
  let d = startMargin;
  while (d <= total - startMargin + 0.001) {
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
    d += step;
  }
  return holes;
}

// Генерация отверстий по параметрам.
// edgeOffset — перпендикулярный отступ от контура (от края материала внутрь).
// step — шаг между отверстиями вдоль пути.
// margin — отступ от концов пути (торцов), не зависит от edgeOffset.
export function generateHoles(data, params) {
  if (data.construction_type === 'custom') return customContourHoles(data.custom_contour, params);
  const { edgeOffset, step, diameter } = params;
  if (!edgeOffset || !step || !diameter) return [];
  const r = diameter / 2;
  const type = data.construction_type || "linear";
  const w = num(data.width_mm);
  const holes = [];
  const margin = step / 2;

  if (type === "linear") {
    const L = num(data.length_mm);
    const yTop = w / 2 - edgeOffset;
    const yBot = -w / 2 + edgeOffset;
    for (let x = -L / 2 + margin; x <= L / 2 - margin + 0.001; x += step) {
      if (yTop > 0) holes.push({ cx: x, cy: yTop, r });
      if (yBot < 0) holes.push({ cx: x, cy: yBot, r });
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
          const arcLen = (endAng - startAng) * radius;
          if (arcLen < 2 * margin + step) return;
          let d = margin;
          while (d <= arcLen - margin + 0.001) {
            const a = startAng + d / radius;
            holes.push({ cx: radius * Math.cos(a), cy: radius * Math.sin(a), r });
            d += step;
          }
        };
        if (rOut > 0 && rOut >= rIn) placeAlongArc(rOut);
        if (rIn > 0 && rIn < rOut) placeAlongArc(rIn);
      }
    } else {
      const rOut = R - edgeOffset;
      if (rOut > 0) {
        const countOut = Math.max(1, Math.floor((2 * Math.PI * rOut) / step));
        for (let i = 0; i < countOut; i++) {
          const a = (2 * Math.PI * i) / countOut;
          holes.push({ cx: rOut * Math.cos(a), cy: rOut * Math.sin(a), r });
        }
      }
      if (w > 0) {
        const rIn = Ri + edgeOffset;
        if (rIn > 0 && rIn < rOut) {
          const countIn = Math.max(1, Math.floor((2 * Math.PI * rIn) / step));
          for (let i = 0; i < countIn; i++) {
            const a = (2 * Math.PI * i) / countIn;
            holes.push({ cx: rIn * Math.cos(a), cy: rIn * Math.sin(a), r });
          }
        }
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
        const top = offsetPath(c.centerline, off);
        const bot = offsetPath(c.centerline, -off);
        for (const p of holesAlongPolyline(top, step, margin, false)) holes.push({ cx: p.x, cy: p.y, r });
        for (const p of holesAlongPolyline(bot, step, margin, false)) holes.push({ cx: p.x, cy: p.y, r });
      }
    }
    return holes;
  }

  // Polygon
  const contours = getContours(data);
  const filled = contours.some((c) => c.filled);
  for (const c of contours) {
    if (c.role === "inner" && filled) continue;
    if (c.kind === "polyline") {
      const basePts = (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points;
      const offsetPts = c.role === "outer"
        ? offsetPolygon(basePts, -edgeOffset)
        : offsetPolygon(basePts, edgeOffset);
      for (const p of holesAlongPolyline(offsetPts, step, margin, c.closed)) {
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
  for (const c of contours) {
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