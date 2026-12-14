// Плавная подгонка ломаной дугами (биарки): каждая пара дуг входит и выходит
// по заданным касательным, поэтому на стыках нет изломов (G1) — кривая
// «как стёклышко» даже при сильном увеличении. Прямые получаются сами (дуга с
// bulge 0), углы больше cornerDeg остаются углами.
// Точки на входе — без bulge; на выходе — { x, y, bulge? } как в DXF.

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const len = (a) => Math.hypot(a.x, a.y);
const unit = (a) => { const l = len(a); return l > 1e-12 ? { x: a.x / l, y: a.y / l } : { x: 1, y: 0 }; };

// Дуга из A в B, начинающаяся по касательной T: bulge = tan(α/2), α — угол
// между T и хордой.
function bulgeFrom(A, T, B) {
  const c = sub(B, A);
  if (len(c) < 1e-12) return 0;
  const a = Math.atan2(cross(T, c), dot(T, c));
  const b = Math.tan(a / 2);
  return Math.abs(b) < 1e-7 ? 0 : b;
}

// Биарка P0(T0) → P1(T1): точка стыка M. null — не строится.
function biarc(P0, T0, P1, T1) {
  const v = sub(P1, P0);
  const vv = dot(v, v);
  if (vv < 1e-18) return null;
  const t = { x: T0.x + T1.x, y: T0.y + T1.y };
  const k = 2 * (1 - dot(T0, T1));
  let d;
  if (Math.abs(k) < 1e-9) {
    const vt = dot(v, T1);
    if (Math.abs(vt) < 1e-12) return null;
    d = vv / (4 * vt);
  } else {
    const vt = dot(v, t);
    d = (-vt + Math.sqrt(vt * vt + k * vv)) / k;
  }
  if (!(d > 0) || !Number.isFinite(d)) return null;
  const Q0 = { x: P0.x + d * T0.x, y: P0.y + d * T0.y };
  const Q1 = { x: P1.x - d * T1.x, y: P1.y - d * T1.y };
  const M = { x: (Q0.x + Q1.x) / 2, y: (Q0.y + Q1.y) / 2 };
  const TM = unit(sub(Q1, Q0));
  return { M, b1: bulgeFrom(P0, T0, M), b2: bulgeFrom(M, TM, P1) };
}

// Точки дуги A→B с bulge (для проверки отклонения).
function arcSamples(A, B, bulge, n = 16) {
  if (!bulge) return Array.from({ length: n + 1 }, (_, i) => ({ x: A.x + ((B.x - A.x) * i) / n, y: A.y + ((B.y - A.y) * i) / n }));
  const th = 4 * Math.atan(bulge);
  const c = sub(B, A), ch = len(c);
  const r = ch / (2 * Math.sin(Math.abs(th) / 2));
  const h = r * Math.cos(th / 2), s = th > 0 ? 1 : -1;
  const cx = (A.x + B.x) / 2 + (-c.y / ch) * h * s, cy = (A.y + B.y) / 2 + (c.x / ch) * h * s;
  const a0 = Math.atan2(A.y - cy, A.x - cx);
  return Array.from({ length: n + 1 }, (_, i) => ({ x: cx + r * Math.cos(a0 + (th * i) / n), y: cy + r * Math.sin(a0 + (th * i) / n) }));
}

function distToPolyline(p, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i], b = poly[i + 1];
    const ab = sub(b, a), l2 = dot(ab, ab);
    const t = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - ab.x * t, p.y - a.y - ab.y * t));
  }
  return best;
}

// Касательная в точке i: окружность (или прямая), подогнанная методом
// наименьших квадратов по соседним точкам с расстоянием до h с каждой стороны
// (не меньше 3 точек), — шум отдельных точек не сбивает направление.
function tangentAt(pts, i, lo, hi, h) {
  let a = i, b = i;
  while (a > lo && (i - a < 3 || Math.hypot(pts[a].x - pts[i].x, pts[a].y - pts[i].y) < h)) a--;
  while (b < hi && (b - i < 3 || Math.hypot(pts[b].x - pts[i].x, pts[b].y - pts[i].y) < h)) b++;
  const P = pts[i];
  const dir = unit(sub(pts[b], pts[a]));
  if (b - a < 2) return dir;
  // Окружность: x² + y² + Dx + Ey + F = 0 (координаты от P — точнее).
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sxz = 0, syz = 0, sz = 0, n = 0;
  for (let k = a; k <= b; k++) {
    const x = pts[k].x - P.x, y = pts[k].y - P.y, z = x * x + y * y;
    sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; sxz += x * z; syz += y * z; sz += z; n++;
  }
  // [sxx sxy sx; sxy syy sy; sx sy n] · [D E F] = −[sxz syz sz]
  const M = [[sxx, sxy, sx, -sxz], [sxy, syy, sy, -syz], [sx, sy, n, -sz]];
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    if (Math.abs(M[c][c]) < 1e-14) return lineDir(pts, a, b, dir);
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  const D = M[0][3] / M[0][0], E = M[1][3] / M[1][1];
  const cx = -D / 2, cy = -E / 2;
  const span = Math.hypot(pts[b].x - pts[a].x, pts[b].y - pts[a].y);
  const r = Math.hypot(cx, cy);
  if (!Number.isFinite(r) || r > span * 1e4) return lineDir(pts, a, b, dir);
  // Касательная в P — перпендикуляр к радиусу (P — начало координат здесь).
  let t = unit({ x: cy, y: -cx });
  if (dot(t, dir) < 0) t = { x: -t.x, y: -t.y };
  return t;
}

// Направление прямой по точкам a..b (главная ось), в сторону обхода.
function lineDir(pts, a, b, dir) {
  let mx = 0, my = 0;
  const n = b - a + 1;
  for (let k = a; k <= b; k++) { mx += pts[k].x; my += pts[k].y; }
  mx /= n; my /= n;
  let xx = 0, xy = 0, yy = 0;
  for (let k = a; k <= b; k++) { const x = pts[k].x - mx, y = pts[k].y - my; xx += x * x; xy += x * y; yy += y * y; }
  const ang = 0.5 * Math.atan2(2 * xy, xx - yy);
  let t = { x: Math.cos(ang), y: Math.sin(ang) };
  if (dot(t, dir) < 0) t = { x: -t.x, y: -t.y };
  return t;
}

// pts — открытая цепочка; T0/T1 — касательные на концах (или null — оценить).
function fitSpan(pts, lo, hi, T0, T1, tol, h, out) {
  const stack = [[lo, hi, T0, T1]];
  const segs = [];
  while (stack.length) {
    const [i, j, Ti, Tj] = stack.pop();
    const P0 = pts[i], P1 = pts[j];
    const bi = j - i >= 1 ? biarc(P0, Ti, P1, Tj) : null;
    let ok = false;
    if (bi) {
      const poly = [...arcSamples(P0, bi.M, bi.b1), ...arcSamples(bi.M, P1, bi.b2).slice(1)];
      let worst = 0, at = -1;
      for (let k = i + 1; k < j; k++) {
        const e = distToPolyline(pts[k], poly);
        if (e > worst) { worst = e; at = k; }
      }
      // Середины отрезков: дуга не должна уходить от редкой ломаной (длинная
      // прямая между вершинами). Допуск шире — на кривой середина хорды лежит
      // внутри на величину прогиба.
      let midBad = -1;
      for (let k = i; k < j && worst <= tol; k++) {
        const mid = { x: (pts[k].x + pts[k + 1].x) / 2, y: (pts[k].y + pts[k + 1].y) / 2 };
        if (distToPolyline(mid, poly) > 3 * tol) { midBad = k; break; }
      }
      if (midBad >= 0) {
        if (j - i >= 2) { const m = Math.min(j - 1, Math.max(i + 1, midBad + (midBad === i ? 1 : 0))); const Tm = tangentAt(pts, m, lo, hi, h); stack.push([m, j, Tm, Tj], [i, m, Ti, Tm]); }
        else segs.push([i, { x: P0.x, y: P0.y }]);
        continue;
      }
      if (worst <= tol) { segs.push([i, { x: P0.x, y: P0.y, bulge: bi.b1 }, { x: bi.M.x, y: bi.M.y, bulge: bi.b2 }]); ok = true; }
      else if (at > i && at < j) {
        const Tm = tangentAt(pts, at, lo, hi, h);
        stack.push([at, j, Tm, Tj], [i, at, Ti, Tm]);
        continue;
      }
    }
    if (!ok) {
      if (j - i >= 2) {
        const m = (i + j) >> 1, Tm = tangentAt(pts, m, lo, hi, h);
        stack.push([m, j, Tm, Tj], [i, m, Ti, Tm]);
      } else segs.push([i, { x: P0.x, y: P0.y }]);
    }
  }
  segs.sort((a, b) => a[0] - b[0]);
  for (const s of segs) for (const p of s.slice(1)) out.push(p.bulge ? p : { x: p.x, y: p.y });
}

export function fitBiarcs(points, { tol = 0.05, cornerDeg = 35, closed = false } = {}) {
  let pts = points.map((p) => ({ x: p.x, y: p.y })).filter((p, i, a) => i === 0 || Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) > 1e-9);
  if (closed && pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9) pts.pop();
  const n = pts.length;
  if (n < 3) return pts;
  // Масштаб для оценки касательной: несколько средних шагов, но не больше 20·tol.
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const h = Math.min(Math.max((total / n) * 1.5, tol * 2), Math.max(tol * 20, 1e-6));
  // Углы: поворот больше cornerDeg.
  const lim = (cornerDeg * Math.PI) / 180;
  const turn = (i) => {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const u = sub(b, a), w = sub(c, b);
    return Math.abs(Math.atan2(cross(u, w), dot(u, w)));
  };
  const corners = [];
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) if (turn(i) > lim) corners.push(i);
  // Замкнутый: начинаем с угла (или с 0 — тогда стык гладкий).
  let seq = pts;
  if (closed) {
    const s = corners.length ? corners[0] : 0;
    seq = [...pts.slice(s), ...pts.slice(0, s), pts[s]];
  }
  const m = seq.length;
  const cornerSet = new Set(closed ? corners.map((c) => (c - (corners[0] || 0) + n) % n) : corners);
  const cuts = [0, ...[...cornerSet].filter((c) => c > 0 && c < m - 1).sort((a, b) => a - b), m - 1];
  const out = [];
  const smoothSeam = closed && !corners.length;
  for (let k = 0; k < cuts.length - 1; k++) {
    const lo = cuts[k], hi = cuts[k + 1];
    if (hi - lo < 1) continue;
    let T0, T1;
    if (smoothSeam) {
      // Стык замкнутого контура без углов — касательная по точкам с обеих сторон.
      const K = Math.min(m - 2, 64);
      const ring = [...seq.slice(m - 1 - K, m - 1), ...seq.slice(0, K + 1)];
      T0 = tangentAt(ring, K, 0, ring.length - 1, h); T1 = T0;
    } else {
      // У угла касательная — по своей стороне (без соседа за углом).
      T0 = tangentAt(seq, lo, lo, hi, h);
      T1 = tangentAt(seq, hi, lo, hi, h);
    }
    fitSpan(seq, lo, hi, T0, T1, tol, h, out);
  }
  if (!closed) out.push({ x: seq[m - 1].x, y: seq[m - 1].y });
  return out;
}
