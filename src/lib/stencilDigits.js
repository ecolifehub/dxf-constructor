// Трафаретные цифры для резки номеров деталей: каждая цифра — несколько
// открытых линий (одна линия реза), а замкнутые петли (0, 4, 6, 8, 9)
// разорваны перемычками, чтобы середина цифры не выпадала при резке.
//
// Глиф задаётся в рамке ширины GLYPH_W и высоты 1 (Y вверх), перемычка —
// доля высоты BRIDGE.

export const GLYPH_W = 0.6;
const BRIDGE = 0.12;
const STEP = 0.25; // промежуток между цифрами — доля высоты

// Дуга эллипса от a0 до a1 (градусы, против часовой при a1 > a0).
function arc(cx, cy, rx, ry, a0, a1) {
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 7.5));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  }
  return pts;
}

// Полуугол разрыва на эллипсе (вверху/внизу касательная горизонтальна:
// длина дуги ≈ rx·угол).
const gapDeg = (r) => ((BRIDGE / 2 / r) * 180) / Math.PI;

// Петля с разрывами в заданных углах: куски дуг между разрывами.
function brokenLoop(cx, cy, rx, ry, gapsAt) {
  const g = gapDeg(Math.min(rx, ry));
  const at = [...gapsAt].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < at.length; i++) {
    const a0 = at[i] + g;
    const a1 = (i + 1 < at.length ? at[i + 1] : at[0] + 360) - g;
    if (a1 > a0) out.push(arc(cx, cy, rx, ry, a0, a1));
  }
  return out;
}

const line = (...pts) => pts.map(([x, y]) => ({ x, y }));
const join = (...parts) => parts.flat();

function six() {
  // Верхний «хвост» к нижней петле и петля с разрывом сверху.
  const g = gapDeg(0.28);
  return [
    join(arc(0.3, 0.5, 0.28, 0.48, 55, 180), arc(0.3, 0.3, 0.28, 0.3, 180, 90 + g).slice(1)),
    arc(0.3, 0.3, 0.28, 0.3, 180, 450 - g),
  ];
}

const GLYPHS = {
  0: () => brokenLoop(0.3, 0.5, 0.3, 0.5, [90, 270]),
  1: () => [line([0.12, 0.78], [0.36, 1], [0.36, 0])],
  2: () => [join(arc(0.3, 0.72, 0.28, 0.28, 165, -30), line([0.02, 0], [0.6, 0]))],
  3: () => [arc(0.3, 0.75, 0.26, 0.25, 155, -90), arc(0.3, 0.27, 0.3, 0.23, 90, -155)],
  4: () => {
    // Треугольник 4-ки разорван у верхнего угла.
    const top = { x: 0.45, y: 1 }, foot = { x: 0, y: 0.3 };
    const L = Math.hypot(top.x - foot.x, top.y - foot.y);
    const k = BRIDGE / L;
    const start = { x: top.x + (foot.x - top.x) * k, y: top.y + (foot.y - top.y) * k };
    return [line([0.45, 1], [0.45, 0]), [start, foot, { x: 0.6, y: 0.3 }]];
  },
  5: () => [join(line([0.56, 1], [0.08, 1], [0.04, 0.56]), arc(0.3, 0.32, 0.28, 0.32, 135, -155))],
  6: six,
  7: () => [line([0, 1], [0.6, 1], [0.18, 0])],
  8: () => [...brokenLoop(0.3, 0.75, 0.24, 0.25, [90, 270]), ...brokenLoop(0.3, 0.25, 0.29, 0.25, [90, 270])],
  // 9 — 6, повёрнутая на 180°.
  9: () => six().map((p) => p.map((q) => ({ x: GLYPH_W - q.x, y: 1 - q.y }))),
  // Точка (9. — отличить от 6): маленькое кольцо у нижней линии.
  ".": () => [arc(0.08, 0.08, 0.06, 0.06, 0, 360)],
  // Косая черта — разделяет номер детали и номер группы одинаковых деталей (52/5).
  "/": () => [line([0, 0], [0.34, 1])],
  // Дефис — разделяет части метки детали: фигура-порядковый-группа (25-3-1).
  "-": () => [line([0.03, 0.5], [0.31, 0.5])],
};
// Ширина знака (точка и косая черта узкие).
const glyphW = (c) => (c === "." ? 0.16 : c === "/" || c === "-" ? 0.34 : GLYPH_W);

// Линии текста из цифр высотой height с центром в (cx, cy). Не цифры
// пропускаются (кроме пробела — он даёт промежуток).
// mirror — цифры зеркалятся слева направо относительно центра надписи (номер
// на зеркальной детали: лист режется с обратной стороны).
// angle — поворот надписи вокруг центра, ° (цифры вдоль линий детали).
export function stencilTextPaths(text, cx, cy, height, mirror = false, angle = 0) {
  const chars = String(text ?? "").trim().split("").filter((c) => GLYPHS[c] || c === " ");
  if (!chars.length || !(height > 0)) return [];
  const offs = [];
  let w = 0;
  chars.forEach((c, i) => { if (i) w += c === "." ? 0.06 : STEP; offs.push(w); w += glyphW(c); });
  const x0 = cx - (w * height) / 2, y0 = cy - height / 2;
  const a = ((Number(angle) || 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const turn = (p) => (a ? { x: cx + (p.x - cx) * cos - (p.y - cy) * sin, y: cy + (p.x - cx) * sin + (p.y - cy) * cos } : p);
  const out = [];
  chars.forEach((c, i) => {
    if (!GLYPHS[c]) return;
    for (const path of GLYPHS[c]()) {
      out.push(path.map((p) => turn({ x: mirror ? 2 * cx - (x0 + (offs[i] + p.x) * height) : x0 + (offs[i] + p.x) * height, y: y0 + p.y * height })));
    }
  });
  return out;
}

// Высота цифр по размеру шрифта надписи (как на экране: заглавная ≈ 0,7 кегля).
export const digitHeight = (fontSize) => Math.max(1, (Number(fontSize) || 0) * 0.7);
