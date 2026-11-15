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
