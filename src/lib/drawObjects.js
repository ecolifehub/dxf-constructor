// Режим рисования работает не с макетами, а с независимыми объектами: замкнутый
// контур или открытый отрезок (цепочка отрезков). Координаты объектов — сразу в
// общих миллиметрах плана, поэтому переносы и повороты макетов уже учтены.
import { getContours } from "./dxfHoles";
import { arcFromBulge, circleContour, copyContourPoint, detectCircle, edgePathPoints, getFullCircle, tessellateContour } from "./contourArcs";
import { fitArcsInPolyline } from "./fitArcs";
import { detectEllipse, ellipseAxes, ellipseAxisPoints, ellipsePolyline } from "./drawEllipse";
import { filletAll } from "./drawShapes";
import { tr } from "@/lib/i18n";

let seq = 0;

export function makeDrawObject(points, { closed = true, color = null, ellipse = false } = {}) {
  seq += 1;
  let pts = (points || []).map(copyContourPoint);
  let isClosed = closed !== false;
  // Ломаная, все вершины которой лежат на одной окружности (импорт, старый
  // рисунок, шаблон), снова становится окружностью: узлов и отрезков у неё нет,
  // форму задают центр и радиус. Дуги и многоугольники сюда не попадают.
  if (!ellipse && pts.length >= 24) {
    const circle = detectCircle(pts);
    if (circle) {
      pts = circleContour(circle.cx, circle.cy, circle.r);
      isClosed = true;
    } else if (isClosed) {
      // Так же эллипс, пришедший ломаной («Объединить», импорт) — снова эллипс.
      const el = detectEllipse(pts);
      if (el) {
        const tool = pts[0]?.tool;
        pts = el.map((p) => (tool ? { ...p, tool } : p));
        ellipse = true;
      }
    }
  }
  // Эллипс, уже собранный из множества дуг (сохранённый контур после правки) —
  // тоже снова гладкий эллипс.
  if (!ellipse && isClosed && pts.length >= 8 && pts.some((p) => Number(p.bulge))) {
    const el = detectEllipse(tessellateContour(pts, 2));
    if (el) {
      const tool = pts[0]?.tool;
      const rx = Math.hypot(el[0].x - el[2].x, el[0].y - el[2].y) / 2, ry = Math.hypot(el[1].x - el[3].x, el[1].y - el[3].y) / 2;
      if (Math.abs(rx - ry) > 1e-3 * Math.max(rx, ry)) {
        pts = el.map((p) => (tool ? { ...p, tool } : p));
        ellipse = true;
      }
    }
  }
  // Дуги, разложенные в ломаную (разрезанный контур, импорт DXF, старый рисунок),
  // снова собираются в дуги: кривая остаётся кривой, а не цепочкой отрезков.
  if (!ellipse) pts = fitArcsInPolyline(pts, { closed: isClosed });
  return {
    id: `o${seq}_${Math.random().toString(36).slice(2, 7)}`,
    points: pts,
    closed: isClosed,
    color: color || null,
    hidden: false,
    ellipse: !!ellipse,
  };
}

export function objectLabel(obj, index) {
  if (obj && obj.ellipse) return tr("Эллипс {0}", index + 1);
  if (isCircleObject(obj)) return tr("Окружность {0}", index + 1);
  return `${obj && obj.closed ? tr("Контур") : tr("Отрезок")} ${index + 1}`;
}

// Полная окружность объекта: две опорные точки с дугами — вершин и рёбер у неё
// нет, форму задаёт радиус.
export function isCircleObject(obj) {
  return !!(obj && obj.closed && getFullCircle(obj.points));
}

function transformPoint(p, t) {
  const ang = ((Number(t && t.angle) || 0) * Math.PI) / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const ox = Number(t && t.offsetX) || 0, oy = Number(t && t.offsetY) || 0;
  return { ...copyContourPoint(p), x: p.x * cos - p.y * sin + ox, y: p.x * sin + p.y * cos + oy };
}

// Макеты → независимые объекты: внешний контур и каждое отверстие становятся
// равноправными контурами, открытые элементы — отрезками.
export function figuresToObjects(figures = []) {
  const out = [];
  for (const fig of figures) {
    let contours = [];
    try {
      contours = getContours(fig && fig.data, true);
    } catch (e) {
      contours = [];
    }
    for (const c of contours) {
      let pts = [];
      let closed = true;
      let isEllipse = false;
      if (c.kind === "circle") pts = circleContour(c.cx, c.cy, c.r);
      // Эллипс переносится одной кривой: узлов и отрезков у него нет.
      else if (c.ellipse) { pts = ellipseAxisPoints(0, 0, c.ellipse.rx, c.ellipse.ry); isEllipse = true; }
      else if (c.points && c.points.length >= 2) {
        pts = c.points;
        closed = c.closed !== false;
        // Скруглённые углы макета («Скругление углов», R) переносятся дугами.
        if (c.rounded && c.radius > 0 && closed) pts = filletAll(pts, true, c.radius);
      }
      else continue;
      out.push(makeDrawObject(pts.map((p) => transformPoint(p, fig.transform || {})), { closed, color: fig.color || null, ellipse: isEllipse }));
    }
  }
  return out;
}

// Ломаная объекта для отображения и расчётов (дуги разбиваются на отрезки).
export function objectPolyline(obj) {
  // Эллипс — гладкая кривая по своим полуосям.
  if (obj && obj.ellipse) {
    const dense = ellipsePolyline(obj.points);
    if (dense.length) return dense;
  }
  const pts = (obj && obj.points) || [];
  const n = pts.length;
  if (n < 2) return pts.map((p) => ({ x: p.x, y: p.y }));
  const count = obj.closed ? n : n - 1;
  const out = [];
  for (let i = 0; i < count; i++) {
    const path = edgePathPoints(pts[i], pts[(i + 1) % n]);
    const part = i === 0 ? path : path.slice(1);
    for (const p of part) out.push({ x: p.x, y: p.y });
  }
  return out;
}

export function objectSegmentLengths(obj) {
  const pts = (obj && obj.points) || [];
  const n = pts.length;
  const count = obj.closed ? n : Math.max(n - 1, 0);
  const lens = [];
  for (let i = 0; i < count; i++) {
    const path = edgePathPoints(pts[i], pts[(i + 1) % n]);
    let len = 0;
    for (let k = 0; k < path.length - 1; k++) {
      len += Math.hypot(path[k + 1].x - path[k].x, path[k + 1].y - path[k].y);
    }
    lens.push(len);
  }
  return lens;
}

// Углы между соседними отрезками (0..180°): у прямоугольника это 90°.
export function objectAngles(obj) {
  const pts = (obj && obj.points) || [];
  const n = pts.length;
  const count = obj.closed ? n : Math.max(n - 2, 0);
  const angles = [];
  for (let i = 0; i < count; i++) {
    const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
    const a1 = Math.atan2(cur.y - prev.y, cur.x - prev.x);
    const a2 = Math.atan2(next.y - cur.y, next.x - cur.x);
    let turn = ((a2 - a1) * 180) / Math.PI;
    while (turn <= -180) turn += 360;
    while (turn > 180) turn -= 360;
    angles.push(180 - Math.abs(turn));
  }
  return angles;
}

export function objectArea(obj) {
  if (!obj || !obj.closed) return 0;
  const pts = objectPolyline(obj);
  if (pts.length < 3) return 0;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

export function objectBounds(obj) {
  const pts = objectPolyline(obj);
  if (!pts.length) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}

export function objectMetrics(obj) {
  const full = isCircleObject(obj) ? getFullCircle(obj.points) : null;
  if (full) {
    const b = objectBounds(obj);
    return {
      circle: true,
      r: full.r,
      d: full.r * 2,
      segLengths: [],
      angles: [],
      total: 2 * Math.PI * full.r,
      width: b.maxX - b.minX,
      height: b.maxY - b.minY,
      area: Math.PI * full.r * full.r,
      segments: 2,
    };
  }
  if (obj && obj.ellipse) {
    const a = ellipseAxes(obj.points);
    const rx = a ? a.rx : 0;
    const ry = a ? a.ry : 0;
    const b = objectBounds(obj);
    // Периметр эллипса — приближение Рамануджана.
    return {
      ellipse: true,
      rx,
      ry,
      segLengths: [],
      angles: [],
      total: Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry))),
      width: b.maxX - b.minX,
      height: b.maxY - b.minY,
      area: Math.PI * rx * ry,
      segments: 1,
    };
  }
  const segLengths = objectSegmentLengths(obj);
  const angles = objectAngles(obj);
  const total = segLengths.reduce((s, v) => s + v, 0);
  const b = objectBounds(obj);
  return {
    segLengths,
    angles,
    total,
    width: b.maxX - b.minX,
    height: b.maxY - b.minY,
    area: objectArea(obj),
    segments: segLengths.length,
  };
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a;
}

// Единичная касательная участка p→q в его начале или конце; у дуги (bulge)
// она повёрнута относительно хорды на половину угла дуги.
function segTangent(p, q, atEnd) {
  const dx = q.x - p.x, dy = q.y - p.y;
  const l = Math.hypot(dx, dy) || 1;
  let ux = dx / l, uy = dy / l;
  const b = Number(p.bulge) || 0;
  if (b) {
    const a = (atEnd ? 2 : -2) * Math.atan(b);
    const c = Math.cos(a), s = Math.sin(a);
    [ux, uy] = [ux * c - uy * s, ux * s + uy * c];
  }
  return { x: ux, y: uy };
}

// Параллельная копия ломаной с дугами, как смещение в CAD: прямые участки
// сдвигаются по нормали, дуги становятся концентрическими (радиус R ± d), стык
// соседних участков — их точное пересечение (прямая/окружность). Если смещённые
// участки разошлись (выпуклый угол у дуги) — стык скругляется дугой вокруг
// вершины. Положительное значение — вправо по ходу.
function offsetPath(pts, closed, delta) {
  const n = pts.length;
  const segCount = closed ? n : n - 1;
  if (segCount < 1) return null;
  // Смещённые участки: прямая { line, a, b, d } или дуга { C, r, sweep, a, b }.
  const segs = [];
  for (let i = 0; i < segCount; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
    const arc = Number(p.bulge) ? arcFromBulge(p, q, p.bulge) : null;
    if (arc) {
      // Дуга против часовой: центр слева, «вправо» — дальше от центра.
      const r = arc.r + (arc.sweep > 0 ? delta : -delta);
      if (!(r > 1e-6)) return null;
      const C = { x: arc.cx, y: arc.cy }, k = r / arc.r;
      segs.push({ C, r, sweep: arc.sweep, a: { x: C.x + (p.x - C.x) * k, y: C.y + (p.y - C.y) * k }, b: { x: C.x + (q.x - C.x) * k, y: C.y + (q.y - C.y) * k } });
    } else {
      if (len < 1e-9) { segs.push({ line: true, a: { ...p }, b: { ...q }, d: { x: 1, y: 0 }, zero: true }); continue; }
      const d = { x: dx / len, y: dy / len }, nr = { x: d.y, y: -d.x };
      segs.push({ line: true, d, a: { x: p.x + nr.x * delta, y: p.y + nr.y * delta }, b: { x: q.x + nr.x * delta, y: q.y + nr.y * delta } });
    }
  }
  // Пересечения двух смещённых участков (как бесконечных прямых / окружностей).
  const cross = (e1, e2) => {
    if (e1.line && e2.line) {
      const den = e1.d.x * e2.d.y - e1.d.y * e2.d.x;
      if (Math.abs(den) < 1e-12) return [];
      const t = ((e2.a.x - e1.a.x) * e2.d.y - (e2.a.y - e1.a.y) * e2.d.x) / den;
      return [{ x: e1.a.x + e1.d.x * t, y: e1.a.y + e1.d.y * t }];
    }
    if (!e1.line && e2.line) return cross(e2, e1);
    if (e1.line) {
      const fx = e1.a.x - e2.C.x, fy = e1.a.y - e2.C.y;
      const bb = fx * e1.d.x + fy * e1.d.y, c = fx * fx + fy * fy - e2.r * e2.r, D = bb * bb - c;
      if (D < -1e-9) return [];
      const qq = Math.sqrt(Math.max(0, D));
      return [-bb - qq, -bb + qq].map((t) => ({ x: e1.a.x + e1.d.x * t, y: e1.a.y + e1.d.y * t }));
    }
    const dx = e2.C.x - e1.C.x, dy = e2.C.y - e1.C.y, d = Math.hypot(dx, dy);
    if (d < 1e-9 || d > e1.r + e2.r + 1e-9 || d < Math.abs(e1.r - e2.r) - 1e-9) return [];
    const a = (e1.r * e1.r - e2.r * e2.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, e1.r * e1.r - a * a));
    const mx = e1.C.x + (dx * a) / d, my = e1.C.y + (dy * a) / d;
    return [{ x: mx - (dy * h) / d, y: my + (dx * h) / d }, { x: mx + (dy * h) / d, y: my - (dx * h) / d }];
  };
  const dist = (u, v) => Math.hypot(u.x - v.x, u.y - v.y);
  // Стык участков k1 → k2 (V — исходная вершина между ними): { p } — общая
  // точка, или { p, q, bulge } — скругление p→q вокруг вершины.
  const joint = (k1, k2) => {
    const e1 = segs[k1], e2 = segs[k2];
    const P = e1.b, S = e2.a, V = pts[k2 % n];
    if (dist(P, S) < 1e-6) return { p: { x: (P.x + S.x) / 2, y: (P.y + S.y) / 2 } };
    const lim = Math.abs(delta) * 50 + dist(P, S) + 1;
    const hit = cross(e1, e2).filter((X) => dist(X, V) < lim).sort((u, v) => dist(u, P) + dist(u, S) - dist(v, P) - dist(v, S))[0];
    if (hit && (e1.line && e2.line || dist(hit, V) < Math.abs(delta) * 4 + dist(P, S) + 1e-6)) return { p: hit };
    // Участки разошлись — скругление вокруг вершины.
    const u = { x: P.x - V.x, y: P.y - V.y }, w = { x: S.x - V.x, y: S.y - V.y };
    const sw = Math.atan2(u.x * w.y - u.y * w.x, u.x * w.x + u.y * w.y);
    return { p: P, q: S, bulge: Math.tan(sw / 4) };
  };
  // Дуга от A до B по окружности смещённого участка — в ту же сторону; null —
  // дуга «съелась».
  const arcSweep = (e, A, B) => {
    let sw = Math.atan2(B.y - e.C.y, B.x - e.C.x) - Math.atan2(A.y - e.C.y, A.x - e.C.x);
    const cands = [sw, sw + 2 * Math.PI, sw - 2 * Math.PI, sw + 4 * Math.PI, sw - 4 * Math.PI];
    sw = cands.sort((x, y) => Math.abs(x - e.sweep) - Math.abs(y - e.sweep))[0];
    return sw * e.sweep > 1e-9 ? sw : null;
  };
  // Участки, развернувшиеся при смещении (короче смещения во вогнутом углу),
  // убираются, стык соседей считается заново — как обрезка в CAD.
  let alive = segs.map((_, i) => i).filter((i) => !segs[i].zero);
  if (!alive.length) return null;
  let joints = null;
  for (let guard = 0; guard < segCount + 2; guard++) {
    const m = alive.length;
    joints = alive.map((k, idx) => {
      if (!closed && idx === 0) return { p: segs[k].a };
      return joint(alive[(idx - 1 + m) % m], k);
    });
    let bad = -1;
    for (let idx = 0; idx < m && bad < 0; idx++) {
      const e = segs[alive[idx]];
      const A = joints[idx].q || joints[idx].p;
      const B = !closed && idx === m - 1 ? e.b : joints[(idx + 1) % m].p;
      const ok = e.line ? (B.x - A.x) * e.d.x + (B.y - A.y) * e.d.y > -1e-6 : arcSweep(e, A, B) != null;
      if (!ok) bad = idx;
    }
    if (bad < 0) break;
    if (m <= (closed ? 3 : 1)) return null;
    alive = alive.filter((_, idx) => idx !== bad);
  }
  const out = [];
  const m = alive.length;
  for (let idx = 0; idx < m; idx++) {
    const k = alive[idx], e = segs[k], j = joints[idx];
    const src = pts[k];
    const start = j.q || j.p;
    if (j.q) out.push({ ...copyContourPoint(src), x: j.p.x, y: j.p.y, bulge: j.bulge });
    const pt = { ...copyContourPoint(src), x: start.x, y: start.y };
    delete pt.bulge;
    const B = !closed && idx === m - 1 ? e.b : joints[(idx + 1) % m].p;
    if (!e.line) {
      const sw = arcSweep(e, start, B);
      if (sw == null) return null;
      pt.bulge = Math.tan(sw / 4);
    }
    out.push(pt);
  }
  if (!closed) {
    const last = { ...copyContourPoint(pts[n - 1]), x: segs[alive[m - 1]].b.x, y: segs[alive[m - 1]].b.y };
    delete last.bulge;
    out.push(last);
  }
  return out;
}

// Копия объекта со смещением: контур (замкнутый или открытый) смещается
// параллельно сам себе, дуги остаются дугами (у окружности меняется радиус);
// «Отрезок» — копия одного участка (и замыкающего тоже) параллельно, той же длины.
export function offsetObjectPoints(obj, delta, scope = "contour", edgeIndex = null) {
  const pts = (obj && obj.points) || [];
  if (pts.length < 2) return null;
  const closed = !!obj.closed || !!obj.ellipse;
  const asContour = !!obj.ellipse || scope !== "edge";

  // Копия эллипса — эллипс с увеличенными полуосями.
  if (obj.ellipse) {
    const a = ellipseAxes(pts);
    if (!a) return null;
    const uLen = Math.hypot(a.U.x, a.U.y) || 1;
    const vLen = Math.hypot(a.V.x, a.V.y) || 1;
    const sU = Math.max((uLen + delta) / uLen, 0.02);
    const sV = Math.max((vLen + delta) / vLen, 0.02);
    return [
      { x: a.cx + a.U.x * sU, y: a.cy + a.U.y * sU },
      { x: a.cx + a.V.x * sV, y: a.cy + a.V.y * sV },
      { x: a.cx - a.U.x * sU, y: a.cy - a.U.y * sU },
      { x: a.cx - a.V.x * sV, y: a.cy - a.V.y * sV },
    ];
  }

  if (!asContour) {
    const n = pts.length;
    const last = closed ? n - 1 : n - 2;
    const i = Math.min(Math.max(Number(edgeIndex) || 0, 0), Math.max(last, 0));
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dy / len, ny = -dx / len;
    const first = { x: a.x + nx * delta, y: a.y + ny * delta };
    if (Number(a.bulge)) first.bulge = Number(a.bulge);
    return [first, { x: b.x + nx * delta, y: b.y + ny * delta }];
  }

  if (!closed) return offsetPath(pts, false, delta);

  const full = getFullCircle(pts);
  if (full) return circleContour(full.cx, full.cy, Math.max(full.r + delta, 1));

  // Положительное значение — наружу: у контура против часовой стрелки
  // «наружу» — справа по ходу.
  const sign = Math.sign(signedArea(pts)) || 1;
  const cand = offsetPath(pts, true, delta * sign);
  if (!cand) return null;
  const candSign = Math.sign(signedArea(cand));
  // Контур не должен выворачиваться наизнанку — такое значение отклоняем.
  if (candSign !== 0 && candSign !== sign) return null;
  return cand;
}

export function reversePolyline(pts) {
  const n = pts.length;
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const q = { x: pts[i].x, y: pts[i].y };
    const prev = pts[i - 1];
    if (prev && Number(prev.bulge)) q.bulge = -Number(prev.bulge);
    out.push(q);
  }
  return out;
}

function joinObjects(a, b, tol) {
  const A = a.points, B = b.points;
  const cases = [
    { aEnd: A[A.length - 1], bEnd: B[0], aRev: false, bRev: false },
    { aEnd: A[A.length - 1], bEnd: B[B.length - 1], aRev: false, bRev: true },
    { aEnd: A[0], bEnd: B[0], aRev: true, bRev: false },
    { aEnd: A[0], bEnd: B[B.length - 1], aRev: true, bRev: true },
  ];
  for (const c of cases) {
    if (Math.hypot(c.aEnd.x - c.bEnd.x, c.aEnd.y - c.bEnd.y) > tol) continue;
    const left = c.aRev ? reversePolyline(A) : A.map(copyContourPoint);
    const right = c.bRev ? reversePolyline(B) : B.map(copyContourPoint);
    // Стык совпадает — вторую точку не дублируем.
    return [...left, ...right.slice(1)];
  }
  return null;
}

// Соединённые общим концом отрезки сливаются в один объект — одна строка списка.
export function mergeTouchingObjects(objects = [], tol = 1) {
  const closed = objects.filter((o) => o.closed || (o.points || []).length < 2);
  let pool = objects.filter((o) => !o.closed && (o.points || []).length >= 2);
  let merged = true;
  while (merged && pool.length > 1) {
    merged = false;
    for (let i = 0; i < pool.length && !merged; i++) {
      for (let j = i + 1; j < pool.length && !merged; j++) {
        const pts = joinObjects(pool[i], pool[j], tol);
        if (!pts) continue;
        const joined = { ...pool[i], points: pts, closed: false };
        pool = pool.filter((_, k) => k !== i && k !== j);
        pool.push(joined);
        merged = true;
      }
    }
  }
  return [...closed, ...pool];
}

// Сколько пар открытых объектов уже соединены общим концом: по этой величине
// видно, создала ли правка новое соединение (тогда строки сливаются) или ничего
// не изменила (разделённый отрезок остаётся двумя строками).
export function countObjectJoints(objects = [], tol = 1) {
  const open = objects.filter((o) => !o.closed && (o.points || []).length >= 2 && !o.hidden);
  let n = 0;
  for (let i = 0; i < open.length; i++) {
    for (let j = i + 1; j < open.length; j++) {
      const A = open[i].points, B = open[j].points;
      const aEnds = [A[0], A[A.length - 1]];
      const bEnds = [B[0], B[B.length - 1]];
      const touched = aEnds.some((p) => bEnds.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= tol));
      if (touched) n += 1;
    }
  }
  return n;
}

// Разделение открытого объекта в выбранной вершине — снова две строки списка.
export function splitObjectAtVertex(obj, vertexIndex) {
  if (!obj || obj.closed) return null;
  const pts = obj.points || [];
  const i = Number(vertexIndex);
  if (!Number.isInteger(i) || i <= 0 || i >= pts.length - 1) return null;
  return [
    makeDrawObject(pts.slice(0, i + 1), { closed: false, color: obj.color }),
    makeDrawObject(pts.slice(i), { closed: false, color: obj.color }),
  ];
}
// Сдвиг точек объекта; дуги (bulge) при сдвиге не меняются.
export function shiftObjectPoints(points, dx, dy) {
  return (points || []).map((p) => ({ ...copyContourPoint(p), x: Math.round((p.x + dx) * 100) / 100, y: Math.round((p.y + dy) * 100) / 100 }));
}

export function moveObjects(objects, ids, dx, dy) {
  const set = new Set(ids);
  return (objects || []).map((o) => (set.has(o.id) ? { ...o, points: shiftObjectPoints(o.points, dx, dy) } : o));
}

// Копии выделенных объектов с шагом: копия k сдвинута на k·(dx, dy).
// Возвращает только новые объекты (цвет, эллипс, видимость — как у оригинала).
export function copyObjectsWithStep(objects, ids, dx, dy, count = 1) {
  const set = new Set(ids);
  const src = (objects || []).filter((o) => set.has(o.id));
  const n = Math.max(1, Math.min(500, Math.round(Number(count) || 1)));
  const out = [];
  for (let k = 1; k <= n; k++) {
    // Копия группы — тоже группа, но своя: оригинал и копия не связаны.
    const regroup = new Map();
    const tag = Math.random().toString(36).slice(2, 7);
    for (const o of src) {
      seq += 1;
      const copy = { ...o, id: `o${seq}_${Math.random().toString(36).slice(2, 7)}`, points: shiftObjectPoints(o.points, k * dx, k * dy), hidden: false };
      // Копия контуров фигуры («2D модель») — новая фигура, не часть исходной.
      delete copy.figId;
      if (o.group) {
        if (!regroup.has(o.group)) regroup.set(o.group, `g${seq}_${tag}`);
        copy.group = regroup.get(o.group);
      }
      out.push(copy);
    }
  }
  return out;
}

// «Смещение → новая фигура»: все замкнутые контуры фигуры/группы смещаются
// относительно материала. grow (наружу) — материал растёт: внешний контур
// больше на d, вырез меньше на d; иначе (внутрь) — наоборот. Контур, который
// при этом исчезает (вырез схлопнулся, деталь тоньше 2d), не попадает в
// результат. Возвращает новые объекты (точки — с дугами).
export function offsetRegionObjects(objects = [], d = 0, grow = true) {
  const list = objects.filter((o) => o && (o.closed || o.ellipse) && !o.hidden && (o.points || []).length >= 2);
  const polys = list.map((o) => objectPolyline({ ...o, closed: true }));
  const areaOf = (p) => Math.abs(signedArea(p)) / 2;
  const inside = (pt, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  // Глубина вложенности: чётная — внешний контур, нечётная — вырез.
  const depth = polys.map((p, i) => polys.filter((q, j) => j !== i && q.length >= 3 && areaOf(q) > areaOf(p) && inside(p[0], q)).length);
  const out = [];
  const dropped = new Set();
  // Сначала большие: если исчез внешний контур — его вырезы тоже не нужны.
  const order = list.map((_, i) => i).sort((a, b) => areaOf(polys[b]) - areaOf(polys[a]));
  for (const i of order) {
    const o = list[i];
    const parentGone = [...dropped].some((k) => areaOf(polys[k]) > areaOf(polys[i]) && inside(polys[i][0], polys[k]));
    if (parentGone) { dropped.add(i); continue; }
    const hole = depth[i] % 2 === 1;
    const delta = grow !== hole ? Math.abs(d) : -Math.abs(d);
    const full = !o.ellipse ? getFullCircle(o.points) : null;
    let pts = null;
    if (full) pts = full.r + delta > 1e-3 ? circleContour(full.cx, full.cy, full.r + delta) : null;
    else pts = offsetObjectPoints({ ...o, closed: true }, delta, "contour");
    if (!pts || pts.length < 2) { dropped.add(i); continue; }
    out.push({ ...o, points: pts });
  }
  return out;
}
