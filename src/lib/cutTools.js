// Раскраска граней рисунка по инструментам станка (рез, гравировка, надрез…).
// Цвет хранится у ребра: point.tool — инструмент ребра от этой точки до
// следующей. В DXF каждый инструмент — свой слой и цвет (ACI), в PLT — перо.
import { tr } from "@/lib/i18n";

export const CUT_TOOLS = [
  { id: "t1", aci: 1, pen: 1, hex: "#ef4444", label: "Резка", layer: "CUT" },
  { id: "t2", aci: 5, pen: 2, hex: "#2563eb", label: "Гравировка", layer: "ENGRAVE" },
  { id: "t3", aci: 3, pen: 3, hex: "#16a34a", label: "Надрез", layer: "SCORE" },
  { id: "t4", aci: 2, pen: 4, hex: "#ca8a04", label: "Разметка", layer: "MARK" },
  { id: "t5", aci: 6, pen: 5, hex: "#c026d3", label: "Инструмент 5", layer: "TOOL5" },
  { id: "t6", aci: 4, pen: 6, hex: "#0891b2", label: "Инструмент 6", layer: "TOOL6" },
];

export const cutTool = (id) => CUT_TOOLS.find((t) => t.id === id) || null;
export const cutToolLabel = (id, names = {}) => names[id] || tr(cutTool(id)?.label || "Без инструмента");

// Имя слоя DXF: только латиница, цифры, _ и - (так читают все станки).
export const cleanLayer = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 31);
export const cutToolLayer = (id, layers = {}) => cleanLayer(layers[id]) || cutTool(id)?.layer || "0";

// Объект → куски по инструменту: [{ tool, points, closed }].
// Замкнутый контур одного инструмента остаётся замкнутым.
export function splitByTool(obj) {
  const pts = obj.points || [];
  const n = pts.length;
  if (n < 2) return [];
  const count = obj.closed ? n : n - 1;
  const toolOf = (i) => pts[i].tool || null;
  const all = Array.from({ length: count }, (_, i) => toolOf(i));
  if (all.every((t) => t === all[0])) return [{ tool: all[0], points: pts, closed: !!obj.closed }];
  // Замкнутый: начинаем со смены инструмента, чтобы кусок не рвался на шве.
  let start = 0;
  if (obj.closed) start = all.findIndex((t, i) => t !== all[(i - 1 + count) % count]);
  const runs = [];
  let cur = null;
  for (let k = 0; k < count; k++) {
    const i = (start + k) % count;
    const t = all[i];
    if (!cur || cur.tool !== t) {
      cur = { tool: t, points: [], closed: false };
      runs.push(cur);
    }
    cur.points.push({ ...pts[i] });
    // Кусок кончается на последнем ребре или там, где инструмент меняется.
    if (k === count - 1 || all[(start + k + 1) % count] !== t) {
      const j = (i + 1) % n;
      cur.points.push({ x: pts[j].x, y: pts[j].y });
    }
  }
  return runs;
}

// Покрасить ребро i объекта (или весь объект, если i == null).
export function paintObject(obj, tool, edgeIndex = null) {
  const n = (obj.points || []).length;
  const count = obj.closed ? n : n - 1;
  return {
    ...obj,
    points: obj.points.map((p, i) => {
      if (i >= count || (edgeIndex != null && i !== edgeIndex)) return p;
      const q = { ...p };
      if (tool) q.tool = tool; else delete q.tool;
      return q;
    }),
  };
}

export const objectTools = (obj) => [...new Set((obj.points || []).map((p) => p.tool).filter(Boolean))];

// --- Режим DXF (модель): инструмент по контурам фигуры ---------------------
// data.cut_tools = { outer, inner, holes } — инструмент наружного контура,
// внутренних вырезов и отверстий. Порядок резки — порядок инструментов
// (пользователь меняет в панели), внутри инструмента вырезы и отверстия
// режутся раньше наружного контура.
export const CUT_ROLES = ["inner", "holes", "outer"];
export const figureTool = (data, role) => (data && data.cut_tools && cutTool(data.cut_tools[role]) ? data.cut_tools[role] : null);
// Свои инструменты у отдельных рёбер контура (раскраска в «2D модель»).
export const hasEdgeTools = (data) => data?.construction_type === "custom"
  && (data.custom_contour?.polygons || []).some((p) => [p.outer, ...(p.holes || [])].some((ring) => (ring || []).some((q) => q && q.tool)));
export const hasFigureTools = (data) => CUT_ROLES.some((r) => figureTool(data, r)) || hasEdgeTools(data);

// Настройки экспорта (имена слоёв, порядок) задаёт интерфейс.
let prefs = { layers: {}, order: CUT_TOOLS.map((t) => t.id), innerFirst: true };
export const setToolPrefs = (p) => { prefs = { ...prefs, ...p }; };
export const getToolPrefs = () => prefs;
export const validOrder = (order) => {
  const ids = CUT_TOOLS.map((t) => t.id);
  const list = Array.isArray(order) ? order.filter((id) => ids.includes(id)) : [];
  return [...new Set([...list, ...ids])];
};

// Сортировка записей DXF: [{ tool, role, text }] → порядок резки.
// Без инструментов порядок не меняется.
export function orderCutEntities(list, { order = prefs.order, innerFirst = prefs.innerFirst } = {}) {
  if (!list.some((e) => e.tool)) return list;
  const rank = (t) => {
    const i = validOrder(order).indexOf(t);
    return t ? i : -1; // без инструмента — первыми, как раньше
  };
  const roleRank = (r) => (innerFirst ? (r === "outer" ? 1 : 0) : 0);
  return list
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e.tool) - rank(b.e.tool) || roleRank(a.e.role) - roleRank(b.e.role) || a.i - b.i)
    .map(({ e }) => e);
}
