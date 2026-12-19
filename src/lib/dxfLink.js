// «2D модель» с инструментами рисования: контуры фигур временно становятся
// объектами рисунка (у каждого — figId своей фигуры). Правка объектов сразу
// переносится в фигуры: меняется только контур и положение, остальные настройки
// фигуры (отверстия, деление, инструменты, цвет) остаются. Дуги (bulge) и
// инструменты рёбер (point.tool) сохраняются — контур не дробится на отрезки.
import { plainData } from "./edgeNotches";
import { figuresToObjects, objectPolyline } from "./drawObjects";
import { pointInPolygon } from "./dxfSplit";
import { tr } from "@/lib/i18n";

const round = (v) => Math.round(v * 1000) / 1000;

const signedArea = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
};

// Фигуры → объекты рисунка с figId.
// Лента (зигзаг, змейка) приходит двумя открытыми краями — собираем их в один
// замкнутый контур с торцами, как в DXF: есть площадь, правка и масштаб.
function closeBand(objs) {
  if (objs.length !== 2 || objs.some((o) => o.closed)) return objs;
  const [a, b] = objs;
  const pts = [...a.points.map((p) => ({ ...p })), ...b.points.map((p) => ({ ...p }))];
  delete pts[a.points.length - 1].bulge;
  delete pts[pts.length - 1].bulge;
  return [{ ...a, points: pts, closed: true }];
}

export function figureLinkObjects(figures = []) {
  // Правка контуров — по исходному контуру (выемки отверстий на краю не запекаются).
  // Контуры одной фигуры — одна группа: фигура выделяется и двигается целиком
  // (вырез не утаскивается отдельно); узлы правятся своими инструментами.
  return figures.flatMap((f) => {
    const objs = closeBand(figuresToObjects([f.data && f.data.edge_notches ? { ...f, data: plainData(f.data) } : f]));
    const group = objs.length > 1 ? `lf${f.id}` : undefined;
    return objs.map((o) => ({ ...o, figId: f.id, ...(group ? { group } : {}) }));
  });
}

// Точки объекта для контура фигуры: эллипс — ломаной, остальное — как есть
// (с дугами и инструментами рёбер).
const ringPoints = (o) => (o.ellipse
  ? objectPolyline(o).map((p) => ({ x: p.x, y: p.y, ...(o.points?.[0]?.tool ? { tool: o.points[0].tool } : {}) }))
  : (o.points || []).map((p) => ({ ...p })));

// Замкнутые объекты → области: чётная вложенность — внешний контур, нечётная —
// отверстие ближайшего внешнего. ids — объекты, из которых собрана область.
export function objectsToPolygons(objects = []) {
  const rings = objects
    // Окружность — две точки с дугами: тоже замкнутый контур.
    .filter((o) => o && o.closed && !o.hidden && (o.points || []).length >= (o.ellipse || (o.points || []).some((p) => Number(p.bulge)) ? 2 : 3))
    .map((o) => {
      const poly = objectPolyline(o);
      return { o, poly, area: Math.abs(signedArea(poly)) };
    })
    .filter((r) => r.area > 1e-6)
    .sort((a, b) => b.area - a.area);
  const depth = rings.map(() => 0), parent = rings.map(() => -1);
  for (let i = 0; i < rings.length; i++) {
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(rings[i].poly[0], rings[j].poly)) { parent[i] = j; depth[i] = depth[j] + 1; break; }
    }
  }
  const out = [], regionOf = rings.map(() => -1);
  rings.forEach((r, i) => {
    if (depth[i] % 2 === 0) {
      regionOf[i] = out.length;
      out.push({ outer: ringPoints(r.o), outerPoly: r.poly, holes: [], ids: [r.o.id], color: r.o.color || null });
    } else if (parent[i] >= 0 && regionOf[parent[i]] >= 0) {
      const reg = out[regionOf[parent[i]]];
      reg.holes.push(ringPoints(r.o));
      reg.ids.push(r.o.id);
      regionOf[i] = -1;
    }
  });
  return out;
}

// Область → контур фигуры вокруг центра габарита + положение.
export function polygonToContour(region) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of region.outerPoly) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const cx = round((minX + maxX) / 2), cy = round((minY + maxY) / 2);
  const shift = (pts) => pts.map((p) => ({ ...p, x: round(p.x - cx), y: round(p.y - cy) }));
  return {
    custom_contour: { polygons: [{ outer: shift(region.outer), holes: region.holes.map(shift) }] },
    transform: { offsetX: cx, offsetY: cy, angle: 0 },
  };
}

const sameList = (a = [], b = []) => a.length === b.length && a.every((o, i) => o === b[i]);
const groupBy = (objs) => {
  const m = new Map();
  for (const o of objs) {
    if (o.figId == null) continue;
    if (!m.has(o.figId)) m.set(o.figId, []);
    m.get(o.figId).push(o);
  }
  return m;
};

// Перенести правку объектов в фигуры.
// prevObjects — объекты на момент прошлой синхронизации, objects — сейчас.
// newFigure(contour, base) — новая фигура (настройки от base).
// → { figures, objects } (objects — с проставленными figId у новых фигур).
export function syncLinkedFigures(figures, prevObjects, objects, { newFigure, base = null }) {
  const cur = groupBy(objects), prev = groupBy(prevObjects || []);
  const retag = new Map(); // id объекта → figId
  const next = [];
  let changed = false;
  const placeholder = (f) => f.data?.construction_type === "custom" && !(f.data.custom_contour?.polygons || []).length;
  for (const f of figures) {
    const list = cur.get(f.id) || [];
    if (sameList(list, prev.get(f.id))) { next.push(f); continue; }
    changed = true;
    if (!list.length) continue; // все контуры удалены — фигуры нет
    const regions = objectsToPolygons(list);
    if (!regions.length) { next.push(f); continue; } // остались незамкнутые линии
    // Фигура из нескольких областей (после «Объединить» и т.п.) остаётся одной
    // фигурой при любой правке — разделить её можно только «Разгруппировать».
    // combined — фигура собрана «Объединить»: «Разгруппировать» разбирает её на
    // исходные контуры, в том числе вырезы.
    const combined = list.some((o) => o.keepParts) || !!f.data?.combined;
    // Новый объект — со своим именем «Объединение» (один раз, переименование не трогаем).
    const fresh = combined && !f.data?.combined;
    const mark = (fig) => (combined && fig ? { ...fig, data: { ...fig.data, combined: true, ...(fresh ? { model: tr("Объединение"), name: tr("Объединение") } : {}) } } : fig);
    if (regions.length > 1 && (list.some((o) => o.keepParts) || (f.data?.custom_contour?.polygons || []).length > 1)) {
      const asOne = mark(figureAsCustom(f, undefined, list));
      if (asOne) { next.push(asOne); continue; }
    }
    regions.forEach((r, i) => {
      const c = polygonToContour(r);
      if (i === 0) {
        next.push(mark({ ...f, data: { ...f.data, construction_type: "custom", custom_contour: c.custom_contour, side_lengths: [], angles: [] }, transform: c.transform }));
      } else {
        const nf = newFigure(c, f);
        next.push(nf);
        r.ids.forEach((id) => retag.set(id, nf.id));
      }
    });
  }
  // Новые замкнутые объекты (без фигуры) — новые фигуры.
  const loose = objects.filter((o) => o.figId == null || !figures.some((f) => f.id === o.figId));
  const looseRegions = objectsToPolygons(loose);
  if (looseRegions.length) {
    changed = true;
    for (const r of looseRegions) {
      const nf = newFigure(polygonToContour(r), base);
      next.push(nf);
      r.ids.forEach((id) => retag.set(id, nf.id));
    }
  }
  if (!changed) return { figures, objects };
  // Заглушка пустого листа уступает место настоящим фигурам.
  const real = next.filter((f) => !placeholder(f));
  const outFigures = real.length ? real : next;
  const outObjects = retag.size ? objects.map((o) => (retag.has(o.id) ? { ...o, figId: retag.get(o.id) } : o)) : objects;
  return { figures: outFigures, objects: outObjects };
}

// Фигура → та же фигура с произвольным контуром (дуги и инструменты рёбер
// сохраняются). mapPoint — преобразование точек листа (масштаб и т.п.).
// Остальные области — в координатах первой. null — замкнутого контура нет.
// objs — уже преобразованные объекты контура этой фигуры (вместо mapPoint).
export function figureAsCustom(figure, mapPoint = (p) => p, objs = null) {
  objs = objs || figureLinkObjects([figure]).map((o) => ({ ...o, points: o.points.map((p) => ({ ...p, ...mapPoint(p) })) }));
  const regions = objectsToPolygons(objs);
  if (!regions.length) return null;
  const first = polygonToContour(regions[0]);
  const polygons = regions.map((r, i) => {
    const c = polygonToContour(r);
    const pg = c.custom_contour.polygons[0];
    if (!i) return pg;
    const dx = c.transform.offsetX - first.transform.offsetX, dy = c.transform.offsetY - first.transform.offsetY;
    const sh = (pts) => pts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
    return { outer: sh(pg.outer), holes: pg.holes.map(sh) };
  });
  return { ...figure, data: { ...figure.data, construction_type: "custom", custom_contour: { polygons }, side_lengths: [], angles: [] }, transform: first.transform };
}

// Типы фигур со своим параметром «Скругление углов» (rounded_corners).
export const PARAM_ROUNDING = (data) => data?.construction_type !== "custom"
  && !["zigzag", "snake", "double_sided", "ovoid", "circle", "ring", "ellipse"].includes(data?.construction_type);
