// Группы одинаковых деталей (маркировка «52/5»: 52 — номер детали, 5 — группа).
// Детали считаются одинаковыми, если совпадают как фигуры при повороте и
// сдвиге: площадь, дыры и моменты формы (инварианты Ху, их знак различает
// зеркальные пары). Зеркальные копии несимметричной детали — другая группа
// (материал может быть односторонним); у симметричной детали зеркало = она сама.

const area2 = (ring) => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
};

// Моменты многоугольника (формула Грина) до 3-го порядка: m00, m10, m01, m20, m11, m02, m30, m21, m12, m03.
function ringMoments(ring) {
  const m = { m00: 0, m10: 0, m01: 0, m20: 0, m11: 0, m02: 0, m30: 0, m21: 0, m12: 0, m03: 0 };
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const c = p.x * q.y - q.x * p.y;
    m.m00 += c / 2;
    m.m10 += (c * (p.x + q.x)) / 6;
    m.m01 += (c * (p.y + q.y)) / 6;
    m.m20 += (c * (p.x * p.x + p.x * q.x + q.x * q.x)) / 12;
    m.m02 += (c * (p.y * p.y + p.y * q.y + q.y * q.y)) / 12;
    m.m11 += (c * (2 * p.x * p.y + p.x * q.y + q.x * p.y + 2 * q.x * q.y)) / 24;
    m.m30 += (c * (p.x ** 3 + p.x ** 2 * q.x + p.x * q.x ** 2 + q.x ** 3)) / 20;
    m.m03 += (c * (p.y ** 3 + p.y ** 2 * q.y + p.y * q.y ** 2 + q.y ** 3)) / 20;
    m.m21 += (c * (3 * p.x * p.x * p.y + p.x * p.x * q.y + 2 * p.x * q.x * p.y + 2 * p.x * q.x * q.y + q.x * q.x * p.y + 3 * q.x * q.x * q.y)) / 60;
    m.m12 += (c * (3 * p.x * p.y * p.y + q.x * p.y * p.y + 2 * p.x * p.y * q.y + 2 * q.x * p.y * q.y + p.x * q.y * q.y + 3 * q.x * q.y * q.y)) / 60;
  }
  return m;
}

// Вектор признаков детали (внешний контур минус дыры).
export function pieceSignature(outer = [], holes = []) {
  const rings = [{ r: outer, sign: 1 }, ...holes.map((r) => ({ r, sign: -1 }))];
  const M = { m00: 0, m10: 0, m01: 0, m20: 0, m11: 0, m02: 0, m30: 0, m21: 0, m12: 0, m03: 0 };
  for (const { r, sign } of rings) {
    if (!r || r.length < 3) continue;
    // Ориентация внешнего контура — против часовой, дыр — по часовой (знак площади).
    const ring = Math.sign(area2(r)) === (sign > 0 ? 1 : -1) ? r : r.slice().reverse();
    const m = ringMoments(ring);
    for (const k of Object.keys(M)) M[k] += m[k];
  }
  const A = M.m00;
  if (!(Math.abs(A) > 1e-9)) return null;
  const cx = M.m10 / A, cy = M.m01 / A;
  // Центральные моменты.
  const mu20 = M.m20 - cx * M.m10;
  const mu02 = M.m02 - cy * M.m01;
  const mu11 = M.m11 - cx * M.m01;
  const mu30 = M.m30 - 3 * cx * M.m20 + 2 * cx * cx * M.m10;
  const mu03 = M.m03 - 3 * cy * M.m02 + 2 * cy * cy * M.m01;
  const mu21 = M.m21 - 2 * cx * M.m11 - cy * M.m20 + 2 * cx * cx * M.m01;
  const mu12 = M.m12 - 2 * cy * M.m11 - cx * M.m02 + 2 * cy * cy * M.m10;
  const n = (mu, p, q) => mu / Math.pow(A, (p + q) / 2 + 1);
  const e20 = n(mu20, 2, 0), e02 = n(mu02, 0, 2), e11 = n(mu11, 1, 1);
  const e30 = n(mu30, 3, 0), e03 = n(mu03, 0, 3), e21 = n(mu21, 2, 1), e12 = n(mu12, 1, 2);
  const phi1 = e20 + e02;
  const phi2 = (e20 - e02) ** 2 + 4 * e11 * e11;
  const phi3 = (e30 - 3 * e12) ** 2 + (3 * e21 - e03) ** 2;
  const phi4 = (e30 + e12) ** 2 + (e21 + e03) ** 2;
  // Седьмой инвариант меняет знак при зеркальном отражении.
  const phi7 = (3 * e21 - e03) * (e30 + e12) * ((e30 + e12) ** 2 - 3 * (e21 + e03) ** 2)
    - (e30 - 3 * e12) * (e21 + e03) * (3 * (e30 + e12) ** 2 - (e21 + e03) ** 2);
  // Относительная мера «рукости» ∈ [−1; 1]: φ7 / (√φ3·φ4^1,5); у симметричной детали ≈ 0.
  const scale = Math.sqrt(phi3) * Math.pow(phi4, 1.5);
  const chir = scale > 1e-14 ? phi7 / scale : 0;
  return { area: Math.abs(A), holes: holes.filter((h) => h && h.length >= 3).length, v: [phi1, phi2, phi3, phi4], chir };
}

// Совпадают ли признаки двух деталей (допуски — на разбиение дуг отрезками).
export function sameSignature(a, b) {
  if (!a || !b || a.holes !== b.holes) return false;
  if (Math.abs(a.area - b.area) > 0.004 * Math.max(a.area, b.area)) return false;
  for (let i = 0; i < 4; i++) {
    const tol = 0.004 + 0.02 * Math.max(Math.abs(a.v[i]), Math.abs(b.v[i]));
    if (Math.abs(a.v[i] - b.v[i]) > tol) return false;
  }
  // Зеркальная пара: «рукость» разного знака и обе значимы (иначе деталь симметрична).
  const big = 0.05;
  if (Math.abs(a.chir) > big && Math.abs(b.chir) > big && Math.sign(a.chir) !== Math.sign(b.chir)) return false;
  return true;
}

// pieces — [{ points | outer, innerHoles }] → номер группы каждой детали (1, 2, …
// в порядке первого появления); null у деталей без контура.
export function pieceGroups(pieces = []) {
  const reps = [];
  return pieces.map((pc) => {
    const sig = pieceSignature(pc?.points || pc?.outer || [], pc?.innerHoles || []);
    if (!sig) return null;
    let at = reps.findIndex((r) => sameSignature(r, sig));
    if (at < 0) { reps.push(sig); at = reps.length - 1; }
    return at + 1;
  });
}
