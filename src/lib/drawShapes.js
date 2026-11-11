// Фигуры, которые рисуют протягиванием мыши (прямоугольник, окружность, дуга по
// трём точкам), изгиб ребра за ручку и поворот объекта. Координаты — мм плана.
import { circleContour, copyContourPoint } from "./contourArcs";

const round = (v) => Math.round(v * 100) / 100;
const pt = (x, y) => ({ x: round(x), y: round(y) });

// Прямоугольник по протяжке. fromCenter: p0 — центр, иначе p0 — угол.
// square: стороны равны (Shift). Обход — против часовой стрелки.
export function rectFromDrag(p0, p1, { fromCenter = false, square = false } = {}) {
  let dx = p1.x - p0.x, dy = p1.y - p0.y;
  if (square) {
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * s;
    dy = Math.sign(dy || 1) * s;
  }
  const x0 = fromCenter ? p0.x - Math.abs(dx) : Math.min(p0.x, p0.x + dx);
  const x1 = fromCenter ? p0.x + Math.abs(dx) : Math.max(p0.x, p0.x + dx);
  const y0 = fromCenter ? p0.y - Math.abs(dy) : Math.min(p0.y, p0.y + dy);
  const y1 = fromCenter ? p0.y + Math.abs(dy) : Math.max(p0.y, p0.y + dy);
  return { points: [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)], width: x1 - x0, height: y1 - y0 };
}

// Окружность по протяжке: от центра — радиус до курсора; от угла — вписана в
// квадрат протяжки (сторона — большая из сторон рамки).
export function circleFromDrag(p0, p1, { fromCenter = false } = {}) {
  let cx, cy, r;
  if (fromCenter) {
    cx = p0.x; cy = p0.y;
    r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  } else {
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    r = s / 2;
    cx = p0.x + Math.sign(dx || 1) * r;
    cy = p0.y + Math.sign(dy || 1) * r;
  }
  return { cx: round(cx), cy: round(cy), r: round(r), points: circleContour(round(cx), round(cy), round(r)) };
}

// bulge дуги a→b, проходящей через точку p (три точки). Точка на хорде — прямая.
export function bulgeThrough(a, b, p) {
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord < 1e-9) return 0;
  const d = 2 * (a.x * (b.y - p.y) + b.x * (p.y - a.y) + p.x * (a.y - b.y));
  const side = ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / chord;
  if (Math.abs(d) < 1e-9 || Math.abs(side) < chord * 1e-3) return 0;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, p2 = p.x * p.x + p.y * p.y;
  const cx = (a2 * (b.y - p.y) + b2 * (p.y - a.y) + p2 * (a.y - b.y)) / d;
  const cy = (a2 * (p.x - b.x) + b2 * (a.x - p.x) + p2 * (b.x - a.x)) / d;
  const ang = (q) => Math.atan2(q.y - cy, q.x - cx);
  const norm = (v) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  // Обход против часовой стрелки от a до b; если p на нём — дуга против часовой.
  const ccwToB = norm(ang(b) - ang(a));
  const ccwToP = norm(ang(p) - ang(a));
  const sweep = ccwToP <= ccwToB ? ccwToB : -(2 * Math.PI - ccwToB);
  const bulge = Math.tan(sweep / 4);
  // Почти полный круг — неустойчив; ограничение как у bulge в DXF-редакторах.
  return Math.max(-10, Math.min(10, Math.round(bulge * 1e6) / 1e6));
}

// Дуга по трём точкам: начало, конец и точка на дуге.
export function arcThrough(a, b, p) {
  const bulge = bulgeThrough(a, b, p);
  return [bulge ? { ...pt(a.x, a.y), bulge } : pt(a.x, a.y), pt(b.x, b.y)];
}

// Середина ребра a→b (у дуги — середина дуги): здесь стоит ручка изгиба.
export function edgeMidpoint(a, b) {
  const bulge = Number(a.bulge) || 0;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  if (!bulge) return { x: mx, y: my };
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord < 1e-9) return { x: mx, y: my };
  // Стрела прогиба: s = bulge · chord / 2; положительный bulge — дуга справа от a→b.
  const s = (bulge * chord) / 2;
  const nx = (b.y - a.y) / chord, ny = -(b.x - a.x) / chord;
  return { x: mx + nx * s, y: my + ny * s };
}

// Поворот точек вокруг центра на deg градусов (против часовой); дуги (bulge)
// при повороте не меняются.
export function rotatePoints(points, center, deg) {
  const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return (points || []).map((p) => ({
    ...copyContourPoint(p),
    x: round(center.x + (p.x - center.x) * c - (p.y - center.y) * s),
    y: round(center.y + (p.x - center.x) * s + (p.y - center.y) * c),
  }));
}

export function pointsCenter(points) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points || []) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, minX, maxX, minY, maxY };
}

// Правильный многоугольник. От центра: радиус описанной окружности — до курсора,
// одна вершина смотрит на курсор (так фигуру сразу и поворачивают). От угла:
// многоугольник вписан в рамку протяжки (square — без растяжения).
export function polygonFromDrag(p0, p1, { fromCenter = false, sides = 6, square = false } = {}) {
  const n = Math.max(3, Math.min(64, Math.round(sides) || 6));
  if (fromCenter) {
    const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const a0 = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    const points = [];
    for (let i = 0; i < n; i++) {
      const a = a0 + (2 * Math.PI * i) / n;
      points.push(pt(p0.x + r * Math.cos(a), p0.y + r * Math.sin(a)));
    }
    return { points, r, sides: n };
  }
  // Единичный многоугольник с плоским низом вписывается в рамку.
  const unit = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + Math.PI / n + (2 * Math.PI * i) / n;
    unit.push({ x: Math.cos(a), y: Math.sin(a) });
  }
  const u = pointsCenter(unit);
  const uw = u.maxX - u.minX, uh = u.maxY - u.minY;
  const box = rectFromDrag(p0, p1, { square: false });
  const [lo, , hi] = box.points;
  let w = hi.x - lo.x, h = hi.y - lo.y;
  if (square) {
    const k = Math.min(w / uw, h / uh);
    w = uw * k;
    h = uh * k;
  }
  const points = unit.map((q) => pt(lo.x + ((q.x - u.minX) / uw) * w, lo.y + ((q.y - u.minY) / uh) * h));
  return { points, sides: n, width: w, height: h };
}

// Эллипс по протяжке: от угла — вписан в рамку, от центра — полуоси до курсора.
// square — окружность-эллипс с равными осями. Возвращает центр и полуоси.
export function ellipseFromDrag(p0, p1, { fromCenter = false, square = false } = {}) {
  let rx = fromCenter ? Math.abs(p1.x - p0.x) : Math.abs(p1.x - p0.x) / 2;
  let ry = fromCenter ? Math.abs(p1.y - p0.y) : Math.abs(p1.y - p0.y) / 2;
  if (square) rx = ry = Math.max(rx, ry);
  const cx = fromCenter ? p0.x : p0.x + Math.sign(p1.x - p0.x || 1) * rx;
  const cy = fromCenter ? p0.y : p0.y + Math.sign(p1.y - p0.y || 1) * ry;
  return { cx: round(cx), cy: round(cy), rx: round(rx), ry: round(ry) };
}

// Скругление угла index радиусом r (как Fillet в CAD): вершина заменяется двумя
// точками касания и дугой между ними. Скругляется только угол между прямыми
// рёбрами; если рёбра коротки для такого радиуса, радиус уменьшается.
// Возвращает новые точки или null, если угол скруглить нельзя.
export function filletVertex(points, closed, index, r) {
  const pts = (points || []).map(copyContourPoint);
  const n = pts.length;
  if (!(r > 0) || n < 3) return null;
  if (!closed && (index <= 0 || index >= n - 1)) return null;
  const prev = pts[(index - 1 + n) % n], cur = pts[index], next = pts[(index + 1) % n];
  if (Number(prev.bulge) || Number(cur.bulge)) return null;
  const l1 = Math.hypot(prev.x - cur.x, prev.y - cur.y), l2 = Math.hypot(next.x - cur.x, next.y - cur.y);
  if (l1 < 1e-6 || l2 < 1e-6) return null;
  const u = { x: (prev.x - cur.x) / l1, y: (prev.y - cur.y) / l1 };
  const v = { x: (next.x - cur.x) / l2, y: (next.y - cur.y) / l2 };
  const theta = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)));
  if (theta < 1e-3 || Math.PI - theta < 1e-3) return null; // прямой стык — скруглять нечего
  // Расстояние от вершины до точек касания; ограничено длиной рёбер.
  let t = r / Math.tan(theta / 2);
  const maxT = Math.min(l1, l2) * 0.999;
  if (t > maxT) t = maxT;
  const p1 = { x: round(cur.x + u.x * t), y: round(cur.y + u.y * t) };
  const p2 = { x: round(cur.x + v.x * t), y: round(cur.y + v.y * t) };
  // Поворот влево (против часовой) — дуга против часовой, bulge > 0.
  const turn = -u.x * v.y + u.y * v.x;
  const sweep = Math.PI - theta;
  p1.bulge = Math.round(Math.sign(turn) * Math.tan(sweep / 4) * 1e6) / 1e6;
  const out = [...pts.slice(0, index), p1, p2, ...pts.slice(index + 1)];
  return out;
}

// Все острые углы объекта (между прямыми рёбрами) скругляются радиусом r.
export function filletAll(points, closed, r) {
  let pts = (points || []).map(copyContourPoint);
  for (let i = 0; i < pts.length; i++) {
    const next = filletVertex(pts, closed, i, r);
    if (next) {
      pts = next;
      i += 1; // новая точка касания уже скруглена
    }
  }
  return pts;
}
