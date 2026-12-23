// Зеркало: фигура переворачивается слева направо вокруг своей вертикальной оси
// (центр габарита остаётся на месте). Вместе с контуром зеркалятся шип-паз
// (варианты контура детали), закреплённые отверстия и закреплённые надписи.
// Цифры номеров детали зеркалятся (text.mirror), сопроводительные надписи
// остаются читаемыми — у них зеркалится только положение.
import { figureAsCustom } from "./dxfLink";
import { figureToPlan, planToFigure, isNumberText } from "./sheetTexts";

const round = (v) => Math.round(v * 1e4) / 1e4;
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// Кольцо с дугами (bulge у точки — дуга до следующей) → зеркальное кольцо.
// Зеркало меняет знак bulge, смена обхода (чтобы кольцо осталось против/по
// часовой, как было) — ещё раз: дуга исходного отрезка p[i-1]→p[i] хранится у
// новой точки −p[i] с тем же bulge. Инструмент ребра переходит так же.
export function mirrorRing(ring = []) {
  const n = ring.length;
  const out = [];
  for (let k = 0; k < n; k++) {
    const i = n - 1 - k;
    const p = ring[i];
    const prev = ring[(i - 1 + n) % n];
    const o = { ...p, x: round(-p.x), y: round(p.y) };
    const b = Number(prev.bulge) || 0;
    if (b) o.bulge = b; else delete o.bulge;
    if (prev.tool !== undefined) o.tool = prev.tool; else delete o.tool;
    out.push(o);
  }
  return out;
}

// → { figure, texts } или null, если фигуру не удалось перевести в контур.
export function mirrorFigure(f, texts = []) {
  let g = null;
  try { g = figureAsCustom(f); } catch { g = null; }
  if (!g) return null;
  const oldT = f.transform || {}, newT = g.transform || { offsetX: 0, offsetY: 0, angle: 0 };
  // Точка прежних координат фигуры → новые (контур переведён в произвольный, с новым центром).
  const toNew = (x, y) => { const p = figureToPlan(oldT, x, y); return planToFigure(newT, p.x, p.y); };
  const flip = (q) => ({ x: round(-q.x), y: round(q.y) });
  const angShift = num(oldT.angle) - num(newT.angle);

  const polygons = (g.data.custom_contour?.polygons || []).map((pg) => ({ outer: mirrorRing(pg.outer || []), holes: (pg.holes || []).map(mirrorRing) }));
  const { shape_src: _s, edge_notches: _e, notched_from: _n, ...rest } = g.data;
  const data = { ...rest, custom_contour: { polygons } };

  const es = { ...(f.exportState || {}) };
  if (Array.isArray(es.fixedHoles)) {
    es.fixedHoles = es.fixedHoles.map((h) => {
      const q = flip(toNew(num(h.cx), num(h.cy)));
      const o = { ...h, cx: q.x, cy: q.y };
      if (h.angle != null) o.angle = round(-(num(h.angle) + angShift));
      return o;
    });
  }
  if (es.pieceJoints?.outers) {
    es.pieceJoints = {
      ...es.pieceJoints,
      outers: Object.fromEntries(Object.entries(es.pieceJoints.outers).map(([k, ring]) => [k, mirrorRing((ring || []).map((p) => ({ ...p, ...toNew(p.x, p.y) })))])),
    };
  }
  // Правки отверстий и линии деления привязаны к прежнему расположению — сбрасываются.
  delete es.holeEdits;
  if (es.cutLines?.length || es.split) {
    es.split = false; es.cutLines = []; es.cutLinesPast = []; es.cutLinesFuture = [];
    es.pieceTransforms = []; es.hiddenPieces = [];
  }

  const nextTexts = (texts || []).map((t) => {
    if (t.figId !== f.id) return t;
    const q = flip(toNew(num(t.lx), num(t.ly)));
    const p = figureToPlan(newT, q.x, q.y);
    const o = { ...t, lx: q.x, ly: q.y, x: round(p.x), y: round(p.y) };
    if (Number.isFinite(t.la)) o.la = round(-(t.la + angShift));
    if (isNumberText(t)) { if (t.mirror) delete o.mirror; else o.mirror = true; }
    return o;
  });

  const figure = { ...f, data, transform: newT, exportState: es };
  // Стык, у которого стоит метка, — вместе с деталью.
  if (f.label?.at) {
    const j = f.label.at, a = (angShift * Math.PI) / 180;
    const dir = (v) => ({ x: round(-(v.x * Math.cos(a) - v.y * Math.sin(a))), y: round(v.x * Math.sin(a) + v.y * Math.cos(a)) });
    figure.label = { ...f.label, at: { ...j, m: flip(toNew(num(j.m.x), num(j.m.y))), n: dir(j.n), t: dir(j.t) } };
  }
  if (f.mirrored) delete figure.mirrored; else figure.mirrored = true;
  return { figure, texts: nextTexts };
}

// Рисунок («Рисование»): каждый выбранный объект зеркалится вокруг вертикальной
// оси своей группы (контур с вырезами — вместе, по общему центру габарита).
export function mirrorDrawObjects(objects = [], ids = [], boundsOf) {
  const sel = new Set(ids);
  const groups = new Map();
  for (const o of objects) {
    if (!sel.has(o.id)) continue;
    const key = o.group != null ? `g${o.group}` : o.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  const axis = new Map();
  for (const list of groups.values()) {
    let mn = Infinity, mx = -Infinity;
    for (const o of list) { const b = boundsOf(o); mn = Math.min(mn, b.minX); mx = Math.max(mx, b.maxX); }
    const c = (mn + mx) / 2;
    for (const o of list) axis.set(o.id, c);
  }
  return objects.map((o) => {
    if (!axis.has(o.id)) return o;
    const c = axis.get(o.id);
    const mx = (x) => round(2 * c - x);
    // Эллипс задан точками осей: зеркалим точки, порядок сохраняется.
    if (o.ellipse) return { ...o, points: (o.points || []).map((p) => ({ ...p, x: mx(p.x) })) };
    const pts = (o.points || []).map((p) => ({ ...p, x: mx(p.x) }));
    if (!o.closed && pts.length) {
      // Открытая линия: обход сохраняется, зеркало меняет только знак дуг.
      return { ...o, points: pts.map((p) => (Number(p.bulge) ? { ...p, bulge: -p.bulge } : p)) };
    }
    return { ...o, points: mirrorRingKeepStart(pts) };
  });
}

// Замкнутый контур рисунка: зеркало x → 2c − x уже сделано; меняем обход.
function mirrorRingKeepStart(pts) {
  const n = pts.length;
  const out = [];
  for (let k = 0; k < n; k++) {
    const i = n - 1 - k;
    const p = pts[i];
    const prev = pts[(i - 1 + n) % n];
    const o = { ...p };
    const b = Number(prev.bulge) || 0;
    if (b) o.bulge = b; else delete o.bulge;
    if (prev.tool !== undefined) o.tool = prev.tool; else delete o.tool;
    out.push(o);
  }
  return out;
}
