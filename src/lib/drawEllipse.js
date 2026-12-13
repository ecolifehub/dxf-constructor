// Эллипс в рисовании — одна гладкая замкнутая кривая, как в Corel: узловых
// вершин у него нет, форму задают две полуоси, а тянут эллипс за точки осей.
// Хранится четырьмя точками осей (центр и полуоси), поэтому поворот макета
// переносится без потерь, а кривая остаётся эллипсом, а не ломаной.

export function ellipseAxisPoints(cx, cy, rx, ry) {
  return [
    { x: cx + rx, y: cy },
    { x: cx, y: cy + ry },
    { x: cx - rx, y: cy },
    { x: cx, y: cy - ry },
  ];
}

// Центр и полуоси по четырём точкам осей (эллипс может быть повёрнут).
export function ellipseAxes(points) {
  const pts = points || [];
  if (pts.length !== 4) return null;
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  const U = { x: (pts[0].x - pts[2].x) / 2, y: (pts[0].y - pts[2].y) / 2 };
  const V = { x: (pts[1].x - pts[3].x) / 2, y: (pts[1].y - pts[3].y) / 2 };
  return { cx, cy, U, V, rx: Math.hypot(U.x, U.y), ry: Math.hypot(V.x, V.y) };
}

// Гладкая кривая эллипса — для показа, расчётов и экспорта.
export function ellipsePolyline(points, steps = 180) {
  const a = ellipseAxes(points);
  if (!a) return [];
  const out = [];
  for (let i = 0; i < steps; i++) {
    const t = (2 * Math.PI * i) / steps;
    out.push({
      x: a.cx + a.U.x * Math.cos(t) + a.V.x * Math.sin(t),
      y: a.cy + a.U.y * Math.cos(t) + a.V.y * Math.sin(t),
    });
  }
  return out;
}

// Тянут за точку оси: меняется только эта полуось, противоположная точка стоит на
// месте — как за маркер габаритной рамки. Форма остаётся эллипсом.
export function resizeEllipseHandle(points, index, to) {
  const a = ellipseAxes(points);
  if (!a) return points;
  const even = index % 2 === 0;
  const axis = even ? a.U : a.V;
  const len = Math.hypot(axis.x, axis.y) || 1;
  const u = { x: axis.x / len, y: axis.y / len };
  const opp = points[(index + 2) % 4] || { x: a.cx - axis.x, y: a.cy - axis.y };
  let half = ((to.x - opp.x) * u.x + (to.y - opp.y) * u.y) / 2;
  if (Math.abs(half) < 1) half = half < 0 ? -1 : 1;
  const moved = { x: u.x * half, y: u.y * half };
  const keep = even ? a.V : a.U;
  const U = even ? moved : keep;
  const V = even ? keep : moved;
  const cx = opp.x + (even ? U.x : V.x);
  const cy = opp.y + (even ? U.y : V.y);
  return [
    { x: cx + U.x, y: cy + U.y },
    { x: cx + V.x, y: cy + V.y },
    { x: cx - U.x, y: cy - U.y },
    { x: cx - V.x, y: cy - V.y },
  ];
}
// Эллипс после растяжения по осям (kx, ky вокруг точки o) — снова эллипс:
// аффинный образ эллипса всегда эллипс. Сопряжённые полуоси U, V растягиваются,
// главные оси находятся из собственных чисел M·Mᵀ. → четыре точки осей.
export function scaleEllipseAxes(points, kx, ky, o = { x: 0, y: 0 }) {
  const a = ellipseAxes(points);
  if (!a) return null;
  const U = { x: a.U.x * kx, y: a.U.y * ky }, V = { x: a.V.x * kx, y: a.V.y * ky };
  const A = U.x * U.x + V.x * V.x, B = U.x * U.y + V.x * V.y, D = U.y * U.y + V.y * V.y;
  const h = Math.hypot((A - D) / 2, B);
  const l1 = Math.max(0, (A + D) / 2 + h), l2 = Math.max(0, (A + D) / 2 - h);
  const th = 0.5 * Math.atan2(2 * B, A - D);
  const r1 = Math.sqrt(l1), r2 = Math.sqrt(l2);
  const det = U.x * V.y - U.y * V.x;
  const s = det < 0 ? -1 : 1;
  const A1 = { x: r1 * Math.cos(th), y: r1 * Math.sin(th) };
  const A2 = { x: -s * r2 * Math.sin(th), y: s * r2 * Math.cos(th) };
  const c = { x: o.x + (a.cx - o.x) * kx, y: o.y + (a.cy - o.y) * ky };
  return [
    { x: c.x + A1.x, y: c.y + A1.y },
    { x: c.x + A2.x, y: c.y + A2.y },
    { x: c.x - A1.x, y: c.y - A1.y },
    { x: c.x - A2.x, y: c.y - A2.y },
  ];
}

// Ломаная, все вершины которой лежат на одном эллипсе (контур фигуры после
// «Объединить», импорт DXF) — снова эллипс: гладкая кривая без узлов.
// Центр и оси — по разбросу точек, затем проверка: каждая точка на эллипсе с
// точностью tolRatio. Многоугольники, круги и прочие кривые не проходят.
export function detectEllipse(points, tolRatio = 0.002) {
  const pts = points || [];
  const n = pts.length;
  if (n < 24 || pts.some((p) => Number(p.bulge))) return null;
  let mx = 0, my = 0;
  for (const p of pts) { mx += p.x; my += p.y; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const p of pts) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(th), uy = Math.sin(th);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of pts) {
    const dx = p.x - mx, dy = p.y - my;
    const u = dx * ux + dy * uy, v = -dx * uy + dy * ux;
    minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  const ra = (maxU - minU) / 2, rb = (maxV - minV) / 2;
  if (!(ra > 1e-6) || !(rb > 1e-6)) return null;
  const cu = (maxU + minU) / 2, cv = (maxV + minV) / 2;
  const cx = mx + cu * ux - cv * uy, cy = my + cu * uy + cv * ux;
  // Узлы должны обходить эллипс по кругу без больших пропусков.
  let prev = null, maxGap = 0, first = null;
  for (const p of pts) {
    const dx = p.x - cx, dy = p.y - cy;
    const u = (dx * ux + dy * uy) / ra, v = (-dx * uy + dy * ux) / rb;
    if (Math.abs(Math.hypot(u, v) - 1) > tolRatio) return null;
    const t = Math.atan2(v, u);
    if (prev != null) { let d = Math.abs(t - prev); if (d > Math.PI) d = 2 * Math.PI - d; maxGap = Math.max(maxGap, d); }
    if (first == null) first = t;
    prev = t;
  }
  { let d = Math.abs(first - prev); if (d > Math.PI) d = 2 * Math.PI - d; maxGap = Math.max(maxGap, d); }
  if (maxGap > 0.35) return null;
  return [
    { x: cx + ra * ux, y: cy + ra * uy },
    { x: cx - rb * uy, y: cy + rb * ux },
    { x: cx - ra * ux, y: cy - ra * uy },
    { x: cx + rb * uy, y: cy - rb * ux },
  ];
}
