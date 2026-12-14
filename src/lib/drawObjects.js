// Режим рисования работает не с макетами, а с независимыми объектами: замкнутый
// контур или открытый отрезок (цепочка отрезков). Координаты объектов — сразу в
// общих миллиметрах плана, поэтому переносы и повороты макетов уже учтены.
import { getContours } from "./dxfHoles";
import { circleContour, copyContourPoint, detectCircle, edgePathPoints, getFullCircle, tessellateContour } from "./contourArcs";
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

// Параллельная копия ломаной с дугами: прямые участки сдвигаются по нормали,
// дуги становятся концентрическими (bulge сохраняется — угол дуги тот же).
// На гладких стыках (скругления) точка сдвигается по общей нормали, на углах —
// пересечение смещённых касательных. Положительное значение — вправо по ходу.
function offsetPath(pts, closed, delta) {
  const n = pts.length;
  const segCount = closed ? n : n - 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const inSeg = closed ? (i - 1 + n) % n : i - 1;
    const tIn = inSeg >= 0 ? segTangent(pts[inSeg], pts[(inSeg + 1) % n], true) : null;
    const tOut = i < segCount ? segTangent(p, pts[(i + 1) % n], false) : null;
    const nIn = tIn && { x: tIn.y, y: -tIn.x };
    const nOut = tOut && { x: tOut.y, y: -tOut.x };
    let q;
    if (!tIn || !tOut) {
      const nn = nIn || nOut;
      q = { x: p.x + nn.x * delta, y: p.y + nn.y * delta };
    } else {
      const cross = tIn.x * tOut.y - tIn.y * tOut.x;
      const dot = tIn.x * tOut.x + tIn.y * tOut.y;
      if (Math.abs(cross) < 1e-6) {
        // Гладкий стык (или разворот назад) — сдвиг по нормали.
        const nn = dot > 0 ? nIn : nOut;
        q = { x: p.x + nn.x * delta, y: p.y + nn.y * delta };
      } else {
        const a = { x: p.x + nIn.x * delta, y: p.y + nIn.y * delta };
        const b = { x: p.x + nOut.x * delta, y: p.y + nOut.y * delta };
        const s = ((b.x - a.x) * tOut.y - (b.y - a.y) * tOut.x) / cross;
        q = { x: a.x + tIn.x * s, y: a.y + tIn.y * s };
      }
    }
    out.push({ ...copyContourPoint(p), x: q.x, y: q.y });
  }
  if (!closed && out.length) delete out[out.length - 1].bulge;
  // Дуга не должна выворачиваться (смещение внутрь больше радиуса).
  for (let i = 0; i < segCount; i++) {
    if (!Number(pts[i].bulge)) continue;
    const a = pts[i], b = pts[(i + 1) % n], c = out[i], d = out[(i + 1) % n];
    if ((b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y) <= 0) return null;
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
      if (o.group) {
        if (!regroup.has(o.group)) regroup.set(o.group, `g${seq}_${tag}`);
        copy.group = regroup.get(o.group);
      }
      out.push(copy);
    }
  }
  return out;
}
