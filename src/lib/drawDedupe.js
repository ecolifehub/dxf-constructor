// «Объединить → Убрать наложения»: внутренние линии остаются, но общие стороны
// соседних контуров (сетка прямоугольников и т. п.) идут одной линией — станок
// не режет одно место дважды. Совпадающие отрезки на одной прямой сливаются,
// одинаковые дуги удаляются, остальное сшивается в цепочки.
import { makeDrawObject, objectPolyline } from "./drawObjects";
import { joinPaths } from "./drawCloseSmooth";

const EPS = 0.01; // мм: координаты хранятся с точностью 0,01
const r2 = (v) => Math.round(v / EPS);

function edgesOf(obj) {
  const pts = obj.ellipse ? objectPolyline(obj) : obj.points || [];
  const n = pts.length;
  const closed = obj.closed || obj.ellipse;
  const out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) continue;
    out.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, bulge: obj.ellipse ? 0 : Number(a.bulge) || 0 });
  }
  return out;
}

// Отрезки и дуги без наложений: [{ points: [a, b] }] (дуга — bulge у a).
export function dedupeEdges(edges) {
  const lines = new Map();
  const arcs = new Map();
  let removed = 0;
  for (const e of edges) {
    if (e.bulge) {
      // Дуга в одном направлении: начало — меньшая точка.
      let { a, b, bulge } = e;
      if (a.x > b.x + EPS / 2 || (Math.abs(a.x - b.x) <= EPS / 2 && a.y > b.y)) { [a, b] = [b, a]; bulge = -bulge; }
      const key = `${r2(a.x)},${r2(a.y)},${r2(b.x)},${r2(b.y)},${Math.round(bulge * 1e4)}`;
      if (arcs.has(key)) removed++;
      else arcs.set(key, { a, b, bulge });
      continue;
    }
    const len = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
    let dx = (e.b.x - e.a.x) / len, dy = (e.b.y - e.a.y) / len;
    if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
    const off = dx * e.a.y - dy * e.a.x; // расстояние прямой от начала координат
    const key = `${Math.round(Math.atan2(dy, dx) * 1e4)},${r2(off)}`;
    const t0 = dx * e.a.x + dy * e.a.y, t1 = dx * e.b.x + dy * e.b.y;
    if (!lines.has(key)) lines.set(key, { dx, dy, off, spans: [] });
    lines.get(key).spans.push([Math.min(t0, t1), Math.max(t0, t1)]);
  }
  const out = [];
  for (const { dx, dy, off, spans } of lines.values()) {
    spans.sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const s of spans) {
      const last = merged.at(-1);
      if (last && s[0] <= last[1] + EPS) {
        if (s[0] < last[1] - EPS) removed++; // реальное наложение, а не стык
        last[1] = Math.max(last[1], s[1]);
      } else merged.push([...s]);
    }
    const at = (t) => ({ x: t * dx - off * dy, y: t * dy + off * dx });
    for (const [t0, t1] of merged) out.push({ points: [at(t0), at(t1)] });
  }
  for (const { a, b, bulge } of arcs.values()) out.push({ points: [{ ...a, bulge }, b] });
  return { paths: out, removed };
}

// Объекты рисунка: выделенные (или все видимые) → без наложений.
export function removeOverlaps(objects = [], ids = []) {
  const pool = objects.filter((o) => !o.hidden && (o.points || []).length >= 2);
  const targets = ids.length ? pool.filter((o) => ids.includes(o.id)) : pool;
  if (targets.length < 1) return null;
  const { paths, removed } = dedupeEdges(targets.flatMap(edgesOf));
  const chains = joinPaths(paths, EPS);
  const color = targets.find((o) => o.color)?.color || null;
  const made = chains.map((c) => makeDrawObject(c.points, { closed: c.closed, color }));
  const used = new Set(targets.map((o) => o.id));
  const first = objects.findIndex((o) => used.has(o.id));
  const rest = objects.filter((o) => !used.has(o.id));
  rest.splice(Math.min(first, rest.length), 0, ...made);
  return { objects: rest, created: made.map((o) => o.id), removed, before: targets.length };
}
