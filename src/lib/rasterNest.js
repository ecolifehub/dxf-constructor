// Плотная раскладка «по карте мест»: для каждого поворота детали строится карта
// всех положений на листе (шаг h), занятые места вычёркиваются, и деталь встаёт
// туда, где её контур плотнее всего прилегает к соседям и краям листа. Так
// уголки и дуги вкладываются друг в друга. Точность даёт не карта, а точная
// проверка ok(regions): по карте только ищутся места, затем деталь
// придвигается вплотную.

const MAX_CELLS = 260000; // клеток карты на один поворот

const boxOf = (rings) => {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const r of rings) for (const p of r) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
};
// Отрезки контура на высоте y (чёт — нечет): [x0, x1, x2, x3, …].
function crossings(ring, y) {
  const xs = [];
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], b = ring[i + 1 === n ? 0 : i + 1];
    if ((a.y <= y) !== (b.y <= y)) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
  }
  return xs.length > 2 ? xs.sort((p, q) => p - q) : (xs[0] > xs[1] ? [xs[1], xs[0]] : xs);
}
// Объединение отрезков [[a, b], …].
function merge(list) {
  if (list.length < 2) return list;
  list.sort((p, q) => p[0] - q[0]);
  const out = [list[0]];
  for (let i = 1; i < list.length; i++) {
    const last = out[out.length - 1];
    if (list[i][0] <= last[1] + 1e-9) { if (list[i][1] > last[1]) last[1] = list[i][1]; } else out.push(list[i]);
  }
  return out;
}
// Строки фигуры с шагом s от высоты y0 (n строк); pad — расширение на зазор.
function rowsOf(rings, y0, n, s, pad = 0) {
  const steps = pad > 0 ? [-1, -0.75, -0.4, 0, 0.4, 0.75, 1] : [0];
  const boxes = rings.map((r) => boxOf([r]));
  const rows = new Array(n);
  for (let k = 0; k < n; k++) {
    const y = y0 + (k + 0.5) * s;
    const list = [];
    rings.forEach((ring, ri) => {
      if (y < boxes[ri].minY - pad || y > boxes[ri].maxY + pad) return;
      for (const t of steps) {
        const xs = crossings(ring, y + t * pad);
        const w = pad * Math.sqrt(Math.max(0, 1 - t * t));
        for (let i = 0; i + 1 < xs.length; i += 2) list.push([xs[i] - w, xs[i + 1] + w]);
      }
    });
    rows[k] = merge(list);
  }
  return rows;
}
const subtract = (from, cut) => {
  let out = from;
  for (const [a, b] of cut) out = out.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [...(a > p ? [[p, a]] : []), ...(b < q ? [[b, q]] : [])]));
  return out;
};
const area2 = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0);

// Точки вдоль наружного контура на расстоянии off снаружи — «щупы» прилегания.
function probes(rings, off, step) {
  const out = [];
  for (const ring0 of rings) {
    const ring = area2(ring0) < 0 ? [...ring0].reverse() : ring0;
    let carry = step / 2;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(len > 1e-9)) continue;
      const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len;
      let d = carry;
      for (; d < len; d += step) out.push(a.x + tx * d + ty * off, a.y + ty * d - tx * off);
      carry = d - len;
    }
  }
  return Float64Array.from(out);
}

// Подготовка основы: шаг карты и строки, где материала нет (вырезы, лежащие
// детали, всё снаружи непрямоугольного контура), расширенные на зазор.
export function rasterBase(target, gap, shapesCount = 8) {
  const tb = boxOf(target.map((r) => r.outer));
  const W = tb.maxX - tb.minX - 2 * gap, H = tb.maxY - tb.minY - 2 * gap;
  if (!(W > 0 && H > 0)) return null;
  const h = Math.max(1, Math.sqrt((W * H) / Math.min(MAX_CELLS, 2400000 / Math.max(1, shapesCount))));
  const s = h / 2;
  const O = { x: tb.minX + gap, y: tb.minY + gap };
  const nRows = Math.ceil(H / s) + 1;
  const isRect = target.length === 1 && target[0].outer.length === 4 && Math.abs(Math.abs(area2(target[0].outer)) / 2 - (tb.maxX - tb.minX) * (tb.maxY - tb.minY)) < 1e-6 * W * H;
  const holes = rowsOf(target.flatMap((r) => r.holes || []), O.y, nRows, s, gap);
  let rows = holes;
  if (!isRect) {
    // Снаружи контура: дополнение в пределах габарита, расширенное на зазор.
    const all = [[tb.minX - 1, tb.maxX + 1]];
    const inside = (y) => merge(target.flatMap((r) => { const xs = crossings(r.outer, y), o = []; for (let i = 0; i + 1 < xs.length; i += 2) o.push([xs[i], xs[i + 1]]); return o; }));
    rows = holes.map((list, k) => {
      const y = O.y + (k + 0.5) * s;
      const out = [...list];
      for (const t of gap > 0 ? [-1, -0.7, 0, 0.7, 1] : [0]) {
        const w = gap * Math.sqrt(Math.max(0, 1 - t * t));
        for (const [a, b] of subtract(all, inside(y + t * gap))) out.push([a - w, b + w]);
      }
      return merge(out);
    });
  }
  return { tb, O, W, H, h, s, gap, rows, nRows };
}

// Форма в одном повороте: строки, габарит, щупы. rings — контуры (повёрнутые).
function makeShape(base, regions, tag) {
  const rings = regions.map((r) => r.outer);
  const b = boxOf(rings);
  const w = b.maxX - b.minX, ht = b.maxY - b.minY;
  if (w > base.W + 1e-6 || ht > base.H + 1e-6) return null;
  const n = Math.max(1, Math.ceil(ht / base.s));
  const local = rings.map((r) => r.map((p) => ({ x: p.x - b.minX, y: p.y - b.minY })));
  const perim = local.reduce((t, r) => t + r.reduce((q, p, i) => { const e = r[(i + 1) % r.length]; return q + Math.hypot(e.x - p.x, e.y - p.y); }, 0), 0);
  const full = probes(local, base.gap + base.h * 0.9, Math.max(base.h, perim / 160));
  const few = [];
  const stride = Math.max(1, Math.floor(full.length / 2 / 18));
  for (let i = 0; i < full.length / 2; i += stride) few.push(full[2 * i], full[2 * i + 1]);
  return { ...tag, b, w, ht, n, local, rows: rowsOf(local, 0, n, base.s), full, few: Float64Array.from(few) };
}

// Недопустимые сдвиги «вторая деталь относительно первой»: по строкам dy (шаг s)
// — отрезки dx. Первая расширена на зазор.
function pairMap(base, A, B) {
  const { s, gap } = base;
  const padRows = Math.ceil(gap / s) + 1;
  const aRows = rowsOf(A.local, -padRows * s, A.n + 2 * padRows, s, gap);
  const q = base.h / 4;
  const minDx = -B.w - gap - q, nx = Math.ceil((A.w + B.w + 2 * gap) / q) + 4;
  const diff = new Int32Array(nx + 2);
  const kMin = -(B.n + padRows), kMax = A.n + padRows;
  const out = new Array(kMax - kMin + 1);
  for (let dk = kMin; dk <= kMax; dk++) {
    diff.fill(0);
    let any = false;
    // строка a (номер ia − padRows) совпадает со строкой ib второй при ia − padRows = ib + dk
    const from = Math.max(0, -padRows - dk), to = Math.min(B.n, A.n + padRows - dk);
    for (let ib = from; ib < to; ib++) {
      const ra = aRows[ib + dk + padRows], rb = B.rows[ib];
      if (!ra || !ra.length || !rb.length) continue;
      for (const [a0, a1] of ra) for (const [b0, b1] of rb) {
        const i0 = Math.max(0, Math.floor((a0 - b1 - minDx) / q) + 1), i1 = Math.min(nx, Math.ceil((a1 - b0 - minDx) / q) - 1);
        if (i1 < i0) continue;
        diff[i0]++; diff[i1 + 1]--; any = true;
      }
    }
    const list = [];
    if (any) {
      let acc = 0, open = -1;
      for (let i = 0; i <= nx; i++) {
        acc += diff[i];
        if (acc > 0 && open < 0) open = i;
        else if (acc <= 0 && open >= 0) { list.push(minDx + open * q, minDx + (i - 1) * q); open = -1; }
      }
    }
    out[dk - kMin] = list;
  }
  return { kMin, kMax, rows: out };
}

// Карта положений формы на основе: 1 — занято. Строки карты — шаг h.
function staticMap(base, sh, rows) {
  const { O, h, s, W, H } = base;
  const nx = Math.floor((W - sh.w) / h + 1e-9) + 1, ny = Math.floor((H - sh.ht) / h + 1e-9) + 1;
  const map = new Uint8Array(nx * ny);
  const diff = new Int32Array(nx + 1);
  for (let j = 0; j < ny; j++) {
    diff.fill(0);
    let any = false;
    for (let k = 0; k < sh.n; k++) {
      const ra = rows[2 * j + k];
      if (!ra || !ra.length) continue;
      const rb = sh.rows[k];
      for (let p = 0; p < ra.length; p++) for (let q = 0; q < rb.length; q++) {
        const i0 = Math.max(0, Math.floor((ra[p][0] - rb[q][1] - O.x) / h) + 1), i1 = Math.min(nx - 1, Math.ceil((ra[p][1] - rb[q][0] - O.x) / h) - 1);
        if (i1 < i0) continue;
        diff[i0]++; diff[i1 + 1]--; any = true;
      }
    }
    if (!any) continue;
    let acc = 0;
    for (let i = 0; i < nx; i++) { acc += diff[i]; if (acc > 0) map[j * nx + i] = 1; }
  }
  return { map, nx, ny, s };
}
// Вычеркнуть положения формы B, занятые деталью A в точке (x, y) (угол габарита).
function strike(base, m, pm, x, y) {
  const { O, h, s } = base;
  for (let j = Math.max(0, Math.ceil((y + pm.kMin * s - O.y) / h)); j < m.ny; j++) {
    const dk = Math.round((O.y + j * h - y) / s);
    if (dk > pm.kMax) break;
    const list = pm.rows[dk - pm.kMin];
    if (!list) continue;
    for (let i = 0; i < list.length; i += 2) {
      const i0 = Math.max(0, Math.ceil((x + list[i] - O.x) / h)), i1 = Math.min(m.nx - 1, Math.floor((x + list[i + 1] - O.x) / h));
      if (i1 >= i0) m.map.fill(1, j * m.nx + i0, j * m.nx + i1 + 1);
    }
  }
}

// Общие данные раскладок одной основы: формы и карты пар считаются один раз.
export function rasterCache(base) { return { base, shapes: new Map(), pairs: new Map(), maps: new Map() }; }
function shapesFor(cache, item, turned) {
  let list = cache.shapes.get(item.key);
  if (list) return list;
  list = [];
  const seen = new Set();
  for (const v of item.variants) for (const angle of [0, 90, 180, 270]) {
    const sh = makeShape(cache.base, turned(v.regions, angle), { key: item.key, angle, mirrored: !!v.mirrored });
    if (!sh) continue;
    // Одинаковые повороты (прямоугольник, круг) — один раз.
    const sig = `${Math.round(sh.w * 10)}|${Math.round(sh.ht * 10)}|${sh.rows.map((r) => r.map(([a, b]) => `${Math.round(a)},${Math.round(b)}`).join(";")).join("|")}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    sh.id = `${item.key}#${list.length}`;
    list.push(sh);
  }
  cache.shapes.set(item.key, list);
  return list;
}

// Одна раскладка. items — [{ key, variants: [{ regions, mirrored }], limit }] в
// порядке укладки; weights { y, x } — тяга вниз и влево против прилегания;
// turned(regions, angle) → повёрнутые контуры; place(sh, x, y) → контуры на
// листе; ok(regions, laid) — точная проверка; stop() — пора закончить.
// start — детали прежней раскладки, которые остаются (их места заняты).
// → [{ key, angle, mirrored, x, y, regions, sh, px, py }] — x, y сдвиг повёрнутой детали.
export function rasterPack(cache, items, { weights, turned, place, ok, onPlace, stop, noise = null, start = [] }) {
  const { base } = cache;
  const { O, h, s, W, H } = base;
  const gx = Math.ceil(W / h) + 4, gy = Math.ceil(H / h) + 4;
  // Занятость клеток (с каймой в 2 клетки — край листа).
  const occ = new Uint8Array(gx * gy);
  const paint = (rows, x, y) => {
    rows.forEach((list, k) => {
      const j = Math.floor((y + (k + 0.5) * s - O.y) / h) + 2;
      if (j < 0 || j >= gy) return;
      for (const [a, b] of list) {
        const i0 = Math.max(0, Math.round((x + a - O.x) / h) + 2), i1 = Math.min(gx - 1, Math.round((x + b - O.x) / h) + 1);
        if (i1 >= i0) occ.fill(1, j * gx + i0, j * gx + i1 + 1);
      }
    });
  };
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) if (i < 2 || j < 2 || (i - 1.5) * h > W || (j - 1.5) * h > H) occ[j * gx + i] = 1;
  paint(base.rows, 0, O.y);
  const contact = (pts, x, y) => {
    let hit = 0;
    const bx = (x - O.x) / h + 2, by = (y - O.y) / h + 2;
    for (let i = 0; i < pts.length; i += 2) {
      const cx = Math.floor(bx + pts[i] / h), cy = Math.floor(by + pts[i + 1] / h);
      if (cx < 0 || cy < 0 || cx >= gx || cy >= gy || occ[cy * gx + cx]) hit++;
    }
    return (2 * hit) / pts.length;
  };
  const laid = [];
  const curRows = base.rows.map((r) => r);
  let dirty = false;
  // Строки листа под деталью (расширенные на зазор) — занято для других форм.
  const block = (sh, x, y) => {
    const padRows = Math.ceil(base.gap / s) + 1;
    const k0 = Math.floor((y - O.y) / s) - padRows;
    const wide = rowsOf(sh.local.map((r) => r.map((p) => ({ x: p.x + x, y: p.y + y }))), O.y + k0 * s, sh.n + 2 * padRows + 1, s, base.gap);
    wide.forEach((list, k) => { const r = k0 + k; if (r >= 0 && r < curRows.length && list.length) curRows[r] = merge([...curRows[r].map((v) => [...v]), ...list]); });
    dirty = true;
  };
  const strikeAll = (maps, shapes, sh, x, y) => shapes.forEach((sh2, k) => {
    const pk = `${sh.id}>${sh2.id}`;
    let pm = cache.pairs.get(pk);
    if (!pm) { pm = pairMap(base, sh, sh2); cache.pairs.set(pk, pm); }
    strike(base, maps[k], pm, x, y);
  });
  for (const it of start) { laid.push(it); onPlace(it); paint(it.sh.rows, it.px, it.py); }
  const many = items.length > 1;
  for (const item of items) {
    let limit = item.limit;
    const shapes = shapesFor(cache, item, turned);
    if (!shapes.length || !(limit > 0)) continue;
    const mine = laid.filter((it) => it.key === item.key), alien = laid.filter((it) => it.key !== item.key && !it.blocked);
    for (const it of alien) { block(it.sh, it.px, it.py); it.blocked = true; }
    const maps = shapes.map((sh) => {
      if (dirty) return staticMap(base, sh, curRows);
      if (!cache.maps.has(sh.id)) cache.maps.set(sh.id, staticMap(base, sh, base.rows));
      const m = cache.maps.get(sh.id);
      return { ...m, map: m.map.slice() };
    });
    // Свои детали, занявшие место раньше, — по картам пар (быстрее строк).
    for (const it of mine) if (!it.blocked) strikeAll(maps, shapes, it.sh, it.px, it.py);
    while (limit > 0 && !stop()) {
      // Углы свободных мест: слева или справа и снизу или сверху упёрлись.
      const cand = [];
      shapes.forEach((sh, si) => {
        const { map, nx, ny } = maps[si];
        for (let j = 0; j < ny; j++) {
          const row = j * nx;
          for (let i = 0; i < nx; i++) {
            const c = row + i;
            if (map[c]) continue;
            const L = i === 0 || map[c - 1], R = i === nx - 1 || map[c + 1];
            if (!L && !R) continue;
            const D = j === 0 || map[c - nx], U = j === ny - 1 || map[c + nx];
            if (!D && !U) continue;
            const x = O.x + i * h, y = O.y + j * h;
            const pull = (weights.y * (y + sh.ht - O.y)) / H + (weights.x * (x + sh.w - O.x)) / W;
            cand.push({ si, c, x, y, L, R, D, U, pull, score: contact(sh.few, x, y) - pull });
          }
        }
      });
      if (!cand.length) break;
      cand.sort((a, b) => b.score - a.score);
      const top = cand.slice(0, 80);
      for (const t of top) t.score = contact(shapes[t.si].full, t.x, t.y) - t.pull + (noise ? noise() : 0);
      top.sort((a, b) => b.score - a.score);
      let done = false;
      for (const t of top.length < cand.length ? [...top, ...cand.slice(80, 400)] : top) {
        const sh = shapes[t.si];
        let x = t.x, y = t.y;
        let regions = place(sh, x, y);
        if (!ok(regions, laid)) {
          // Карта грубее точной проверки: пробуем полшага от упора.
          let fixed = false;
          for (const [ex, ey] of [[t.L ? 1 : -1, 0], [0, t.D ? 1 : -1], [t.L ? 1 : -1, t.D ? 1 : -1]]) {
            for (const f of [0.25, 0.6]) {
              const nx2 = t.x + ex * f * h, ny2 = t.y + ey * f * h;
              const r2 = place(sh, nx2, ny2);
              if (ok(r2, laid)) { x = nx2; y = ny2; regions = r2; fixed = true; break; }
            }
            if (fixed) break;
          }
          if (!fixed) { maps[t.si].map[t.c] = 1; continue; }
        }
        // Вплотную к упору: сначала по вертикали, затем по горизонтали.
        for (let round = 0; round < 2; round++) {
          for (const [ex, ey] of [[0, t.D ? -1 : 1], [t.L ? -1 : 1, 0]]) {
            for (let d = h; d > 0.02; d /= 2) {
              const r2 = place(sh, x + ex * d, y + ey * d);
              if (ok(r2, laid)) { x += ex * d; y += ey * d; regions = r2; }
            }
          }
        }
        const it = { key: item.key, angle: sh.angle, mirrored: sh.mirrored, x: x - sh.b.minX, y: y - sh.b.minY, regions, sh, px: x, py: y };
        laid.push(it);
        onPlace(it);
        paint(sh.rows, x, y);
        strikeAll(maps, shapes, sh, x, y);
        if (many) { block(sh, x, y); it.blocked = true; }
        limit -= 1;
        done = true;
        break;
      }
      if (!done) break;
    }
  }
  return laid;
}
