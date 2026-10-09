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