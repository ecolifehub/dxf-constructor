// Эмуляция гибки листа по линиям (без three.js — считается и в тестах).
// Линия гиба — отрезок { a, b, angle } в координатах контура фигуры (мм):
// angle > 0 — грань поднимается вверх (к зрителю), < 0 — вниз.
// Лист режется линиями на грани (splitBySegments), от основания (самая большая
// грань или та, где точка base) грани поворачиваются вокруг своих линий по цепочке.
import { getSplittablePolygon, splitBySegments, pointInPolygon } from "@/lib/dxfSplit";
import { getContours } from "@/lib/dxfHoles";
import { arcFromBulge } from "@/lib/contourArcs";
import { subtractRegions } from "@/lib/polygonDifference";

const EPS = 1e-6;
const sub = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
const len = (v) => Math.hypot(v.x, v.y);
const area = (ring) => ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;

// Контур фигуры для гибки: [{ outer, holes }] ломаными (дуги разбиты).
export function bendRegions(data) {
  const shape = data ? getSplittablePolygon(data) : null;
  if (!shape) return [];
  const regs = shape.regions ? shape.regions.map((r) => ({ outer: r.outer, holes: r.holes || [] })) : [{ outer: shape.outer, holes: shape.holes || [] }];
  // Прорези шириной 0 («Прорезь глубже», одна линия реза): контур идёт туда и
  // обратно. Это уже разрез лазером — убираем «шип» из контура и храним как slits.
  return regs.map((r) => {
    const slits = [];
    const outer = stripSlits(r.outer, slits);
    const holes = r.holes.map((h) => stripSlits(h, slits)).filter((h) => h.length >= 3);
    return { outer, holes, slits };
  });
}

// Узкий паз (ширина ≤ SLOT_MAX, «Ширина прорези» > 0): прямоугольный выступ
// контура внутрь A→B→C→D с короткой стороной BC — тоже линия реза по оси паза.
const SLOT_MAX = 3;
function collapseSlots(ring, slits) {
  let pts = ring.slice();
  let changed = true;
  while (changed && pts.length >= 6) {
    changed = false;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const A = pts[i], Bp = pts[(i + 1) % n], C = pts[(i + 2) % n], D = pts[(i + 3) % n];
      if ([A, Bp, C].some((q) => Number(q.bulge))) continue;
      const ab = sub(Bp, A), bc = sub(C, Bp), cd = sub(D, C);
      const lab = len(ab), lbc = len(bc), lcd = len(cd);
      if (!(lbc > 1e-6 && lbc <= SLOT_MAX && lab >= 2 * lbc && lcd >= 2 * lbc)) continue;
      const u = { x: ab.x / lab, y: ab.y / lab };
      if (u.x * cd.x / lcd + u.y * cd.y / lcd > -0.999) continue; // AB и CD навстречу
      if (Math.abs(u.x * bc.x + u.y * bc.y) > 1e-6 * lbc + 1e-9) continue; // BC поперёк
      if (Math.abs(Math.abs(lab - lcd)) > lbc * 1.5 || len(sub(D, A)) > lbc * 1.6) continue;
      const tip = { x: (Bp.x + C.x) / 2, y: (Bp.y + C.y) / 2 };
      // Основание паза — на оси; если в A или D уже начинается другая прорезь
      // (паз в обе стороны из угла), основание — пересечение осей.
      const midAD = { x: (A.x + D.x) / 2, y: (A.y + D.y) / 2 };
      const proj = (tip.x - midAD.x) * u.x + (tip.y - midAD.y) * u.y;
      let M = { x: tip.x - u.x * proj, y: tip.y - u.y * proj };
      const near = (q, r) => Math.hypot(q.x - r.x, q.y - r.y) < 1e-6;
      for (const sl of slits) {
        if (!(near(sl.a, A) || near(sl.a, D))) continue;
        const v = sub(sl.b, sl.a), den = u.x * v.y - u.y * v.x;
        if (Math.abs(den) < 1e-9) continue;
        const w = sub(sl.b, tip);
        const t = (w.x * v.y - w.y * v.x) / den;
        M = { x: tip.x + u.x * t, y: tip.y + u.y * t };
        sl.a = M;
      }
      slits.push({ a: M, b: tip });
      const keep = pts.filter((_, j) => j !== (i + 1) % n && j !== (i + 2) % n && j !== (i + 3) % n);
      const at = keep.indexOf(A);
      keep[at] = { x: M.x, y: M.y };
      pts = keep;
      changed = true;
      break;
    }
  }
  return pts;
}

function stripSlits(ring0, slits, collapse = true) {
  const same = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
  const ring = collapse ? collapseSlots(ring0, slits) : ring0;
  let pts = ring.filter((p, i) => !same(p, ring[(i + 1) % ring.length]) || ring.length < 2);
  let changed = true;
  while (changed && pts.length >= 3) {
    changed = false;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
      if (Number(p0.bulge) || Number(p1.bulge)) continue;
      if (!same(p0, p2)) continue;
      slits.push({ a: { x: p0.x, y: p0.y }, b: { x: p1.x, y: p1.y } });
      // Убираем вершину шипа и повтор точки возврата.
      const drop = new Set([i, (i + 1) % n]);
      pts = pts.filter((_, j) => !drop.has(j));
      changed = true;
      break;
    }
  }
  return pts;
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

function segDist(q, a, b) {
  const e = sub(b, a), L2 = e.x * e.x + e.y * e.y;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * e.x + (q.y - a.y) * e.y) / L2)) : 0;
  return Math.hypot(q.x - a.x - e.x * t, q.y - a.y - e.y * t);
}

// Линия через точку p в направлении dir — только по материалу: участок, где
// материал с обеих сторон линии (вдоль кромки контура линия не идёт). Щелчок
// в вершине (угол выреза) берёт соседний участок внутри. → { a, b } или null.
// metal = true: участок вдоль прорези (по её линии) — не металл. Прорезь поперёк
// линии (пересекает или упирается концом) всегда разрывает «прогон»: по ту
// сторону прорези металл уже отрезан.
function interiorRuns(regions, p, dir, metal = false) {
  const l = len(dir);
  if (!(l > EPS)) return null;
  const d = { x: dir.x / l, y: dir.y / l }, n = { x: -d.y, y: d.x };
  const all = regions.flatMap((r) => r.outer);
  if (!all.length) return null;
  const xs = all.map((q) => q.x), ys = all.map((q) => q.y);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const eps = Math.max(1e-6, size * 1e-5);
  const ts = lineHits(p, d, regions);
  // Вершины на самой линии (там начинаются участки вдоль кромки).
  for (const r of regions) for (const ring of [r.outer, ...(r.holes || [])]) for (const v of ring) {
    const w = sub(v, p);
    if (Math.abs(w.x * d.y - w.y * d.x) < eps) ts.push(w.x * d.x + w.y * d.y);
  }
  const allSlits = regions.flatMap((r) => r.slits || []);
  const cross = (q) => q.x * d.y - q.y * d.x;
  const along = allSlits.filter((sl) => Math.abs(cross(sub(sl.a, p))) < eps && Math.abs(cross(sub(sl.b, p))) < eps);
  const slits = metal ? along : [];
  for (const sl of slits) for (const v of [sl.a, sl.b]) {
    const w = sub(v, p);
    ts.push(w.x * d.x + w.y * d.y);
  }
  const hard = [];
  for (const sl of allSlits) {
    if (along.includes(sl)) continue;
    const e = sub(sl.b, sl.a);
    const den = d.x * e.y - d.y * e.x;
    if (Math.abs(den) < 1e-12) continue;
    const w = sub(sl.a, p);
    const t = (w.x * e.y - w.y * e.x) / den;
    const u = (w.x * d.y - w.y * d.x) / den;
    const tolU = eps / (len(e) || 1);
    if (u >= -tolU && u <= 1 + tolU) { ts.push(t); hard.push(t); }
  }
  ts.push(0);
  ts.sort((x, y) => x - y);
  const uniq = ts.filter((t, i) => i === 0 || t - ts[i - 1] > eps);
  const at = (t) => ({ x: p.x + d.x * t, y: p.y + d.y * t });
  const interior = (t) => {
    const q = at(t);
    if (slits.some((sl) => segDist(q, sl.a, sl.b) < eps * 2)) return false; // по прорези — уже разрезано
    return inside({ x: q.x + n.x * eps * 4, y: q.y + n.y * eps * 4 }, regions) && inside({ x: q.x - n.x * eps * 4, y: q.y - n.y * eps * 4 }, regions);
  };
  // Соседние внутренние участки сливаются в «прогоны» (от кромки до кромки).
  const runs = [];
  for (let i = 0; i + 1 < uniq.length; i++) {
    if (!interior((uniq[i] + uniq[i + 1]) / 2)) continue;
    const last = runs[runs.length - 1];
    if (last && Math.abs(last.t1 - uniq[i]) <= eps && !hard.some((h) => Math.abs(h - uniq[i]) <= eps)) last.t1 = uniq[i + 1];
    else runs.push({ t0: uniq[i], t1: uniq[i + 1] });
  }
  // Щелчок ровно в точке разрыва — берём участок по направлению линии.
  return { runs: runs.filter((r) => r.t1 - r.t0 > eps), at, eps, hard };
}

// Линия через точку p в направлении dir — только по материалу: участок, где
// материал с обеих сторон линии (вдоль кромки контура линия не идёт). Щелчок
// в вершине (угол выреза) берёт соседний участок внутри. → { a, b } или null.
export function clipLineAt(regions, p, dir) {
  const R = interiorRuns(regions, p, dir);
  if (!R) return null;
  const run = R.runs.find((r) => r.t0 <= R.eps && r.t1 >= -R.eps);
  return run ? { a: R.at(run.t0), b: R.at(run.t1) } : null;
}

// Где линия a–b (как её нарисовали, точка-точка) режет металл: участки прямой
// по материалу, задевающие отрезок, продлённые до кромок (как в SolidWorks —
// часть линии над вырезом или вдоль кромки не гнёт). → [{ a, b }]
export function bendCuts(regions, l) {
  const d = sub(l.b, l.a), L = len(d);
  const R = interiorRuns(regions, l.a, d);
  if (!R) return [];
  const M = interiorRuns(regions, l.a, d, true);
  const out = [];
  for (const r of R.runs) {
    if (!(r.t1 > R.eps && r.t0 < L - R.eps)) continue;
    // Участки по металлу (без прорезей). Прорезь на линии — «разрыв» гиба:
    // металл по ту сторону прорези не тянется за гибом.
    const parts = M.runs.filter((m) => m.t1 > r.t0 + R.eps && m.t0 < r.t1 - R.eps).map((m) => ({ t0: Math.max(m.t0, r.t0) - r.t0, t1: Math.min(m.t1, r.t1) - r.t0 }));
    // Нарисованная линия должна хоть где-то идти по металлу, а не только по прорези.
    if (!parts.length || !M.runs.some((m) => m.t1 > Math.max(r.t0, 0) + R.eps && m.t0 < Math.min(r.t1, L) - R.eps)) continue;
    const gaps = [];
    let cur = 0;
    for (const pt of parts) { if (pt.t0 > cur + R.eps) gaps.push([cur, pt.t0]); cur = Math.max(cur, pt.t1); }
    if (r.t1 - r.t0 > cur + R.eps) gaps.push([cur, r.t1 - r.t0]);
    out.push({ a: R.at(r.t0), b: R.at(r.t1), gaps, parts: parts.map((pt) => ({ a: R.at(r.t0 + pt.t0), b: R.at(r.t0 + pt.t1) })) });
  }
  return out;
}

// Совпадает ли линия с уже существующей (на одной прямой и перекрываются).
export function sameBendLine(l, m, tol = 0.01) {
  const d = sub(l.b, l.a), L = len(d);
  if (L < EPS) return false;
  const off = (q) => Math.abs((q.x - l.a.x) * d.y - (q.y - l.a.y) * d.x) / L;
  if (off(m.a) > tol || off(m.b) > tol) return false;
  const t = (q) => ((q.x - l.a.x) * d.x + (q.y - l.a.y) * d.y) / L;
  const lo = Math.max(0, Math.min(t(m.a), t(m.b))), hi = Math.min(L, Math.max(t(m.a), t(m.b)));
  return hi - lo > tol;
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
      if (!between) out.push(slitShift(r, { a: { x: p.x, y: p.y }, b: { x: q.x, y: q.y } }));
    }
  }
  return out;
}

// Прорезь из угла поперёк линии («Прорезь глубже» вдоль соседнего гиба): линия
// гиба переносится к концам прорезей — полоска у прорези уходит с этой полкой.
function slitShift(r, l) {
  const slits = r.slits || [];
  if (!slits.length) return l;
  const d = sub(l.b, l.a), L = len(d);
  const k = { x: d.x / L, y: d.y / L };
  // Прорезь по самой линии в этом углу — гиб идёт по ней, линию не двигаем.
  const alongAt = (c) => slits.some((sl) => {
    const e = Math.hypot(sl.a.x - c.x, sl.a.y - c.y) < 1e-3 ? sl.b : Math.hypot(sl.b.x - c.x, sl.b.y - c.y) < 1e-3 ? sl.a : null;
    if (!e) return false;
    const v = sub(e, c);
    return Math.abs(v.x * k.y - v.y * k.x) < 1e-3;
  });
  if (alongAt(l.a) || alongAt(l.b)) return l;
  const from = (c) => slits.map((sl) => (Math.hypot(sl.a.x - c.x, sl.a.y - c.y) < 1e-3 ? sl.b : Math.hypot(sl.b.x - c.x, sl.b.y - c.y) < 1e-3 ? sl.a : null))
    .filter(Boolean).map((e) => sub(e, c))
    .filter((v) => Math.abs(v.x * k.x + v.y * k.y) < 1e-3 && len(v) > 1e-3); // поперёк линии
  const va = from(l.a), vb = from(l.b);
  for (const u of va) for (const w of vb) {
    if (Math.hypot(u.x - w.x, u.y - w.y) > 1e-3) continue;
    // Сдвиг внутрь материала (середина сдвинутой линии в металле).
    const a = { x: l.a.x + u.x, y: l.a.y + u.y }, b = { x: l.b.x + u.x, y: l.b.y + u.y };
    if (inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, [r])) return { a, b };
  }
  return l;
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

// Материал гиба: t — толщина, r — внутренний радиус, k — K-фактор (положение
// нейтрального слоя от внутренней стороны, доля толщины). Длина развёртки гиба
// BA = θ·(r + k·t): эта полоса развёртки (по ширине BA, линия — посередине)
// сворачивается в дугу, нейтральный слой сохраняет длину, наружный — растягивается.
// pos — положение гиба относительно линии (как «Гиб по эскизу» в SolidWorks):
// "center" — по осевой линии (линия — середина зоны гиба), "inside" — материал
// внутри (наружная сторона полки по линии), "outside" — материал снаружи
// (внутренняя сторона полки по линии), "bendOut" — гиб снаружи (зона начинается на линии).
export const BEND_POSITIONS = ["center", "inside", "outside", "bendOut"];
export const BEND_DEFAULTS = { t: 1, r: 1, k: 0.44, pos: "center" };
// K-фактор по R/T, если не задан (типичная таблица для стали, гибка в воздухе):
// R/T < 0,5 — 0,33; < 1 — 0,38; 1…3 — 0,44; 3…5 — 0,47; больше — 0,5.
export function kAuto(r, t) {
  const q = t > 0 ? r / t : 1;
  return q < 0.5 ? 0.33 : q < 1 ? 0.38 : q < 3 ? 0.44 : q < 5 ? 0.47 : 0.5;
}
export function bendMaterial(data) {
  const num = (v, d) => (Number(v) >= 0 && v !== "" && v != null ? Number(v) : d);
  // Толщина гиба — своя или толщина листа фигуры.
  const t = Number(data?.bend_t) > 0 ? Number(data.bend_t) : Number(data?.thickness_mm) > 0 ? Number(data.thickness_mm) : BEND_DEFAULTS.t;
  const pos = BEND_POSITIONS.includes(data?.bend_pos) ? data.bend_pos : "center";
  // R и K не заданы — по толщине: R = T, K — по R/T (kAuto).
  const r = num(data?.bend_r, t);
  const autoR = !(Number(data?.bend_r) >= 0 && data?.bend_r !== "" && data?.bend_r != null);
  const autoK = !(Number(data?.bend_k) >= 0 && data?.bend_k !== "" && data?.bend_k != null);
  return { t, r, k: Math.min(1, num(data?.bend_k, kAuto(r, t))), pos, autoR, autoK };
}
// Начало зоны гиба от линии (в сторону дочерней грани — плюс). ang — угол
// гиба (рад). «Материал внутри / снаружи» — на линии виртуальный острый угол
// наружной / внутренней стороны полки: отступ (R+T)·tg(θ/2) и R·tg(θ/2), как в
// SolidWorks/Inventor (для 90° — R+T и R). Для θ > 170° (подгибка) tg ограничен.
export const halfTan = (ang) => Math.tan(Math.min(Math.abs(Number(ang) || 0), (170 * Math.PI) / 180) / 2);
export function bendZoneStart(ba, mat, ang = Math.PI / 2) {
  if (mat.pos === "inside") return -(mat.r + mat.t) * halfTan(ang);
  if (mat.pos === "outside") return -mat.r * halfTan(ang);
  if (mat.pos === "bendOut") return 0;
  return -ba / 2;
}
// Наружный отступ OSSB = (R+T)·tg(θ/2) и вычет BD = 2·OSSB − BA (для θ ≤ 90°;
// больше 90° — OSSB по виртуальному острому углу так же, как в SolidWorks).
export function bendDeduction(angleDeg, mat) {
  const ang = Math.abs(Number(angleDeg) || 0) * Math.PI / 180;
  const ossb = (mat.r + mat.t) * halfTan(ang);
  return { ba: bendAllowance(angleDeg, mat), ossb, bd: 2 * ossb - bendAllowance(angleDeg, mat) };
}
export const bendAllowance = (angleDeg, mat) => (Math.abs(Number(angleDeg) || 0) * Math.PI / 180) * (mat.r + mat.k * mat.t);

// Гибка: грани и для каждой цепочка гибов от основания.
// lines: [{ a, b, angle }] — линия гиба = середина зоны гиба на развёртке;
// base — точка основания (или null — самая большая грань).
// → { faces: [{ outer, holes, chain: [bend], own, kids: [bend], depth }], base, lines, errors, mat }
// bend = { a, k (вдоль), n (к дочерней грани), L, ang (рад, ≥0), up, ba }.
export function foldModel(regions, lines, opts = {}) {
  const mat = { ...BEND_DEFAULTS, ...(opts.t > 0 ? { t: opts.t, r: opts.r ?? opts.t } : {}), ...(opts.r >= 0 ? { r: opts.r } : {}), ...(opts.k >= 0 ? { k: opts.k } : {}), ...(BEND_POSITIONS.includes(opts.pos) ? { pos: opts.pos } : {}) };
  const base = opts.base || null;
  const valid = (lines || []).filter((l) => l && l.a && l.b && len(sub(l.b, l.a)) > EPS);
  const cuts = valid.flatMap((l, li) => bendCuts(regions, l).map((c) => ({ ...c, li })));
  // Линия гиба упирается в прорезь — разрез продолжается по прорези до края
  // (там металл уже прорезан, иначе грани остались бы связаны в обход).
  const onCut = (q) => cuts.some((c) => segDist(q, c.a, c.b) < 1e-6);
  const extra = [];
  for (const c of cuts) for (const e of [c.a, c.b]) for (const r of regions) for (const sl of r.slits || []) {
    if (segDist(e, sl.a, sl.b) > 1e-6 || Math.hypot(e.x - sl.a.x, e.y - sl.a.y) < 1e-6) continue;
    const mid = { x: (e.x + sl.a.x) / 2, y: (e.y + sl.a.y) / 2 };
    if (onCut(mid) || extra.some((x) => segDist(mid, x.p1, x.p2) < 1e-6)) continue;
    extra.push({ p1: e, p2: sl.a });
  }
  const faces = regions.flatMap((r) => splitBySegments(r, [...cuts.map((c) => ({ p1: c.a, p2: c.b })), ...extra]))
    .filter((f) => f.outer && f.outer.length >= 3 && Math.abs(area(f.outer)) > 1e-3)
    .map((f) => ({ outer: f.outer, holes: f.holes || [], inner: null }));
  faces.forEach((f) => { f.inner = interiorPoint(f); f.area = Math.abs(area(f.outer)) - f.holes.reduce((s, h) => s + Math.abs(area(h)), 0); });
  const faceAt = (p) => faces.findIndex((f) => inside(p, [f]));
  // Соседи через линии: пробы по обе стороны линии.
  const adj = faces.map(() => []);
  cuts.forEach((l, ci) => {
    const li = l.li;
    const d = sub(l.b, l.a), L = len(d);
    const nrm = { x: -d.y / L, y: d.x / L };
    const eps = Math.max(0.05, Math.min(1, L * 0.002));
    const seen = new Set();
    // Пробы только там, где линия идёт по металлу (напротив прорези грани не связаны).
    const spans = (l.parts && l.parts.length ? l.parts : [l]);
    const probes = spans.flatMap((sp) => Array.from({ length: 9 }, (_, k) => ({ x: sp.a.x + ((sp.b.x - sp.a.x) * (k + 1)) / 10, y: sp.a.y + ((sp.b.y - sp.a.y) * (k + 1)) / 10 })));
    for (const m of probes) {
      const fl = faceAt({ x: m.x + nrm.x * eps, y: m.y + nrm.y * eps });
      const fr = faceAt({ x: m.x - nrm.x * eps, y: m.y - nrm.y * eps });
      if (fl < 0 || fr < 0 || fl === fr) continue;
      const key = fl + ":" + fr;
      if (seen.has(key)) continue;
      seen.add(key);
      adj[fl].push({ to: fr, li, ci, side: -1 }); // сосед справа от линии
      adj[fr].push({ to: fl, li, ci, side: 1 }); // сосед слева
    }
  });
  if (!faces.length) return { faces: [], base: -1, lines: valid, errors: [], mat, unused: [] };
  let root = base ? faceAt(base) : -1;
  if (root < 0) root = faces.reduce((bi, f, i) => (f.area > faces[bi].area ? i : bi), 0);
  faces.forEach((f) => { f.chain = null; f.own = null; f.kids = []; f.depth = -1; f.line = -1; });
  faces[root].chain = [];
  faces[root].depth = 0;
  const queue = [root];
  const errors = [];
  while (queue.length) {
    const i = queue.shift();
    for (const e of adj[i]) {
      if (faces[e.to].chain) continue;
      const l = valid[e.li], c = cuts[e.ci];
      const d = sub(c.b, c.a), L = len(d);
      const k = { x: d.x / L, y: d.y / L };
      // n — в сторону дочерней грани (side 1 — слева от a→b).
      const n = e.side > 0 ? { x: -k.y, y: k.x } : { x: k.y, y: -k.x };
      const deg = Number(l.angle) || 0;
      const ba = bendAllowance(deg, mat);
      const bend = { a: { x: c.a.x, y: c.a.y }, gaps: c.gaps || [], k, n, L, ang: Math.abs(deg) * Math.PI / 180, up: deg >= 0, ba, z0: bendZoneStart(ba, mat, Math.abs(deg) * Math.PI / 180), li: e.li };
      faces[e.to].own = bend;
      faces[e.to].chain = [...faces[i].chain, bend];
      faces[i].kids.push(bend);
      faces[e.to].depth = faces[i].depth + 1;
      faces[e.to].line = e.li;
      queue.push(e.to);
    }
  }
  faces.forEach((f, i) => { if (!f.chain) { f.chain = []; f.loose = true; errors.push(i); } });
  // Линии, которые не разделили деталь (не доходят до краёв или идут по кромке).
  const used = new Set(adj.flat().map((e) => e.li));
  const unused = valid.map((l, i) => (used.has(i) ? null : l.id ?? i)).filter((v) => v != null);
  return { faces, base: root, lines: valid, errors, mat, unused, regions };
}

// Один гиб на доле progress: угол φ = θ·progress, зона на развёртке та же (BA),
// радиус нейтрального слоя ρ = BA/φ (в начале большой — гиб пологий).
// p — точка (x, y, z), z от 0 до t. rigid — точка за зоной (без проверки).
function bendMap(q, b, mat, progress, rigid) {
  const phi = b.ang * progress;
  if (!(phi > 1e-9) || !(b.ba > 1e-9)) return q;
  const t = mat.t;
  const s = (q.x - b.a.x) * b.n.x + (q.y - b.a.y) * b.n.y;
  const u = s - b.z0;
  if (!rigid && u <= 0) return q;
  const rho = b.ba / phi;
  const rin = rho - mat.k * t;
  const zz = b.up ? q.z : t - q.z; // гиб вниз — зеркально по толщине
  const r = rin + (t - zz);
  const H = t + rin; // высота оси гиба над нижней стороной
  let offN, z;
  if (!rigid && u <= b.ba) {
    const a = u / rho;
    offN = r * Math.sin(a);
    z = H - r * Math.cos(a);
  } else {
    offN = r * Math.sin(phi) + (u - b.ba) * Math.cos(phi);
    z = H - r * Math.cos(phi) + (u - b.ba) * Math.sin(phi);
  }
  // Начало зоны под точкой: точка, сдвинутая на −u вдоль n.
  const ox = q.x - b.n.x * u, oy = q.y - b.n.y * u;
  return { x: ox + b.n.x * offN, y: oy + b.n.y * offN, z: b.up ? z : t - z };
}

// Точка грани после гибки: сначала своя половина зон дочерних гибов (у края
// грани), затем свой гиб, затем гибы предков (как жёсткое движение).
// ref — точка полоски, к которой относится вершина (центр полоски): у конца
// линии одна вершина общая для гнущейся полоски и плоского металла за концом.
export function foldFacePoint(face, p, mat, progress = 1, ref = p) {
  let q = { x: p.x, y: p.y, z: p.z || 0 };
  const own = face.own;
  const sOwn = own ? (p.x - own.a.x) * own.n.x + (p.y - own.a.y) * own.n.y : Infinity;
  if (own && sOwn - own.z0 <= own.ba) {
    q = bendMap(q, own, mat, progress, false);
  } else {
    // Половина зоны дочернего гиба у края грани. В углу, где сходятся зоны двух
    // гибов (угол коробки), металл остаётся плоским — иначе он гнулся бы только по одной.
    const hits = (face.kids || []).filter((c) => {
      const s = (p.x - c.a.x) * c.n.x + (p.y - c.a.y) * c.n.y;
      const tt = (ref.x - c.a.x) * c.k.x + (ref.y - c.a.y) * c.k.y;
      // Напротив прорези металл отрезан — не тянется за гибом.
      if ((c.gaps || []).some(([g0, g1]) => tt > g0 + 1e-6 && tt < g1 - 1e-6)) return false;
      return s > c.z0 - 1e-9 && s <= 1e-9 && tt >= -1e-6 && tt <= c.L + 1e-6;
    });
    if (hits.length === 1) q = bendMap(q, hits[0], mat, progress, false);
    if (own) q = bendMap(q, own, mat, progress, true);
  }
  const chain = face.chain || [];
  for (let i = chain.length - 2; i >= 0; i--) q = bendMap(q, chain[i], mat, progress, true);
  return q;
}

// Совместимость: точка по цепочке (без зоны) — для старых вызовов.
export function foldPoint(p, chain, progress = 1, mat = BEND_DEFAULTS) {
  return foldFacePoint({ chain, own: chain[chain.length - 1] || null, kids: [] }, p, mat, progress);
}

// Грань → полоски для плавного изгиба: линии реза параллельно гибам внутри зон.
export function faceStrips(face, steps = 6) {
  const segs = [];
  const add = (b, s) => {
    const a = { x: b.a.x + b.n.x * s, y: b.a.y + b.n.y * s };
    const c = clipLineAt([face], { x: a.x + b.k.x * b.L / 2, y: a.y + b.k.y * b.L / 2 }, b.k);
    if (c) segs.push({ p1: c.a, p2: c.b });
  };
  // Своя часть зоны [z0, z0 + BA] ∩ [0, ∞), у дочерних гибов — ∩ (−∞, 0].
  const cuts = (b, lo, hi) => {
    if (!(b.ba > 0) || !(hi > lo + 1e-9)) return;
    for (let j = 0; j <= steps; j++) {
      const v = lo + ((hi - lo) * j) / steps;
      if (Math.abs(v) > 1e-9) add(b, v);
    }
  };
  if (face.own) cuts(face.own, Math.max(0, face.own.z0), face.own.z0 + face.own.ba);
  for (const c of face.kids || []) cuts(c, c.z0, Math.min(0, c.z0 + c.ba));
  // Конец линии внутри грани (металл за концом отделён разгрузкой): грань
  // режется и поперёк — по концу линии, иначе полоски зоны тянулись бы
  // в соседний плоский металл (перекошенные треугольники у конца гиба).
  const endSegs = [];
  const ends = (b, lo, hi) => {
    if (!(b.ba > 0) || !(hi > lo + 1e-9)) return;
    const P = (t, sv) => ({ x: b.a.x + b.k.x * t + b.n.x * sv, y: b.a.y + b.k.y * t + b.n.y * sv });
    for (const t of [0, b.L]) {
      const m = (lo + hi) / 2;
      if (!inside(P(t - 0.01, m), [face]) || !inside(P(t + 0.01, m), [face])) continue;
      endSegs.push({ p1: P(t, lo), p2: P(t, hi) });
    }
  };
  if (face.own) ends(face.own, Math.max(0, face.own.z0), face.own.z0 + face.own.ba);
  for (const c of face.kids || []) ends(c, c.z0, Math.min(0, c.z0 + c.ba));
  // Швы (внутренние стенки полосок и стык граней по линии гиба) — не рисуются.
  const seams = [...segs];
  for (const b of [face.own, ...(face.kids || [])].filter(Boolean)) seams.push({ p1: b.a, p2: { x: b.a.x + b.k.x * b.L, y: b.a.y + b.k.y * b.L } });
  const all = [...segs, ...endSegs];
  const out = all.length
    ? splitBySegments({ outer: face.outer, holes: face.holes || [] }, all).filter((f) => f.outer && f.outer.length >= 3)
    : [{ outer: face.outer, holes: face.holes || [] }];
  out.seams = seams;
  return out;
}

// Габарит согнутой детали (мм).
export const stripRef = (sp) => {
  const o = sp.outer || [];
  return { x: o.reduce((a, p) => a + p.x, 0) / (o.length || 1), y: o.reduce((a, p) => a + p.y, 0) / (o.length || 1) };
};

export function foldedBounds(model, progress = 1) {
  const mat = model.mat || BEND_DEFAULTS;
  const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const f of model.faces) for (const sp of faceStrips(f, 6)) { const r = stripRef(sp); for (const p of sp.outer) for (const z of [0, mat.t]) {
    const q = foldFacePoint(f, { x: p.x, y: p.y, z }, mat, progress, r);
    b.minX = Math.min(b.minX, q.x); b.maxX = Math.max(b.maxX, q.x);
    b.minY = Math.min(b.minY, q.y); b.maxY = Math.max(b.maxY, q.y);
    b.minZ = Math.min(b.minZ, q.z); b.maxZ = Math.max(b.maxZ, q.z);
  } }
  return b;
}

// Размер в сборе в системе основания (как габарит детали в CAD): оси — вдоль
// самой длинной кромки основания и поперёк, высота — от плоскости основания.
// Не зависит от того, как деталь повёрнута на эскизе.
export function foldedSize(model, progress = 1) {
  const mat = model.mat || BEND_DEFAULTS;
  const baseFace = model.faces[model.base];
  if (!baseFace) return null;
  let u = { x: 1, y: 0 }, best = -1;
  const ring = baseFace.outer;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d > best + 1e-9) { best = d; u = { x: (q.x - p.x) / d, y: (q.y - p.y) / d }; }
  });
  const v = { x: -u.y, y: u.x };
  const b = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const f of model.faces) for (const sp of faceStrips(f, 18)) { const r = stripRef(sp); for (const p of sp.outer) for (const z of [0, mat.t]) {
    const q = foldFacePoint(f, { x: p.x, y: p.y, z }, mat, progress, r);
    const a = q.x * u.x + q.y * u.y, c = q.x * v.x + q.y * v.y;
    b.u0 = Math.min(b.u0, a); b.u1 = Math.max(b.u1, a);
    b.v0 = Math.min(b.v0, c); b.v1 = Math.max(b.v1, c);
    b.z0 = Math.min(b.z0, q.z); b.z1 = Math.max(b.z1, q.z);
  } }
  return { x: b.u1 - b.u0, y: b.v1 - b.v0, z: b.z1 - b.z0 };
}

// ---- Проверки гибки (как в CAD) ----
const dot = (a, b) => a.x * b.x + a.y * b.y;
const polyArea = (poly) => Math.abs(area(poly));
// Полоса зоны гиба b на развёртке: s ∈ [lo, hi] поперёк линии, вдоль — по отрезку.
function bandQuad(b, lo, hi) {
  const P = (t, sv) => ({ x: b.a.x + b.k.x * t + b.n.x * sv, y: b.a.y + b.k.y * t + b.n.y * sv });
  return [P(0, lo), P(b.L, lo), P(b.L, hi), P(0, hi)];
}
// Пересечение выпуклых многоугольников (Сазерленд — Ходжман).
function clipConvex(subject, clip) {
  const ccw = area(clip) > 0;
  const inHalf = (p, a, b) => { const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); return ccw ? c >= -1e-12 : c <= 1e-12; };
  const cut = (p, q, a, b) => {
    const d1 = { x: q.x - p.x, y: q.y - p.y }, d2 = { x: b.x - a.x, y: b.y - a.y };
    const den = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(den) < 1e-15) return p;
    const t = ((a.x - p.x) * d2.y - (a.y - p.y) * d2.x) / den;
    return { x: p.x + d1.x * t, y: p.y + d1.y * t };
  };
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const inp = out;
    out = [];
    for (let j = 0; j < inp.length; j++) {
      const p = inp[j], q = inp[(j + 1) % inp.length];
      const pin = inHalf(p, a, b), qin = inHalf(q, a, b);
      if (pin) out.push(p);
      if (pin !== qin) out.push(cut(p, q, a, b));
    }
  }
  return out;
}
const inGap = (b, p) => {
  const tt = (p.x - b.a.x) * b.k.x + (p.y - b.a.y) * b.k.y;
  return (b.gaps || []).some(([g0, g1]) => tt > g0 + 1e-6 && tt < g1 - 1e-6);
};
// Части зон гиба, лежащие на грани: своя — s ∈ [max(0, z0), z0 + BA],
// у дочерних — s ∈ [z0, min(0, z0 + BA)].
function faceZones(face) {
  const out = [];
  const o = face.own;
  if (o && o.z0 + o.ba > Math.max(0, o.z0) + 1e-9) out.push({ b: o, lo: Math.max(0, o.z0), hi: o.z0 + o.ba });
  for (const c of face.kids || []) if (Math.min(0, c.z0 + c.ba) > c.z0 + 1e-9) out.push({ b: c, lo: c.z0, hi: Math.min(0, c.z0 + c.ba) });
  return out;
}
// Пересечение прямых двух гибов: точка и параметры вдоль каждой.
function lineCross(A, B) {
  const den = A.k.x * B.k.y - A.k.y * B.k.x;
  if (Math.abs(den) < 1e-9) return null;
  const w = sub(B.a, A.a);
  const ta = (w.x * B.k.y - w.y * B.k.x) / den;
  const tb = (w.x * A.k.y - w.y * A.k.x) / den;
  return { p: { x: A.a.x + A.k.x * ta, y: A.a.y + A.k.y * ta }, ta, tb };
}
// Точка по координатам (sA, sB) поперёк двух непараллельных гибов.
function fromST(A, B, sa, sb) {
  const r1 = sa + dot(A.a, A.n), r2 = sb + dot(B.a, B.n);
  const den = A.n.x * B.n.y - A.n.y * B.n.x;
  return { x: (r1 * B.n.y - r2 * A.n.y) / den, y: (A.n.x * r2 - B.n.x * r1) / den };
}

// Отрезок p→q пересекает (или касается) какой-нибудь рез.
function cutBetween(p, q, segs) {
  const d1 = sub(q, p);
  for (const [a, b] of segs) {
    const d2 = sub(b, a), den = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(den) < 1e-12) continue;
    const w = sub(a, p);
    const t = (w.x * d2.y - w.y * d2.x) / den, u = (w.x * d1.y - w.y * d1.x) / den;
    if (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) return true;
  }
  return false;
}

// Проверки после построения модели:
//  overlaps — зоны двух гибов пересекаются в металле (угол без разгрузки или
//    параллельные гибы ближе BA): модель здесь не может согнуться;
//  corners — углы, где сходятся два гиба одной грани: зазор между полками
//    (gap < 0 — полки заходят друг в друга), нужна ли разгрузка и её контур;
//  opts: c — зазор разгрузки (по умолч. 0,5·T), g — зазор между полками (0,3 мм).
export function bendChecks(model, opts = {}) {
  const mat = model.mat || BEND_DEFAULTS;
  const c = Number(opts.c) >= 0 ? Number(opts.c) : 0.5 * mat.t;
  const g = Number(opts.g) >= 0 ? Number(opts.g) : 0.3;
  const overlaps = [], corners = [];
  const faces = model.faces || [];
  // Габарит детали — для «бесконечных» сторон разгрузки.
  let M = 10;
  for (const f of faces) for (const p of f.outer) M = Math.max(M, Math.abs(p.x) * 4, Math.abs(p.y) * 4);
  faces.forEach((face, fi) => {
    const zs = faceZones(face);
    for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) {
      const A = zs[i], B = zs[j];
      const poly = clipConvex(bandQuad(A.b, A.lo, A.hi), bandQuad(B.b, B.lo, B.hi));
      if (poly.length < 3 || polyArea(poly) < 1e-6) continue;
      // Пробы внутри пересечения: металл грани, не напротив прорезей.
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of poly) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
      const N = 14, hits = [];
      const cx = poly.reduce((s0, p) => s0 + p.x, 0) / poly.length, cy = poly.reduce((s0, p) => s0 + p.y, 0) / poly.length;
      const probes = [{ x: cx, y: cy }];
      for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) probes.push({ x: minX + ((maxX - minX) * (a + 0.5)) / (N + 1), y: minY + ((maxY - minY) * (b + 0.5)) / (N + 1) });
      for (const p of probes) {
        if (clipConvex([p, { x: p.x + 1e-9, y: p.y }, { x: p.x, y: p.y + 1e-9 }], poly).length < 3) continue;
        if (!inside(p, [face]) || inGap(A.b, p) || inGap(B.b, p)) continue;
        hits.push(p);
      }
      if (!hits.length) continue;
      const parallel = Math.abs(A.b.k.x * B.b.k.y - A.b.k.y * B.b.k.x) < 1e-6;
      const dist = parallel ? Math.abs(dot(sub(B.b.a, A.b.a), A.b.n)) : null;
      overlaps.push({ face: fi, lines: [A.b.li, B.b.li], parallel, dist, poly, at: { x: hits.reduce((s0, p) => s0 + p.x, 0) / hits.length, y: hits.reduce((s0, p) => s0 + p.y, 0) / hits.length } });
    }
    // Углы: два дочерних гиба грани, сходящиеся концами.
    const kids = face.kids || [];
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const A = kids[i], B = kids[j];
      const x = lineCross(A, B);
      if (!x) continue;
      const reach = Math.max(A.ba, B.ba) + c + 2 * mat.t + 1;
      const nearEnd = (t, L) => Math.min(Math.abs(t), Math.abs(t - L)) <= reach;
      if (!nearEnd(x.ta, A.L) || !nearEnd(x.tb, B.L)) continue;
      // Угол — в сторону обеих полок (n обоих гибов от точки пересечения).
      const fa = faces.find((f) => f.own === A), fb = faces.find((f) => f.own === B);
      const sA = (p) => dot(sub(p, A.a), A.n), sB = (p) => dot(sub(p, B.a), B.n);
      // Где должна кончаться полка соседа: виртуальный острый угол внутренней стороны.
      const eA = A.z0 + mat.r * halfTan(A.ang), eB = B.z0 + mat.r * halfTan(B.ang);
      const near = (s0, b) => s0 > b.z0 - b.ba - 3 * mat.t;
      // Боковая кромка полки A (за зоной гиба A) по отношению к гибу B, и наоборот.
      const edgeOf = (f, own, other, sOwn, sOther) => {
        if (!f) return null;
        let m = -Infinity;
        for (const p of f.outer) if (sOwn(p) > own.z0 + own.ba - 1e-6 && near(sOther(p), other)) m = Math.max(m, sOther(p));
        return m === -Infinity ? null : m;
      };
      const mA = edgeOf(fa, A, B, sA, sB), mB = edgeOf(fb, B, A, sB, sA);
      // Зазор между полками: отрицательный — полки заходят друг в друга.
      const gaps = [mA != null ? eB - mA : null, mB != null ? eA - mB : null].filter((v) => v != null);
      const gapMin = gaps.length ? Math.min(...gaps) : null;
      const zoneHit = overlaps.some((o) => o.face === fi && o.lines.includes(A.li) && o.lines.includes(B.li));
      const need = zoneHit || (gapMin != null && gapMin < g - 1e-6);
      // Разгрузка (координаты поперёк гибов): пересечение зон + зазор c,
      // полки обрезаются до eB − g / eA − g (зазор g между полками).
      const a0 = A.z0 - c, a1 = A.z0 + A.ba, b0 = B.z0 - c, b1 = B.z0 + B.ba;
      const tA = Math.min(a1, Math.max(a0, eA - g)), tB = Math.min(b1, Math.max(b0, eB - g));
      const st = [[a0, b0], [a1, b0], [a1, tB], [M, tB], [M, M], [tA, M], [tA, b1], [a0, b1]];
      const ring = st.map(([u, w]) => fromST(A, B, u, w));
      corners.push({ face: fi, lines: [A.li, B.li], at: x.p, gap: gapMin, zoneHit, need, ring });
    }
  });
  // Концы гибов: линия кончается, а металл продолжается за её концом в полосе
  // зоны гиба (лист шире линии, линия до внутреннего угла выреза). Металл зоны
  // гнётся, соседний — нет: без разгрузки гиба (паз у конца линии, как
  // «Разгрузка гиба» в SolidWorks) металл там рвётся.
  // Паз: ширина w = max(c, 0,5) за концом линии, глубина — вся зона + c.
  const ends = [];
  const w = Math.max(c, 0.5);
  // Резы листа: кромки контуров и прорези.
  const cutSegs = [];
  for (const r of model.regions || []) {
    for (const ring of [r.outer, ...(r.holes || [])]) ring.forEach((p, i) => cutSegs.push([p, ring[(i + 1) % ring.length]]));
    for (const sl of r.slits || []) cutSegs.push([sl.a, sl.b]);
  }
  faces.forEach((child) => {
    const b = child.own;
    if (!b) return;
    const parent = faces.find((f) => (f.kids || []).includes(b));
    const lo = b.z0, hi = b.z0 + b.ba;
    const P = (t, sv) => ({ x: b.a.x + b.k.x * t + b.n.x * sv, y: b.a.y + b.k.y * t + b.n.y * sv });
    const probe = Math.max(w, 1);
    for (const end of [0, 1]) {
      // Если в конце линии угол с другим гибом — это угол коробки (см. corners).
      if (corners.some((c0) => c0.lines.includes(b.li) && Math.hypot(c0.at.x - P(end ? b.L : 0, 0).x, c0.at.y - P(end ? b.L : 0, 0).y) < probe + b.ba + c + 1)) continue;
      const hits = [];
      const tEnd = end ? b.L : 0;
      for (let i = 1; i <= 8; i++) for (let j = 1; j <= 8; j++) {
        const t = end ? b.L + (probe * i) / 8 : -(probe * i) / 8;
        const sv = lo + ((hi - lo) * j) / 9;
        const q = P(t, sv);
        if (!((parent && inside(q, [parent])) || inside(q, [child]))) continue;
        // Металл за концом отделён резом (прорезь, паз, кромка) — разгрузка уже есть.
        if (cutBetween(P(tEnd, sv), q, cutSegs)) continue;
        hits.push(sv);
      }
      if (!hits.length) continue;
      // Паз по центру конца линии: узкий паз (≤ 3 мм) гибка считает резом по
      // его оси — ось совпадает с концом линии. Глубина — только в ту сторону
      // от линии, где за её концом есть металл (обычно от угла выреза в
      // соседний металл): по другую сторону паз оставил бы лишнюю ступеньку.
      // Глубина не меньше 2·w: иначе паз — не «узкий паз» (collapseSlots), а
      // вырез, и линия укорачивается до его края (конец снова в металле).
      // Металл за концом только со стороны основания, а продолжение линии —
      // свободная кромка (линия от угла выреза, «ушко» рядом с полкой):
      // ушко обрезается до начала дуги (s = начало зоны). Иначе плоское ушко
      // выступает за касательную гиба — лишний «язычок» на видах и в детали.
      const sz = Math.min(lo, 0);
      if (sz < -1e-6 && !hits.some((v) => v > 0)) {
        const out = end ? 1 : -1;
        let E = 0;
        for (let d = 0.25; d <= M; d += Math.max(0.25, d * 0.02)) {
          const q = P(tEnd + out * d, sz / 2);
          if (!(model.regions || []).some((r) => inside(q, [r]))) break;
          E = d;
        }
        const ta = tEnd, tb = tEnd + out * (E + 1);
        const ring = [P(ta, sz), P(tb, sz), P(tb, 0.02), P(ta, 0.02)];
        ends.push({ line: b.li, end, at: P(tEnd, 0), ring, trim: true });
        continue;
      }
      const dMin = 2 * w + 0.01;
      const s0 = hits.some((v) => v < 0) ? Math.min(Math.min(lo, 0) - c, -dMin) : 0;
      const s1 = hits.some((v) => v > 0) ? Math.max(Math.max(hi, 0) + c, dMin) : 0;
      if (!(s1 > s0)) continue;
      const t0 = tEnd - w / 2, t1 = tEnd + w / 2;
      const ring = [P(t0, s0), P(t1, s0), P(t1, s1), P(t0, s1)];
      ends.push({ line: b.li, end, at: P(end ? b.L : 0, 0), ring });
    }
  });
  return { overlaps, corners, ends, c, g };
}

// Нулевые прорези (шипы контура) теряются при вычитании — снимаем и
// возвращаем после: шип от точки на новом контуре до своей вершины.
function putSpike(regions, a, tip) {
  if (!inside(tip, regions)) return;
  let best = null;
  regions.forEach((r, ri) => [r.outer, ...r.holes].forEach((ring, hi) => ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const d1 = sub(a, tip), d2 = sub(q, p);
    const den = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(den) < 1e-12) return;
    const w = sub(p, tip);
    const t = (w.x * d2.y - w.y * d2.x) / den, u = (w.x * d1.y - w.y * d1.x) / den;
    if (t < 1e-9 || t > 1 + 1e-6 || u < -1e-9 || u > 1 + 1e-9) return;
    if (!best || t < best.t) best = { t, ri, hi, i, u, at: { x: tip.x + d1.x * t, y: tip.y + d1.y * t } };
  })));
  if (!best) return;
  const r = regions[best.ri];
  const ring = best.hi === 0 ? r.outer : r.holes[best.hi - 1];
  const P = { x: best.at.x, y: best.at.y };
  const ins = best.u > 1 - 1e-9 ? [P, { x: tip.x, y: tip.y }] : [P, { x: tip.x, y: tip.y }, { ...P }];
  // Точка на вершине — шип от неё (вершина уже есть, повтор после шипа).
  if (best.u < 1e-9) ring.splice(best.i + 1, 0, { x: tip.x, y: tip.y }, { ...ring[best.i] });
  else if (best.u > 1 - 1e-9) ring.splice(best.i + 2, 0, { x: tip.x, y: tip.y }, { ...ring[(best.i + 1) % ring.length] });
  else ring.splice(best.i + 1, 0, ...ins);
}

// Вырезать разгрузки (кольца) из контура фигуры → polygons для custom_contour
// (ломаные; нулевые прорези сохраняются).
export function cutReliefs(data, rings) {
  const shape = data ? getSplittablePolygon(data) : null;
  if (!shape) return null;
  const regs = shape.regions ? shape.regions.map((r) => ({ outer: r.outer, holes: r.holes || [] })) : [{ outer: shape.outer, holes: shape.holes || [] }];
  const spikes = [];
  const clean = regs.map((r) => ({
    outer: stripSlits(r.outer.map((p) => ({ x: p.x, y: p.y })), spikes, false),
    holes: r.holes.map((h) => stripSlits(h.map((p) => ({ x: p.x, y: p.y })), spikes, false)).filter((h) => h.length >= 3),
  }));
  const res = subtractRegions(clean, rings.map((ring) => ({ outer: ring, holes: [] })));
  if (!res.length) return null;
  const out = res.map((r) => ({ outer: r.outer.map((p) => ({ x: p.x, y: p.y })), holes: (r.holes || []).map((h) => h.map((p) => ({ x: p.x, y: p.y }))) }));
  for (const sp of spikes) putSpike(out, sp.a, sp.b);
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  return out.map((r) => ({ outer: r.outer.map((p) => ({ x: r6(p.x), y: r6(p.y) })), holes: r.holes.map((h) => h.map((p) => ({ x: r6(p.x), y: r6(p.y) }))) }));
}

// Перенос линии гиба на d мм перпендикулярно (влево от a→b — плюс; для
// горизонтали это вверх, для вертикали — влево... знак задаёт вызывающий):
// новая линия того же направления, от края до края материала.
export function shiftLine(regions, l, d) {
  const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, L = Math.hypot(dx, dy) || 1;
  const n = { x: -dy / L, y: dx / L };
  const a = { x: l.a.x + n.x * d, y: l.a.y + n.y * d }, b = { x: l.b.x + n.x * d, y: l.b.y + n.y * d };
  const c = clipLineAt(regions, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, { x: dx, y: dy });
  if (!c) return null;
  return (c.b.x - c.a.x) * dx + (c.b.y - c.a.y) * dy >= 0 ? { a: c.a, b: c.b } : { a: c.b, b: c.a };
}
// Нормаль «вперёд» для линии: горизонталь — вверх (+y), вертикаль — вправо (+x).
export function lineNormalSign(l) {
  const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y;
  const n = { x: -dy, y: dx };
  if (Math.abs(dy) <= Math.abs(dx)) return n.y >= 0 ? 1 : -1;
  return n.x >= 0 ? 1 : -1;
}

// Точки привязки на развёртке: концы рёбер, середины, центры дуг и окружностей,
// центр детали, концы/середины линий гиба и их пересечения.
// → [{ x, y, kind: "end" | "mid" | "center" | "x" }]
export function bendSnapPoints(data, regions, lines = []) {
  const out = [];
  const push = (x, y, kind) => { if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x, y, kind }); };
  const rawRing = (ring) => {
    const n = ring.length;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % n];
      const arc = Number(p.bulge) ? arcFromBulge(p, q, p.bulge) : null;
      if (!(n === 2 && arc)) push(p.x, p.y, "end");
      if (arc) {
        const m = arc.start + arc.sweep / 2;
        push(arc.cx + arc.r * Math.cos(m), arc.cy + arc.r * Math.sin(m), "mid");
        push(arc.cx, arc.cy, "center");
        if (n === 2) push(p.x, p.y, "end");
      } else push((p.x + q.x) / 2, (p.y + q.y) / 2, "mid");
    });
  };
  if (data?.construction_type === "custom") {
    for (const reg of data.custom_contour?.polygons || []) for (const ring of [reg.outer, ...(reg.holes || [])]) if (ring?.length) rawRing(ring);
  } else if (data) {
    let cs = [];
    try { cs = getContours(data); } catch { cs = []; }
    for (const c of cs) {
      if (c.kind === "circle") {
        push(c.cx, c.cy, "center");
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) push(c.cx + dx * c.r, c.cy + dy * c.r, "end");
      } else if (c.points?.length && c.points.length <= 64) rawRing(c.points);
    }
  }
  const pts = regions.flatMap((r) => r.outer);
  if (pts.length) {
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    push((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, "center");
  }
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const p = segX(lines[i].a, lines[i].b, lines[j].a, lines[j].b);
    if (p) push(p.x, p.y, "x");
  }
  for (const l of lines) { push(l.a.x, l.a.y, "end"); push(l.b.x, l.b.y, "end"); push((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, "mid"); }
  // Без повторов.
  return out.filter((p, i) => out.findIndex((q) => Math.abs(q.x - p.x) < 1e-3 && Math.abs(q.y - p.y) < 1e-3) === i);
}

function segX(a1, a2, b1, b2) {
  const d1 = sub(a2, a1), d2 = sub(b2, b1);
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-12) return null;
  const w = sub(b1, a1);
  const t = (w.x * d2.y - w.y * d2.x) / den, u = (w.x * d1.y - w.y * d1.x) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: a1.x + d1.x * t, y: a1.y + d1.y * t };
}

// Ближайшая точка на контуре (для привязки «на контуре»).
export function nearestOnContour(regions, p) {
  let best = null, bd = Infinity;
  for (const r of regions) for (const ring of [r.outer, ...(r.holes || [])]) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const d = sub(b, a), L2 = d.x * d.x + d.y * d.y || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / L2));
    const q = { x: a.x + d.x * t, y: a.y + d.y * t };
    const dist = Math.hypot(q.x - p.x, q.y - p.y);
    if (dist < bd) { bd = dist; best = q; }
  }
  return best ? { ...best, dist: bd } : null;
}

// Лежит ли точка на шве (отрезке) — для удаления внутренних стенок.
export function onSeam(p, seams, tol = 1e-3) {
  return seams.some((s) => {
    const d = sub(s.p2, s.p1), L = len(d);
    if (L < EPS) return false;
    const w = sub(p, s.p1);
    const t = (w.x * d.x + w.y * d.y) / L;
    return t >= -tol && t <= L + tol && Math.abs(w.x * d.y - w.y * d.x) / L < tol;
  });
}

let seq = 0;
export const newBendId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;
