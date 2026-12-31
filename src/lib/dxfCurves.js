import { numberField as n } from '@/lib/dxfDocument';
import { splinePath } from '@/lib/cadSpline';
import { tr } from "@/lib/i18n";

const TAU = Math.PI * 2;
export function sampleArc(cx, cy, rx, ry, rotation, start, sweep, scale) {
  const radius = Math.max(Math.abs(rx), Math.abs(ry)) * scale;
  const step = radius > 0.05 ? Math.min(Math.PI / 12, 2 * Math.acos(Math.max(-1, 1 - 0.05 / radius))) : Math.PI / 12;
  const count = Math.max(2, Math.ceil(Math.abs(sweep) / Math.max(step, 1e-6)));
  if (count > 4096) throw new Error(tr("Дуга слишком велика для импорта. Проверьте единицы чертежа."));
  return Array.from({ length: count + 1 }, (_, i) => {
    const a = start + sweep * i / count, x = rx * Math.cos(a), y = ry * Math.sin(a);
    return { x: cx + x * Math.cos(rotation) - y * Math.sin(rotation), y: cy + x * Math.sin(rotation) + y * Math.cos(rotation) };
  });
}
function polyline(vertices, closed, scale) {
  const points = [];
  for (let i = 0; i < vertices.length - (closed ? 0 : 1); i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length], bulge = a.bulge || 0;
    points.push({ x: a.x, y: a.y });
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(bulge) < 1e-10 || Math.hypot(dx, dy) < 1e-10) continue;
    const cx = (a.x + b.x) / 2 - dy * (1 - bulge * bulge) / (4 * bulge);
    const cy = (a.y + b.y) / 2 + dx * (1 - bulge * bulge) / (4 * bulge);
    const r = Math.hypot(a.x - cx, a.y - cy);
    points.push(...sampleArc(cx, cy, r, r, 0, Math.atan2(a.y - cy, a.x - cx), 4 * Math.atan(bulge), scale).slice(1, -1));
  }
  if (!closed && vertices.length) points.push({ x: vertices.at(-1).x, y: vertices.at(-1).y });
  return { points, closed };
}
// Вершины старой полилинии; у сглаженной управляющие точки (флаг 16) не лежат на линии.
const polyVertices = (e) => e.vertices.filter((v) => !(n(v, 70) & 16)).map((v) => ({ x: n(v, 10), y: n(v, 20), bulge: n(v, 42) }));
const flatVertices = (list) => list.every((v) => Math.abs(n(v, 30) - n(list[0], 30)) < 1e-6);
export function entityPath(e, scale) {
  if (e.type === 'LINE') {
    // Перепад высоты до 0,1 % длины — погрешность черчения, больше — 3D-линия.
    const dz = Math.abs(n(e, 30) - n(e, 31));
    if (dz > 1e-8 && dz > 1e-3 * Math.hypot(n(e, 10) - n(e, 11), n(e, 20) - n(e, 21))) throw new Error(tr("Объёмные линии не поддерживаются. Спроецируйте контур в плоскость XY в CAD."));
    return { points: [{ x: n(e, 10), y: n(e, 20) }, { x: n(e, 11), y: n(e, 21) }], closed: false };
  }
  if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
    let vertices = [];
    if (e.type === 'POLYLINE') {
      if (n(e, 70) & (16 | 64) || ((n(e, 70) & 8) && !flatVertices(e.vertices))) throw new Error(tr("Объёмные полилинии и сетки не поддерживаются. Нужен плоский контур XY."));
      vertices = polyVertices(e);
    } else {
      for (const [code, value] of e.values) {
        if (code === 10) vertices.push({ x: Number(value), y: 0, bulge: 0 });
        else if (vertices.length && code === 20) vertices.at(-1).y = Number(value);
        else if (vertices.length && code === 42) vertices.at(-1).bulge = Number(value);
      }
    }
    if (vertices.some((v) => !Number.isFinite(v.x + v.y + v.bulge))) throw new Error(tr("Некорректная полилиния DXF."));
    return polyline(vertices, !!(n(e, 70) & 1), scale);
  }
  if (e.type === 'SPLINE') {
    const s = splinePath(e, scale);
    return s && polyline(s.points, s.closed, scale);
  }
  if (['CIRCLE', 'ARC', 'ELLIPSE'].includes(e.type)) {
    let rx = n(e, 40), ry = rx, rotation = 0, start = e.type === 'ARC' ? n(e, 50) * Math.PI / 180 : 0, sweep = TAU;
    if (e.type === 'ARC') sweep = ((n(e, 51) * Math.PI / 180 - start) % TAU + TAU) % TAU || TAU;
    if (e.type === 'ELLIPSE') {
      rx = Math.hypot(n(e, 11), n(e, 21)); ry = rx * n(e, 40); rotation = Math.atan2(n(e, 21), n(e, 11));
      start = n(e, 41); sweep = ((n(e, 42, TAU) - start) % TAU + TAU) % TAU || TAU;
    }
    if (!(rx > 0 && ry > 0)) throw new Error(tr("Радиус дуги должен быть положительным."));
    const closed = Math.abs(sweep - TAU) < 1e-8;
    // Эллипс с нормалью вниз обходится в обратную сторону.
    if (e.type === 'ELLIPSE' && n(e, 230, 1) < 0) ry = -ry;
    const points = sampleArc(n(e, 10), n(e, 20), rx, ry, rotation, start, sweep, scale);
    if (closed) points.pop();
    return { points, closed };
  }
  return null;
}
// Для режима «Рисование»: тот же объект, но дуги остаются дугами (bulge на
// начальной точке отрезка), а не разбиваются на точки. null — объект нужно
// разложить в точки (эллипс).
export function entityDrawPath(e, scale = 1) {
  if (e.type === 'LINE') return { points: [{ x: n(e, 10), y: n(e, 20) }, { x: n(e, 11), y: n(e, 21) }], closed: false };
  if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
    let vertices = [];
    if (e.type === 'POLYLINE') vertices = polyVertices(e);
    else {
      for (const [code, value] of e.values) {
        if (code === 10) vertices.push({ x: Number(value), y: 0, bulge: 0 });
        else if (vertices.length && code === 20) vertices.at(-1).y = Number(value);
        else if (vertices.length && code === 42) vertices.at(-1).bulge = Number(value);
      }
    }
    const closed = !!(n(e, 70) & 1);
    const points = vertices.map((v, i) => (v.bulge && (closed || i < vertices.length - 1) ? { x: v.x, y: v.y, bulge: v.bulge } : { x: v.x, y: v.y }));
    return { points, closed };
  }
  if (e.type === 'SPLINE') return splinePath(e, scale);
  if (e.type === 'CIRCLE') {
    const cx = n(e, 10), cy = n(e, 20), r = n(e, 40);
    return { points: [{ x: cx + r, y: cy, bulge: 1 }, { x: cx - r, y: cy, bulge: 1 }], closed: true };
  }
  if (e.type === 'ARC') {
    const cx = n(e, 10), cy = n(e, 20), r = n(e, 40);
    const a0 = n(e, 50) * Math.PI / 180;
    const sweep = ((n(e, 51) * Math.PI / 180 - a0) % TAU + TAU) % TAU || TAU;
    // Дуга больше 180° — двумя половинами: bulge остаётся умеренным.
    const parts = sweep > Math.PI ? 2 : 1;
    const points = [];
    for (let i = 0; i <= parts; i++) {
      const a = a0 + (sweep * i) / parts;
      const p = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
      if (i < parts) p.bulge = Math.tan(sweep / parts / 4);
      points.push(p);
    }
    return { points, closed: false };
  }
  return null;
}
