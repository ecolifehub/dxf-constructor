// Ножи станка для объектов рисования. Объект рисования получает поле tool:
//   straight — прямой рез 90° (по контуру),
//   bevel    — косой рез под углом angle (кончик ножа к отходу: closed — "out"/"in", отрезок — "L"/"R"),
//   vgroove  — паз 90°: объект — ось сгиба, при экспорте превращается в две линии ±d (два прохода 45°),
//   ref      — справочная линия, не режется.
// Цвет объекта = цвет ножа, слой DXF = имя слоя ножа. Объекты без tool экспортируются как раньше.
export const KNIVES = [
  { id: "straight", label: "Прямой 90°", color: "#dc2626", layer: "CUT_STRAIGHT_90" },
  { id: "bevel", label: "Косой (угол)", color: "#16a34a", layer: "CUT_BEVEL" },
  { id: "vgroove", label: "Паз 90° (2×45°)", color: "#2563eb", layer: "CUT_VGROOVE_90" },
  { id: "ref", label: "Не режется", color: "#a1a1aa", layer: "REF_OUTER" },
];
export const knifeById = (id) => KNIVES.find((k) => k.id === id) || null;
export const DEFAULT_KNIFE = { tool: "", angle: 45, t: 12, r: 1 };

const round = (v) => Math.round(v * 1000) / 1000;
export const grooveD = (t, r) => round(Math.max(0, (Number(t) || 0) - (Number(r) || 0)));

// Поля объекта для ножа (то, что добавляется к makeDrawObject / накладывается на объект).
export function knifeProps(knife) {
  const k = knifeById(knife && knife.tool);
  if (!k) return {};
  const out = { tool: k.id, color: k.color };
  if (k.id === "bevel") out.angle = Math.min(79, Math.max(1, Number(knife.angle) || 45));
  if (k.id === "vgroove") out.d = grooveD(knife.t, knife.r);
  if (knife.lean) out.lean = knife.lean;
  return out;
}

// Нож объекту; без ножа ("") объект снова обычный (цвет сбрасывается).
export const applyKnife = (obj, knife) => {
  const { tool, angle, d, lean, ...rest } = obj;
  void tool; void angle; void d; void lean;
  return knifeById(knife && knife.tool) ? { ...rest, ...knifeProps(knife) } : { ...rest, color: null };
};

const area2 = (pts) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0);

// Слой DXF для объекта.
export function layerFor(obj, side = "") {
  const k = knifeById(obj.tool);
  if (!k) return 0;
  if (k.id === "straight" || k.id === "ref") return k.layer;
  if (k.id === "bevel") return `CUT_BEVEL_${round(obj.angle || 45)}_${side || sideOf(obj)}`;
  return `${k.layer}_${side}`;
}

// Сторона наклона относительно хода пути: "L" — кончик слева, "R" — справа.
function sideOf(obj) {
  const lean = obj.lean || (obj.closed === false ? "L" : "out");
  if (lean === "L" || lean === "R") return lean;
  const ccw = area2(obj.points || []) > 0; // против часовой: внутри — слева
  return (lean === "out") === ccw ? "R" : "L";
}

// Объекты рисования → записи для экспорта: {points, closed, layer, source}.
export function exportEntries(objects = []) {
  const out = [];
  for (const o of objects) {
    if (!o || o.hidden) continue;
    const pts = o.points || [];
    if (o.tool === "vgroove" && pts.length >= 2) {
      const d = Number(o.d) || 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1e-9) continue;
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        // Левая линия наклонена к оси (вправо по ходу): "R"; правая — "L".
        out.push({ points: [{ x: a.x + nx * d, y: a.y + ny * d }, { x: b.x + nx * d, y: b.y + ny * d }], closed: false, layer: layerFor(o, "R"), source: o });
        out.push({ points: [{ x: a.x - nx * d, y: a.y - ny * d }, { x: b.x - nx * d, y: b.y - ny * d }], closed: false, layer: layerFor(o, "L"), source: o });
      }
      continue;
    }
    out.push({ points: pts, closed: o.closed !== false, layer: layerFor(o), source: o });
  }
  return out;
}

// Таблица для оператора по объектам рисования.
export function knifeSummary(objects = []) {
  const by = { straight: 0, bevel: 0, vgroove: 0, ref: 0, none: 0 };
  for (const o of objects) {
    if (!o || o.hidden) continue;
    const pts = o.points || [];
    let len = 0;
    for (let i = 0; i + 1 < pts.length; i++) len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (o.closed && pts.length > 2) len += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
    by[o.tool && by[o.tool] !== undefined ? o.tool : "none"] += o.tool === "vgroove" ? len * 2 : len;
  }
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, Math.round(v)]));
}
