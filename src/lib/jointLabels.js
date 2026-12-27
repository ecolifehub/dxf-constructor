// Номер детали — у её стыка (места соединения с соседней деталью), а не
// «где попало»: от линии реза на заданном отступе внутрь детали, по середине
// стыка. Если стыков несколько — берётся стык у начала детали (по ходу
// нумерации против часовой стрелки: со стороны предыдущей детали).

function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

const r2 = (v) => Math.round(v * 100) / 100;

// Подпись номера: к числам с девяткой — точка, чтобы 9 не путали с 6
// (деталь может лежать вверх ногами).
export const pieceNumberText = (n) => (/9/.test(String(n)) ? `${n}.` : String(n));

// Стыки детали: участки контура на линиях реза. Рёбра контура, оба конца
// которых не дальше tol от линии и в её пределах (шипы/пазы — в пределах tol),
// сливаются в отрезки; у рамки разрез даёт два отдельных стыка (через вырез
// стык не тянется).
export function pieceJoints(outer = [], cuts = [], tol = 0.6) {
  const out = [];
  if (outer.length < 3) return out;
  for (const c of cuts) {
    if (!c?.p1 || !c?.p2) continue;
    const dx = c.p2.x - c.p1.x, dy = c.p2.y - c.p1.y;
    const L = Math.hypot(dx, dy);
    if (L < 1e-6) continue;
    const ux = dx / L, uy = dy / L;
    const at = (p) => {
      const rx = p.x - c.p1.x, ry = p.y - c.p1.y;
      const t = rx * ux + ry * uy;
      const d = Math.abs(rx * -uy + ry * ux);
      return d <= tol && t >= -tol && t <= L + tol ? t : null;
    };
    const runs = [];
    for (let i = 0; i < outer.length; i++) {
      const ta = at(outer[i]), tb = at(outer[(i + 1) % outer.length]);
      if (ta == null || tb == null) continue;
      runs.push([Math.min(ta, tb), Math.max(ta, tb)]);
    }
    runs.sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const r of runs) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], r[1]);
      else merged.push([...r]);
    }
    for (const [tMin, tMax] of merged) {
      if (tMax - tMin < 1) continue;
      const tm = (tMin + tMax) / 2;
      const m = { x: c.p1.x + ux * tm, y: c.p1.y + uy * tm };
      let nx = -uy, ny = ux;
      const probe = Math.min(2, (tMax - tMin) / 4) + tol;
      if (!inPoly(outer, m.x + nx * probe, m.y + ny * probe)) { nx = -nx; ny = -ny; }
      if (!inPoly(outer, m.x + nx * probe, m.y + ny * probe)) continue;
      out.push({ m, n: { x: nx, y: ny }, t: { x: ux, y: uy }, len: tMax - tMin });
    }
  }
  return out;
}

// Размер надписи (кегль size): половины ширины и высоты на листе.
const textHalf = (text, size) => ({ hw: 0.3 * size * Math.max(1, String(text).length), hh: 0.38 * size });

// ---- Направление надписи: цифры идут вдоль линий детали, а не поперёк ----
// Угол, при котором надпись читается (не вверх ногами): (-90, 90].
export function readableAngle(a) {
  let v = ((Number(a) || 0) % 180 + 180) % 180;
  if (v > 90 + 1e-6) v -= 180;
  return Math.abs(v) < 1e-9 ? 0 : v;
}
// Разница направлений линий, 0…90°.
const lineDiff = (a, b) => { const d = Math.abs(readableAngle(a - b)); return Math.min(d, 180 - d); };

// Луч из (x, y) по (dx, dy): расстояние до контура и направление ребра.
function rayHit(rings, x, y, dx, dy) {
  let best = null;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ex = b.x - a.x, ey = b.y - a.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((a.x - x) * ey - (a.y - y) * ex) / den;
      const u = ((a.x - x) * dy - (a.y - y) * dx) / den;
      if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && (!best || t < best.t)) best = { t, angle: (Math.atan2(ey, ex) * 180) / Math.PI };
    }
  }
  return best;
}
const inMaterial = (ct, x, y) => inPoly(ct.outer, x, y) && !(ct.holes || []).some((h) => inPoly(h, x, y));

// Помещается ли надпись (прямоугольник, повёрнутый на angle) в материал.
function boxFits(ct, x, y, angle, hw, hh) {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const ok = (u, v) => inMaterial(ct, x + u * c - v * s, y + u * s + v * c);
  const n = Math.max(2, Math.min(24, Math.ceil(hw / Math.max(hh, 0.5)) * 2));
  for (let i = 0; i <= n; i++) {
    const u = -hw + (2 * hw * i) / n;
    if (!ok(u, hh) || !ok(u, -hh)) return false;
  }
  return ok(-hw, 0) && ok(hw, 0) && ok(0, 0);
}

// Задевает ли надпись отверстия детали (ct.drills: [{ x, y, r }]) — с просветом.
function hitsDrill(ct, x, y, angle, hw, hh) {
  const list = ct.drills;
  if (!list || !list.length) return false;
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const pad = Math.max(1, hh * 0.25);
  return list.some((h) => {
    const dx = h.x - x, dy = h.y - y;
    const u = Math.max(0, Math.abs(dx * c + dy * s) - hw), v = Math.max(0, Math.abs(dy * c - dx * s) - hh);
    return Math.hypot(u, v) < h.r + pad;
  });
}

// Серединная линия полосы от стыка вглубь детали: точка на расстоянии dist и
// направление линий контура в ней (на дуге — касательная).
// ct.flat — контур без шипов и пазов: их дуги не сбивают направление.
function walkIn(full, joint, dist) {
  const ct = full.flat ? { outer: full.flat, holes: full.holes } : full;
  const rings = [ct.outer, ...(ct.holes || [])];
  let { x, y } = joint.m;
  let dir = Math.atan2(joint.n.y, joint.n.x);
  const steps = Math.max(1, Math.min(80, Math.ceil(dist / Math.max(1, joint.len / 5))));
  const st = dist / steps;
  for (let i = 0; i < steps; i++) {
    x += Math.cos(dir) * st; y += Math.sin(dir) * st;
    if (!inMaterial(ct, x, y)) continue; // паз у стыка — проходим прямо
    const px = -Math.sin(dir), py = Math.cos(dir);
    const l = rayHit(rings, x, y, px, py), r = rayHit(rings, x, y, -px, -py);
    if (!l || !r || l.t + r.t > joint.len * 1.6) continue; // полоса кончилась / расширилась — прямо
    const d0 = (dir * 180) / Math.PI;
    // Обе кромки идут вдоль (примерно параллельно) — направление по ним.
    if (lineDiff(l.angle, r.angle) < 12 && lineDiff(l.angle, d0) < 40) {
      dir += ((readableAngle(l.angle - d0) + readableAngle(r.angle - d0)) / 2) * (Math.PI / 180);
      const k = (l.t - r.t) / 2;
      x += px * k; y += py * k;
    }
  }
  return { x, y, angle: (dir * 180) / Math.PI };
}

// Надпись у стыка: ближний край — в edge мм от линии реза, цифры вдоль полосы.
// Мешает паз или отверстие — сдвигается вглубь детали (или чуть вбок), к стыку
// как можно ближе; не помещается и так — мельче. → { x, y, size, angle } или null.
export function placeAtJoint(ct, joint, { text = "", size = 10, edge = 10 } = {}) {
  const full = Number(size) || 10;
  for (let s = full; s >= Math.max(1, Math.min(full, full * 0.2)); s *= 0.92) {
    const { hw, hh } = textHalf(text, s);
    const pad = Math.min(edge, 2), step = Math.max(1, hh / 2);
    const side = Math.max(0, joint.len / 2 - hh);
    let best = null;
    for (let slide = 0; slide <= joint.len * 2.5 && (!best || slide < best.cost); slide += step) {
      const at = walkIn(ct, joint, edge + hw + slide);
      const a = (at.angle * Math.PI) / 180;
      for (let k = 0; k * step <= side; k++) {
        const cost = slide + 2 * k * step;
        if (best && cost >= best.cost) break;
        const hit = (k ? [1, -1] : [0]).map((m) => ({ x: at.x - Math.sin(a) * m * k * step, y: at.y + Math.cos(a) * m * k * step }))
          .find((p) => boxFits(ct, p.x, p.y, at.angle, hw + pad, hh) && !hitsDrill(ct, p.x, p.y, at.angle, hw, hh));
        if (hit) { best = { ...hit, cost, angle: at.angle }; break; }
      }
    }
    if (best) return { x: r2(best.x), y: r2(best.y), size: Math.round(s * 10) / 10, angle: r2(readableAngle(best.angle)) };
  }
  return null;
}

// Ближайшее к spot место без отверстий (сдвиг вдоль и поперёк надписи).
function clearSpot(ct, spot, angle, hw, hh) {
  if (!hitsDrill(ct, spot.x, spot.y, angle, hw, hh)) return spot;
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), step = Math.max(1, hh / 2);
  const tries = [];
  for (let u = -40; u <= 40; u++) for (let v = -10; v <= 10; v++) tries.push([u * step, v * step]);
  tries.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  for (const [u, v] of tries) {
    const x = spot.x + u * c - v * s, y = spot.y + u * s + v * c;
    if (!hitsDrill(ct, x, y, angle, hw, hh) && boxFits(ct, x, y, angle, hw, hh)) return { x, y };
  }
  return null;
}

// Надпись в заданной точке: по самому длинному направлению вдоль линий контура.
export function placeAtSpot(ct, spot, { text = "", size = 10 } = {}) {
  const rings = [ct.outer, ...(ct.holes || [])];
  const span = (a) => {
    const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
    const p = rayHit(rings, spot.x, spot.y, c, s), m = rayHit(rings, spot.x, spot.y, -c, -s);
    return Math.min(p?.t || 0, m?.t || 0);
  };
  // Направления: горизонталь, вертикаль и ближайшая кромка.
  let near = null, nd = Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ex = b.x - a.x, ey = b.y - a.y, L = ex * ex + ey * ey;
      if (L < 1e-9) continue;
      const t = Math.max(0, Math.min(1, ((spot.x - a.x) * ex + (spot.y - a.y) * ey) / L));
      const d = Math.hypot(spot.x - a.x - ex * t, spot.y - a.y - ey * t);
      if (d < nd) { nd = d; near = (Math.atan2(ey, ex) * 180) / Math.PI; }
    }
  }
  let angle = 0, best = span(0) * 1.1;
  for (const a of near == null ? [90] : [near, near + 90, 90]) { const v = span(a); if (v > best) { best = v; angle = a; } }
  let s = Number(size) || 10;
  const min = Math.max(1, s * 0.2);
  let at = spot;
  while (s > min) {
    const { hw, hh } = textHalf(text, s);
    if (boxFits(ct, spot.x, spot.y, angle, hw, hh)) {
      const free = clearSpot(ct, spot, angle, hw, hh);
      if (free) { at = free; break; }
    }
    s *= 0.92;
  }
  return { x: r2(at.x), y: r2(at.y), size: Math.round(s * 10) / 10, angle: r2(readableAngle(angle)) };
}

// Конец детали, у которой линия реза не известна: прямая кромка, от которой
// полоса уходит дальше всего (соседние кромки — под углом внутрь).
export function endJoint(ct) {
  const outer = ct.outer || [];
  const cross = outer.reduce((s, p, i) => { const q = outer[(i + 1) % outer.length]; return s + p.x * q.y - q.x * p.y; }, 0);
  const ccw = cross > 0 ? 1 : -1;
  // Вершины без лежащих на прямой.
  const pts = outer.filter((p, i) => {
    const a = outer[(i - 1 + outer.length) % outer.length], b = outer[(i + 1) % outer.length];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    return la > 1e-6 && (lb < 1e-6 || Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) / (la * lb) > 0.01);
  });
  if (pts.length < 3) return null;
  const rings = [outer, ...(ct.holes || [])];
  const turn = (a, b, c) => { const v = Math.atan2((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)); return (v * ccw * 180) / Math.PI; };
  let best = null, score = 0;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length], a = pts[i], b = pts[(i + 1) % pts.length], c = pts[(i + 2) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 4 || turn(p0, a, b) < 50 || turn(a, b, c) < 50) continue;
    const t = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const n = { x: -t.y * ccw, y: t.x * ccw };
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const depth = rayHit(rings, m.x + n.x * 0.01, m.y + n.y * 0.01, n.x, n.y)?.t || 0;
    // Полоса, а не выступ: ширина чуть глубже — та же.
    const q = { x: m.x + n.x * len * 0.6, y: m.y + n.y * len * 0.6 };
    if (depth < len * 0.6) continue;
    const w = (rayHit(rings, q.x, q.y, t.x, t.y)?.t || 0) + (rayHit(rings, q.x, q.y, -t.x, -t.y)?.t || 0);
    if (w > len * 1.6) continue;
    if (depth / len > score * 1.001) { score = depth / len; best = { m, n, t, len }; }
  }
  return best;
}

// Место метки детали: у известного стыка, иначе у конца полосы, иначе — в spot.
export function labelPlace(ct, { joint = null, spot = null, text = "", size = 10, edge = 10 } = {}) {
  const e = Math.max(0, Number(edge) || 0);
  for (const j of [joint, joint ? null : endJoint(ct)]) {
    const p = j ? placeAtJoint(ct, j, { text, size, edge: e }) : null;
    if (p) return p;
  }
  return spot ? placeAtSpot(ct, spot, { text, size }) : null;
}

// Место номера у стыка. pieces: [{ outer, holes, drills, flat, text, size }] (координаты
// листа, size — подобранный кегль); cuts — линии реза в тех же координатах;
// center — центр всей фигуры (выбор стыка у начала детали); edge — отступ
// от стыка до ближнего края надписи. Цифры идут вдоль полосы (angle), joint —
// выбранный стык. Нет подходящего стыка — null.
export function jointLabelSpots(pieces = [], cuts = [], { edge = 10, center = null, tol = 0.6 } = {}) {
  const e = Math.max(0, Number(edge) || 0);
  return pieces.map((pc) => {
    const outer = pc.outer || [];
    const holes = pc.holes || [];
    const js = pc.flat ? pieceJoints(pc.flat, cuts) : pieceJoints(outer, cuts, tol);
    if (!js.length) return null;
    let j = js[0];
    if (js.length > 1 && center) {
      const cx = outer.reduce((a, p) => a + p.x, 0) / outer.length;
      const cy = outer.reduce((a, p) => a + p.y, 0) / outer.length;
      const ap = Math.atan2(cy - center.y, cx - center.x);
      if (Math.hypot(cx - center.x, cy - center.y) > 1) {
        // Стык «позади» детали по ходу против часовой: наименьший поворот назад.
        let best = Infinity;
        for (const q of js) {
          const aj = Math.atan2(q.m.y - center.y, q.m.x - center.x);
          const back = (((ap - aj) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
          if (back < best - 1e-6) { best = back; j = q; }
        }
      }
    }
    const at = placeAtJoint({ outer, holes, drills: pc.drills, flat: pc.flat }, j, { text: pc.text ?? "", size: pc.size, edge: e });
    return at ? { ...at, joint: j } : null;
  });
}
