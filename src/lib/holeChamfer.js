// Фаска (зенковка) отверстий: у каждого ряда свой радиус фаски на поверхности
// листа (R) и глубина (d). Ряд 0 — основной (es.holeChamferR/D), ряды 1… —
// es.holeRows[i].chamferR/D. Фаска не влияет на расстановку отверстий и на
// DXF-рез — она для 3D и для проверки.
import { generateHoles, getContours, holeParams, roundedContourPoints } from "@/lib/dxfHoles";

const num = (v) => Number(v) || 0;

// Фаски по рядам: [{ R, d } | null] (null — фаски нет).
export function chamferSpecs(es) {
  const one = (R, d) => (num(R) > 0 ? { R: num(R), d: num(d) } : null);
  const rows = Array.isArray(es?.holeRows) ? es.holeRows : [];
  return [one(es?.holeChamferR, es?.holeChamferD), ...rows.map((r) => one(r?.chamferR, r?.chamferD))];
}

// Фаска отверстия, если она реально получится (R > r, d > 0).
export function holeChamfer(h, specs) {
  const s = specs && specs[h.row || 0];
  // Фаска (зенковка) — только у круглого отверстия.
  if (h && h.shape && h.shape !== "circle") return null;
  return s && s.R > h.r + 1e-9 && s.d > 0 ? s : null;
}

// Угол фаски (полный, при вершине конуса), градусы.
export const chamferAngle = (R, r, d) => (d > 0 && R > r ? (2 * Math.atan((R - r) / d) * 180) / Math.PI : 0);

const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};

// Расстояние от точки до ближайшего края детали.
function edgeDistance(contours, p) {
  let best = Infinity;
  for (const c of contours) {
    if (c.kind === "circle") best = Math.min(best, Math.abs(Math.hypot(p.x - c.cx, p.y - c.cy) - c.r));
    else if (c.pts && c.pts.length > 1) {
      const n = c.pts.length, last = c.closed === false ? n - 1 : n;
      for (let i = 0; i < last; i++) best = Math.min(best, segDist(p, c.pts[i], c.pts[(i + 1) % n]));
    }
  }
  return best;
}

// Проверка фасок: по рядам — список замечаний { text, args, warn }.
// thickness — толщина листа (0 — неизвестна).
export function chamferIssues(data, es, thickness = 0) {
  const specs = chamferSpecs(es);
  const out = specs.map(() => []);
  if (!data || !es?.addHoles || !specs.some(Boolean)) return out;
  const p = holeParams(es);
  let holes = [];
  try { holes = generateHoles(data, p); } catch { holes = []; }
  const diam = [num(p?.diameter), ...(p?.rows || []).map((r) => num(r.diameter))];
  const T = num(thickness);
  specs.forEach((s, k) => {
    if (!s) return;
    const r = diam[k] / 2;
    if (!(s.R > r)) { out[k].push({ text: "Радиус фаски {0} мм не больше радиуса отверстия {1} мм — фаски не будет", args: [s.R, r], warn: true }); return; }
    if (!(s.d > 0)) { out[k].push({ text: "Укажите глубину фаски", args: [], warn: true }); return; }
    if (T > 0 && s.d > T + 1e-9) out[k].push({ text: "Глубина фаски {0} мм больше толщины листа {1} мм", args: [s.d, T], warn: true });
    const a = chamferAngle(s.R, r, s.d);
    out[k].push({ text: "Угол фаски ≈ {0}° (для 90° глубина = {1} мм)", args: [Math.round(a), Math.round((s.R - r) * 100) / 100], warn: false });
  });
  // Фаски выходят за край детали и задевают друг друга.
  const outerR = (h) => holeChamfer(h, specs)?.R || h.r;
  let contours = [];
  try {
    const all = getContours(data);
    const filled = all.some((c) => c.filled);
    contours = all.filter((c) => !(filled && c.role === "inner")).map((c) => (c.kind === "circle" ? c : { ...c, pts: c.rounded && c.radius > 0 ? roundedContourPoints(c.points, c.radius) : c.points }));
  } catch { contours = []; }
  const edgeRows = new Set(), overlapRows = new Set();
  const cell = Math.max(1, 2 * Math.max(...holes.map(outerR), 1)), grid = new Map();
  for (const h of holes) {
    const ch = holeChamfer(h, specs);
    const R = ch ? ch.R : h.r;
    if (ch && contours.length && edgeDistance(contours, { x: h.cx, y: h.cy }) < R - 1e-6) edgeRows.add(h.row || 0);
    const gx = Math.floor(h.cx / cell), gy = Math.floor(h.cy / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of grid.get(`${gx + i},${gy + j}`) || []) {
        const oc = holeChamfer(o, specs);
        if (!ch && !oc) continue;
        if (Math.hypot(o.cx - h.cx, o.cy - h.cy) < R + (oc ? oc.R : o.r) - 1e-6) { if (ch) overlapRows.add(h.row || 0); if (oc) overlapRows.add(o.row || 0); }
      }
    }
    const key = `${gx},${gy}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(h);
  }
  for (const k of edgeRows) out[k]?.push({ text: "Фаска выходит за край детали", args: [], warn: true });
  for (const k of overlapRows) out[k]?.push({ text: "Фаски соседних отверстий пересекаются", args: [], warn: true });
  return out;
}
