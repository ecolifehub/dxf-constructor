// «Заполнить» (только модель / DXF): роли (что / куда) и количества →
// задание для nestRegions → новые копии.
import { nestRegions } from "@/lib/autoNest";
import { figureRegions } from "@/lib/reverseContour";
import { mirrorFigure } from "@/lib/mirrorFigure";
import { contains } from "@/lib/polygonRegion";

const centerOf = (ring) => {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of ring) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
};
const countOf = (v) => (Number(v) > 0 ? Math.floor(Number(v)) : null);

// Контуры, лежащие внутри основы, — препятствия (вырезы основы).
function withObstacles(regions, obstacleRings) {
  return regions.map((r) => ({
    outer: r.outer,
    holes: [...(r.holes || []), ...obstacleRings.filter((ring) => contains(centerOf(ring), r.outer))],
  }));
}

// Ключ основы «рабочая плоскость» — когда «Куда» не выбрано.
export const PLANE_TARGET = "plane";

// Основы для раскладки: выбранные «Куда» (остальные фигуры внутри — вырезы)
// или, если «Куда» нет, свободное место рабочей плоскости (все фигуры на ней —
// препятствия). plane { width, height }, центр — (0, 0).
function nestBases(figures, targets, plane) {
  if (targets.length) {
    return targets.map((t) => {
      const others = figures.filter((f) => f.id !== t.id).flatMap((f) => figureRegions(f).map((r) => r.outer));
      return { key: t.id, regions: withObstacles(figureRegions(t), others) };
    });
  }
  // Обведённая область (прямоугольник / лассо): свободное место в ней,
  // все фигуры, задевающие область, — препятствия.
  if (Array.isArray(plane?.area) && plane.area.length >= 3) {
    const outer = plane.area;
    const rings = figures.flatMap((f) => { try { return figureRegions(f).map((r) => r.outer); } catch { return []; } });
    const touches = (ring) => ring.some((p) => contains(p, outer)) || outer.some((p) => contains(p, ring)) || contains(centerOf(ring), outer);
    return [{ key: PLANE_TARGET, regions: [{ outer, holes: rings.filter(touches) }] }];
  }
  const w = Number(plane?.width), h = Number(plane?.height);
  if (!(w > 0 && h > 0)) return [];
  const outer = [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }];
  const rings = figures.flatMap((f) => { try { return figureRegions(f).map((r) => r.outer); } catch { return []; } });
  // Фигура, частично вылезающая за плоскость, тоже препятствие (центр может быть снаружи).
  const touches = (ring) => ring.some((p) => Math.abs(p.x) < w / 2 && Math.abs(p.y) < h / 2) || contains(centerOf(ring), outer);
  return [{ key: PLANE_TARGET, regions: [{ outer, holes: rings.filter(touches) }] }];
}

// Модель: фигуры. roles { id: "source" | "target" }, counts { id: n }.
// plane — рабочая плоскость (если «Куда» не выбрано).
// → { results: [{ sourceId, targetId, transform }], counts }
export function modelNestJob(allFigures, roles, counts, gap, plane = null, opts = {}) {
  const figures = allFigures.filter((f) => !f.nestFrame);
  const sources = figures.filter((f) => roles[f.id] === "source");
  const targets = figures.filter((f) => roles[f.id] === "target");
  // Деталь раскладывается в своём повороте (как она лежит на листе),
  // варианты — этот поворот и ещё на 90°.
  const baseAngle = new Map(sources.map((f) => [f.id, Number(f.transform?.angle) || 0]));
  const items = sources.map((f) => ({
    key: f.id,
    regions: figureRegions({ ...f, transform: { offsetX: 0, offsetY: 0, angle: baseAngle.get(f.id) } }),
    count: countOf(counts[f.id]),
  }));
  const bases = nestBases(figures, targets, plane);
  if (!bases.length) return { counts: {}, results: [] };
  const res = nestRegions(items, bases, gap, opts);
  return {
    counts: res.counts,
    results: res.placements.map((p) => (p.mirrored
      // Зеркальная копия: её место задаётся относительно зеркала исходной детали
      // (mirroredCopy ниже переводит его в положение фигуры).
      ? { sourceId: p.itemKey, targetId: p.targetKey, mirrored: true, base: baseAngle.get(p.itemKey) || 0, transform: { offsetX: p.x, offsetY: p.y, angle: p.angle } }
      : { sourceId: p.itemKey, targetId: p.targetKey, transform: { offsetX: p.x, offsetY: p.y, angle: (((baseAngle.get(p.itemKey) || 0) + p.angle) % 360 + 360) % 360 } })),
  };
}

// Зеркальная копия детали по результату раскладки. Раскладка отражает контур
// относительно x = 0, mirrorFigure — относительно середины габарита: разница
// учитывается в сдвиге. texts — надписи, закреплённые на исходной детали.
// → { figure, texts } или null.
export function mirroredCopy(source, res, texts = []) {
  const at = { ...source, transform: { offsetX: 0, offsetY: 0, angle: res.base || 0 } };
  const xs = figureRegions(at).flatMap((r) => r.outer).map((p) => p.x);
  const cx = xs.reduce((m, x) => Math.min(m, x), Infinity) / 2 + xs.reduce((m, x) => Math.max(m, x), -Infinity) / 2;
  const m = mirrorFigure(at, texts);
  if (!m) return null;
  const t = m.figure.transform, q = turn({ x: (Number(t.offsetX) || 0) - 2 * cx, y: Number(t.offsetY) || 0 }, res.transform.angle);
  m.figure.transform = { ...t, offsetX: q.x + res.transform.offsetX, offsetY: q.y + res.transform.offsetY, angle: (((Number(t.angle) || 0) + res.transform.angle) % 360 + 360) % 360 };
  return m;
}
const turn = (p, deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a); return { x: p.x * c - p.y * sn, y: p.x * sn + p.y * c }; };

// Аналитика «Заполнить»: сколько ещё каждой детали поместится в свободное
// место основ, если сначала разложить остальные «Что» с заданным количеством.
// ids — для каких фигур считать; counts — числа (пусто — без ограничения).
// → { id: n } (null — не удалось посчитать).
export function nestCapacities(allFigures, roles, counts, gap, ids, plane = null, opts = {}) {
  const quick = { thinkMs: 700, starts: 4, ...opts };
  const figures = allFigures.filter((f) => !f.nestFrame);
  const targets = figures.filter((f) => roles[f.id] === "target");
  const regionsOf = (f) => figureRegions({ ...f, transform: { offsetX: 0, offsetY: 0, angle: Number(f.transform?.angle) || 0 } });
  const bases0 = nestBases(figures, targets, plane);
  if (!bases0.length) return {};
  const out = {};
  for (const id of ids) {
    try {
      const self = figures.find((f) => f.id === id);
      if (!self) continue;
      // Остальные «Что» с количеством — раскладываются первыми и занимают место.
      const fixed = figures.filter((f) => f.id !== id && roles[f.id] === "source" && countOf(counts[f.id]));
      let bases = bases0;
      if (fixed.length) {
        const items = fixed.map((f) => ({ key: f.id, regions: regionsOf(f), count: countOf(counts[f.id]) }));
        const byKey = new Map(items.map((it) => [it.key, it.regions]));
        const res = nestRegions(items, bases0, gap, quick);
        const rings = res.placements.flatMap((p) => byKey.get(p.itemKey).map((r) => r.outer.map((q) => { const t = turn(q, p.angle); return { x: t.x + p.x, y: t.y + p.y }; })));
        bases = bases0.map((b) => ({ key: b.key, regions: withObstacles(b.regions, rings) }));
      }
      const res = nestRegions([{ key: id, regions: regionsOf(self), count: null }], bases, gap, quick);
      out[id] = res.counts[id] || 0;
    } catch {
      out[id] = null;
    }
  }
  return out;
}

// Центры отмеченных объектов — для голубых / фиолетовых кружков.
export function nestMarksFor(items, roles) {
  return items.filter((it) => roles[it.id]).map((it) => ({ ...it.center, kind: roles[it.id] }));
}
// Точка для метки — в материале фигуры, а не в вырезе: у негатива центр
// габарита часто попадает в пустоту. Берётся точка сетки, дальше всего от краёв.
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
const inMaterial = (p, regions) => regions.some((r) => contains(p, r.outer) && !(r.holes || []).some((h) => contains(p, h)));
export function materialPoint(regions) {
  const all = regions.flatMap((r) => r.outer);
  if (!all.length) return { x: 0, y: 0 };
  const c = centerOf(all);
  const rings = regions.flatMap((r) => [r.outer, ...(r.holes || [])]);
  const edgeDist = (p) => Math.min(...rings.map((ring) => Math.min(...ring.map((q, i) => segDist(p, q, ring[(i + 1) % ring.length])))));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of all) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const span = Math.max(maxX - minX, maxY - minY);
  // Центр годится, если он в материале и не прижат к краю.
  if (inMaterial(c, regions) && edgeDist(c) > span * 0.08) return c;
  let best = null, bestD = -1;
  const N = 16;
  for (let i = 1; i < N; i++) {
    for (let j = 1; j < N; j++) {
      const p = { x: minX + ((maxX - minX) * i) / N, y: minY + ((maxY - minY) * j) / N };
      if (!inMaterial(p, regions)) continue;
      const d = edgeDist(p) - Math.hypot(p.x - c.x, p.y - c.y) * 0.05; // ближе к центру — при прочих равных
      if (d > bestD) { bestD = d; best = p; }
    }
  }
  return best || c;
}
export const figureCenter = (f) => materialPoint(figureRegions(f));

// Перемычки по настройкам панели «Заполнить» (флаг auto — поставлены панелью):
// mode "nest" — все разложенные детали; "selected" — разложенные копии
// отмеченных в таблице деталей (items[id]); "all" — все фигуры листа, основы
// («Куда», targetIds) держат детали за свои контуры (frame).
// Рамка вокруг деталей (режим «Все + рамка»): прямоугольный контур с
// отступом gap от габарита деталей, детали крепятся к нему перемычками.
export function frameData(parts, gap) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const f of parts) {
    let regions = [];
    try { regions = figureRegions(f); } catch { /* пропуск */ }
    for (const r of regions) for (const p of r.outer) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  }
  if (!(maxX > minX && maxY > minY)) return null;
  const w = maxX - minX + 2 * gap, h = maxY - minY + 2 * gap;
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  return {
    data: {
      construction_type: "custom", filled: true,
      custom_contour: { polygons: [{ outer: [{ x: r6(-w / 2), y: r6(-h / 2) }, { x: r6(w / 2), y: r6(-h / 2) }, { x: r6(w / 2), y: r6(h / 2) }, { x: r6(-w / 2), y: r6(h / 2) }], holes: [] }] },
    },
    transform: { offsetX: r6((minX + maxX) / 2), offsetY: r6((minY + maxY) / 2), angle: 0 },
  };
}

// Перемычки от панели «Заполнить» (auto: true) — ставятся и снимаются
// только у фигур, которые она пометила. mode: "nest" — разложенные копии,
// "selected" — копии отмеченных деталей (items { sourceId: true }),
// "all" — все фигуры (кроме основ «Куда») + рамка вокруг них
// (makeFrame(data) → новая фигура; без неё рамка не создаётся).
export function applyBridgeFlags(figures, { count, width, gap, mode = "nest", items = {}, targetIds = [], makeFrame = null }) {
  const on = count > 0 && width > 0 && gap > 0;
  const targets = new Set(targetIds.map(String));
  const flag = (f, want, frame = false) => {
    const cur = f.exportState?.bridges;
    if (want) {
      const next = { count, width, gap, frame, auto: true };
      if (cur && cur.count === next.count && cur.width === next.width && cur.gap === next.gap && !!cur.frame === next.frame && cur.auto) return f;
      return { ...f, exportState: { ...(f.exportState || {}), bridges: next } };
    }
    if (cur && cur.auto) {
      const { bridges: _drop, ...rest } = f.exportState;
      return { ...f, exportState: rest };
    }
    return f;
  };
  const oldFrame = figures.find((f) => f.nestFrame);
  // «Все»: если есть основы — только фигуры внутри них (исходная модель
  // сбоку от листа не в счёт); без основ — все фигуры листа.
  const outersOf = (f) => { try { return figureRegions(f).map((r) => r.outer); } catch { return []; } };
  const targetOuters = mode === "all" ? figures.filter((f) => targets.has(String(f.id))).flatMap(outersOf) : [];
  const inTargets = (f) => !targetOuters.length || outersOf(f).some((ring) => targetOuters.some((t) => contains(centerOf(ring), t)));
  const rest = figures.filter((f) => !f.nestFrame).map((f) => {
    const isCopy = !!f.nestingGroup;
    const want = on && (mode === "all" ? !targets.has(String(f.id)) && inTargets(f) : mode === "selected" ? isCopy && !!items[f.nestSourceId] : isCopy);
    return flag(f, want);
  });
  if (!(on && mode === "all")) return oldFrame ? rest : (rest.length === figures.length && rest.every((f, k) => f === figures[k]) ? figures : rest);
  const parts = rest.filter((f) => f.exportState?.bridges?.auto);
  const fd = frameData(parts, gap);
  if (!fd || (!oldFrame && !makeFrame)) return rest;
  let frame = oldFrame;
  const same = frame && JSON.stringify(frame.data.custom_contour) === JSON.stringify(fd.data.custom_contour)
    && frame.transform?.offsetX === fd.transform.offsetX && frame.transform?.offsetY === fd.transform.offsetY;
  if (!frame) frame = { ...makeFrame(fd.data), nestFrame: true };
  if (!same) frame = { ...frame, data: { ...frame.data, ...fd.data }, transform: fd.transform };
  frame = { ...frame, color: parts[0]?.color ?? frame.color ?? null };
  frame = flag(frame, true, true);
  // Рамка — первой: под деталями.
  return [frame, ...rest];
}

// Сколько листа занято раскладкой: полоса во всю ширину или высоту листа.
// Меньше листов, потом меньше сумма полос — плотнее.
export function sheetsUse(list) {
  let sheets = 0, used = 0, total = 0;
  for (const { figures, plane } of list) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const f of figures) {
      let rg = [];
      try { rg = figureRegions(f); } catch { rg = []; }
      for (const r of rg) for (const p of r.outer) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    }
    if (!(x1 > x0)) continue;
    const W = Number(plane.width), H = Number(plane.height);
    sheets += 1;
    total += W * H;
    used += Math.min(W * H, Math.min((x1 - x0) * H, (y1 - y0) * W));
  }
  return { sheets, used, share: total ? used / total : 0 };
}
// Статистика заполнения. Копии, созданные панелью (по группам), по образцам:
// количество, площадь, погонные метры реза (периметры наружных контуров и
// вырезов), а также размер контура «Куда» и процент заполнения.
// area — обведённая область (многоугольник), targets — выбранные «Куда»,
// sheets — на скольких листах лежат копии; planes — размеры этих листов.
const ringLen = (ring) => ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
const ringArea = (ring) => Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
export function nestStatistics(figures, groups, plane, targets = [], area = null, sheets = 1, planes = null) {
  const grp = new Set(groups || []);
  const copies = figures.filter((f) => f.nestingGroup && grp.has(f.nestingGroup));
  const bySource = new Map();
  for (const c of copies) bySource.set(c.nestSourceId, (bySource.get(c.nestSourceId) || 0) + 1);
  const rows = [];
  let count = 0, partsArea = 0, perim = 0;
  for (const [id, n] of bySource) {
    const src = figures.find((f) => f.id === id);
    let regions = [];
    try { regions = src ? figureRegions({ ...src, transform: { offsetX: 0, offsetY: 0, angle: 0 } }) : []; } catch { regions = []; }
    if (!regions.length) {
      // Образец удалён — берём любую копию.
      const any = copies.find((c) => c.nestSourceId === id);
      try { regions = any ? figureRegions({ ...any, transform: { offsetX: 0, offsetY: 0, angle: 0 } }) : []; } catch { regions = []; }
    }
    if (!regions.length) continue;
    const a = regions.reduce((s, r) => s + ringArea(r.outer) - (r.holes || []).reduce((h, x) => h + ringArea(x), 0), 0);
    const p = regions.reduce((s, r) => s + ringLen(r.outer) + (r.holes || []).reduce((h, x) => h + ringLen(x), 0), 0);
    const pts = regions.flatMap((r) => r.outer);
    const w = Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x));
    const h = Math.max(...pts.map((q) => q.y)) - Math.min(...pts.map((q) => q.y));
    rows.push({ id, count: n, area: a, perimeter: p, width: w, height: h });
    count += n; partsArea += a * n; perim += p * n;
  }
  // Контур «Куда»: обведённая область, выбранные основы или весь лист.
  let base = null;
  if (Array.isArray(area) && area.length >= 3) base = { label: "area", area: ringArea(area) };
  else if (targets.length) {
    const t = targets.map((f) => { try { return figureRegions(f); } catch { return []; } });
    const pts = t.flat().flatMap((r) => r.outer);
    base = pts.length ? { label: "targets", area: t.flat().reduce((s, r) => s + ringArea(r.outer) - (r.holes || []).reduce((h, x) => h + ringArea(x), 0), 0), width: Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x)), height: Math.max(...pts.map((q) => q.y)) - Math.min(...pts.map((q) => q.y)) } : null;
  } else if (Number(plane?.width) > 0 && Number(plane?.height) > 0) base = { label: "plane", area: plane.width * plane.height * Math.max(1, sheets), width: plane.width, height: plane.height, sheets: Math.max(1, sheets) };
  if (planes?.length && base?.label === "plane") {
    const same = planes.every((p) => p.width === planes[0].width && p.height === planes[0].height);
    base = { label: "plane", area: planes.reduce((s, p) => s + p.width * p.height, 0), sheets: planes.length, ...(same ? { width: planes[0].width, height: planes[0].height } : {}) };
  }
  return { rows, count, partsArea, perimeter: perim, base, fill: base && base.area > 0 ? partsArea / base.area : null };
}
