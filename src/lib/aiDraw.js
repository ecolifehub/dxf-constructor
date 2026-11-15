// AI в режиме «Рисование»: модель видит нарисованные объекты (номер, вид, размеры)
// и меняет их действиями draw_*. Координаты — мм плана: центр рабочей плоскости 0,0,
// Y вверх. Ответ модели — недоверенные данные: всё проверяется здесь.
import { makeDrawObject, objectBounds, objectPolyline, objectSegmentLengths } from "@/lib/drawObjects";
import { circleContour, getFullCircle } from "@/lib/contourArcs";
import { ellipseAxes, ellipseAxisPoints } from "@/lib/drawEllipse";
import { tr } from "@/lib/i18n";
import { applyKnife, knifeById } from "@/lib/cutTools";

const MAX_MM = 100000;
const MAX_POINTS = 2000;
const MAX_CONTEXT = 14000;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const SHAPES = ["rect", "circle", "ellipse", "slot", "polyline"];

const isNumber = (v, min = -MAX_MM, max = MAX_MM) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const optional = (v, check) => v === undefined || check(v);
const r1 = (v) => Math.round(v * 10) / 10 + 0;

// Прямоугольник: 4 прямые вершины с прямыми углами.
function rectInfo(obj) {
  const p = obj.points;
  if (!obj.closed || obj.ellipse || p.length !== 4 || p.some((q) => q.bulge)) return null;
  for (let i = 0; i < 4; i++) {
    const a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4];
    const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu < 1e-6 || lv < 1e-6 || Math.abs(ux * vx + uy * vy) / (lu * lv) > 1e-3) return null;
  }
  const width = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);
  const height = Math.hypot(p[2].x - p[1].x, p[2].y - p[1].y);
  let angle = (Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180) / Math.PI;
  angle = ((angle % 180) + 180) % 180;
  // Ширина — вдоль оси, ближайшей к горизонтали.
  if (angle > 45 && angle < 135) return { cx: (p[0].x + p[2].x) / 2, cy: (p[0].y + p[2].y) / 2, width: height, height: width, angle: angle - 90 };
  return { cx: (p[0].x + p[2].x) / 2, cy: (p[0].y + p[2].y) / 2, width, height, angle: angle > 90 ? angle - 180 : angle };
}

function rectPoints(cx, cy, w, h, angle = 0) {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => ({ x: cx + x * c - y * s, y: cy + x * s + y * c }));
}

// Паз (овал с прямыми сторонами, «стадион»): две параллельные равные прямые и
// две полуокружности. Задаётся общей длиной, диаметром (шириной) и углом.
function slotInfo(obj) {
  const p = obj.points;
  if (!obj.closed || obj.ellipse || p.length !== 4) return null;
  const arc = (i) => Math.abs(Math.abs(Number(p[i].bulge) || 0) - 1) < 1e-3;
  const line = (i) => !Number(p[i].bulge);
  const s = line(0) && arc(1) && line(2) && arc(3) ? 0 : arc(0) && line(1) && arc(2) && line(3) ? 1 : -1;
  if (s < 0) return null;
  const a = p[s], b = p[(s + 1) % 4], c = p[(s + 2) % 4], d = p[(s + 3) % 4];
  const straight = Math.hypot(b.x - a.x, b.y - a.y);
  const straight2 = Math.hypot(d.x - c.x, d.y - c.y);
  const diameter = Math.hypot(c.x - b.x, c.y - b.y);
  const diameter2 = Math.hypot(a.x - d.x, a.y - d.y);
  if (straight < 1e-6 || Math.abs(straight - straight2) > 1e-3 * Math.max(1, straight) || Math.abs(diameter - diameter2) > 1e-3 * Math.max(1, diameter)) return null;
  const ux = (b.x - a.x) / straight, uy = (b.y - a.y) / straight;
  if (Math.abs(ux * (c.x - b.x) + uy * (c.y - b.y)) > 1e-3 * Math.max(1, diameter)) return null;
  let angle = (Math.atan2(uy, ux) * 180) / Math.PI;
  angle = ((angle % 180) + 180) % 180;
  if (angle > 90) angle -= 180;
  return { cx: (a.x + b.x + c.x + d.x) / 4, cy: (a.y + b.y + c.y + d.y) / 4, length: straight + diameter, diameter, angle };
}

function slotPoints(cx, cy, length, diameter, angle = 0) {
  const r = diameter / 2, h = Math.max(length / 2 - r, 0.001);
  const t = (angle * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  const at = (x, y, bulge) => ({ x: cx + x * c - y * s, y: cy + x * s + y * c, bulge });
  return [at(-h, -r), at(h, -r, 1), at(h, r), at(-h, r, 1)].map((q) => (q.bulge ? q : { x: q.x, y: q.y }));
}

// Описание объекта для модели.
export function describeDrawObject(obj, i) {
  const b = objectBounds(obj);
  const base = { index: i + 1, color: obj.color || undefined, knife: obj.tool || undefined, knifeAngle: obj.tool === "bevel" ? obj.angle : undefined, hidden: obj.hidden || undefined, bounds: { minX: r1(b.minX), minY: r1(b.minY), maxX: r1(b.maxX), maxY: r1(b.maxY) } };
  const circle = obj.closed ? getFullCircle(obj.points) : null;
  if (circle) return { ...base, kind: "circle", x: r1(circle.cx), y: r1(circle.cy), diameter: r1(circle.r * 2), radius: r1(circle.r) };
  if (obj.ellipse) {
    const e = ellipseAxes(obj.points);
    if (e) return { ...base, kind: "ellipse", x: r1(e.cx), y: r1(e.cy), rx: r1(e.rx), ry: r1(e.ry) };
  }
  const slot = slotInfo(obj);
  if (slot) return { ...base, kind: "slot", x: r1(slot.cx), y: r1(slot.cy), length: r1(slot.length), straight: r1(slot.length - slot.diameter), diameter: r1(slot.diameter), radius: r1(slot.diameter / 2), angle: r1(slot.angle) || undefined };
  const rect = rectInfo(obj);
  if (rect) return { ...base, kind: "rect", x: r1(rect.cx), y: r1(rect.cy), width: r1(rect.width), height: r1(rect.height), angle: r1(rect.angle) || undefined };
  const out = { ...base, kind: obj.closed ? "contour" : (obj.points.length === 2 && !obj.points[0].bulge ? "line" : "polyline"), closed: obj.closed };
  if (obj.points.length <= 80) {
    out.points = obj.points.map((p) => (p.bulge ? { x: r1(p.x), y: r1(p.y), bulge: Math.round(p.bulge * 10000) / 10000 } : { x: r1(p.x), y: r1(p.y) }));
    out.segmentLengths = objectSegmentLengths(obj).map(r1);
  }
  if (out.kind === "line") out.length = r1(Math.hypot(obj.points[1].x - obj.points[0].x, obj.points[1].y - obj.points[0].y));
  return out;
}

export function buildDrawContext(objects = [], selectedIds = []) {
  const list = objects.slice(0, 150);
  const described = list.map(describeDrawObject);
  // Контекст на сервере ограничен: у самых длинных объектов точки убираются
  // (остаются вид и габарит), пока описание не станет коротким.
  const bySize = described.filter((o) => o.points).sort((a, b) => b.points.length - a.points.length);
  while (JSON.stringify(described).length > MAX_CONTEXT && bySize.length) {
    const o = bySize.shift();
    delete o.points;
    delete o.segmentLengths;
  }
  return {
    objects: described,
    selected: list.map((o, i) => (selectedIds.includes(o.id) ? i + 1 : null)).filter(Boolean),
    total: objects.length,
  };
}

function cleanPoints(raw) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_POINTS) return null;
  const out = [];
  for (const p of raw) {
    if (!p || !isNumber(p.x) || !isNumber(p.y) || !optional(p.bulge, (b) => isNumber(b, -10, 10))) return null;
    out.push(p.bulge ? { x: p.x, y: p.y, bulge: p.bulge } : { x: p.x, y: p.y });
  }
  return out;
}

const isIdx = (v) => Number.isInteger(v) && v >= 1 && v <= 1000;

// Нож в ответе модели: {tool: straight|bevel|vgroove|ref|none, angle, t, r}.
function cleanKnife(raw) {
  if (!raw || typeof raw !== "object") return null;
  const tool = raw.tool === "none" ? "" : raw.tool;
  if (tool !== "" && !knifeById(tool)) return null;
  if (![raw.angle, raw.t, raw.r].every((v) => optional(v, (n) => isNumber(n, 0, 90)))) return null;
  return { tool, angle: raw.angle, t: raw.t ?? 12, r: raw.r ?? 1, lean: ["L", "R", "in", "out"].includes(raw.lean) ? raw.lean : undefined };
}

export function cleanDrawAction(raw) {
  const action = cleanDrawBase(raw);
  if (action && action.type === "draw_add" && raw.knife !== undefined) {
    const knife = cleanKnife(raw.knife);
    if (!knife) return null;
    action.knife = knife;
  }
  return action;
}

function cleanDrawBase(raw) {
  const { type } = raw;
  switch (type) {
    case "draw_add": {
      const shape = raw.shape;
      if (!SHAPES.includes(shape) || !optional(raw.color, (c) => COLOR.test(c))) return null;
      if (![raw.x, raw.y].every((v) => optional(v, isNumber)) || !optional(raw.angle, (a) => isNumber(a, -3600, 3600))) return null;
      const common = { type, shape, color: raw.color, x: raw.x || 0, y: raw.y || 0 };
      if (shape === "rect") return isNumber(raw.width, 0.1) && isNumber(raw.height, 0.1) ? { ...common, width: raw.width, height: raw.height, angle: raw.angle || 0 } : null;
      if (shape === "circle") {
        const diameter = raw.diameter ?? (isNumber(raw.radius, 0.05) ? raw.radius * 2 : undefined);
        return isNumber(diameter, 0.1) ? { ...common, diameter } : null;
      }
      if (shape === "slot") {
        // Паз можно задать общей длиной или длиной прямой части, диаметром или радиусом.
        if (![raw.length, raw.straight, raw.diameter, raw.radius].every((v) => optional(v, (n) => isNumber(n, 0.1)))) return null;
        const diameter = raw.diameter ?? (raw.radius !== undefined ? raw.radius * 2 : undefined);
        const length = raw.length ?? (raw.straight !== undefined && diameter !== undefined ? raw.straight + diameter : undefined);
        return length !== undefined && diameter !== undefined && length > diameter ? { ...common, length, diameter, angle: raw.angle || 0 } : null;
      }
      if (shape === "ellipse") return isNumber(raw.rx, 0.1) && isNumber(raw.ry, 0.1) ? { ...common, rx: raw.rx, ry: raw.ry } : null;
      const points = cleanPoints(raw.points);
      if (!points || (raw.closed && points.length < 3 && !points.every((p) => p.bulge))) return null;
      return { type, shape, color: raw.color, points, closed: raw.closed === true };
    }
    case "draw_resize": {
      if (!isIdx(raw.index)) return null;
      const out = { type, index: raw.index };
      for (const key of ["width", "height", "diameter", "radius", "rx", "ry", "length", "straight"]) {
        if (raw[key] === undefined) continue;
        if (!isNumber(raw[key], 0.1)) return null;
        out[key] = raw[key];
      }
      if (raw.anchor !== undefined) {
        if (!["center", "start", "left", "right", "top", "bottom"].includes(raw.anchor)) return null;
        out.anchor = raw.anchor;
      }
      return Object.keys(out).some((k) => ["width", "height", "diameter", "radius", "rx", "ry", "length", "straight"].includes(k)) ? out : null;
    }
    case "draw_move": {
      if (!isIdx(raw.index)) return null;
      if (![raw.x, raw.y, raw.dx, raw.dy].every((v) => optional(v, isNumber)) || !optional(raw.rotate, (a) => isNumber(a, -3600, 3600))) return null;
      if ([raw.x, raw.y, raw.dx, raw.dy, raw.rotate].every((v) => v === undefined)) return null;
      return { type, index: raw.index, x: raw.x, y: raw.y, dx: raw.dx, dy: raw.dy, rotate: raw.rotate };
    }
    case "draw_replace": {
      if (!isIdx(raw.index)) return null;
      const points = cleanPoints(raw.points);
      if (!points || typeof raw.closed !== "boolean") return null;
      return { type, index: raw.index, points, closed: raw.closed };
    }
    case "draw_delete":
      return isIdx(raw.index) ? { type, index: raw.index } : null;
    case "draw_color":
      return isIdx(raw.index) && COLOR.test(raw.color) ? { type, index: raw.index, color: raw.color } : null;
    case "draw_knife": {
      const knife = cleanKnife(raw);
      const indices = Array.isArray(raw.indices) ? raw.indices : [raw.index];
      if (!knife || !indices.length || indices.length > 200 || !indices.every(isIdx)) return null;
      return { type, indices, knife };
    }
    case "draw_clear":
      return { type };
    default:
      return null;
  }
}

export function describeDrawAction(action) {
  const n = action.index ? ` №${action.index}` : "";
  const sizes = ["width", "height", "diameter", "radius", "rx", "ry", "length", "straight"]
    .filter((k) => action[k] !== undefined)
    .map((k) => (k === "diameter" ? `Ø${action[k]}` : k === "radius" ? `R${action[k]}` : `${{ width: tr("ширина"), height: tr("высота"), rx: "Rx", ry: "Ry", length: tr("длина"), straight: tr("прямая часть") }[k]} ${action[k]}`))
    .join(", ");
  switch (action.type) {
    case "draw_add": {
      const what = { rect: tr("Прямоугольник"), circle: tr("Окружность"), ellipse: tr("Эллипс"), slot: tr("Паз (овал)"), polyline: action.closed ? tr("Контур") : tr("Отрезок") }[action.shape];
      const size = action.shape === "rect" ? ` ${action.width}×${action.height}` : action.shape === "slot" ? ` ${action.length}×Ø${action.diameter}` : action.shape === "circle" ? ` Ø${action.diameter}` : action.shape === "ellipse" ? ` ${action.rx * 2}×${action.ry * 2}` : "";
      return `${tr("Нарисовать")}: ${what}${size}`;
    }
    case "draw_resize": return `${tr("Размер объекта")}${n}: ${sizes} ${tr("мм")}`;
    case "draw_move": return `${tr("Переместить объект")}${n}`;
    case "draw_replace": return `${tr("Изменить форму объекта")}${n}`;
    case "draw_delete": return `${tr("Удалить объект")}${n}`;
    case "draw_color": return `${tr("Цвет объекта")}${n}`;
    case "draw_knife": return `${tr("Нож")}: ${action.knife.tool ? tr((knifeById(action.knife.tool) || {}).label) : tr("Обычный")} (${action.indices.join(", ")})`;
    case "draw_clear": return tr("Очистить рисунок");
    default: return action.type;
  }
}

function pick(objects, index) {
  const obj = objects[index - 1];
  if (!obj) throw new Error(`${tr("Объект не найден")}: ${index}`);
  return obj;
}

const replaceAt = (objects, index, obj) => objects.map((o, i) => (i === index - 1 ? obj : o));
const withPoints = (obj, points, closed = obj.closed) => ({ ...obj, points, closed });

function boxCenter(obj) {
  const b = objectBounds(obj);
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, b };
}

// Масштаб по осям с опорой: дуги при неравном масштабе раскладываются в ломаную
// (makeDrawObject снова соберёт их в дуги, где это возможно).
function scaleObject(obj, sx, sy, ox, oy) {
  let pts = obj.points;
  const uniform = Math.abs(sx - sy) < 1e-9;
  if (!uniform && pts.some((p) => p.bulge)) pts = objectPolyline(obj);
  const scaled = pts.map((p) => {
    const q = { x: ox + (p.x - ox) * sx, y: oy + (p.y - oy) * sy };
    if (uniform && p.bulge) q.bulge = p.bulge;
    return q;
  });
  if (!uniform && obj.points.some((p) => p.bulge)) {
    const rebuilt = makeDrawObject(scaled, { closed: obj.closed, color: obj.color });
    return { ...obj, points: rebuilt.points };
  }
  return withPoints(obj, scaled);
}

function anchorPoint(b, anchor) {
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  switch (anchor) {
    case "left": return { x: b.minX, y: cy };
    case "right": return { x: b.maxX, y: cy };
    case "top": return { x: cx, y: b.maxY };
    case "bottom": return { x: cx, y: b.minY };
    default: return { x: cx, y: cy };
  }
}

function resize(obj, action) {
  const circle = obj.closed ? getFullCircle(obj.points) : null;
  if (circle) {
    const d = action.diameter ?? (action.radius !== undefined ? action.radius * 2 : undefined) ?? action.width ?? action.height;
    if (!d) throw new Error(tr("Для окружности укажите диаметр"));
    return withPoints(obj, circleContour(circle.cx, circle.cy, d / 2));
  }
  if (obj.ellipse) {
    const e = ellipseAxes(obj.points);
    const rx = action.rx ?? (action.width ? action.width / 2 : e.rx);
    const ry = action.ry ?? (action.height ? action.height / 2 : e.ry);
    const ux = e.U.x / (e.rx || 1), uy = e.U.y / (e.rx || 1), vx = e.V.x / (e.ry || 1), vy = e.V.y / (e.ry || 1);
    return withPoints(obj, [
      { x: e.cx + ux * rx, y: e.cy + uy * rx },
      { x: e.cx + vx * ry, y: e.cy + vy * ry },
      { x: e.cx - ux * rx, y: e.cy - uy * rx },
      { x: e.cx - vx * ry, y: e.cy - vy * ry },
    ]);
  }
  const slot = slotInfo(obj);
  if (slot) {
    // width/height — по осям листа: у горизонтального паза ширина — это длина.
    const horizontal = Math.abs(slot.angle) <= 45;
    const diameter = action.diameter ?? (action.radius !== undefined ? action.radius * 2 : undefined) ?? (horizontal ? action.height : action.width) ?? slot.diameter;
    const length = action.length ?? (action.straight !== undefined ? action.straight + diameter : undefined) ?? (horizontal ? action.width : action.height) ?? (slot.length - slot.diameter + diameter);
    if (length <= diameter) throw new Error(tr("Длина паза должна быть больше его диаметра"));
    return withPoints(obj, slotPoints(slot.cx, slot.cy, length, diameter, slot.angle));
  }
  const rect = rectInfo(obj);
  if (rect) {
    const w = action.width ?? rect.width, h = action.height ?? rect.height;
    let { cx, cy } = rect;
    // Опора: сторона, которая остаётся на месте (для не повёрнутого прямоугольника).
    if (Math.abs(rect.angle) < 1e-6) {
      if (action.anchor === "left") cx = rect.cx - rect.width / 2 + w / 2;
      if (action.anchor === "right") cx = rect.cx + rect.width / 2 - w / 2;
      if (action.anchor === "bottom") cy = rect.cy - rect.height / 2 + h / 2;
      if (action.anchor === "top") cy = rect.cy + rect.height / 2 - h / 2;
    }
    return withPoints(obj, rectPoints(cx, cy, w, h, rect.angle));
  }
  if (action.length !== undefined && !obj.closed && obj.points.length === 2 && !obj.points[0].bulge) {
    const [a, b] = obj.points;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    if (action.anchor === "center") {
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, h = action.length / 2;
      return withPoints(obj, [{ x: mx - ux * h, y: my - uy * h }, { x: mx + ux * h, y: my + uy * h }]);
    }
    return withPoints(obj, [{ x: a.x, y: a.y }, { x: a.x + ux * action.length, y: a.y + uy * action.length }]);
  }
  const { b } = boxCenter(obj);
  const w0 = b.maxX - b.minX, h0 = b.maxY - b.minY;
  let sx = action.width !== undefined && w0 > 1e-6 ? action.width / w0 : null;
  let sy = action.height !== undefined && h0 > 1e-6 ? action.height / h0 : null;
  if (sx === null && sy === null) {
    const target = action.length ?? action.diameter;
    const cur = obj.closed ? Math.max(w0, h0) : objectSegmentLengths(obj).reduce((s, v) => s + v, 0);
    if (!target || cur < 1e-6) throw new Error(tr("Не задан размер"));
    sx = sy = target / cur;
  }
  // Задан только один размер — пропорционально, как в CAD.
  if (sx === null) sx = sy;
  if (sy === null) sy = sx;
  const o = anchorPoint(b, action.anchor);
  return scaleObject(obj, sx, sy, o.x, o.y);
}

function move(obj, action) {
  const { x: cx, y: cy } = boxCenter(obj);
  let pts = obj.points.map((p) => ({ ...p }));
  if (action.rotate) {
    const a = (action.rotate * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    pts = pts.map((p) => ({ ...p, x: cx + (p.x - cx) * c - (p.y - cy) * s, y: cy + (p.x - cx) * s + (p.y - cy) * c }));
  }
  const dx = (action.x !== undefined ? action.x - cx : 0) + (action.dx || 0);
  const dy = (action.y !== undefined ? action.y - cy : 0) + (action.dy || 0);
  return withPoints(obj, pts.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })));
}

// Применяет действие к списку объектов и возвращает новый список.
export function applyDrawAction(objects, action) {
  switch (action.type) {
    case "draw_add": {
      let points, opts = { closed: true, color: action.color || null };
      if (action.shape === "rect") points = rectPoints(action.x, action.y, action.width, action.height, action.angle);
      else if (action.shape === "slot") points = slotPoints(action.x, action.y, action.length, action.diameter, action.angle);
      else if (action.shape === "circle") points = circleContour(action.x, action.y, action.diameter / 2);
      else if (action.shape === "ellipse") { points = ellipseAxisPoints(action.x, action.y, action.rx, action.ry); opts.ellipse = true; }
      else { points = action.points; opts.closed = action.closed; }
      return [...objects, action.knife ? applyKnife(makeDrawObject(points, opts), action.knife) : makeDrawObject(points, opts)];
    }
    case "draw_resize":
      return replaceAt(objects, action.index, resize(pick(objects, action.index), action));
    case "draw_move":
      return replaceAt(objects, action.index, move(pick(objects, action.index), action));
    case "draw_replace": {
      const obj = pick(objects, action.index);
      const next = makeDrawObject(action.points, { closed: action.closed, color: obj.color });
      return replaceAt(objects, action.index, { ...obj, points: next.points, closed: next.closed, ellipse: false });
    }
    case "draw_delete":
      pick(objects, action.index);
      return objects.filter((_, i) => i !== action.index - 1);
    case "draw_color":
      return replaceAt(objects, action.index, { ...pick(objects, action.index), color: action.color });
    case "draw_knife":
      for (const i of action.indices) pick(objects, i);
      return objects.map((o, i) => (action.indices.includes(i + 1) ? applyKnife(o, action.knife) : o));
    case "draw_clear":
      return [];
    default:
      throw new Error(action.type);
  }
}
