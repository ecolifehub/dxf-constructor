// Эмуляция гибки листа по линиям (без three.js — считается и в тестах).
// Линия гиба — отрезок { a, b, angle } в координатах контура фигуры (мм):
// angle > 0 — грань поднимается вверх (к зрителю), < 0 — вниз.
// Лист режется линиями на грани (splitBySegments), от основания (самая большая
// грань или та, где точка base) грани поворачиваются вокруг своих линий по цепочке.
import { getSplittablePolygon, splitBySegments, pointInPolygon } from "@/lib/dxfSplit";

const EPS = 1e-6;
const sub = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
const len = (v) => Math.hypot(v.x, v.y);
const area = (ring) => ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;

// Контур фигуры для гибки: [{ outer, holes }] ломаными (дуги разбиты).
export function bendRegions(data) {
  const shape = data ? getSplittablePolygon(data) : null;
  if (!shape) return [];
  return shape.regions ? shape.regions.map((r) => ({ outer: r.outer, holes: r.holes || [] })) : [{ outer: shape.outer, holes: shape.holes || [] }];
}

const inside = (p, regions) => regions.some((r) => pointInPolygon(p, r.outer) && !(r.holes || []).some((h) => pointInPolygon(p, h)));

// Пересечение прямой p + t·d с рёбрами колец → отсортированные t.
function lineHits(p, d, regions) {
  const ts = [];
  for (const r of regions) for (const ring of [r.outer, ...(r.holes || [])]) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const e = sub(b, a);
      const den = d.x * e.y - d.y * e.x;
      if (Math.abs(den) < 1e-12) continue;
      const w = sub(a, p);
      const t = (w.x * e.y - w.y * e.x) / den;
      const u = (w.x * d.y - w.y * d.x) / den;
      if (u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
    }
  }
  return ts.sort((x, y) => x - y);
}

// Линия через точку p в направлении dir, обрезанная по материалу, в котором
// лежит p (от края до края). → { a, b } или null.
export function clipLineAt(regions, p, dir) {
  const l = len(dir);
  if (!(l > EPS) || !inside(p, regions)) return null;
  const d = { x: dir.x / l, y: dir.y / l };
  const ts = lineHits(p, d, regions);
  let lo = -Infinity, hi = Infinity;
  for (const t of ts) { if (t <= 0 && t > lo) lo = t; if (t > 0 && t < hi) hi = t; }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  return { a: { x: p.x + d.x * lo, y: p.y + d.y * lo }, b: { x: p.x + d.x * hi, y: p.y + d.y * hi } };
}

// Отрезок a–b продлевается до краёв материала (если концы чуть не дотянуты).
export function extendToEdges(regions, a, b) {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const c = clipLineAt(regions, mid, sub(b, a));
  if (!c) return { a, b };
  // Сохраняем направление a → b.
  const d = sub(b, a);
  return (c.b.x - c.a.x) * d.x + (c.b.y - c.a.y) * d.y >= 0 ? c : { a: c.b, b: c.a };
}

// Автоматические линии: между внутренними (вогнутыми) углами внешнего контура
// по горизонтали и вертикали, если отрезок целиком в материале — развёртка
// коробки («Вырезать углы»), швеллера с вырезами и т. п.
export function autoBendLines(regions) {
  const out = [];
  for (const r of regions) {
    const ring = area(r.outer) < 0 ? [...r.outer].reverse() : r.outer;
    const n = ring.length;
    const reflex = [];
    for (let i = 0; i < n; i++) {
      const p0 = ring[(i - 1 + n) % n], p1 = ring[i], p2 = ring[(i + 1) % n];
      const u = sub(p1, p0), v = sub(p2, p1);
      if (len(u) < EPS || len(v) < EPS) continue;
      const cross = u.x * v.y - u.y * v.x, dot = u.x * v.x + u.y * v.y;
      // Правый поворот (вогнутый угол), не разворот назад (прорезь).
      if (cross < -EPS && dot > -0.999 * len(u) * len(v)) reflex.push(p1);
    }
    const uniq = reflex.filter((p, i) => reflex.findIndex((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-3) === i);
    for (let i = 0; i < uniq.length; i++) for (let j = i + 1; j < uniq.length; j++) {
      const p = uniq[i], q = uniq[j];
      const horiz = Math.abs(p.y - q.y) < 1e-3, vert = Math.abs(p.x - q.x) < 1e-3;
      if (!horiz && !vert) continue;
      // Весь отрезок внутри материала (пробы по длине).
      let ok = true;
      for (let k = 1; k < 10 && ok; k++) {
        const s = { x: p.x + ((q.x - p.x) * k) / 10, y: p.y + ((q.y - p.y) * k) / 10 };
        ok = inside(s, [r]);
      }
      if (!ok) continue;
      // Между ними нет другого внутреннего угла на той же прямой.
      const between = uniq.some((o, k) => k !== i && k !== j
        && Math.abs((o.x - p.x) * (q.y - p.y) - (o.y - p.y) * (q.x - p.x)) < 1e-3
        && (o.x - p.x) * (q.x - o.x) + (o.y - p.y) * (q.y - o.y) > 1e-6);
      if (!between) out.push({ a: { x: p.x, y: p.y }, b: { x: q.x, y: q.y } });
    }
  }
  return out;
}

// Вращение точки (x, y, z) вокруг оси через точку o с единичным направлением k.
function rotate(pt, o, k, ang) {
  const v = { x: pt.x - o.x, y: pt.y - o.y, z: pt.z - o.z };
  const c = Math.cos(ang), s = Math.sin(ang);
  const kv = k.x * v.x + k.y * v.y + k.z * v.z;
  const cx = k.y * v.z - k.z * v.y, cy = k.z * v.x - k.x * v.z, cz = k.x * v.y - k.y * v.x;
  return {
    x: o.x + v.x * c + cx * s + k.x * kv * (1 - c),
    y: o.y + v.y * c + cy * s + k.y * kv * (1 - c),
    z: o.z + v.z * c + cz * s + k.z * kv * (1 - c),
  };
}

// Грань → точка внутри неё (для поиска соседей и основания).
function interiorPoint(face) {
  const ring = face.outer;
  const xs = ring.map((p) => p.x), ys = ring.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  for (let k = 1; k < 40; k++) {
    for (let j = 1; j < 40; j++) {
      const p = { x: minX + ((maxX - minX) * j) / 40, y: minY + ((maxY - minY) * ((k * 17) % 40 || 1)) / 40 };
      if (inside(p, [face])) return p;
    }
  }
  return ring[0];
}

// Гибка: грани и для каждой цепочка поворотов от основания.
// lines: [{ a, b, angle }], base — точка основания (или null — самая большая грань),
// t — толщина (ось гиба вверх — по верхней стороне, вниз — по нижней).
// → { faces: [{ outer, holes, chain: [{ o, k, angle }], line, depth }], base, lines, errors }
export function foldModel(regions, lines, { base = null, t = 1 } = {}) {
  const valid = (lines || []).filter((l) => l && l.a && l.b && len(sub(l.b, l.a)) > EPS);
  const faces = regions.flatMap((r) => splitBySegments(r, valid.map((l) => ({ p1: l.a, p2: l.b }))))
    .filter((f) => f.outer && f.outer.length >= 3 && Math.abs(area(f.outer)) > 1e-3)
    .map((f) => ({ outer: f.outer, holes: f.holes || [], inner: null }));
  faces.forEach((f) => { f.inner = interiorPoint(f); f.area = Math.abs(area(f.outer)) - f.holes.reduce((s, h) => s + Math.abs(area(h)), 0); });
  const faceAt = (p) => faces.findIndex((f) => inside(p, [f]));
  // Соседи через линии: пробы по обе стороны линии.
  const adj = faces.map(() => []);
  valid.forEach((l, li) => {
    const d = sub(l.b, l.a), L = len(d);
    const nrm = { x: -d.y / L, y: d.x / L };
    const eps = Math.max(0.05, Math.min(1, L * 0.002));
    const seen = new Set();
    for (let k = 1; k < 20; k++) {
      const m = { x: l.a.x + (d.x * k) / 20, y: l.a.y + (d.y * k) / 20 };
      const fl = faceAt({ x: m.x + nrm.x * eps, y: m.y + nrm.y * eps });
      const fr = faceAt({ x: m.x - nrm.x * eps, y: m.y - nrm.y * eps });
      if (fl < 0 || fr < 0 || fl === fr) continue;
      const key = fl + ":" + fr;
      if (seen.has(key)) continue;
      seen.add(key);
      adj[fl].push({ to: fr, li, side: -1 }); // сосед справа от линии
      adj[fr].push({ to: fl, li, side: 1 }); // сосед слева
    }
  });
  if (!faces.length) return { faces: [], base: -1, lines: valid, errors: [] };
  let root = base ? faceAt(base) : -1;
  if (root < 0) root = faces.reduce((bi, f, i) => (f.area > faces[bi].area ? i : bi), 0);
  // Обход в ширину: каждая грань получает цепочку поворотов (от основания к ней).
  faces.forEach((f) => { f.chain = null; f.depth = -1; f.line = -1; });
  faces[root].chain = [];
  faces[root].depth = 0;
  const queue = [root];
  const errors = [];
  while (queue.length) {
    const i = queue.shift();
    for (const e of adj[i]) {
      if (faces[e.to].chain) continue;
      const l = valid[e.li];
      const d = sub(l.b, l.a), L = len(d);
      // Поворот вокруг a→b на +угол поднимает грань слева (side = 1),
      // грань справа (side = −1) поднимается поворотом на −угол.
      const ang = ((Number(l.angle) || 0) * Math.PI) / 180;
      const signed = e.side * ang;
      const up = ang >= 0;
      faces[e.to].chain = [...faces[i].chain, { o: { x: l.a.x, y: l.a.y, z: up ? t : 0 }, k: { x: d.x / L, y: d.y / L, z: 0 }, angle: signed }];
      faces[e.to].depth = faces[i].depth + 1;
      faces[e.to].line = e.li;
      queue.push(e.to);
    }
  }
  faces.forEach((f, i) => { if (!f.chain) { f.chain = []; f.loose = true; errors.push(i); } });
  return { faces, base: root, lines: valid, errors };
}

// Точка грани после гибки на долю progress (0 — плоско, 1 — полностью).
// Повороты применяются от последнего к первому: сначала вокруг своей линии,
// затем вся ветка — вокруг линий предков.
export function foldPoint(p, chain, progress = 1) {
  let q = { x: p.x, y: p.y, z: p.z || 0 };
  for (let i = chain.length - 1; i >= 0; i--) q = rotate(q, chain[i].o, chain[i].k, chain[i].angle * progress);
  return q;
}

// Габарит согнутой детали (мм) — для подписи «В сборе».
export function foldedBounds(model, progress = 1, t = 1) {
  const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const f of model.faces) for (const p of f.outer) for (const z of [0, t]) {
    const q = foldPoint({ x: p.x, y: p.y, z }, f.chain, progress);
    b.minX = Math.min(b.minX, q.x); b.maxX = Math.max(b.maxX, q.x);
    b.minY = Math.min(b.minY, q.y); b.maxY = Math.max(b.maxY, q.y);
    b.minZ = Math.min(b.minZ, q.z); b.maxZ = Math.max(b.maxZ, q.z);
  }
  return b;
}

let seq = 0;
export const newBendId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;
