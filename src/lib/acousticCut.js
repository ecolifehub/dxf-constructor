// Раскрой акустических (ПЭТ) панелей: коробка 3D → развёртка 2D с типами реза.
// Три ножа станка:
//   1 — прямой рез 90° (насквозь);
//   2 — наклонный рез, угол регулируется (здесь 45° — косая фаска «усом» насквозь);
//   3 — двусторонний рез 45°: тот же нож с углом 45° идёт по линии дважды (или два ножа сразу),
//       получается паз 90° с остатком материала (шарнир) — панель гнётся без шва.
// Лист лежит наружной стороной вниз, нож входит сверху (с внутренней стороны).
// Все линии реза — на верхней (внутренней) поверхности. Чистая математика, без three.

export const TOOLS = {
  straight: { id: "straight", layer: "CUT_STRAIGHT_90", label: "Нож 1 — прямой рез 90°" },
  bevel: { id: "bevel", layer: "CUT_BEVEL_45", label: "Нож 2 — наклонный рез 45°" },
  vgroove: { id: "vgroove", layer: "CUT_VGROOVE_90", label: "Нож 3 — двусторонний рез 45° (паз 90°)" },
};
export const THICKNESSES = [6, 9, 12, 18];
export const BOX_FIELDS = [["A", "Длина (A)", 400], ["B", "Глубина (B)", 300], ["H", "Высота (H)", 200]];
export const DEFAULT_BOX = { A: 400, B: 300, H: 200, t: 12, r: 1, lids: 0, vJoint: "fold", lidHinge: "fold", seam: "miter", lidJoin: "miter", passes: 2 };

const EPS = 1e-6;
const r3 = (v) => Math.round(v * 1000) / 1000;

export function validateBox(v) {
  const bad = ![v.A, v.B, v.H, v.t].every((n) => Number.isFinite(n) && n > 0);
  if (bad) return "Введите положительное число";
  if (!(Number.isFinite(v.r) && v.r >= 0)) return "Введите положительное число";
  if (v.r >= v.t) return "Остаток шарнира должен быть меньше толщины панели";
  if (![0, 1, 2].includes(v.lids)) return "Введите положительное число";
  if (Math.min(v.A, v.B, v.H) <= 2 * v.t + 1) return "Размеры слишком малы для такой толщины панели";
  return "";
}

// Паз под сгиб: глубина d = t − r (по Z), смещение линий от оси сгиба на поверхности = d·tan(φ/2).
export const grooveOffset = (t, r, foldDeg = 90) => r3((t - r) * Math.tan((foldDeg * Math.PI) / 360));

// Развёртка коробки: детали (наружная грань лежит в плоскости развёртки), шарниры, линии реза.
export function buildBoxNet(v) {
  const { A, B, H, t, r } = v;
  const d = grooveOffset(t, r);
  const lidsHinged = v.lidJoin === "miter";
  const widths = [A, B, A, v.seam === "butt" ? B - t : B];
  const pieces = [];
  const hinges = []; // {a, b, axis: "v"|"h", pos, r}
  const hingeKind = (j) => (j === "fold" ? r : 0);
  let x = 0;
  widths.forEach((w, i) => {
    pieces.push({ id: `W${i + 1}`, label: `W${i + 1}`, kind: "wall", rect: { x0: x, y0: 0, x1: x + w, y1: H }, edges: {} });
    x += w;
  });
  const P = (id) => pieces.find((p) => p.id === id);
  // Вертикальные стыки полосы.
  for (let i = 1; i <= 3; i++) {
    const rr = hingeKind(v.vJoint);
    P(`W${i}`).edges.r = { kind: "hinge", r: rr };
    P(`W${i + 1}`).edges.l = { kind: "hinge", r: rr };
    hinges.push({ a: `W${i}`, b: `W${i + 1}`, axis: "v", pos: P(`W${i}`).rect.x1, r: rr });
  }
  // Шов замыкания (W4 → W1).
  const seamKind = v.seam === "butt" ? "straight" : "miter";
  P("W1").edges.l = { kind: seamKind };
  P("W4").edges.r = { kind: seamKind };
  // Крышки: низ и верх.
  const topLid = v.lids === 2, botLid = v.lids >= 1;
  if (lidsHinged) {
    if (botLid) {
      pieces.push({ id: "BOT", label: "BOT", kind: "lid", rect: { x0: 0, y0: -B, x1: A, y1: 0 }, edges: { l: { kind: "miter" }, r: { kind: "miter" }, b: { kind: "miter" }, t: { kind: "hinge", r: hingeKind(v.lidHinge) } } });
      P("W1").edges.b = { kind: "hinge", r: hingeKind(v.lidHinge) };
      hinges.push({ a: "W1", b: "BOT", axis: "h", pos: 0, r: hingeKind(v.lidHinge) });
      for (const id of ["W2", "W3", "W4"]) P(id).edges.b = { kind: "miter" };
    }
    if (topLid) {
      pieces.push({ id: "TOP", label: "TOP", kind: "lid", rect: { x0: 0, y0: H, x1: A, y1: H + B }, edges: { l: { kind: "miter" }, r: { kind: "miter" }, t: { kind: "miter" }, b: { kind: "hinge", r: hingeKind(v.lidHinge) } } });
      P("W1").edges.t = { kind: "hinge", r: hingeKind(v.lidHinge) };
      hinges.push({ a: "W1", b: "TOP", axis: "h", pos: H, r: hingeKind(v.lidHinge) });
      for (const id of ["W2", "W3", "W4"]) P(id).edges.t = { kind: "miter" };
    }
  } else if (botLid || topLid) {
    // Крышки вставляются внутрь стенок (прямой рез): отдельные детали под полосой.
    const lw = A - 2 * t, lh = B - 2 * t, gap = 10;
    const place = (id, i) => pieces.push({ id, label: id, kind: "lid", loose: true, rect: { x0: i * (lw + gap), y0: -gap - lh, x1: i * (lw + gap) + lw, y1: -gap }, edges: { l: { kind: "straight" }, r: { kind: "straight" }, b: { kind: "straight" }, t: { kind: "straight" } } });
    if (botLid) place("BOT", 0);
    if (topLid) place("TOP", botLid ? 1 : 0);
  }
  // Свободные края без назначения — прямой рез.
  for (const p of pieces) for (const s of ["l", "r", "b", "t"]) if (!p.edges[s]) p.edges[s] = { kind: "straight" };
  // Врезка сверху: отступ верхнего контура от наружного.
  const inset = (e) => (e.kind === "miter" ? t : e.kind === "hinge" ? t - e.r : 0);
  for (const p of pieces) {
    p.inset = { l: inset(p.edges.l), r: inset(p.edges.r), b: inset(p.edges.b), t: inset(p.edges.t) };
    p.top = { x0: p.rect.x0 + p.inset.l, x1: p.rect.x1 - p.inset.r, y0: p.rect.y0 + p.inset.b, y1: p.rect.y1 - p.inset.t };
  }
  const lines = buildLines(pieces, hinges, v, d);
  const all = pieces.map((p) => p.rect);
  const bbox = { x0: Math.min(...all.map((q) => q.x0)), y0: Math.min(...all.map((q) => q.y0)), x1: Math.max(...all.map((q) => q.x1)), y1: Math.max(...all.map((q) => q.y1)) };
  return { pieces, hinges, lines, bbox, width: bbox.x1 - bbox.x0, height: bbox.y1 - bbox.y0, d, v: { ...v } };
}

// Линия: {tool, p1, p2, lean, depth, piece}; lean — куда уходит кончик ножа (в сторону отхода).
function buildLines(pieces, hinges, v, d) {
  const { t } = v;
  const out = [];
  const add = (tool, p1, p2, lean, depth, piece, extra = {}) => out.push({ tool, p1, p2, lean, depth, piece, ...extra });
  const near = (a, b) => Math.abs(a - b) < EPS;
  // Свободные края: прямой (отступ 0) и косой (отступ t, кончик наружу).
  for (const p of pieces) {
    const { x0, x1, y0, y1 } = p.top;
    const sides = { l: [[x0, y0], [x0, y1], [-1, 0]], r: [[x1, y0], [x1, y1], [1, 0]], b: [[x0, y0], [x1, y0], [0, -1]], t: [[x0, y1], [x1, y1], [0, 1]] };
    for (const s of ["l", "r", "b", "t"]) {
      const e = p.edges[s];
      if (e.kind === "hinge") continue;
      const [a, b, lean] = sides[s];
      if (e.kind === "straight") add("straight", a, b, null, t, p.id, { side: s });
      else add("bevel", a, b, lean, t, p.id, { side: s });
    }
  }
  // Пазы на сгибах: две линии на ±d от оси; кончик ножа к оси сгиба.
  const byId = Object.fromEntries(pieces.map((p) => [p.id, p]));
  for (const h of hinges) {
    const A = byId[h.a], Bp = byId[h.b];
    const dd = t - h.r;
    if (h.axis === "v") {
      const y0 = Math.max(A.top.y0, Bp.top.y0), y1 = Math.min(A.top.y1, Bp.top.y1);
      add("vgroove", [h.pos - dd, y0], [h.pos - dd, y1], [1, 0], dd, h.a, { hinge: `${h.a}-${h.b}`, r: h.r });
      add("vgroove", [h.pos + dd, y0], [h.pos + dd, y1], [-1, 0], dd, h.b, { hinge: `${h.a}-${h.b}`, r: h.r });
    } else {
      const x0 = Math.max(A.top.x0, Bp.top.x0), x1 = Math.min(A.top.x1, Bp.top.x1);
      add("vgroove", [x0, h.pos - dd], [x1, h.pos - dd], [0, 1], dd, h.a, { hinge: `${h.a}-${h.b}`, r: h.r });
      add("vgroove", [x0, h.pos + dd], [x1, h.pos + dd], [0, -1], dd, h.b, { hinge: `${h.a}-${h.b}`, r: h.r });
    }
  }
  // Сквозные косые/прямые линии одного края идут через зону сгиба без разрыва.
  const adj = new Set(hinges.flatMap((h) => [`${h.a}|${h.b}`, `${h.b}|${h.a}`]));
  const merged = [];
  const groups = {};
  for (const l of out) {
    if (l.tool === "vgroove") { merged.push(l); continue; }
    const horiz = near(l.p1[1], l.p2[1]);
    const key = `${l.tool}|${horiz ? "h" : "v"}|${r3(horiz ? l.p1[1] : l.p1[0])}|${l.lean || ""}`;
    (groups[key] ||= []).push(l);
  }
  for (const list of Object.values(groups)) {
    const horiz = near(list[0].p1[1], list[0].p2[1]);
    const k = horiz ? 0 : 1;
    list.sort((a, b) => a.p1[k] - b.p1[k]);
    let cur = { ...list[0], pieces: [list[0].piece] };
    for (const l of list.slice(1)) {
      const prev = cur.pieces[cur.pieces.length - 1];
      if (adj.has(`${prev}|${l.piece}`) && l.p1[k] - cur.p2[k] <= 2 * t + EPS) {
        cur.p2 = l.p2;
        cur.pieces.push(l.piece);
      } else { merged.push(cur); cur = { ...l, pieces: [l.piece] }; }
    }
    merged.push(cur);
  }
  return merged.filter((l) => Math.hypot(l.p2[0] - l.p1[0], l.p2[1] - l.p1[1]) > EPS).map((l, i) => ({ ...l, id: i + 1, length: r3(Math.hypot(l.p2[0] - l.p1[0], l.p2[1] - l.p1[1])) }));
}

// Сторона наклона относительно направления p1→p2: "L" — кончик слева от хода, "R" — справа.
export function leanSide(l) {
  if (!l.lean) return "";
  const dx = l.p2[0] - l.p1[0], dy = l.p2[1] - l.p1[1];
  return dx * l.lean[1] - dy * l.lean[0] > 0 ? "L" : "R";
}

export function layerOf(l) {
  const base = TOOLS[l.tool].layer;
  return l.tool === "straight" ? base : `${base}_${leanSide(l)}`;
}

// Свод для оператора: длина по ножам, число проходов.
export function cutSummary(net) {
  const by = { straight: { n: 0, mm: 0 }, bevel: { n: 0, mm: 0 }, vgroove: { n: 0, mm: 0 } };
  for (const l of net.lines) { by[l.tool].n += 1; by[l.tool].mm += l.length; }
  const area = net.pieces.reduce((s, p) => s + (p.rect.x1 - p.rect.x0) * (p.rect.y1 - p.rect.y0), 0) / 1e6;
  return { by, pieceCount: net.pieces.length, areaM2: Math.round(area * 1000) / 1000, width: r3(net.width), height: r3(net.height), depthGroove: r3(net.d) };
}

// --- Складывание (3D) ----------------------------------------------------------
const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; // строчная запись 4×4
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += a[i * 4 + k] * b[k * 4 + j];
  return o;
}
function rotAbout(p, dir, theta) {
  // Поворот на theta вокруг оси через p (плоскость z=0) с направлением dir (единичный, в плоскости).
  const [ux, uy] = dir, c = Math.cos(theta), s = Math.sin(theta);
  const R = [
    c + ux * ux * (1 - c), ux * uy * (1 - c), uy * s, 0,
    uy * ux * (1 - c), c + uy * uy * (1 - c), -ux * s, 0,
    -uy * s, ux * s, c, 0,
    0, 0, 0, 1,
  ];
  const tr = [1, 0, 0, p[0], 0, 1, 0, p[1], 0, 0, 1, 0, 0, 0, 0, 1];
  const un = [1, 0, 0, -p[0], 0, 1, 0, -p[1], 0, 0, 1, 0, 0, 0, 0, 1];
  return mul(tr, mul(R, un));
}
export const applyM = (m, p) => [
  m[0] * p[0] + m[1] * p[1] + m[2] * (p[2] || 0) + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * (p[2] || 0) + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * (p[2] || 0) + m[11],
];

// Матрицы деталей при доле сгиба k (0 — плоско, 1 — собрано). Ось Z — «вверх» над листом (внутрь коробки).
export function foldMatrices(net, k) {
  const phi = (Math.PI / 2) * Math.min(1, Math.max(0, k));
  const t = net.v.t;
  const res = {};
  const byId = Object.fromEntries(net.pieces.map((p) => [p.id, p]));
  const turn = (pivot, dir, mid) => {
    // Знак угла: деталь за шарниром (в сторону mid) поднимается к +Z.
    const sgn = Math.sign(dir[0] * mid[1] - dir[1] * mid[0]) || 1;
    return rotAbout(pivot, dir, sgn * phi);
  };
  res.W1 = ident();
  // Цепочка стен: каждая следующая — поворот вокруг своего шарнира в системе предыдущей.
  for (let i = 2; i <= 4; i++) res[`W${i}`] = mul(res[`W${i - 1}`], turn([byId[`W${i}`].rect.x0, 0], [0, 1], [1, 0]));
  for (const id of ["BOT", "TOP"]) {
    const p = byId[id];
    if (!p) continue;
    if (!p.loose) {
      const bot = id === "BOT";
      res[id] = mul(res.W1, turn([0, bot ? 0 : net.v.H], [1, 0], [0, bot ? -1 : 1]));
    } else {
      // Вставная крышка: поворот вокруг края и смещение на место внутри стенок.
      const bot = id === "BOT";
      const hy = bot ? p.rect.y1 : p.rect.y0;
      const rot = turn([p.rect.x0, hy], [1, 0], [0, bot ? -1 : 1]);
      const finalT = [1, 0, 0, t - p.rect.x0, 0, 1, 0, bot ? -hy : net.v.H - hy, 0, 0, 1, t, 0, 0, 0, 1];
      const part = Math.min(1, Math.max(0, k));
      const tt = [1, 0, 0, finalT[3] * part, 0, 1, 0, finalT[7] * part, 0, 0, 1, finalT[11] * part, 0, 0, 0, 1];
      res[id] = mul(tt, rot);
    }
  }
  return res;
}

// Вершины детали (8 точек выпуклого многогранника): низ (наружная грань, z=0) и верх (внутренняя, z=t).
export function pieceSolid(p, t) {
  const { x0, x1, y0, y1 } = p.rect, q = p.top;
  const bottom = [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]];
  const top = [[q.x0, q.y0, t], [q.x1, q.y0, t], [q.x1, q.y1, t], [q.x0, q.y1, t]];
  return { bottom, top };
}

// --- Экспорт --------------------------------------------------------------------
const LAYER_COLORS = { CUT_STRAIGHT_90: 1, CUT_BEVEL_45_L: 3, CUT_BEVEL_45_R: 4, CUT_VGROOVE_90_L: 5, CUT_VGROOVE_90_R: 6, REF_OUTER: 8, INFO: 7 };
const fmt = (n) => (Math.round(n * 1000) / 1000).toString();

// Подпись в файле: автор системы и параметры (метка для защиты от копирования).
export function stampText(net) {
  const v = net.v;
  return `ECOLIFE ACOUSTIC CUT ${v.A}x${v.B}x${v.H} t${v.t} r${v.r}`;
}

export function buildCutDxf(net) {
  const layers = [...new Set([...net.lines.map(layerOf), "REF_OUTER", "INFO"])];
  let s = `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n`;
  s += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${layers.length}\n`;
  for (const name of layers) s += `0\nLAYER\n2\n${name}\n70\n0\n62\n${LAYER_COLORS[name] || 7}\n6\nCONTINUOUS\n`;
  s += `0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n`;
  const line = (a, b, layer) => `0\nLINE\n8\n${layer}\n10\n${fmt(a[0])}\n20\n${fmt(a[1])}\n30\n0\n11\n${fmt(b[0])}\n21\n${fmt(b[1])}\n31\n0\n`;
  const text = (p, h, str, layer = "INFO") => `0\nTEXT\n8\n${layer}\n10\n${fmt(p[0])}\n20\n${fmt(p[1])}\n30\n0\n40\n${fmt(h)}\n1\n${str}\n`;
  for (const l of net.lines) s += line(l.p1, l.p2, layerOf(l));
  for (const p of net.pieces) {
    const { x0, y0, x1, y1 } = p.rect;
    s += line([x0, y0], [x1, y0], "REF_OUTER") + line([x1, y0], [x1, y1], "REF_OUTER") + line([x1, y1], [x0, y1], "REF_OUTER") + line([x0, y1], [x0, y0], "REF_OUTER");
    s += text([x0 + 10, y0 + 10], 12, `${p.label} ${fmt(x1 - x0)}x${fmt(y1 - y0)}`);
  }
  s += text([net.bbox.x0, net.bbox.y0 - 25], 8, `${stampText(net)} | groove depth ${fmt(net.d)} hinge ${fmt(net.v.r)}`);
  return s + `0\nENDSEC\n0\nEOF\n`;
}

// PLT (HPGL, 40 ед./мм): перо 1 — прямой, 2 — косой, 3 — паз.
export function buildCutPlt(net) {
  const U = 40, pen = { straight: 1, bevel: 2, vgroove: 3 };
  const pt = (p) => `${Math.round((p[0] - net.bbox.x0) * U)},${Math.round((p[1] - net.bbox.y0) * U)}`;
  let s = "IN;";
  for (const tool of ["vgroove", "bevel", "straight"]) {
    s += `SP${pen[tool]};`;
    for (const l of net.lines.filter((q) => q.tool === tool)) s += `PU${pt(l.p1)};PD${pt(l.p2)};`;
  }
  return s + "PU;SP0;";
}

// Таблица для оператора: каждый проход в порядке «пазы → косые → прямые» (сначала внутренние, контур последним).
export function cutTable(net) {
  const order = { vgroove: 0, bevel: 1, straight: 2 };
  return net.lines.slice().sort((a, b) => order[a.tool] - order[b.tool]).map((l, i) => ({
    n: i + 1, tool: l.tool, layer: layerOf(l), angle: l.tool === "straight" ? 90 : 45, tilt: leanSide(l), depth: r3(l.depth), length: l.length, from: l.p1.map(r3), to: l.p2.map(r3),
  }));
}
