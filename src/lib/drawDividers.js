// Деление рисунка отрезками-разделителями: разделители — обычные отрезки,
// после деления они остаются в рисунке, поэтому их можно повернуть, удлинить
// или укоротить инструментами рисования.
import { splitBySegments } from "./dxfSplit";
import { makeDrawObject, objectPolyline } from "./drawObjects";

// Линии реза: каждая пара соседних точек выделенного открытого отрезка.
export function dividerCuts(objects = [], ids = []) {
  const cuts = [];
  for (const o of objects) {
    if (!ids.includes(o.id) || o.hidden || o.closed || o.ellipse) continue;
    const pts = objectPolyline(o);
    for (let i = 0; i < pts.length - 1; i++) {
      cuts.push({ p1: { x: pts[i].x, y: pts[i].y }, p2: { x: pts[i + 1].x, y: pts[i + 1].y } });
    }
  }
  return cuts;
}

// Габарит объекта — по нему строятся линии деления.
export function objectBoundsOf(points = []) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (!isFinite(minX)) return { minX: 0, maxX: 1, minY: 0, maxY: 1 };
  return { minX, maxX, minY, maxY };
}

// Линия деления по габариту: горизонтальная (сверху/центр/снизу) или
// вертикальная (слева/центр/справа). Немного выходит за габарит, поэтому
// контур пересекается при любом положении линии.
export function splitLineForBox(points = [], axis = "y", side = "center") {
  const b = objectBoundsOf(points);
  const w = Math.max(b.maxX - b.minX, 1);
  const h = Math.max(b.maxY - b.minY, 1);
  const ext = Math.max(w, h) * 0.05;
  if (axis === "y") {
    const y = side === "top" ? b.maxY - h * 0.2 : side === "bottom" ? b.minY + h * 0.2 : (b.minY + b.maxY) / 2;
    return { p1: { x: b.minX - ext, y }, p2: { x: b.maxX + ext, y } };
  }
  const x = side === "left" ? b.minX + w * 0.2 : side === "right" ? b.maxX - w * 0.2 : (b.minX + b.maxX) / 2;
  return { p1: { x, y: b.minY - ext }, p2: { x, y: b.maxY + ext } };
}

// Центр тяжести площади многоугольника (для вырожденного — среднее точек).
function areaCentroid(points) {
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    const c = p.x * q.y - q.x * p.y;
    a += c; x += (p.x + q.x) * c; y += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-9) {
    return { cx: points.reduce((s, p) => s + p.x, 0) / points.length, cy: points.reduce((s, p) => s + p.y, 0) / points.length };
  }
  return { cx: x / (3 * a), cy: y / (3 * a) };
}

// Симметричное деление: веер отрезков из центра — к вершинам (Вершинам) или к
// серединам рёбер (Середины). Каждый отрезок доходит до контура и чуть дальше.
export function symmetricCuts(input = [], mode = "vertices", segments = 4) {
  // Ломаная замкнутого объекта повторяет первую точку в конце: повтор убираем,
  // иначе центр смещается к первой вершине и деление выходит несимметричным.
  const last = input[input.length - 1];
  const points = input.length > 1 && Math.hypot(last.x - input[0].x, last.y - input[0].y) < 1e-9 ? input.slice(0, -1) : input;
  if (points.length < 3) return [];
  const { cx, cy } = areaCentroid(points);
  const count = Math.max(2, Math.min(20, Number(segments) || 4));
  const anchor = mode === "midpoints"
    ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
    : { x: points[0].x, y: points[0].y };
  const ref = Math.atan2(anchor.y - cy, anchor.x - cx);
  let r = 0;
  for (const p of points) r = Math.max(r, Math.hypot(p.x - cx, p.y - cy));
  r = Math.max(r, 1) * 1.05;
  const lines = [];
  for (let i = 0; i < count; i++) {
    const a = ref + (i * Math.PI * 2) / count;
    lines.push({ p1: { x: cx, y: cy }, p2: { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r } });
  }
  return lines;
}

// Один и тот же отрезок: концы совпадают (в любом порядке).
function sameSegment(a, b) {
  const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.5;
  return (near(a.p1, b.p1) && near(a.p2, b.p2)) || (near(a.p1, b.p2) && near(a.p2, b.p1));
}

// Разделитель с такой же геометрией уже есть в рисунке.
function hasSameDivider(objects = [], seg) {
  return objects.some((o) => !o.closed && !o.ellipse && (o.points || []).length === 2
    && sameSegment({ p1: o.points[0], p2: o.points[1] }, seg));
}

// Деление по построенным линиям: линии становятся отрезками рисунка, а всё, что
// они пересекают, делится на части. Возвращает null, если делить нечем.
export function splitObjectsWithLines(objects = [], lines = []) {
  if (!lines.length) return null;
  // Повторное деление не клонирует разделители: линия, совпадающая с уже
  // проведённой, пропускается — иначе разделители ложатся друг на друга.
  const fresh = [];
  for (const l of lines) {
    const seg = { p1: { x: l.p1.x, y: l.p1.y }, p2: { x: l.p2.x, y: l.p2.y } };
    if (fresh.some((f) => sameSegment(f, seg))) continue;
    if (hasSameDivider(objects, seg)) continue;
    fresh.push(seg);
  }
  if (!fresh.length) return null;
  const dividers = fresh.map((l) => makeDrawObject(
    [{ x: l.p1.x, y: l.p1.y }, { x: l.p2.x, y: l.p2.y }],
    { closed: false }
  ));
  const next = [...objects, ...dividers];
  return splitObjectsByDividers(next, dividers.map((d) => d.id)) || next;
}

function polylineLength(pts = []) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  return len;
}

// Пересечение двух отрезков; null, если они не пересекаются.
function crossPoint(a1, a2, b1, b2) {
  const rx = a2.x - a1.x, ry = a2.y - a1.y;
  const sx = b2.x - b1.x, sy = b2.y - b1.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((b1.x - a1.x) * sy - (b1.y - a1.y) * sx) / den;
  const u = ((b1.x - a1.x) * ry - (b1.y - a1.y) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a1.x + rx * t, y: a1.y + ry * t, t };
}

// Открытая ломаная делится в точках пересечения с линиями реза.
export function splitPolylineByCuts(points = [], cuts = []) {
  if (points.length < 2 || !cuts.length) return null;
  const hits = [];
  for (let i = 0; i < points.length - 1; i++) {
    for (const c of cuts) {
      const p = crossPoint(points[i], points[i + 1], c.p1, c.p2);
      if (p) hits.push({ i, x: p.x, y: p.y, t: p.t });
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => (a.i - b.i) || (a.t - b.t));
  const parts = [];
  let cur = [{ x: points[0].x, y: points[0].y }];
  let edge = 0;
  for (const h of hits) {
    if (h.i < edge) continue;
    for (let k = edge + 1; k <= h.i; k++) cur.push({ x: points[k].x, y: points[k].y });
    cur.push({ x: h.x, y: h.y });
    parts.push(cur);
    cur = [{ x: h.x, y: h.y }];
    edge = h.i;
  }
  for (let k = edge + 1; k < points.length; k++) cur.push({ x: points[k].x, y: points[k].y });
  parts.push(cur);
  // Совпавшие точки убираем, лоскутные куски отбрасываем.
  const clean = parts
    .map((pts) => pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 1e-6))
    .filter((pts) => pts.length >= 2 && polylineLength(pts) > 0.5);
  return clean.length >= 2 ? clean : null;
}

// Всё, что пересекают выделенные отрезки, делится; сами разделители остаются на
// месте обычными отрезками. Возвращает null, если делить нечего.
export function splitObjectsByDividers(objects = [], ids = []) {
  const cuts = dividerCuts(objects, ids);
  if (!cuts.length) return null;
  const out = [];
  let changed = false;
  for (const o of objects) {
    if (o.hidden || ids.includes(o.id) || (o.points || []).length < 2) {
      out.push(o);
      continue;
    }
    if (o.closed) {
      let regions = [];
      try {
        regions = splitBySegments({ outer: objectPolyline(o), holes: [] }, cuts);
      } catch (e) {
        regions = [];
      }
      if (!regions || regions.length < 2) {
        out.push(o);
        continue;
      }
      for (const r of regions) out.push(makeDrawObject(r.outer, { closed: true, color: o.color }));
      changed = true;
    } else {
      const parts = splitPolylineByCuts(objectPolyline(o), cuts);
      if (!parts) {
        out.push(o);
        continue;
      }
      for (const pts of parts) out.push(makeDrawObject(pts, { closed: false, color: o.color }));
      changed = true;
    }
  }
  return changed ? out : null;
}