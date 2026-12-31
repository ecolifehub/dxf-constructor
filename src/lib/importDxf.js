import { readDxfDocument, field, numberField as n } from '@/lib/dxfDocument';
import { entityDrawPath, entityPath } from '@/lib/dxfCurves';
import { joinPaths } from '@/lib/drawCloseSmooth';
import { importPathsToRegions } from '@/lib/dxfImportRegions';
import { tr } from "@/lib/i18n";

const identity = [1, 0, 0, 1, 0, 0];
const apply = (m, p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
const multiply = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
const unitFactors = { 1: 25.4, 2: 304.8, 3: 1609344, 4: 1, 5: 10, 6: 1000, 7: 1e6, 8: 0.0000254, 9: 0.0254, 10: 914.4, 11: 1e-7, 12: 1e-6, 13: 0.001, 14: 100, 15: 10000, 16: 100000 };
// Больше 10 000 точек модель тормозит: такой чертёж идёт в «Рисование», где его
// упрощает «Замкнуть и сгладить». Совсем огромный файл не принимается.
export const MODEL_POINTS = 10000;
export const MAX_IMPORT_POINTS = 300000;
const skippedTypes = new Set(['TEXT', 'MTEXT', 'DIMENSION', 'POINT', 'ATTRIB', 'ATTDEF', 'SEQEND', 'HATCH', 'VIEWPORT']);
// Плоский объект с нормалью вниз (отзеркаленный в CAD) хранит координаты в своей
// системе: X наоборот. LINE, ELLIPSE, SPLINE — всегда в общей.
const OWN_AXES = new Set(['ARC', 'CIRCLE', 'LWPOLYLINE', 'POLYLINE', 'INSERT']);
export const importDxf = (text, units = 'auto') => importCadDocument(readDxfDocument(text), units);
// document — { entities, blocks, units, skipped? } из DXF (readDxfDocument) или DWG (importDwg.js).
// Объекты, которые нельзя сделать плоским контуром, пропускаются и перечисляются в skipped.
export function importCadDocument(document, units = 'auto', label = 'DXF') {
  const scale = units === 'auto' ? (document.units === 0 ? 1 : unitFactors[document.units]) : Number(units);
  if (!(scale > 0)) throw new Error(tr("Единицы DXF не распознаны. Выберите их вручную."));
  const paths = [], drawPaths = [], skipped = new Map(document.skipped || []);
  const skip = (name) => skipped.set(name, (skipped.get(name) || 0) + 1);
  let totalPoints = 0, entityCount = 0;
  const walk = (entities, outer, stack = []) => {
    let matrix = outer;
    for (const e of entities) {
      matrix = outer;
      if (++entityCount > 20000) throw new Error(tr("Слишком много объектов. Импортируйте чертёж отдельными частями."));
      if (n(e, 67) === 1) { skip(tr("Лист")); continue; }
      if (skippedTypes.has(e.type)) { skip(e.type); continue; }
      if (Math.abs(n(e, 210)) > 1e-8 || Math.abs(n(e, 220)) > 1e-8 || Math.abs(n(e, 230, 1) - 1) > 1e-8) {
        // Наклонённые к плоскости чертежа — 3D.
        if (Math.abs(n(e, 210)) > 1e-6 || Math.abs(n(e, 220)) > 1e-6) { skip(`3D ${e.type}`); continue; }
        if (n(e, 230, 1) < 0 && OWN_AXES.has(e.type) && !(e.type === 'POLYLINE' && (n(e, 70) & 8))) matrix = multiply(outer, [-1, 0, 0, 1, 0, 0]);
      }
      if (e.type === 'INSERT') {
        const name = field(e, 2), block = document.blocks.get(name);
        if (!block || stack.includes(name) || stack.length >= 16) { skip('INSERT'); continue; }
        const angle = n(e, 50) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), sx = n(e, 41, 1), sy = n(e, 42, 1);
        const cols = Math.max(1, n(e, 70, 1)), rows = Math.max(1, n(e, 71, 1));
        if (!sx || !sy || cols * rows > 1000) throw new Error(tr("Некорректный или слишком большой массив блоков."));
        for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
          const local = [cos*sx, sin*sx, -sin*sy, cos*sy, n(e, 10) + cos*col*n(e, 44) - sin*row*n(e, 45), n(e, 20) + sin*col*n(e, 44) + cos*row*n(e, 45)];
          const base = apply(local, { x: -n(block.header, 10), y: -n(block.header, 20) });
          local[4] = base.x; local[5] = base.y;
          walk(block.entities, multiply(matrix, local), [...stack, name]);
        }
        continue;
      }
      const size = scale * Math.max(Math.hypot(matrix[0], matrix[1]), Math.hypot(matrix[2], matrix[3]));
      let path = null;
      try { path = entityPath(e, size); } catch { path = null; }
      if (!path || !path.points.length) { skip(e.type); continue; }
      const points = path.points.map((p) => { const q = apply(matrix, p); return { x: q.x * scale, y: q.y * scale }; });
      totalPoints += points.length;
      if (totalPoints > MAX_IMPORT_POINTS) throw new Error(tr("Чертёж содержит более {0} точек. Импортируйте его частями.", MAX_IMPORT_POINTS));
      if (points.some((p) => !Number.isFinite(p.x + p.y))) throw new Error(tr("Некорректные координаты в DXF."));
      paths.push({ ...path, points });
      drawPaths.push(drawPathOf(e, matrix, scale, points, path.closed, size));
    }
  };
  walk(document.entities, identity);
  if (!paths.length) throw new Error(tr("В файле нет плоских линий и контуров для импорта.") + (skipped.size ? ` (${[...skipped].map(([type, count]) => `${type}: ${count}`).join(', ')})` : ''));
  const assumed = units === 'auto' && document.units === 0;
  if (totalPoints > MODEL_POINTS) return openDrawResult(drawPaths, { points: totalPoints, scale, assumedUnits: assumed, skipped, reason: tr("В чертеже больше {0} точек — он откроется в «Рисовании», где «Замкнуть и сгладить» уберёт лишние точки.", MODEL_POINTS) });
  let polygons;
  try {
    polygons = importPathsToRegions(paths, label);
  } catch (err) {
    // Незамкнутые / разветвлённые линии: чертёж открывается в «Рисовании»
    // как есть (дуги остаются дугами), там его замыкает «Замкнуть и сгладить».
    if (err.code !== 'open') throw err;
    return openDrawResult(drawPaths, { points: totalPoints, scale, assumedUnits: assumed, skipped, reason: err.message });
  }
  const all = polygons.flatMap((p) => p.outer);
  if (!all.length) throw new Error(tr("Не найдены области материала для импорта."));
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const center = (ring) => ring.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  return { custom_contour: { polygons: polygons.map((p) => ({ outer: center(p.outer), holes: p.holes.map(center) })) }, width: maxX - minX, height: maxY - minY, points: totalPoints, scale, assumedUnits: units === 'auto' && document.units === 0, skipped: [...skipped].map(([type, count]) => `${type}: ${count}`).join(', ') };
}
// Объект для «Рисования»: с дугами (bulge), если преобразование блока их
// сохраняет (поворот, перенос, равный масштаб, зеркало), иначе — точками.
function drawPathOf(e, m, scale, sampled, closed, size) {
  const raw = entityDrawPath(e, size);
  const sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
  const uniform = Math.abs(sx - sy) < 1e-9 * Math.max(1, sx) && Math.abs(m[0] * m[2] + m[1] * m[3]) < 1e-9 * Math.max(1, sx * sy);
  if (!raw || (!uniform && raw.points.some((p) => p.bulge))) return { points: sampled, closed };
  const flip = m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1;
  return {
    closed: raw.closed,
    points: raw.points.map((p) => {
      const q = apply(m, p);
      const out = { x: q.x * scale, y: q.y * scale };
      if (p.bulge) out.bulge = p.bulge * flip;
      return out;
    }),
  };
}

// Чертёж, который нельзя сразу сделать фигурой, → объекты «Рисования».
export function openDrawResult(drawPaths, { points: totalPoints = 0, scale = 1, assumedUnits = false, skipped = new Map(), reason = '', extra = {} } = {}) {
  // Соприкасающиеся куски (допуск 0,01 мм) сразу сшиваются в цепочки.
  const area2 = (pts) => pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p.x * q.y - q.x * p.y; }, 0);
  const span = (pts) => Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
  const chains = [...drawPaths.filter((p) => p.closed), ...joinPaths(drawPaths.filter((p) => !p.closed), 0.01)]
    // Вырожденные куски (точка; замкнутая «линия туда-обратно» без площади) отбрасываются.
    .filter((c) => c.points.length >= 2 && span(c.points) > 1e-6 && !(c.closed && !c.points.some((p) => p.bulge) && Math.abs(area2(c.points)) < 1e-6));
  const all = chains.flatMap((c) => c.points);
  if (!all.length) throw new Error(tr("Не найдены области материала для импорта."));
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const draw = chains.map((c) => ({ closed: c.closed, points: c.points.map((p) => ({ ...p, x: p.x - cx, y: p.y - cy })) }));
  return {
    open: true,
    drawPaths: draw,
    openCount: draw.filter((c) => !c.closed).length,
    width: maxX - minX, height: maxY - minY, points: totalPoints, scale, assumedUnits,
    skipped: skipped instanceof Map ? [...skipped].map(([type, count]) => `${type}: ${count}`).join(', ') : String(skipped || ''),
    reason,
    ...extra,
  };
}
