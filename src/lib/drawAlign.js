// Выравнивание в рисовании.
// 1) Умные направляющие: при переносе объекта, правке вершины и рисовании точка
//    или габарит «прилипают» к краям, центрам и вершинам других объектов и листа.
// 2) Кнопки выравнивания и распределения выделенных объектов.
// 3) Выпрямление слегка перекошенных объектов (импорт, скан, AI по фото).
import { objectPolyline } from "./drawObjects";
import { arcPoints, copyContourPoint } from "./contourArcs";
import { fitCurve } from "./fitCurve";
import { pointsCenter, rotatePoints } from "./drawShapes";
import { ellipseAxes, ellipsePolyline, scaleEllipseAxes } from "./drawEllipse";
import { getFullCircle } from "./contourArcs";

const round = (v) => Math.round(v * 100) / 100;

export function objectBox(obj) {
  return pointsCenter(objectPolyline(obj));
}

// Линии, к которым прилипают: края и центры габаритов, вершины объектов, края
// и центр листа. exclude(obj, i) — пропустить объект целиком (i = -1) или вершину.
export function guideTargets(objects = [], { exclude = () => false, sheet = null, maxVertices = 4000 } = {}) {
  const xs = [], ys = [];
  let vertexCount = 0;
  for (const o of objects) {
    if (!o || o.hidden || exclude(o, -1)) continue;
    const b = objectBox(o);
    if (!Number.isFinite(b.minX)) continue;
    xs.push(b.minX, b.x, b.maxX);
    ys.push(b.minY, b.y, b.maxY);
    if (o.ellipse) continue;
    (o.points || []).forEach((p, i) => {
      if (exclude(o, i) || vertexCount >= maxVertices) return;
      vertexCount++;
      xs.push(p.x);
      ys.push(p.y);
    });
  }
  if (sheet && sheet.width > 0 && sheet.height > 0) {
    xs.push(-sheet.width / 2, 0, sheet.width / 2);
    ys.push(-sheet.height / 2, 0, sheet.height / 2);
  }
  return { xs, ys };
}

function nearest(values, targets, tol) {
  let best = null;
  for (const v of values) {
    for (const t of targets) {
      const d = t - v;
      if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: t };
    }
  }
  return best;
}

// Перенос габарита: поправка dx/dy, при которой край или центр габарита совпадёт
// с направляющей, и сами направляющие (gx, gy) для показа.
export function snapBox(box, targets, tol) {
  const sx = nearest([box.minX, box.x, box.maxX], targets.xs, tol);
  const sy = nearest([box.minY, box.y, box.maxY], targets.ys, tol);
  return { dx: sx ? sx.d : 0, dy: sy ? sy.d : 0, gx: sx ? sx.at : null, gy: sy ? sy.at : null };
}

// Точка (вершина, угол рисуемой фигуры): x и y прилипают по отдельности.
export function snapPoint(p, targets, tol) {
  const sx = nearest([p.x], targets.xs, tol);
  const sy = nearest([p.y], targets.ys, tol);
  return { x: sx ? sx.at : p.x, y: sy ? sy.at : p.y, gx: sx ? sx.at : null, gy: sy ? sy.at : null };
}

const moveObject = (o, dx, dy) => ({
  ...o,
  points: o.points.map((p) => ({ ...copyContourPoint(p), x: round(p.x + dx), y: round(p.y + dy) })),
});

// Выравнивание выделенных: mode — left | hcenter | right | top | vcenter | bottom;
// ref — selection (общий габарит), first (первый выделенный) или sheet (лист).
export function alignObjects(objects, ids, mode, ref = "selection", sheet = null) {
  const sel = objects.filter((o) => ids.includes(o.id));
  if (!sel.length) return objects;
  const boxes = new Map(sel.map((o) => [o.id, objectBox(o)]));
  let target;
  if (ref === "sheet" && sheet) {
    target = { minX: -sheet.width / 2, maxX: sheet.width / 2, x: 0, minY: -sheet.height / 2, maxY: sheet.height / 2, y: 0 };
  } else if (ref === "first") {
    target = boxes.get(ids.find((id) => boxes.has(id)));
  } else {
    target = pointsCenter([...boxes.values()].flatMap((b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
  }
  return objects.map((o) => {
    const b = boxes.get(o.id);
    if (!b) return o;
    const dx = mode === "left" ? target.minX - b.minX : mode === "right" ? target.maxX - b.maxX : mode === "hcenter" ? target.x - b.x : 0;
    const dy = mode === "bottom" ? target.minY - b.minY : mode === "top" ? target.maxY - b.maxY : mode === "vcenter" ? target.y - b.y : 0;
    return dx || dy ? moveObject(o, dx, dy) : o;
  });
}

// Распределение по оси x или y. gap = null — равные промежутки между крайними
// объектами (нужно 3 и больше); gap = число — промежуток в мм от первого объекта.
export function distributeObjects(objects, ids, axis = "x", gap = null) {
  const sel = objects.filter((o) => ids.includes(o.id)).map((o) => ({ o, b: objectBox(o) }));
  if (sel.length < 2 || (gap === null && sel.length < 3)) return objects;
  const lo = axis === "x" ? "minX" : "minY", hi = axis === "x" ? "maxX" : "maxY";
  sel.sort((a, b) => a.b[lo] - b.b[lo]);
  const sizes = sel.map((s) => s.b[hi] - s.b[lo]);
  const span = sel[sel.length - 1].b[hi] - sel[0].b[lo];
  const step = gap !== null ? gap : (span - sizes.reduce((s, v) => s + v, 0)) / (sel.length - 1);
  const shifts = new Map();
  let pos = sel[0].b[lo];
  sel.forEach((s, k) => {
    shifts.set(s.o.id, pos - s.b[lo]);
    pos += sizes[k] + step;
  });
  return objects.map((o) => {
    const d = shifts.get(o.id);
    if (!d) return o;
    return axis === "x" ? moveObject(o, d, 0) : moveObject(o, 0, d);
  });
}

// Перекос объекта: угол его самого длинного прямого ребра к ближайшей оси.
export function skewAngle(obj) {
  const pts = obj.points || [];
  // Эллипс: перекос его оси (точки осей задают поворот).
  if (obj.ellipse) {
    const a = ellipseAxes(pts);
    if (!a) return 0;
    let dev = ((Math.atan2(a.U.y, a.U.x) * 180) / Math.PI) % 90;
    if (dev > 45) dev -= 90;
    if (dev < -45) dev += 90;
    return dev;
  }
  const n = pts.length;
  const count = obj.closed ? n : n - 1;
  let best = null;
  for (let i = 0; i < count; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (Number(a.bulge)) continue;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (!best || l > best.l) best = { l, ang: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
  }
  if (!best) return 0;
  let dev = best.ang % 90;
  if (dev > 45) dev -= 90;
  if (dev < -45) dev += 90;
  return dev;
}

// Выпрямление: объект с перекосом до maxDeg поворачивается вокруг своего центра
// так, чтобы его главное ребро стало строго горизонтальным или вертикальным.
export function straightenObjects(objects, ids, maxDeg = 3) {
  let count = 0;
  const out = objects.map((o) => {
    if (!ids.includes(o.id)) return o;
    const dev = skewAngle(o);
    if (Math.abs(dev) < 1e-3 || Math.abs(dev) > maxDeg) return o;
    count++;
    // Эллипс поворачивается вокруг своего центра, остальные — вокруг центра габарита.
    const ax = o.ellipse ? ellipseAxes(o.points) : null;
    const c = ax ? { x: ax.cx, y: ax.cy } : objectBox(o);
    return { ...o, points: rotatePoints(o.points, c, -dev) };
  });
  return { objects: out, count };
}

// Габарит группы объектов (для масштаба: размеры и опорная точка).
export function groupBox(objects, ids) {
  const sel = objects.filter((o) => ids.includes(o.id) && (o.points || []).length);
  if (!sel.length) return null;
  const boxes = sel.map((o) => objectBox(o));
  return pointsCenter(boxes.flatMap((b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
}

// Масштаб: все точки выбранных объектов — от опорной точки в k раз по X и в ky
// по Y (ky не задан — как k). Одинаково по осям — дуги остаются дугами с тем же
// bulge, эллипс — эллипсом. Разный масштаб (без пропорций): дуга становится
// эллиптической, поэтому дуги разбиваются на точки, растягиваются и снова
// собираются в дуги (fitCurve, точность 0,01 мм); повёрнутый эллипс — так же.
// base: "center" — центр общего габарита, "corner" — его левый нижний угол.
export function scaleObjects(objects, ids, k, base = "center", ky = k) {
  const box = groupBox(objects, ids);
  if (!box || !(k > 0) || !(ky > 0) || (k === 1 && ky === 1)) return objects;
  const o0 = base === "corner" ? { x: box.minX, y: box.minY } : { x: box.x, y: box.y };
  const sx = (x) => round(o0.x + (x - o0.x) * k);
  const sy = (y) => round(o0.y + (y - o0.y) * ky);
  const uniform = Math.abs(k - ky) < 1e-12;
  return objects.map((o) => {
    if (!ids.includes(o.id)) return o;
    const pts = o.points || [];
    if (!uniform) {
      // Эллипс и полный круг остаются гладким эллипсом — без узлов.
      if (o.ellipse || (o.closed && getFullCircle(pts))) {
        const c = o.ellipse ? null : getFullCircle(pts);
        const axes = o.ellipse ? pts : [
          { x: c.cx + c.r, y: c.cy }, { x: c.cx, y: c.cy + c.r }, { x: c.cx - c.r, y: c.cy }, { x: c.cx, y: c.cy - c.r },
        ];
        const el = scaleEllipseAxes(axes, k, ky, o0);
        if (el) {
          const tool = pts[0]?.tool;
          return { ...o, closed: true, ellipse: true, points: el.map((p) => ({ x: round(p.x), y: round(p.y), ...(tool ? { tool } : {}) })) };
        }
      }
      const ax = o.ellipse ? ellipseAxes(pts) : null;
      const aligned = ax && (Math.abs(ax.U.y) < 1e-9 || Math.abs(ax.U.x) < 1e-9);
      const arcs = !o.ellipse && pts.some((p) => Number(p.bulge));
      if ((o.ellipse && !aligned) || arcs) {
        const closed = !!o.ellipse || !!o.closed;
        let fitted;
        if (o.ellipse) fitted = fitCurve(ellipsePolyline(pts, 360).map((p) => ({ x: sx(p.x), y: sy(p.y) })), { tol: 0.01, closed: true });
        else {
          // Каждое ребро отдельно: прямые остаются прямыми (с теми же атрибутами
          // точки, например инструментом), дуга — растянутая и снова собранная.
          fitted = [];
          const n = pts.length, last = closed ? n : n - 1;
          for (let i = 0; i < last; i++) {
            const a = pts[i], b = pts[(i + 1) % n];
            const head = { ...copyContourPoint(a), x: sx(a.x), y: sy(a.y) };
            delete head.bulge;
            if (!Number(a.bulge)) { fitted.push(head); continue; }
            const run = fitCurve(arcPoints(a, b, a.bulge, 0.5).map((p) => ({ x: sx(p.x), y: sy(p.y) })), { tol: 0.01, closed: false });
            run.slice(0, -1).forEach((p, j) => fitted.push(j === 0 ? { ...head, ...(p.bulge ? { bulge: p.bulge } : {}) } : p));
          }
          if (!closed) { const z = pts[n - 1]; fitted.push({ ...copyContourPoint(z), x: sx(z.x), y: sy(z.y) }); }
        }
        const out = { ...o, points: fitted };
        delete out.ellipse;
        if (closed) out.closed = true;
        return out;
      }
    }
    return { ...o, points: pts.map((p) => ({ ...copyContourPoint(p), x: sx(p.x), y: sy(p.y) })) };
  });
}

// Размер без пропорций (kx ≠ ky) так, как ждут от детали под резку: контур
// «растягивается» — точки по одну сторону от опорной линии сдвигаются на прирост
// размера, по другую стоят (или каждая сторона на половину — от центра). Прямые
// удлиняются, дуги и скругления сохраняют радиус. Объект из одних дуг (круг,
// отверстие), пересекающий линию, переносится целиком. Растяжение невозможно
// (дуга пересекает линию у сложного контура, сжатие больше расстояния до линии) —
// обычный масштаб scaleObjects. base: "center" | "corner" — опора.
export function resizeObjects(objects, ids, kx, ky = kx, base = "center") {
  const box = groupBox(objects, ids);
  if (!box || !(kx > 0) || !(ky > 0)) return objects;
  if (Math.abs(kx - ky) < 1e-12) return scaleObjects(objects, ids, kx, base, ky);
  const w = box.maxX - box.minX, h = box.maxY - box.minY;
  const dw = w * (kx - 1), dh = h * (ky - 1);
  const corner = base === "corner";
  // Линия растяжения — середина габарита; сдвиг стороны: от центра ±d/2, от угла — d справа/сверху.
  const lx = box.x, ly = box.y, EPS = 1e-6;
  const side = (v, l) => (v > l + EPS ? 1 : v < l - EPS ? -1 : 0);
  const shift = (s, d) => (corner ? (s > 0 ? d : 0) : (s * d) / 2);
  // Сжатие не должно переводить точки через линию.
  const sel = objects.filter((o) => ids.includes(o.id));
  const minGap = (axis, l) => Math.min(Infinity, ...sel.flatMap((o) => (o.points || []).map((p) => Math.abs(p[axis] - l)).filter((g) => g > EPS)));
  const shrinkOk = (d, axis, l) => d >= 0 || (corner ? -d : -d / 2) < minGap(axis, l) - 1e-3;
  if (!shrinkOk(dw, "x", lx) || !shrinkOk(dh, "y", ly)) return scaleObjects(objects, ids, kx, base, ky);
  const allArcs = (o) => (o.points || []).length >= 2 && (o.points || []).every((p, i, a) => (o.closed || i < a.length - 1 ? Number(p.bulge) : true));
  const straddles = (o, axis, l) => {
    const pts = o.points || [];
    for (let i = 0; i < pts.length; i++) {
      if (!Number(pts[i].bulge)) continue;
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const sa = side(a[axis], l), sb = side(b[axis], l);
      if (sa === 0 || sb === 0 || sa !== sb) return true;
    }
    return false;
  };
  const sx = (x) => x + shift(side(x, lx), dw);
  const sy = (y) => y + shift(side(y, ly), dh);
  const rigid = [];
  for (const o of sel) {
    const bad = (dw && (o.ellipse ? side(objectBox(o).minX, lx) !== side(objectBox(o).maxX, lx) : straddles(o, "x", lx)))
      || (dh && (o.ellipse ? side(objectBox(o).minY, ly) !== side(objectBox(o).maxY, ly) : straddles(o, "y", ly)));
    if (!bad) continue;
    const ob = objectBox(o);
    const spans = (dw && ob.maxX - ob.minX >= w - 1e-3) || (dh && ob.maxY - ob.minY >= h - 1e-3);
    if ((o.ellipse || allArcs(o)) && !spans) rigid.push(o.id);
    else return scaleObjects(objects, ids, kx, base, ky);
  }
  return objects.map((o) => {
    if (!ids.includes(o.id)) return o;
    if (rigid.includes(o.id)) {
      const b = objectBox(o);
      const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
      const tx = sx(cx) - cx, ty = sy(cy) - cy;
      return { ...o, points: o.points.map((p) => ({ ...copyContourPoint(p), x: round(p.x + tx), y: round(p.y + ty) })) };
    }
    return { ...o, points: (o.points || []).map((p) => ({ ...copyContourPoint(p), x: round(sx(p.x)), y: round(sy(p.y)) })) };
  });
}
