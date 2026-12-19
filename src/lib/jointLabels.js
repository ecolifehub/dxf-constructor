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

// Место номера у стыка. pieces: [{ outer, holes, text, size }] (координаты
// листа, size — подобранный кегль); cuts — линии реза в тех же координатах;
// center — центр всей фигуры (выбор стыка у начала детали); edge — отступ
// от стыка до ближнего края надписи. Нет подходящего стыка — null.
export function jointLabelSpots(pieces = [], cuts = [], { edge = 10, center = null, tol = 0.6 } = {}) {
  const e = Math.max(0, Number(edge) || 0);
  return pieces.map((pc) => {
    const outer = pc.outer || [];
    const holes = pc.holes || [];
    const js = pieceJoints(outer, cuts, tol);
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
    let size = Number(pc.size) || 10;
    const text = pc.text ?? "";
    // Поперёк стыка надпись должна поместиться в ширину детали.
    const across = (s) => { const { hw, hh } = textHalf(text, s); return Math.abs(j.t.x) * hw + Math.abs(j.t.y) * hh; };
    const room = j.len / 2 - 1;
    if (room > 0 && across(size) > room) size = Math.max(1, size * (room / across(size)));
    const { hw, hh } = textHalf(text, size);
    const along = Math.abs(j.n.x) * hw + Math.abs(j.n.y) * hh;
    const x = j.m.x + j.n.x * (e + along), y = j.m.y + j.n.y * (e + along);
    const inside = (px, py) => inPoly(outer, px, py) && !holes.some((h) => inPoly(h, px, py));
    if (!inside(x, y)) return null;
    return { x: r2(x), y: r2(y), size: Math.round(size * 10) / 10 };
  });
}
