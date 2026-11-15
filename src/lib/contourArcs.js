// Дуги в контуре хранятся как bulge — так же, как в DXF LWPOLYLINE: значение у
// точки описывает дугу до следующей точки (угол = 4*atan(bulge), знак задаёт
// направление). Без bulge ребро остаётся прямым, поэтому старые контуры
// читаются ровно как раньше.

// Параметры дуги между двумя точками: центр, радиус, начальный угол, развёртка.
export function arcFromBulge(a, b, bulge) {
  const theta = 4 * Math.atan(Number(bulge) || 0);
  const dx = b.x - a.x, dy = b.y - a.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-9 || Math.abs(theta) < 1e-9) return null;
  const r = chord / (2 * Math.sin(Math.abs(theta) / 2));
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const h = r * Math.cos(theta / 2);
  const s = theta > 0 ? 1 : -1;
  const cx = mx + (-dy / chord) * h * s;
  const cy = my + (dx / chord) * h * s;
  return { cx, cy, r, start: Math.atan2(a.y - cy, a.x - cx), sweep: theta };
}

// Сколько отрезков нужно дуге: не больше maxStepDeg на отрезок, не меньше
// ARC_MIN_STEPS (пологая дуга большого радиуса иначе видна ломаной) и прогиб
// каждого отрезка от настоящей дуги не больше ARC_TOL_MM.
const ARC_MIN_STEPS = 16;
const ARC_MAX_STEPS = 512;
const ARC_TOL_MM = 0.05;
export function arcSteps(r, sweep, maxStepDeg = 5) {
  const s = Math.abs(sweep);
  const byAngle = Math.ceil(s / ((maxStepDeg * Math.PI) / 180));
  const byTol = r > ARC_TOL_MM ? Math.ceil(s / (2 * Math.acos(1 - ARC_TOL_MM / r))) : 1;
  return Math.min(ARC_MAX_STEPS, Math.max(ARC_MIN_STEPS, byAngle, byTol));
}

// Точки вдоль дуги — только для отображения и расчётов.
export function arcPoints(a, b, bulge, maxStepDeg = 5) {
  const arc = arcFromBulge(a, b, bulge);
  if (!arc) return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  const steps = arcSteps(arc.r, arc.sweep, maxStepDeg);
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const ang = arc.start + arc.sweep * (i / steps);
    out.push({ x: arc.cx + arc.r * Math.cos(ang), y: arc.cy + arc.r * Math.sin(ang) });
  }
  return out;
}

// Ребро контура как ломаная: прямая или дуга.
export function edgePathPoints(a, b) {
  if (!a || !b) return [];
  return Number(a.bulge) ? arcPoints(a, b, a.bulge) : [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
}

// Плоский контур для отображения и расчётов: дуги разбиваются на короткие
// отрезки. Контур без дуг возвращается как есть — теми же объектами.
export function tessellateContour(points, maxStepDeg = 5) {
  if (!Array.isArray(points) || points.length < 2) return points || [];
  if (!points.some((p) => Number(p && p.bulge))) return points;
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const pts = arcPoints(a, b, a.bulge, maxStepDeg);
    out.push(...pts.slice(0, -1));
  }
  return out;
}

// Окружность как контур: два ребра-полуокружности, вершин у неё нет по смыслу.
export function circleContour(cx, cy, r) {
  return [
    { x: cx - r, y: cy, bulge: 1 },
    { x: cx + r, y: cy, bulge: 1 },
  ];
}

// Если контур — окружность, возвращает её центр и радиус.
export function getFullCircle(points) {
  if (!Array.isArray(points) || points.length !== 2) return null;
  const b0 = Math.abs(Number(points[0].bulge) || 0);
  const b1 = Math.abs(Number(points[1].bulge) || 0);
  if (Math.abs(b0 - 1) > 1e-6 || Math.abs(b1 - 1) > 1e-6) return null;
  const r = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) / 2;
  if (r < 1e-6) return null;
  return { cx: (points[0].x + points[1].x) / 2, cy: (points[0].y + points[1].y) / 2, r };
}

// Круг, пришедший ломаной (сохранённый рисунок, импорт DXF, старые шаблоны),
// снова распознаётся как окружность: центр и радиус подбираются методом
// наименьших квадратов. Многоугольники, эллипсы и усечённые круги не
// срабатывают — их вершины лежат не на одной окружности либо идут с большими
// угловыми пропусками.
export function detectCircle(points, tolRatio = 0.006, maxGapRad = 0.35) {
  if (!Array.isArray(points) || points.length < 24) return null;
  const pts = points.map((p) => ({ x: Number(p && p.x) || 0, y: Number(p && p.y) || 0 }));
  // Дубликат замыкающей точки не должен сбивать подбор центра.
  const first = pts[0], last = pts[pts.length - 1];
  if (Math.hypot(last.x - first.x, last.y - first.y) < 1e-6) pts.pop();
  const n = pts.length;
  if (n < 24) return null;
  let sx = 0, sy = 0;
  for (const p of pts) { sx += p.x; sy += p.y; }
  const mx = sx / n, my = sy / n;
  let suu = 0, suv = 0, svv = 0, suz = 0, svz = 0;
  for (const p of pts) {
    const u = p.x - mx, v = p.y - my;
    const z = u * u + v * v;
    suu += u * u; suv += u * v; svv += v * v; suz += u * z; svz += v * z;
  }
  const det = 4 * (suu * svv - suv * suv);
  if (Math.abs(det) < 1e-12) return null;
  const cx = mx + (2 * suz * svv - 2 * svz * suv) / det;
  const cy = my + (2 * svz * suu - 2 * suz * suv) / det;
  let r = 0;
  for (const p of pts) r += Math.hypot(p.x - cx, p.y - cy);
  r /= n;
  if (!(r > 1e-6)) return null;
  for (const p of pts) {
    if (Math.abs(Math.hypot(p.x - cx, p.y - cy) - r) / r > tolRatio) return null;
  }
  // Большой угловой пропуск означает дугу с прямым ребром, а не круг.
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    let d = Math.atan2(b.y - cy, b.x - cx) - Math.atan2(a.y - cy, a.x - cx);
    while (d <= -Math.PI) d += 2 * Math.PI;
    while (d > Math.PI) d -= 2 * Math.PI;
    if (Math.abs(d) > maxGapRad) return null;
  }
  return { cx, cy, r };
}

// Копия точки с сохранением дуги.
export function copyContourPoint(p) {
  const q = { x: Number(p && p.x) || 0, y: Number(p && p.y) || 0 };
  if (Number(p && p.bulge)) q.bulge = Number(p.bulge);
  // Инструмент ребра (раскраска для станка) идёт вместе с точкой.
  if (p && p.tool) q.tool = p.tool;
  return q;
}