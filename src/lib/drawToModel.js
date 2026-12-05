// «Применить к модели»: рисунок переносится обратно в макеты 3D-модели и «2D модель».
// Каждая замкнутая область, которую образуют линии (со вложенными отверстиями),
// становится отдельной фигурой «Произвольный контур». Линии, которые не замыкают
// ни одной области, в модель не попадают.
import { objectPolyline } from "./drawObjects";
import { pointInPolygon } from "./dxfSplit";
import { splitAtIntersections } from "./drawTrim";

const signedArea = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
};

function dropClosingDuplicate(pts) {
  const out = pts.slice();
  while (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-6) out.pop();
  return out;
}

function pieceLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len;
}

// Замкнутые области, которые образуют линии рисунка (как заливка в CAD): куски
// между пересечениями — рёбра плоского графа, грани графа — области. Пример: круг,
// у которого обрезана часть, и второй круг дают два контура — «полумесяц» и круг.
export function drawFaceRings(objects = [], tol = 1e-3) {
  const pieces = splitAtIntersections(objects);
  const rings = [];
  const nodes = [];
  const nodeOf = (p) => {
    let n = nodes.find((q) => Math.hypot(q.x - p.x, q.y - p.y) <= tol);
    if (!n) nodes.push((n = { x: p.x, y: p.y, out: [] }));
    return n;
  };

  const edges = [];
  for (const piece of pieces) {
    const poly = objectPolyline({ points: piece.points, closed: piece.closed });
    if (piece.closed) {
      const pts = dropClosingDuplicate(poly);
      if (pts.length >= 3) rings.push({ pts, color: piece.color });
      continue;
    }
    if (poly.length < 2) continue;
    const a = nodeOf(poly[0]);
    const b = nodeOf(poly[poly.length - 1]);
    const edge = { poly, color: piece.color, length: pieceLength(poly), alive: true };
    const fwd = { edge, from: a, to: b, pts: poly };
    const rev = { edge, from: b, to: a, pts: poly.slice().reverse() };
    fwd.twin = rev;
    rev.twin = fwd;
    a.out.push(fwd);
    b.out.push(rev);
    edges.push(edge);
  }

  // Висячие концы (линия, которая никуда не ведёт) в области не входят.
  let pruned = true;
  while (pruned) {
    pruned = false;
    for (const n of nodes) {
      const live = n.out.filter((h) => h.edge.alive);
      if (live.length === 1 && live[0].to !== n) {
        live[0].edge.alive = false;
        pruned = true;
      }
    }
  }

  // Направление выхода полуребра: на точку чуть дальше по линии.
  for (const n of nodes) {
    n.out = n.out.filter((h) => h.edge.alive);
    for (const h of n.out) {
      const q = h.pts.find((p) => Math.hypot(p.x - n.x, p.y - n.y) > tol) || h.pts[h.pts.length - 1];
      h.angle = Math.atan2(q.y - n.y, q.x - n.x);
    }
    n.out.sort((a, b) => a.angle - b.angle);
  }

  // Обход граней: из узла v берём ребро, ближайшее по часовой стрелке после
  // обратного. Грани против часовой стрелки (площадь > 0) — внутренние области.
  const visited = new Set();
  for (const n of nodes) {
    for (const start of n.out) {
      if (visited.has(start)) continue;
      const cycle = [];
      let h = start;
      let guard = 0;
      while (h && !visited.has(h) && guard++ < 10000) {
        visited.add(h);
        cycle.push(h);
        const v = h.to;
        const k = v.out.length;
        const i = v.out.indexOf(h.twin);
        h = k ? v.out[(i - 1 + k) % k] : null;
      }
      if (h !== start) continue;
      const pts = [];
      for (const he of cycle) pts.push(...he.pts.slice(0, -1));
      if (pts.length < 3 || signedArea(pts) <= 1e-6) continue;
      const main = cycle.reduce((best, he) => (he.edge.length > best.edge.length ? he : best), cycle[0]);
      rings.push({ pts, color: main.edge.color });
    }
  }
  return rings;
}

// Лежит ли кольцо a внутри кольца b: проверяется точка a, не лежащая на границе b.
function ringInside(a, b) {
  const onBoundary = (p) => b.some((q, i) => {
    const r = b[(i + 1) % b.length];
    const dx = r.x - q.x, dy = r.y - q.y;
    const len2 = dx * dx + dy * dy || 1e-18;
    const t = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / len2));
    return Math.hypot(p.x - q.x - dx * t, p.y - q.y - dy * t) < 1e-3;
  });
  const p = a.find((pt) => !onBoundary(pt));
  return p ? pointInPolygon(p, b) : false;
}

// Области → внешний контур и его отверстия (чётная глубина вложенности — внешний,
// нечётная — отверстие). Координаты — как в рисунке.
export function drawRegions(objects = []) {
  const rings = drawFaceRings(objects)
    .map((r) => ({ ...r, area: Math.abs(signedArea(r.pts)) }))
    .sort((a, b) => b.area - a.area);
  const depth = rings.map(() => 0);
  const parent = rings.map(() => -1);
  for (let i = 0; i < rings.length; i++) {
    for (let j = i - 1; j >= 0; j--) {
      if (ringInside(rings[i].pts, rings[j].pts)) {
        parent[i] = j;
        depth[i] = depth[j] + 1;
        break;
      }
    }
  }
  const regions = [];
  const regionOf = rings.map(() => -1);
  rings.forEach((r, i) => {
    if (depth[i] % 2 === 0) {
      regionOf[i] = regions.length;
      regions.push({ outer: r.pts, holes: [], color: r.color });
    } else if (parent[i] >= 0 && regionOf[parent[i]] >= 0) {
      regions[regionOf[parent[i]]].holes.push(r.pts);
    }
  });
  return regions;
}

const round = (v) => Math.round(v * 100) / 100;

// Рисунок → фигуры модели. Настройки профиля (W, H, L, цвет и т.д.) берутся
// у base (первая фигура модели). Каждая фигура хранит контур вокруг своего
// центра, а положение — в transform, поэтому в рисунке она встаёт на то же место.
export function drawingToFigures(objects = [], { baseData = {}, baseColor = null, makeFigure }) {
  const regions = drawRegions(objects);
  const figures = regions.map((r) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of r.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = round((minX + maxX) / 2), cy = round((minY + maxY) / 2);
    const shift = (pts) => pts.map((p) => ({ x: round(p.x - cx), y: round(p.y - cy) }));
    const figure = makeFigure({
      ...baseData,
      construction_type: "custom",
      custom_contour: { polygons: [{ outer: shift(r.outer), holes: r.holes.map(shift) }] },
      side_lengths: [],
      angles: [],
      filled: true,
    });
    return { ...figure, color: r.color || baseColor, transform: { offsetX: cx, offsetY: cy, angle: 0 } };
  });
  return { figures };
}
