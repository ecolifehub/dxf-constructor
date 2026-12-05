// Симметричное деление контура: лучи из центра (центр масс по площади).
// Выпуклый многоугольник — к вершинам или серединам сторон (как раньше).
// Невыпуклый (заготовка короба, крест, звезда с вырезами) — по осям зеркальной
// симметрии: лучи к каждой вершине давали узкие клинья через вырезы.

function areaCentroid(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const c = p.x * q.y - q.x * p.y;
    a += c; cx += (p.x + q.x) * c; cy += (p.y + q.y) * c;
  }
  if (Math.abs(a) < 1e-9) {
    return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
  return a / 2;
}

// Убирает совпадающие и лежащие на одной прямой точки.
function cleanRing(pts, eps) {
  let out = pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(p.x - q.x, p.y - q.y) > eps; });
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
      const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const l = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      if (Math.abs(cr) / l < eps) { out = out.filter((_, k) => k !== i); changed = true; break; }
    }
  }
  return out;
}

export function isConvexRing(pts, eps = 1e-6) {
  const s = Math.sign(signedArea(pts));
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cr * s < -eps) return false;
  }
  return true;
}

// Направления (в градусах, 0…180) осей зеркальной симметрии через c.
export function mirrorAxes(pts, c, tol) {
  const cand = [0, 90];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    cand.push(Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI);
    cand.push(Math.atan2((p.y + q.y) / 2 - c.y, (p.x + q.x) / 2 - c.x) * 180 / Math.PI);
  });
  const seen = [];
  const axes = [];
  for (let d of cand) {
    d = ((d % 180) + 180) % 180;
    if (seen.some((s) => Math.min(Math.abs(s - d), 180 - Math.abs(s - d)) < 0.5)) continue;
    seen.push(d);
    const r = d * Math.PI / 180, ux = Math.cos(r), uy = Math.sin(r);
    const ok = pts.every((p) => {
      const dx = p.x - c.x, dy = p.y - c.y, t = dx * ux + dy * uy;
      const mx = c.x + 2 * t * ux - dx, my = c.y + 2 * t * uy - dy;
      return pts.some((q) => Math.hypot(q.x - mx, q.y - my) < tol);
    });
    if (ok) axes.push(d);
  }
  return axes;
}

// Самое дальнее пересечение луча c + t·u (t > 0) с контуром.
function rayExit(pts, c, ux, uy) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    const den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a.x - c.x) * ey - (a.y - c.y) * ex) / den;
    const s = ((a.x - c.x) * uy - (a.y - c.y) * ux) / den;
    if (t > 1e-9 && s >= -1e-9 && s <= 1 + 1e-9 && (best == null || t > best)) best = t;
  }
  return best;
}

/**
 * Лучи симметричного деления: [{ vertex, centroid }] — отрезок от точки на
 * контуре к центру (как у разделителей symVertex/symCentroid).
 * mode: "vertices" | "midpoints".
 */
export function symmetryRays(outer, mode = "vertices") {
  if (!outer || outer.length < 3) return { rays: [], kind: "none" };
  let w = 0;
  { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of outer) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } w = Math.max(x1 - x0, y1 - y0); }
  const pts = cleanRing(outer, w * 1e-6);
  const c = areaCentroid(pts);
  if (isConvexRing(pts, w * 1e-6)) {
    const rays = mode === "midpoints"
      ? pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return { vertex: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, centroid: c }; })
      : pts.map((p) => ({ vertex: { x: p.x, y: p.y }, centroid: c }));
    return { rays, kind: mode };
  }
  const axes = mirrorAxes(pts, c, w * 0.002);
  const rays = [];
  for (const d of axes) {
    for (const s of [0, 180]) {
      const r = (d + s) * Math.PI / 180, ux = Math.cos(r), uy = Math.sin(r);
      const t = rayExit(pts, c, ux, uy);
      if (t != null) rays.push({ vertex: { x: c.x + ux * t, y: c.y + uy * t }, centroid: c });
    }
  }
  return { rays, kind: rays.length ? "axes" : "none" };
}
