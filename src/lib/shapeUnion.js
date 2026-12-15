// «Объединить» (Boolean Union): пересекающиеся контуры сливаются в один, внутренние
// линии пропадают, остаются общий внешний контур и настоящие отверстия.
// Дуги на время расчёта раскладываются мелко (1°), после — снова собираются в дуги.
import { subtractRegions, unionRegions } from "./polygonDifference";
import { area, contains, normalizeRing } from "./polygonRegion";
import { arcFromBulge, arcPoints, circleContour } from "./contourArcs";
import { ellipsePolyline } from "./drawEllipse";
import { figuresToObjects, makeDrawObject } from "./drawObjects";
import { tr } from "@/lib/i18n";

const STEP_DEG = 1;

// Замкнутый контур с дугами (bulge) → плотная ломаная.
export function denseRing(points = []) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const part = Number(a.bulge) ? arcPoints(a, b, a.bulge, STEP_DEG) : [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
    out.push(...part.slice(0, -1));
  }
  return out;
}

function objectRing(obj) {
  return obj.ellipse ? ellipsePolyline(obj.points, 360) : denseRing(obj.points);
}

// Набор замкнутых колец одной детали → области с отверстиями по глубине вложенности:
// чётная глубина — материал, нечётная — отверстие (рамка, кольцо).
export function ringsToRegions(rings) {
  const list = rings.map((r) => normalizeRing(r, true)).filter((r) => r.length >= 3 && Math.abs(area(r)) > 1e-6);
  const depth = list.map((r, i) => list.filter((o, j) => j !== i && Math.abs(area(o)) > Math.abs(area(r)) && contains(r[0], o)).length);
  const regions = list.map((outer, i) => ({ outer, holes: [], depth: depth[i] })).filter((r) => r.depth % 2 === 0);
  list.forEach((ring, i) => {
    if (depth[i] % 2 === 0) return;
    const owner = regions
      .filter((r) => r.depth === depth[i] - 1 && contains(ring[0], r.outer))
      .sort((a, b) => Math.abs(area(a.outer)) - Math.abs(area(b.outer)))[0];
    if (owner) owner.holes.push(normalizeRing(ring, false));
  });
  return regions.map(({ outer, holes }) => ({ outer, holes }));
}

// Окружности дуг исходных контуров: по ним дуги результата восстанавливаются точно.
function sourceCircles(pointLists) {
  const out = [];
  for (const pts of pointLists) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      if (!Number(a.bulge)) continue;
      const arc = arcFromBulge(a, pts[(i + 1) % pts.length], a.bulge);
      if (arc && !out.some((c) => Math.hypot(c.cx - arc.cx, c.cy - arc.cy) < 1e-6 && Math.abs(c.r - arc.r) < 1e-6)) out.push({ cx: arc.cx, cy: arc.cy, r: arc.r });
    }
  }
  return out;
}

const signedAngle = (c, a, b) => {
  let d = Math.atan2(b.y - c.cy, b.x - c.cx) - Math.atan2(a.y - c.cy, a.x - c.cx);
  while (d <= -Math.PI) d += Math.PI * 2;
  while (d > Math.PI) d -= Math.PI * 2;
  return d;
};

// Окружность, на которой лежит ребро разложенной дуги (шаг не больше STEP_DEG).
function edgeCircle(a, b, circles) {
  for (const c of circles) {
    const tol = c.r * 1e-4 + 1e-6;
    if (Math.abs(Math.hypot(a.x - c.cx, a.y - c.cy) - c.r) > tol) continue;
    if (Math.abs(Math.hypot(b.x - c.cx, b.y - c.cy) - c.r) > tol) continue;
    if (Math.abs(signedAngle(c, a, b)) <= ((STEP_DEG + 0.05) * Math.PI) / 180) return c;
  }
  return null;
}

// Ломаная результата → контур с дугами: подряд идущие рёбра одной исходной
// окружности становятся одним ребром с bulge. Прямые рёбра остаются прямыми.
export function rebuildArcs(ring, circles) {
  const n = ring.length;
  if (!circles.length || n < 3) return ring;
  const owner = ring.map((p, i) => edgeCircle(p, ring[(i + 1) % n], circles));
  if (owner.every((c) => c && c === owner[0])) return circleContour(owner[0].cx, owner[0].cy, owner[0].r);
  // Начинаем с вершины, где меняется «хозяин» ребра: дуга не рвётся на шве.
  if (owner.every((c) => !c)) return ring.map((p) => ({ x: p.x, y: p.y }));
  const start = Math.max(0, owner.findIndex((c, i) => c !== owner[(i - 1 + n) % n]));
  const out = [];
  for (let k = 0; k < n;) {
    const i = (start + k) % n;
    const c = owner[i];
    if (!c) {
      out.push({ x: ring[i].x, y: ring[i].y });
      k += 1;
      continue;
    }
    let sweep = 0;
    let len = 0;
    while (k + len < n && owner[(start + k + len) % n] === c) {
      const j = (start + k + len) % n;
      sweep += signedAngle(c, ring[j], ring[(j + 1) % n]);
      len += 1;
    }
    out.push({ x: ring[i].x, y: ring[i].y, bulge: Math.tan(sweep / 4) });
    k += len;
  }
  return out;
}

// Режим рисования: замкнутые объекты сливаются. Возвращает новый список объектов
// или null, если объединять нечего (нужно хотя бы два замкнутых контура).
// keepInner: контур, целиком лежащий внутри другого выделенного (не пересекая его),
// не поглощается, а остаётся внутренним контуром — вырезом детали (как «Combine»).
export function unionDrawObjects(objects = [], ids = [], { keepInner = false, groupBy = null } = {}) {
  const pool = objects.filter((o) => !o.hidden && (o.closed || o.ellipse) && (o.points || []).length >= 2);
  const targets = ids.length ? pool.filter((o) => ids.includes(o.id)) : pool;
  if (targets.length < 2) return null;
  if (groupBy) return unionGrouped(objects, targets, groupBy, keepInner);
  const rings = targets.map((o) => objectRing(o));
  const inner = new Set();
  if (keepInner) {
    targets.forEach((o, i) => {
      if (rings.some((r, j) => j !== i && rings[i].every((p) => contains(p, r)))) inner.add(o.id);
    });
  }
  const outerTargets = targets.filter((o) => !inner.has(o.id));
  const regions = outerTargets.map((o) => ({ outer: normalizeRing(objectRing(o), true), holes: [] })).filter((r) => r.outer.length >= 3);
  const merged = unionRegions(regions);
  const circles = sourceCircles(outerTargets.filter((o) => !o.ellipse).map((o) => o.points));
  const color = targets[0].color || null;
  const made = merged.flatMap((r) => [r.outer, ...r.holes]).map((ring) => makeDrawObject(rebuildArcs(ring, circles), { closed: true, color }));
  for (const o of targets) if (inner.has(o.id)) made.push(makeDrawObject(o.points, { closed: true, color: o.color || color, ellipse: !!o.ellipse }));
  const used = new Set(targets.map((o) => o.id));
  const first = objects.findIndex((o) => used.has(o.id));
  const rest = objects.filter((o) => !used.has(o.id));
  rest.splice(Math.min(first, rest.length), 0, ...made);
  return { objects: rest, created: made.map((o) => o.id), count: merged.length };
}

// «2D модель»: объединяются фигуры, а не отдельные контуры. Контуры одной
// фигуры — её области (рамка: внешний + вырез). Фигура, целиком лежащая в
// материале другой, становится её вырезом (keepInner), остальные сливаются.
function unionGrouped(objects, targets, groupBy, keepInner) {
  const keys = [...new Set(targets.map(groupBy))];
  if (keys.length < 2) return null;
  const groups = keys.map((k) => ringsToRegions(targets.filter((o) => groupBy(o) === k).map(objectRing)));
  const inMaterial = (ring, regs) => regs.some((r) => ring.every((p) => contains(p, r.outer)) && !r.holes.some((h) => ring.some((p) => contains(p, h))));
  const insider = groups.map((regs, i) => keepInner && regs.length > 0
    && groups.some((other, j) => j !== i && regs.every((r) => inMaterial(r.outer, other))));
  const merged = unionRegions(groups.filter((_, i) => !insider[i]).flat());
  groups.forEach((regs, i) => {
    if (!insider[i]) return;
    for (const r of regs) {
      const host = merged.find((m) => r.outer.every((p) => contains(p, m.outer)));
      if (host) host.holes.push(normalizeRing(r.outer, false));
      // Вырезы вложенной фигуры — снова материал (островки).
      for (const h of r.holes) merged.push({ outer: normalizeRing(h, true), holes: [] });
    }
  });
  const circles = sourceCircles(targets.filter((o) => !o.ellipse).map((o) => o.points));
  const color = targets[0].color || null;
  const made = merged.flatMap((r) => [r.outer, ...r.holes]).map((ring) => makeDrawObject(rebuildArcs(ring, circles), { closed: true, color }));
  if (!made.length) return null;
  const used = new Set(targets.map((o) => o.id));
  const first = objects.findIndex((o) => used.has(o.id));
  const rest = objects.filter((o) => !used.has(o.id));
  rest.splice(Math.min(first, rest.length), 0, ...made);
  return { objects: rest, created: made.map((o) => o.id), count: merged.length };
}

// Макет в общих миллиметрах плана: области с отверстиями.
function figureObjects(figure) {
  const objects = figuresToObjects([figure]);
  if (!objects.length) throw new Error(tr("У фигуры нет контура"));
  if (objects.some((o) => !o.closed && !o.ellipse)) throw new Error(tr("Объединять можно только замкнутые фигуры"));
  return objects;
}

export function figureWorldRegions(figure) {
  return ringsToRegions(figureObjects(figure).map(objectRing));
}

// AI и макеты: фигуры объединяются в одну фигуру custom. Контур центрируется,
// положение задаётся переносом — так фигура двигается как обычная.
export function unionFigures(figures = []) {
  if (figures.length < 2) throw new Error(tr("Для объединения нужно минимум две фигуры"));
  const objects = figures.map(figureObjects);
  const merged = unionRegions(objects.flatMap((list) => ringsToRegions(list.map(objectRing))));
  const circles = sourceCircles(objects.flat().filter((o) => !o.ellipse).map((o) => o.points));
  if (!merged.length) throw new Error(tr("Объединение не дало контура"));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of merged.flatMap((r) => r.outer)) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const cx = Math.round(((minX + maxX) / 2) * 1000) / 1000;
  const cy = Math.round(((minY + maxY) / 2) * 1000) / 1000;
  const shift = (ring) => rebuildArcs(ring, circles).map((p) => ({ ...p, x: p.x - cx, y: p.y - cy }));
  return {
    polygons: merged.map((r) => ({ outer: shift(r.outer), holes: r.holes.map(shift) })),
    transform: { offsetX: cx, offsetY: cy, angle: 0 },
    pieces: merged.length,
  };
}

// Fiqurda dəlik/kəsik: dairə {shape:"circle", x, y, diameter} və ya düzbucaqlı
// {shape:"rect", x, y, width, height}. x, y — fiqurun sərhəd qutusunun mərkəzindən (mm,
// fiqurun öz koordinatlarında, dönmədən əvvəl). Nəticə custom fiqurun konturlarıdır;
// fiqurun yeri, dönməsi və rəngi dəyişmir.
export function cutHolesInFigure(figure, holes = []) {
  const local = { ...figure, transform: { offsetX: 0, offsetY: 0, angle: 0 } };
  const objects = figureObjects(local);
  const regions = ringsToRegions(objects.map(objectRing));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of regions.flatMap((r) => r.outer)) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const cutters = [];
  const extraCircles = [];
  for (const h of holes) {
    const x = mx + (Number(h.x) || 0), y = my + (Number(h.y) || 0);
    if (h.shape === "rect") {
      const w = Number(h.width) / 2, hh = Number(h.height) / 2;
      cutters.push({ outer: normalizeRing([{ x: x - w, y: y - hh }, { x: x + w, y: y - hh }, { x: x + w, y: y + hh }, { x: x - w, y: y + hh }], true), holes: [] });
    } else {
      const r = Number(h.diameter) / 2;
      const ring = circleContour(x, y, r);
      extraCircles.push({ cx: x, cy: y, r });
      cutters.push({ outer: normalizeRing(denseRing(ring), true), holes: [] });
    }
  }
  const result = subtractRegions(regions, cutters);
  if (!result.length) throw new Error(tr("После выреза от фигуры ничего не осталось"));
  const circles = [...sourceCircles(objects.filter((o) => !o.ellipse).map((o) => o.points)), ...extraCircles];
  return result.map((r) => ({ outer: rebuildArcs(r.outer, circles), holes: r.holes.map((h) => rebuildArcs(h, circles)) }));
}

// Fiqurun öz sərhəd qutusu (dönmədən əvvəl): bərabər bölmə üçün.
export function figureLocalBox(figure) {
  const objects = figureObjects({ ...figure, transform: { offsetX: 0, offsetY: 0, angle: 0 } });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of objects.flatMap(objectRing)) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
}
