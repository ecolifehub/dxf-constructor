// Треугольник по закреплённым величинам. Обозначения на листе:
//   a — основание (низ), b — левая сторона, c — правая сторона;
//   alpha — угол слева внизу (между a и b), beta — справа внизу (a и c),
//   gamma — вверху (b и c). Против a лежит gamma, против b — beta, против c — alpha.
// Закрепить нужно ровно 3 величины, среди них хотя бы одну сторону.

export const TRI_SIDES = ["a", "b", "c"];
export const TRI_ANGLES = ["alpha", "beta", "gamma"];
export const TRI_KEYS = [...TRI_SIDES, ...TRI_ANGLES];
const OPP = { a: "gamma", b: "beta", c: "alpha" }; // сторона → противолежащий угол
const SIDE_OF = { gamma: "a", beta: "b", alpha: "c" };

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const round = (v) => Math.round(v * 1e6) / 1e6;

// → { a, b, c, alpha, beta, gamma } или { error }
export function solveTriangle(values, locks) {
  const known = {};
  for (const k of locks || []) {
    const v = Number(values[k]);
    if (!Number.isFinite(v) || v <= 0) return { error: "Значения должны быть больше 0" };
    known[k] = v;
  }
  const keys = Object.keys(known);
  if (keys.length !== 3) return { error: "Закрепите ровно 3 величины" };
  if (!keys.some((k) => TRI_SIDES.includes(k))) return { error: "Закрепите хотя бы одну сторону" };
  const s = {}, A = {};
  for (const k of TRI_SIDES) if (k in known) s[k] = known[k];
  for (const k of TRI_ANGLES) if (k in known) A[k] = known[k];
  const angSum = Object.values(A).reduce((x, y) => x + y, 0);
  if (angSum >= 180 - 1e-9) return { error: "Сумма углов должна быть меньше 180°" };
  // Два угла — третий.
  if (Object.keys(A).length === 2) {
    const miss = TRI_ANGLES.find((k) => !(k in A));
    A[miss] = 180 - angSum;
  }
  const sidesKnown = TRI_SIDES.filter((k) => k in s);
  if (Object.keys(A).length === 3) {
    // Сторона и все углы — теорема синусов.
    const k0 = sidesKnown[0];
    const ratio = s[k0] / Math.sin(rad(A[OPP[k0]]));
    for (const k of TRI_SIDES) s[k] = ratio * Math.sin(rad(A[OPP[k]]));
  } else if (sidesKnown.length === 3) {
    const { a, b, c } = s;
    if (a + b <= c || a + c <= b || b + c <= a) return { error: "Такого треугольника нет: одна сторона длиннее суммы двух других" };
  } else if (sidesKnown.length === 2) {
    const ang = Object.keys(A)[0];
    const third = TRI_SIDES.find((k) => !(k in s));
    if (SIDE_OF[ang] === third) {
      // Угол между двумя сторонами — теорема косинусов.
      const [p, q] = sidesKnown.map((k) => s[k]);
      s[third] = Math.sqrt(p * p + q * q - 2 * p * q * Math.cos(rad(A[ang])));
    } else {
      // Угол против одной из сторон (две стороны и угол не между ними).
      const sideOpp = SIDE_OF[ang];
      const other = sidesKnown.find((k) => k !== sideOpp);
      const sinO = (s[other] * Math.sin(rad(A[ang]))) / s[sideOpp];
      if (sinO > 1 + 1e-12) return { error: "Такого треугольника нет: сторона против угла слишком короткая" };
      A[OPP[other]] = deg(Math.asin(Math.min(1, sinO)));
      const miss = TRI_ANGLES.find((k) => !(k in A));
      A[miss] = 180 - A[ang] - A[OPP[other]];
      if (A[miss] <= 0) return { error: "Такого треугольника нет" };
      s[third] = (s[sideOpp] / Math.sin(rad(A[ang]))) * Math.sin(rad(A[miss]));
    }
  }
  // Углы по трём сторонам.
  const { a, b, c } = s;
  if (!(a > 0 && b > 0 && c > 0)) return { error: "Такого треугольника нет" };
  const angle = (opp, x, y) => deg(Math.acos(Math.max(-1, Math.min(1, (x * x + y * y - opp * opp) / (2 * x * y)))));
  const out = { a, b, c, gamma: angle(a, b, c), beta: angle(b, a, c), alpha: angle(c, a, b) };
  if (!(out.alpha > 1e-6 && out.beta > 1e-6 && out.gamma > 1e-6)) return { error: "Такого треугольника нет" };
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, round(v)]));
}

// Данные фигуры (многоугольник): основание слева направо, правая сторона,
// левая сторона; углы — в конце каждой стороны (справа внизу, вверху, слева внизу).
export function triangleData(t) {
  return { construction_type: "polygon", faces: 3, equilateral: false, side_lengths: [t.a, t.c, t.b], angles: [t.beta, t.gamma, t.alpha] };
}

// Радиус вписанной окружности — предел скругления углов.
export function triangleInradius(t) {
  const p = (t.a + t.b + t.c) / 2;
  const area = Math.sqrt(Math.max(0, p * (p - t.a) * (p - t.b) * (p - t.c)));
  return area / p;
}
