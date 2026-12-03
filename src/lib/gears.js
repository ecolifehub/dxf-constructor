// Зубчатые рейки и шестерни (эвольвентный профиль, стандартный исходный
// контур): модуль m, число зубьев, угол зацепления α. Головка зуба = m,
// ножка = 1.25m, толщина зуба по делительной линии = πm/2.
// → контуры точками (мм), центр шестерни — (0, 0); рейка лежит основанием на y = 0.

const inv = (a) => Math.tan(a) - a;
const r6 = (v) => Math.round(v * 1e6) / 1e6;

// Шестерня: внешний контур (замкнутый, против часовой) и радиусы.
export function gearOutline({ m, z, angle = 20, steps = 8 }) {
  const alpha = (angle * Math.PI) / 180;
  const r = (m * z) / 2;
  const rb = r * Math.cos(alpha);
  const ra = r + m;
  const rf = Math.max(r - 1.25 * m, m * 0.2);
  const pitchAng = (2 * Math.PI) / z;
  // Половина угловой толщины зуба на радиусе ρ (по эвольвенте).
  const half = (rho) => {
    const ar = Math.acos(Math.min(1, rb / rho));
    return Math.PI / (2 * z) + inv(alpha) - inv(ar);
  };
  const r0 = Math.max(rb, rf);
  const flank = [];
  for (let i = 0; i <= steps; i++) {
    const rho = r0 + ((ra - r0) * i) / steps;
    flank.push({ rho, h: half(rho) });
  }
  // Зуб заострился раньше вершины — срезаем профиль там, где толщина > 0.
  const tip = flank.filter((f) => f.h > 0);
  const pts = [];
  const at = (rho, a) => ({ x: r6(rho * Math.cos(a)), y: r6(rho * Math.sin(a)) });
  for (let k = 0; k < z; k++) {
    const c = k * pitchAng;
    const h0 = half(r0);
    // Впадина: от середины впадины до начала профиля (радиальный участок ниже основной окружности).
    pts.push(at(rf, c - pitchAng / 2 + pitchAng * 0.0001));
    pts.push(at(rf, c - h0));
    if (r0 > rf + 1e-9) pts.push(at(r0, c - h0));
    // Левая сторона (по часовой → против часовой: угол растёт).
    for (let i = 1; i < tip.length; i++) pts.push(at(tip[i].rho, c - tip[i].h));
    for (let i = tip.length - 1; i >= 1; i--) pts.push(at(tip[i].rho, c + tip[i].h));
    if (r0 > rf + 1e-9) pts.push(at(r0, c + h0));
    pts.push(at(rf, c + h0));
  }
  // Убрать совпадающие соседние точки.
  const out = pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length];
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6;
  });
  return { outer: out, r, rb, ra, rf };
}

// Окружность для отверстия: две точки с дугами (bulge = 1 — полуокружность).
export function circlePoints(d, cw = true) {
  const r = d / 2;
  const b = cw ? -1 : 1;
  return [{ x: r, y: 0, bulge: b }, { x: -r, y: 0, bulge: b }];
}

// Прямая зубчатая рейка: n зубьев, высота основания h (от низа до впадин).
export function rackOutline({ m, n, angle = 20, h }) {
  const t = Math.tan((angle * Math.PI) / 180);
  const p = Math.PI * m;
  const ha = m, hf = 1.25 * m;
  const yRoot = h, yPitch = h + hf, yTip = h + hf + ha;
  // Половины ширины зуба на вершине и у впадины (по делительной — p/4).
  const topHalf = Math.max(0, p / 4 - ha * t);
  const rootHalf = Math.min(p / 2 - 1e-3, p / 4 + hf * t);
  const L = n * p;
  const top = [];
  for (let k = 0; k < n; k++) {
    const c = p / 2 + k * p; // середина зуба; по краям — половина впадины
    top.push({ x: c - rootHalf, y: yRoot });
    top.push({ x: c - topHalf, y: yTip });
    if (topHalf > 1e-9) top.push({ x: c + topHalf, y: yTip });
    top.push({ x: c + rootHalf, y: yRoot });
  }
  // Против часовой: низ слева направо, правый край, зубья справа налево, левый край.
  const outer = [{ x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: yRoot }, ...top.reverse(), { x: 0, y: yRoot }];
  const out = outer.map((q) => ({ x: r6(q.x), y: r6(q.y) })).filter((q, i, a) => {
    const prev = a[(i + a.length - 1) % a.length];
    return Math.hypot(q.x - prev.x, q.y - prev.y) > 1e-6;
  });
  return { outer: out, length: L, pitchY: yPitch, height: yTip };
}
