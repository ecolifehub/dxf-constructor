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

// Размеры правильного n-угольника с радиусом описанной окружности 1 и плоским
// низом: ширина, высота, грань, диаметр. Для связанных полей «Грань / Ширина /
// Высота» — меняют одно, остальные пересчитываются, фигура не растягивается.
export function polygonUnit(sides) {
  const n = Math.max(3, Math.min(64, Math.round(sides) || 6));
  const xs = [], ys = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + Math.PI / n + (2 * Math.PI * i) / n;
    xs.push(Math.cos(a)); ys.push(Math.sin(a));
  }
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), s: 2 * Math.sin(Math.PI / n), d: 2 };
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

// Убрать скругления: дуга между двумя прямыми рёбрами, касательная к обоим
// (так её делает «Скругление»), заменяется острым углом на пересечении рёбер.
// Полукруги у паза (рёбра параллельны) и дуги рядом с дугами остаются.
export function unfilletAll(points, closed) {
  let pts = (points || []).map(copyContourPoint);
  const dirOf = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y); return l > 1e-9 ? { x: (b.x - a.x) / l, y: (b.y - a.y) / l } : null; };
  const rot = (v, t) => ({ x: v.x * Math.cos(t) - v.y * Math.sin(t), y: v.x * Math.sin(t) + v.y * Math.cos(t) });
  const near = (u, v) => u && v && u.x * v.x + u.y * v.y > Math.cos((1.5 * Math.PI) / 180);
  for (let i = 0; i < pts.length; i++) {
    const n = pts.length;
    if (n < 4) break;
    if (!closed && (i < 1 || i + 2 > n - 1)) continue;
    const P = pts[(i - 1 + n) % n], A = pts[i], B = pts[(i + 1) % n], C = pts[(i + 2) % n];
    const b = Number(A.bulge);
    if (!b || Number(P.bulge) || Number(B.bulge)) continue;
    const d = dirOf(A, B), e1 = dirOf(P, A), e2 = dirOf(B, C);
    if (!d || !e1 || !e2) continue;
    const sweep = 4 * Math.atan(b);
    if (!near(rot(d, -sweep / 2), e1) || !near(rot(d, sweep / 2), e2)) continue;
    const den = e1.x * e2.y - e1.y * e2.x;
    if (Math.abs(den) < 1e-9) continue; // рёбра параллельны — это не скругление угла
    const t = ((B.x - A.x) * e2.y - (B.y - A.y) * e2.x) / den;
    const corner = { ...copyContourPoint(A), x: round(A.x + e1.x * t), y: round(A.y + e1.y * t) };
    delete corner.bulge;
    if (B.tool) corner.tool = B.tool; else delete corner.tool;
    const bi = (i + 1) % n;
    if (bi === 0) { pts = [...pts.slice(1, i), corner]; i = pts.length; }
    else pts = [...pts.slice(0, i), corner, ...pts.slice(bi + 1)];
  }
  return pts;
}

// Все острые углы объекта (между прямыми рёбрами) скругляются радиусом r.
// Прежние скругления сначала убираются — повторный вызов меняет радиус.
export function filletAll(points, closed, r) {
  let pts = unfilletAll(points, closed);
  for (let i = 0; i < pts.length; i++) {
    const next = filletVertex(pts, closed, i, r);
    if (next) {
      pts = next;
      i += 1; // новая точка касания уже скруглена
    }
  }
  return pts;
}

// ---- Правка размеров любого объекта (как в CAD: сторона, угол, радиус) ----

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v) => Math.hypot(v.x, v.y);

// Длина ребра i → L. Ломаная: конец ребра и всё после него сдвигаются вдоль
// ребра. Замкнутый контур растягивается: вершины по ту сторону середины ребра
// (по его направлению) сдвигаются вместе — углы сохраняются, у прямоугольника
// противоположная сторона идёт следом. Дуги сохраняют изгиб.
export function setEdgeLength(points, closed, i, L) {
  const pts = (points || []).map(copyContourPoint);
  const n = pts.length;
  if (!(L > 0) || n < 2 || i < 0 || i >= (closed ? n : n - 1)) return null;
  const a = pts[i], b = pts[(i + 1) % n];
  if (Number(a.bulge)) {
    // Длина дуги: радиус меняется, хорда остаётся, — проще задать радиус.
    return null;
  }
  const cur = len(sub(b, a));
  if (cur < 1e-9) return null;
  const u = { x: (b.x - a.x) / cur, y: (b.y - a.y) / cur };
  const d = L - cur;
  const shift = (p) => ({ ...p, x: round(p.x + u.x * d), y: round(p.y + u.y * d) });
  if (!closed) return pts.map((p, k) => (k > i ? shift(p) : p));
  // У замкнутого контура растягивание идёт вправо или вверх (левый нижний край
  // на месте), какую бы из параллельных сторон ни правили.
  const flip = Math.abs(u.x) >= Math.abs(u.y) ? u.x < 0 : u.y < 0;
  const w = flip ? { x: -u.x, y: -u.y } : u;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const moving = flip ? i : (i + 1) % n;
  const ahead = (p) => (p.x - mid.x) * w.x + (p.y - mid.y) * w.y > 1e-6;
  const move = (p) => ({ ...p, x: round(p.x + w.x * d), y: round(p.y + w.y * d) });
  return pts.map((p, k) => (k === moving || (k !== (flip ? (i + 1) % n : i) && ahead(p)) ? move(p) : p));
}

// Внутренний угол в вершине (как в подписях): 0..360 у замкнутого, 0..180 у ломаной.
function angleAt(pts, closed, i) {
  const n = pts.length;
  const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
  const tin = sub(cur, prev), tout = sub(next, cur);
  const turn = (Math.atan2(tin.x * tout.y - tin.y * tout.x, tin.x * tout.x + tin.y * tout.y) * 180) / Math.PI;
  if (!closed) return 180 - Math.abs(turn);
  let area = 0;
  for (let k = 0; k < n; k++) {
    const p = pts[k], q = pts[(k + 1) % n];
    area += p.x * q.y - q.x * p.y;
  }
  return 180 - (area < 0 ? -1 : 1) * turn;
}

// Угол в вершине i → deg. Поворачивается следующее ребро вокруг вершины:
// у ломаной — вместе со всем продолжением, у контура — только его конец.
export function setVertexAngle(points, closed, i, deg) {
  const pts = (points || []).map(copyContourPoint);
  const n = pts.length;
  if (!(deg > 0 && deg < 360) || n < 3 || (!closed && (i <= 0 || i >= n - 1))) return null;
  const prev = pts[(i - 1 + n) % n];
  if (Number(prev.bulge) || Number(pts[i].bulge)) return null;
  const cur = angleAt(pts, closed, i);
  const delta = deg - cur;
  if (Math.abs(delta) < 1e-6) return pts;
  const c = pts[i];
  const moved = (sign) => {
    const idx = closed ? [(i + 1) % n] : [...Array(n - i - 1).keys()].map((k) => i + 1 + k);
    const rot = rotatePoints(idx.map((k) => pts[k]), c, sign * delta);
    const out = pts.slice();
    idx.forEach((k, j) => { out[k] = rot[j]; });
    return out;
  };
  // Направление поворота подбирается по результату.
  const a = moved(1), b = moved(-1);
  return Math.abs(angleAt(a, closed, i) - deg) <= Math.abs(angleAt(b, closed, i) - deg) ? a : b;
}

const tangentAt = (a, b, at) => {
  const ch = sub(b, a), l = len(ch);
  const theta = 4 * Math.atan(Number(a.bulge) || 0);
  const r = at === 0 ? -theta / 2 : theta / 2;
  return { x: (ch.x * Math.cos(r) - ch.y * Math.sin(r)) / l, y: (ch.x * Math.sin(r) + ch.y * Math.cos(r)) / l };
};

// Радиус дуги ребра i → R. Скругление (дуга касается соседних прямых) остаётся
// касательным: угол восстанавливается и скругляется заново. Иначе концы дуги
// остаются на месте, меняется изгиб.
export function setArcRadius(points, closed, i, R) {
  const pts = (points || []).map(copyContourPoint);
  const n = pts.length;
  if (!(R > 0) || i < 0 || i >= (closed ? n : n - 1)) return null;
  const a = pts[i], b = pts[(i + 1) % n];
  const bulge = Number(a.bulge) || 0;
  if (!bulge) return null;
  const hasPrev = closed || i > 0, hasNext = closed || i + 2 < n;
  if (hasPrev && hasNext && n >= 4) {
    const p = pts[(i - 1 + n) % n], q = pts[(i + 2) % n];
    const straight = !Number(p.bulge) && !Number(b.bulge);
    if (straight) {
      const d1 = sub(a, p), d2 = sub(q, b);
      const t1 = tangentAt(a, b, 0), t2 = tangentAt(a, b, 1);
      const tangent = Math.abs(d1.x * t1.y - d1.y * t1.x) / len(d1) < 0.02 && Math.abs(d2.x * t2.y - d2.y * t2.x) / len(d2) < 0.02;
      if (tangent) {
        // Пересечение прямых p→a и b→q — исходный угол до скругления.
        const den = d1.x * d2.y - d1.y * d2.x;
        if (Math.abs(den) > 1e-9) {
          const t = ((b.x - p.x) * d2.y - (b.y - p.y) * d2.x) / den;
          const corner = { x: p.x + d1.x * t, y: p.y + d1.y * t };
          const base = pts.slice();
          base.splice(i, 2, corner);
          const ci = i >= base.length ? 0 : i;
          if (!closed || i + 1 < n) return filletVertex(base, closed, ci, R);
          // Дуга через шов контура (последняя точка → первая).
          const wrapped = pts.slice(1, n - 1);
          wrapped.push(corner);
          return filletVertex(wrapped, closed, wrapped.length - 1, R);
        }
      }
    }
  }
  const chord = len(sub(b, a));
  if (R < chord / 2 - 1e-9) return null;
  let theta = 2 * Math.asin(Math.min(1, chord / (2 * R)));
  if (Math.abs(bulge) > 1) theta = 2 * Math.PI - theta;
  pts[i] = { ...a, bulge: Math.round(Math.sign(bulge) * Math.tan(theta / 4) * 1e6) / 1e6 };
  return pts;
}

// Ключ подписи размера (как в dimensionLabels): "id:s3" сторона, "id:a2" угол,
// "id:r1" радиус дуги, "id:dia" диаметр, "id:rx" / "id:ry" полуоси эллипса.
export function parseDimensionKey(key) {
  const at = String(key || "").lastIndexOf(":");
  if (at < 0) return null;
  const id = key.slice(0, at), part = key.slice(at + 1);
  const m = /^(s|a|r)(\d+)$/.exec(part);
  if (m) return { id, kind: m[1], index: Number(m[2]) };
  if (part === "dia" || part === "rx" || part === "ry") return { id, kind: part, index: 0 };
  return null;
}

// Новое значение размера → новые точки объекта (или null, если так нельзя).
export function editDimension(obj, kind, index, value) {
  if (!obj || !(value > 0)) return null;
  const pts = obj.points || [];
  if (kind === "s") return setEdgeLength(pts, obj.closed, index, value);
  if (kind === "a") return setVertexAngle(pts, obj.closed, index, value);
  if (kind === "r") return setArcRadius(pts, obj.closed, index, value);
  if (kind === "dia") {
    if (pts.length !== 2) return null;
    const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
    return circleContour(round(cx), round(cy), round(value / 2));
  }
  if ((kind === "rx" || kind === "ry") && obj.ellipse && pts.length === 4) {
    const cx = pts.reduce((s, p) => s + p.x, 0) / 4, cy = pts.reduce((s, p) => s + p.y, 0) / 4;
    const [i, j] = kind === "rx" ? [0, 2] : [1, 3];
    const out = pts.map(copyContourPoint);
    for (const k of [i, j]) {
      const d = len(sub(pts[k], { x: cx, y: cy })) || 1;
      out[k] = { x: round(cx + ((pts[k].x - cx) / d) * value), y: round(cy + ((pts[k].y - cy) / d) * value) };
    }
    return out;
  }
  return null;
}
