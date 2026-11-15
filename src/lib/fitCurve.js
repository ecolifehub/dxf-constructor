// Свободная кривая из множества точек → несколько дуг и прямых (как в Corel:
// одна сплошная линия, а не сотни узлов). Каждый кусок проходит через свои
// концы, все промежуточные точки отстоят от него не больше tol (мм).
// Острые углы (поворот больше cornerDeg) сохраняются — там кусок рвётся.
// Результат: точки { x, y, bulge? } — bulge на начальной точке ребра.

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function turnDeg(a, b, c) {
  const d1 = Math.atan2(b.y - a.y, b.x - a.x), d2 = Math.atan2(c.y - b.y, c.x - b.x);
  let t = Math.abs(d2 - d1) % (2 * Math.PI);
  if (t > Math.PI) t = 2 * Math.PI - t;
  return (t * 180) / Math.PI;
}

function circle3(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { cx, cy, r: Math.hypot(a.x - cx, a.y - cy) };
}

const angle = (c, p) => Math.atan2(p.y - c.cy, p.x - c.cx);
const wrap = (d) => { while (d <= -Math.PI) d += 2 * Math.PI; while (d > Math.PI) d -= 2 * Math.PI; return d; };

// Прямая i..j годится?
function lineFits(pts, i, j, tol) {
  const a = pts[i], b = pts[j], len = dist(a, b);
  if (len < 1e-9) return false;
  for (let k = i + 1; k < j; k++) {
    const p = pts[k];
    if (Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / len > tol) return false;
    const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (len * len);
    if (t < -1e-6 || t > 1 + 1e-6) return false;
  }
  return true;
}

// Дуга i..j (через середину) годится? → bulge или null.
function arcFits(pts, i, j, tol) {
  const c = circle3(pts[i], pts[(i + j) >> 1], pts[j]);
  if (!c || c.r > 1e6) return null;
  let sweep = 0, prev = angle(c, pts[i]), sign = 0;
  for (let k = i + 1; k <= j; k++) {
    const p = pts[k];
    if (Math.abs(dist(p, { x: c.cx, y: c.cy }) - c.r) > tol) return null;
    const a = angle(c, p), d = wrap(a - prev);
    // Точки идут по дуге в одну сторону (без возвратов).
    if (Math.abs(d) > 1e-9) {
      const s = Math.sign(d);
      if (sign && s !== sign) return null;
      sign = s;
    }
    sweep += d;
    prev = a;
  }
  // Середина хорды тоже должна лежать близко к исходным точкам (короткие рёбра).
  if (Math.abs(sweep) > (3 * Math.PI) / 2 || Math.abs(sweep) < 1e-6) return null;
  return Math.tan(sweep / 4);
}

// Один гладкий прогон (без острых углов): жадно — самый длинный кусок, который годится.
function fitRun(pts, tol, out) {
  const m = pts.length - 1;
  let i = 0;
  while (i < m) {
    let best = { j: i + 1, bulge: 0 };
    let misses = 0;
    for (let j = i + 2; j <= m; j++) {
      if (lineFits(pts, i, j, tol)) { best = { j, bulge: 0 }; misses = 0; continue; }
      const b = arcFits(pts, i, j, tol);
      if (b != null) { best = { j, bulge: b }; misses = 0; continue; }
      if (++misses > 3) break; // дальше уже не подойдёт
    }
    const p = { x: pts[i].x, y: pts[i].y };
    if (Math.abs(best.bulge) > 1e-9) p.bulge = Math.round(best.bulge * 1e9) / 1e9;
    out.push(p);
    i = best.j;
  }
}

// points без bulge. closed — контур замкнут (последняя точка соединяется с первой).
export function fitCurve(points, { tol = 0.05, cornerDeg = 35, closed = false } = {}) {
  let pts = (points || []).map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }));
  pts = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 1e-6);
  if (closed && pts.length > 2 && dist(pts[0], pts.at(-1)) < 1e-6) pts.pop();
  const n = pts.length;
  if (n < 3) return pts;
  const isCorner = (i) => {
    if (!closed && (i === 0 || i === n - 1)) return true;
    return turnDeg(pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n]) > cornerDeg;
  };
  // Замкнутый контур начинаем с угла (если он есть) — шов не рвёт гладкий участок.
  if (closed) {
    const c = pts.findIndex((_, i) => isCorner(i));
    if (c > 0) pts = [...pts.slice(c), ...pts.slice(0, c)];
    pts.push({ ...pts[0] });
  }
  const m = pts.length;
  const corner = pts.map((_, i) => i === 0 || i === m - 1 || turnDeg(pts[i - 1], pts[i], pts[i + 1]) > cornerDeg);
  const out = [];
  let start = 0;
  for (let i = 1; i < m; i++) {
    if (!corner[i]) continue;
    fitRun(pts.slice(start, i + 1), tol, out);
    start = i;
  }
  if (!closed) out.push({ x: pts.at(-1).x, y: pts.at(-1).y });
  return out;
}
