import { area, inRegion, segmentDistance } from '@/lib/polygonRegion';
import { tessellateContour, arcPoints } from '@/lib/contourArcs';

// Больше отверстий на одну фигуру не ставим: защита от зависания, пока
// в поле набирается число (шаг «0,» → 0,1 мм, количество 1 → 10 → 100000).
export const MAX_HOLES = 3000;

// Отверстия вдоль произвольного контура (внутрь материала на offset).
// Дуги (bulge) разбиваются на отрезки по 0,5° — отверстия идут по дуге
// (допуск 3% на хорды, иначе у вогнутой дуги отверстия отбрасывались).
// params.want(role) — какие контуры: "outer" (внешние) / "inner" (вырезы);
// params.count > 0 — ровно столько на каждый контур (поровну), иначе шаг step.
// Шаг не меньше диаметра: отверстия не могут налезать друг на друга.
export function customContourHoles(contour, params) {
  let offset = Number(params.edgeOffset);
  const r = Number(params.diameter) / 2;
  const step = Math.max(Number(params.step) || 0, 2 * r);
  const count = Math.max(0, Math.round(Number(params.count) || 0));
  const want = params.want || (() => true);
  // offset < r (и 0) — отверстие на краю: вырезает свой край (полукруглая
  // выемка), но другого края (внутреннего у рамки и т. п.) не задевает.
  if (!(offset >= 0 && (Number(params.step) > 0 || count > 0) && r > 0)) return [];
  if (params.fromCenter && !(Number(params.edgeOffset) >= 0)) return [];
  // Внешний контур — против часовой, вырезы — по часовой: нормаль слева
  // смотрит внутрь материала.
  const orient = (pts, ccw) => {
    const t = tessellateContour(pts || [], 0.5).map((p) => ({ x: p.x, y: p.y }));
    return (area(t) > 0) === ccw ? t : t.reverse();
  };
  const regions = (contour?.polygons || []).map((reg) => ({ outer: orient(reg.outer, true), holes: (reg.holes || []).map((h) => orient(h, false)) }));
  // «От центра»: ряд на расстоянии edgeOffset от центра фигуры (центр габарита
  // внешних контуров) — отступ от внешнего края = (до края) − edgeOffset.
  let wantRole = want;
  if (params.fromCenter) {
    const all = regions.flatMap((reg) => reg.outer);
    if (!all.length) return [];
    const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
    const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    let dmin = Infinity;
    for (const reg of regions) for (let i = 0; i < reg.outer.length; i++) dmin = Math.min(dmin, segmentDistance(c, reg.outer[i], reg.outer[(i + 1) % reg.outer.length]));
    offset = dmin - Number(params.edgeOffset);
    if (!(offset > 0)) return [];
    wantRole = (role) => role === "outer";
  }
  const roleRings = regions.flatMap((reg) => [{ ring: reg.outer, role: "outer" }, ...reg.holes.map((h) => ({ ring: h, role: "inner" }))]);
  const edges = roleRings.flatMap(({ ring }, ri) => ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length], ri })));
  // Контур, вдоль которого сейчас ставится ряд: до него — не ближе отступа,
  // до остальных — не ближе max(r, отступ).
  let curRing = -1;
  const holes = [];
  // Сетка для быстрой проверки соседей (без перебора всех отверстий).
  const cell = Math.max(2 * r, 1), grid = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  const nearHole = (p) => {
    const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const h of grid.get(`${cx + i},${cy + j}`) || []) if (Math.hypot(h.cx - p.x, h.cy - p.y) < 2 * r) return true;
    }
    return false;
  };
  const accept = (p) => {
    if (holes.length >= MAX_HOLES) return false;
    const onOwn = curRing >= 0 && edges.some((e) => e.ri === curRing && segmentDistance(p, e.a, e.b) < 1e-3);
    if (!onOwn && !inRegion(p, regions)) return false;
    if (edges.some((e) => segmentDistance(p, e.a, e.b) < (e.ri === curRing ? offset : Math.max(r, offset)) * 0.97 - 1e-5)) return false;
    if (nearHole(p)) return false;
    const h = { cx: p.x, cy: p.y, r };
    holes.push(h);
    const k = key(p.x, p.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(h);
    return true;
  };
  // «Обязательно в углах»: отверстие в каждом углу, между углами — поровну
  // (симметрично на каждой стороне). Без углов (круг, эллипс) — как обычно.
  const rawRings = params.corners
    ? (contour?.polygons || []).flatMap((reg) => [{ raw: orientRaw(reg.outer, true), role: "outer" }, ...(reg.holes || []).map((h) => ({ raw: orientRaw(h, false), role: "inner" }))])
    : [];
  const cornerDone = new Set();
  // Порядок rawRings совпадает с roleRings (внешний, затем вырезы каждой области).
  rawRings.forEach(({ raw, role }, i) => {
    curRing = i;
    if (wantRole(role) && raw.length >= 3 && cornerRing(raw, offset, step, count, accept)) cornerDone.add(i);
  });
  let ringNo = -1;
  for (const { ring: ring0, role } of roleRings) {
    ringNo++;
    curRing = ringNo;
    if (cornerDone.has(ringNo)) continue;
    if (ring0.length < 3 || !wantRole(role)) continue;
    // По количеству — раскладка по самому ряду (контур, сдвинутый внутрь на
    // отступ): шаг ровный, у углов отверстия не уходят за ряд.
    const byCount = count > 0 && offset > 0;
    const ring = byCount ? offsetRing(ring0, offset) : ring0;
    const off = byCount ? 0 : offset;
    let perim = 0;
    for (let i = 0; i < ring.length; i++) perim += Math.hypot(ring[(i + 1) % ring.length].x - ring[i].x, ring[(i + 1) % ring.length].y - ring[i].y);
    const n = count > 0 ? Math.min(count, Math.floor(perim / (2 * r))) : 0;
    const st = count > 0 ? (n > 0 ? perim / n : 0) : step;
    if (!(st > 0)) continue;
    // Сдвиг вдоль контура: начало ряда переносится, ряд идёт по кругу.
    // Сдвиг в градусах — доля периметра ряда (360° — полный обход).
    const shift = (Number(params.shift) || 0) + ((Number(params.shiftDeg) || 0) / 360) * perim;
    // По количеству — первое отверстие по центру нижней стороны: ряд симметричен.
    const s0 = count > 0 ? bottomCenterS(ring) : st / 2;
    let distance = (((s0 + shift) % st) + st) % st, placed = 0;
    if (st - distance < 1e-6) distance = 0; // иначе последнее отверстие теряется на погрешности
    for (let i = 0; i < ring.length && holes.length < MAX_HOLES; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < 1e-7) continue;
      for (; distance < len; distance += st) {
        if ((count > 0 && placed >= n) || holes.length >= MAX_HOLES) break;
        placed++;
        accept({ x: a.x + dx * distance / len - dy * off / len, y: a.y + dy * distance / len + dx * off / len });
      }
      distance -= len;
    }
  }
  return holes;
}

// Контур, сдвинутый влево (в материал) на off: вершины — по биссектрисе (митра).
export function offsetRing(ring, off) {
  const n = ring.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = ring[(i - 1 + n) % n], p1 = ring[i], p2 = ring[(i + 1) % n];
    const u = unit({ x: p1.x - p0.x, y: p1.y - p0.y }), v = unit({ x: p2.x - p1.x, y: p2.y - p1.y });
    const n1 = left(u), n2 = left(v);
    const b = unit({ x: n1.x + n2.x, y: n1.y + n2.y });
    const c = Math.max(0.2, b.x * n1.x + b.y * n1.y);
    out.push({ x: p1.x + (b.x * off) / c, y: p1.y + (b.y * off) / c });
  }
  return off > 0 ? dropLoops(out, ring, off) : out;
}

// Сдвинутый контур у угла «дуга — прямая» даёт «хвост»: сдвинутая дуга заходит
// ближе отступа к прямой (и наоборот). Такие точки убираются, а разрыв
// закрывается пересечением соседних участков — ряд идёт точно по отступу,
// как CAD-смещение.
function dropLoops(pts, ring, off) {
  const n = pts.length, m = ring.length;
  if (n < 4 || n * m > 6e6) return pts;
  const lim = off * 0.98 - 1e-6;
  const ok = pts.map((p) => {
    for (let k = 0; k < m; k++) if (segmentDistance(p, ring[k], ring[(k + 1) % m]) < lim) return false;
    return true;
  });
  if (ok.every(Boolean)) return pts;
  const first = ok.indexOf(true);
  if (first < 0) return [];
  const out = [];
  for (let s = 0; s < n; s++) {
    const i = (first + s) % n;
    if (ok[i]) { out.push(pts[i]); continue; }
    // Участок плохих точек i..j-1: между хорошими A (= pts[i-1]) и B (= pts[j]).
    let j = i;
    while (!ok[j % n]) { j++; s++; }
    s--;
    const A = pts[(i - 1 + n) % n], A0 = pts[(i - 2 + n) % n];
    const B = pts[j % n], B1 = pts[(j + 1) % n];
    const X = lineCross(A0, A, B, B1);
    if (X && Math.hypot(X.x - A.x, X.y - A.y) < 4 * off + 1 && Math.hypot(X.x - B.x, X.y - B.y) < 4 * off + 1) out.push(X);
  }
  return out.length >= 3 ? out : pts;
}

// Пересечение прямых (a0→a) и (b0→b).
function lineCross(a0, a, b0, b) {
  const r1 = { x: a.x - a0.x, y: a.y - a0.y }, r2 = { x: b.x - b0.x, y: b.y - b0.y };
  const den = r1.x * r2.y - r1.y * r2.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((b0.x - a0.x) * r2.y - (b0.y - a0.y) * r2.x) / den;
  return { x: a0.x + r1.x * t, y: a0.y + r1.y * t };
}

// Смещённый в материал (влево) элемент контура: прямая или окружность.
function offsetElem(g, off) {
  if (!g.th) {
    const nl = left(g.d);
    return { line: true, p: { x: g.a.x + nl.x * off, y: g.a.y + nl.y * off }, d: g.d };
  }
  const R = g.c / 2 / Math.sin(Math.abs(g.th) / 2);
  const h = Math.sqrt(Math.max(0, R * R - (g.c / 2) ** 2));
  const nl = left(g.d), sg = g.th > 0 ? 1 : -1;
  // Центр: у малой дуги — с той стороны, куда она поворачивает; у большой — с другой.
  const side = Math.abs(g.th) > Math.PI ? -sg : sg;
  const C = { x: (g.a.x + g.b.x) / 2 + nl.x * h * side, y: (g.a.y + g.b.y) / 2 + nl.y * h * side };
  return { line: false, C, R: R - sg * off };
}

// Точки пересечения двух смещённых элементов.
function elemCross(e1, e2) {
  if (e1.line && e2.line) {
    const den = e1.d.x * e2.d.y - e1.d.y * e2.d.x;
    if (Math.abs(den) < 1e-12) return [];
    const t = ((e2.p.x - e1.p.x) * e2.d.y - (e2.p.y - e1.p.y) * e2.d.x) / den;
    return [{ x: e1.p.x + e1.d.x * t, y: e1.p.y + e1.d.y * t }];
  }
  if (!e1.line && e2.line) return elemCross(e2, e1);
  if (e1.line) {
    if (!(e2.R > 0)) return [];
    const fx = e1.p.x - e2.C.x, fy = e1.p.y - e2.C.y;
    const b = fx * e1.d.x + fy * e1.d.y, c = fx * fx + fy * fy - e2.R * e2.R, D = b * b - c;
    if (D < 0) return [];
    const q = Math.sqrt(D);
    return [-b - q, -b + q].map((t) => ({ x: e1.p.x + e1.d.x * t, y: e1.p.y + e1.d.y * t }));
  }
  if (!(e1.R > 0 && e2.R > 0)) return [];
  const dx = e2.C.x - e1.C.x, dy = e2.C.y - e1.C.y, d = Math.hypot(dx, dy);
  if (d < 1e-9 || d > e1.R + e2.R || d < Math.abs(e1.R - e2.R)) return [];
  const a = (e1.R * e1.R - e2.R * e2.R + d * d) / (2 * d), h = Math.sqrt(Math.max(0, e1.R * e1.R - a * a));
  const mx = e1.C.x + (dx * a) / d, my = e1.C.y + (dy * a) / d;
  return [{ x: mx - (dy * h) / d, y: my + (dx * h) / d }, { x: mx + (dy * h) / d, y: my - (dx * h) / d }];
}

// Длина по элементу от его начала до проекции точки P (может быть < 0).
function alongElem(g, P, fromEnd) {
  if (!g.th) {
    const base = fromEnd ? g.b : g.a;
    return (fromEnd ? -1 : 1) * ((P.x - base.x) * g.d.x + (P.y - base.y) * g.d.y);
  }
  const e = offsetElem(g, 0);
  const base = fromEnd ? g.b : g.a;
  const a0 = Math.atan2(base.y - e.C.y, base.x - e.C.x), a1 = Math.atan2(P.y - e.C.y, P.x - e.C.x);
  let da = a1 - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const sg = g.th > 0 ? 1 : -1;
  return (fromEnd ? -1 : 1) * da * sg * e.R;
}

// Положение (длина по обходу) точки контура, ближайшей к середине низа габарита.
function bottomCenterS(ring) {
  const xs = ring.map((p) => p.x), ys = ring.map((p) => p.y);
  const T = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: Math.min(...ys) };
  let best = Infinity, bestS = 0, s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
    if (L < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((T.x - a.x) * dx + (T.y - a.y) * dy) / L2));
    const d = Math.hypot(a.x + dx * t - T.x, a.y + dy * t - T.y);
    if (d < best - 1e-9) { best = d; bestS = s + t * L; }
    s += L;
  }
  return bestS;
}

// Контур с дугами (bulge) в нужном направлении (внешний — против часовой):
// при развороте дуга ребра переходит к другой вершине с обратным знаком.
function orientRaw(pts, ccw) {
  const raw = (pts || []).map((p) => ({ x: p.x, y: p.y, bulge: Number(p.bulge) || 0 }));
  const t = tessellateContour(raw, 0.5);
  if ((area(t) > 0) === ccw) return raw;
  const n = raw.length;
  return raw.map((_, i) => {
    const p = raw[n - 1 - i], prev = raw[(n - 2 - i + n) % n];
    return { x: p.x, y: p.y, bulge: -prev.bulge };
  });
}

const rot = (v, a) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });
const unit = (v) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l }; };
const left = (v) => ({ x: -v.y, y: v.x });

// Отверстия одного контура с углами. Материал — слева от направления обхода.
// → true, если углы нашлись и ряд поставлен.
function cornerRing(raw, off, step, count, accept) {
  const n = raw.length;
  const segs = raw.map((a, i) => {
    const b = raw[(i + 1) % n];
    const chord = { x: b.x - a.x, y: b.y - a.y }, c = Math.hypot(chord.x, chord.y);
    const th = 4 * Math.atan(a.bulge);
    const d = unit(chord);
    return { a, b, c, th, d, t0: rot(d, -th / 2), t1: rot(d, th / 2) };
  });
  // Обход точками с длиной: начало каждого ребра — его индекс в обходе.
  const pts = [], startS = [];
  let s = 0;
  segs.forEach((g, i) => {
    const sp = g.th ? arcPoints(g.a, g.b, g.a.bulge, 0.5) : [g.a, g.b];
    startS[i] = s;
    for (let k = 0; k < sp.length - 1; k++) {
      const p = sp[k], q = sp[k + 1], l = Math.hypot(q.x - p.x, q.y - p.y);
      if (l < 1e-9) continue;
      pts.push({ p, q, s, l });
      s += l;
    }
  });
  const total = s;
  if (!(total > 0)) return false;
  const turn = (u, v) => Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
  // Углы: излом в вершине (> 12°) или скругление — дуга между прямыми без излома.
  const corners = [];
  segs.forEach((g, i) => {
    const prev = segs[(i - 1 + n) % n];
    const tq = turn(prev.t1, g.t0);
    if (Math.abs(tq) > (12 * Math.PI) / 180 && Math.abs(tq) < Math.PI - 1e-3) {
      const nIn = left(prev.t1), nOut = left(g.t0);
      const bis = unit({ x: nIn.x + nOut.x, y: nIn.y + nOut.y });
      const cosH = Math.max(0.05, nIn.x * bis.x + nIn.y * bis.y);
      const P0 = { x: g.a.x + bis.x * off / cosH, y: g.a.y + bis.y * off / cosH };
      // Точно: пересечение смещённых элементов (у дуги — концентрическая
      // окружность), иначе у угла «дуга — прямая» отверстие уходит с ряда.
      let P = P0;
      if (prev.th || g.th) {
        let bd = Infinity;
        for (const X of elemCross(offsetElem(prev, off), offsetElem(g, off))) {
          const dd = Math.hypot(X.x - P0.x, X.y - P0.y);
          if (dd < bd && dd < 2 * off + 1) { bd = dd; P = X; }
        }
      }
      corners.push({ s: startS[i], P, dIn: alongElem(prev, P, true), dOut: alongElem(g, P, false) });
    }
  });
  segs.forEach((g, i) => {
    if (!g.th || Math.abs(g.th) > Math.PI + 1e-6) return;
    const prev = segs[(i - 1 + n) % n], next = segs[(i + 1) % n];
    if (prev.th || next.th) return;
    if (Math.abs(turn(prev.t1, g.t0)) > 0.05 || Math.abs(turn(g.t1, next.t0)) > 0.05) return;
    const sag = (g.a.bulge * g.c) / 2;
    const ln = left(g.d);
    const M = { x: (g.a.x + g.b.x) / 2 - ln.x * sag, y: (g.a.y + g.b.y) / 2 - ln.y * sag };
    const arcLen = Math.abs(g.th) * (g.c / 2 / Math.sin(Math.abs(g.th) / 2));
    corners.push({ s: startS[i] + arcLen / 2, P: { x: M.x + ln.x * off, y: M.y + ln.y * off }, dIn: 0, dOut: 0 });
  });
  if (!corners.length) return false;
  corners.sort((x, y) => x.s - y.s);
  const at = (sv) => {
    const v = ((sv % total) + total) % total;
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pts[m].s <= v) lo = m; else hi = m - 1; }
    const e = pts[lo], t = (v - e.s) / e.l;
    const dx = e.q.x - e.p.x, dy = e.q.y - e.p.y;
    return { x: e.p.x + dx * t - (dy / e.l) * off, y: e.p.y + dy * t + (dx / e.l) * off };
  };
  // Стороны между углами: свободная длина и сколько отверстий внутри.
  const sides = corners.map((cA, k) => {
    const cB = corners[(k + 1) % corners.length];
    let sa = cA.s + cA.dOut, sb = cB.s - cB.dIn;
    if (k === corners.length - 1 || sb <= cA.s) sb += total;
    return { sa, L: sb - sa };
  });
  let inner;
  if (count > 0) {
    // Всего count на контур: углы обязательны, остальные — по длине сторон.
    const rest = Math.max(0, count - corners.length);
    const sum = sides.reduce((x, y) => x + Math.max(0, y.L), 0) || 1;
    const raw2 = sides.map((sd) => (rest * Math.max(0, sd.L)) / sum);
    inner = raw2.map(Math.floor);
    let left2 = rest - inner.reduce((x, y) => x + y, 0);
    raw2.map((v, i) => [v - Math.floor(v), i]).sort((x, y) => y[0] - x[0]).forEach(([, i]) => { if (left2-- > 0) inner[i]++; });
  } else {
    inner = sides.map((sd) => (sd.L > 0 ? Math.max(1, Math.round(sd.L / step)) - 1 : 0));
  }
  for (const c of corners) accept(c.P);
  sides.forEach((sd, k) => {
    const m = inner[k];
    for (let j = 1; j <= m; j++) accept(at(sd.sa + (sd.L * j) / (m + 1)));
  });
  return true;
}
