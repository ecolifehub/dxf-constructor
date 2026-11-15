import { exportEntries } from "./cutTools";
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
export const DEFAULT_BOX = { A: 400, B: 300, H: 200, t: 12, r: 1, lids: 0, faces: { W1: true, W2: true, W3: true, W4: true, BOT: false, TOP: false }, layout: "strip", rim: "straight", rimAngle: 45, vJoint: "fold", lidHinge: "fold", seam: "miter", lidJoin: "miter", passes: 2 };

const EPS = 1e-6;
const t_over = (v) => v.t * Math.tan((v.rimAngle * Math.PI) / 180) >= Math.min(v.A, v.B, v.H) / 2;
const r3 = (v) => Math.round(v * 1000) / 1000;

export function validateBox(v) {
  const bad = ![v.A, v.B, v.H, v.t].every((n) => Number.isFinite(n) && n > 0);
  if (bad) return "Введите положительное число";
  if (!(Number.isFinite(v.r) && v.r >= 0)) return "Введите положительное число";
  if (v.r >= v.t) return "Остаток шарнира должен быть меньше толщины панели";
  if (!v.faces && ![0, 1, 2].includes(v.lids)) return "Введите положительное число";
  if (!FACE_IDS.some((id) => facesOf(v)[id])) return "Оставьте хотя бы одну грань";
  if (v.rim === "bevel" && !(v.rimAngle > 0 && v.rimAngle < 80)) return "Угол реза — от 1° до 79°";
  if (v.rim === "bevel" && t_over(v)) return "Угол слишком велик для такой толщины";
  if (Math.min(v.A, v.B, v.H) <= 2 * v.t + 1) return "Размеры слишком малы для такой толщины панели";
  return "";
}

// Паз под сгиб: глубина d = t − r (по Z), смещение линий от оси сгиба на поверхности = d·tan(φ/2).
export const grooveOffset = (t, r, foldDeg = 90) => r3((t - r) * Math.tan((foldDeg * Math.PI) / 360));

export const FACE_IDS = ["W1", "W2", "W3", "W4", "BOT", "TOP"];
export const FACE_LABELS = { W1: "Перед", W2: "Правая", W3: "Зад", W4: "Левая", BOT: "Дно", TOP: "Крышка" };
// Какие грани есть: явный набор faces или старое поле lids (0 — без крышек, 1 — дно, 2 — дно и верх).
export function facesOf(v) {
  if (v.faces) return Object.fromEntries(FACE_IDS.map((id) => [id, v.faces[id] !== false]));
  return { W1: true, W2: true, W3: true, W4: true, BOT: v.lids >= 1, TOP: v.lids === 2 };
}
// Соседи по краям: грань → сторона развёртки → (грань, шарнирный ли стык в полосе).
const NEIGHBOR = {
  W1: { l: "W4", r: "W2", b: "BOT", t: "TOP" }, W2: { l: "W1", r: "W3", b: "BOT", t: "TOP" },
  W3: { l: "W2", r: "W4", b: "BOT", t: "TOP" }, W4: { l: "W3", r: "W1", b: "BOT", t: "TOP" },
  BOT: { t: "W1", l: "W4", r: "W2", b: "W3" }, TOP: { b: "W1", l: "W4", r: "W2", t: "W3" },
};
const tanDeg = (a) => Math.tan((a * Math.PI) / 180);

// Развёртка коробки: детали (наружная грань лежит в плоскости развёртки), шарниры, линии реза.
// v.layout: "strip" — детали на сгибах/усах остаются в одной выкройке; "separate" — отдельные панели
// под углом (склейка). Убранные грани: открытые края — прямой рез или косой под углом rimAngle.
export function buildBoxNet(v) {
  const { A, B, H, t, r } = v;
  const on = facesOf(v);
  const separate = v.layout === "separate";
  const rimEdge = v.rim === "bevel" ? { kind: "bevel", a: Number(v.rimAngle) || 45 } : { kind: "straight" };
  const lidsHinged = v.lidJoin === "miter";
  const w4 = v.seam === "butt" && on.W1 ? B - t : B;
  const vr = {
    W1: { x0: 0, y0: 0, x1: A, y1: H }, W2: { x0: A, y0: 0, x1: A + B, y1: H }, W3: { x0: A + B, y0: 0, x1: 2 * A + B, y1: H },
    W4: { x0: 2 * A + B, y0: 0, x1: 2 * A + B + w4, y1: H }, BOT: { x0: 0, y0: -B, x1: A, y1: 0 }, TOP: { x0: 0, y0: H, x1: A, y1: H + B },
  };
  const hingeR = (j) => (j === "fold" ? r : 0);
  const loose = (id) => !lidsHinged && (id === "BOT" || id === "TOP");
  const ids = FACE_IDS.filter((id) => on[id]);
  // Тип края детали id со стороны s.
  const kindOf = (id, s) => {
    const n = NEIGHBOR[id][s];
    if (!on[n]) return rimEdge;
    if (loose(id) || loose(n)) return { kind: "straight" };
    const wallChain = id[0] === "W" && n[0] === "W" && ((id === "W1" && n === "W2") || (id === "W2" && n === "W1") || (id === "W2" && n === "W3") || (id === "W3" && n === "W2") || (id === "W3" && n === "W4") || (id === "W4" && n === "W3"));
    if (wallChain) return separate ? { kind: "miter" } : { kind: "hinge", r: hingeR(v.vJoint), with: n };
    if ((id === "W1" && n === "W4") || (id === "W4" && n === "W1")) return v.seam === "butt" ? { kind: "straight" } : { kind: "miter" };
    if (id[0] === "W" && n[0] === "W") return { kind: "miter" };
    if ((id === "W1" && (n === "BOT" || n === "TOP")) || (n === "W1" && (id === "BOT" || id === "TOP"))) return separate ? { kind: "miter" } : { kind: "hinge", r: hingeR(v.lidHinge), with: n };
    return { kind: "miter" };
  };
  const pieces = ids.map((id) => {
    const q = vr[id];
    const edges = {};
    for (const sd of ["l", "r", "b", "t"]) edges[sd] = NEIGHBOR[id][sd] ? kindOf(id, sd) : { kind: "straight" };
    return { id, label: id, kind: id[0] === "W" ? "wall" : "lid", loose: loose(id), vrect: { ...q }, rect: { ...q }, shift: [0, 0], edges };
  });
  const P = (id) => pieces.find((p) => p.id === id);
  // Вставные крышки (прямой рез): (A−2t)×(B−2t), размещаются под выкройкой.
  const lw = A - 2 * t, lh = B - 2 * t, gap = 10;
  // Связные группы по сгибам: группа двигается как целое.
  const hingePairs = [];
  for (const p of pieces) for (const sd of ["l", "r", "b", "t"]) if (p.edges[sd].kind === "hinge" && p.id < p.edges[sd].with) hingePairs.push([p.id, p.edges[sd].with]);
  const comp = {};
  for (const p of pieces) comp[p.id] = p.id;
  const find = (x) => (comp[x] === x ? x : (comp[x] = find(comp[x])));
  for (const [a, b] of hingePairs) comp[find(a)] = find(b);
  const groups = {};
  for (const p of pieces) if (!p.loose) (groups[find(p.id)] ||= []).push(p);
  const baseY = Math.min(0, ...pieces.filter((p) => !p.loose).map((p) => p.vrect.y0));
  let cursor = 0;
  for (const g of Object.values(groups).sort((p, q) => Math.min(...p.map((x) => x.vrect.x0)) - Math.min(...q.map((x) => x.vrect.x0)))) {
    const bx0 = Math.min(...g.map((x) => x.vrect.x0)), bx1 = Math.max(...g.map((x) => x.vrect.x1)), by0 = Math.min(...g.map((x) => x.vrect.y0));
    const sh = [cursor - bx0, baseY - by0];
    for (const p of g) { p.shift = sh; p.rect = { x0: p.vrect.x0 + sh[0], x1: p.vrect.x1 + sh[0], y0: p.vrect.y0 + sh[1], y1: p.vrect.y1 + sh[1] }; }
    cursor += bx1 - bx0 + gap;
  }
  let lx = 0;
  for (const id of ["BOT", "TOP"]) {
    const p = P(id);
    if (!p || !p.loose) continue;
    p.rect = { x0: lx, y0: baseY - gap - lh, x1: lx + lw, y1: baseY - gap };
    p.vrect = { ...p.rect };
    lx += lw + gap;
  }
  const hinges = [];
  for (const [a, b] of hingePairs) {
    const pa = P(a), pb = P(b);
    const sd = ["l", "r", "b", "t"].find((k) => pa.edges[k].kind === "hinge" && pa.edges[k].with === b);
    const axis = sd === "l" || sd === "r" ? "v" : "h";
    const pos = sd === "r" ? pa.rect.x1 : sd === "l" ? pa.rect.x0 : sd === "t" ? pa.rect.y1 : pa.rect.y0;
    hinges.push({ a, b, axis, pos, r: pa.edges[sd].r });
    void pb;
  }
  // Врезка сверху: отступ верхнего контура от наружного.
  const inset = (e) => (e.kind === "miter" ? t : e.kind === "bevel" ? t * tanDeg(e.a) : e.kind === "hinge" ? t - e.r : 0);
  for (const p of pieces) {
    p.inset = { l: inset(p.edges.l), r: inset(p.edges.r), b: inset(p.edges.b), t: inset(p.edges.t) };
    p.top = { x0: p.rect.x0 + p.inset.l, x1: p.rect.x1 - p.inset.r, y0: p.rect.y0 + p.inset.b, y1: p.rect.y1 - p.inset.t };
  }
  const d = grooveOffset(t, r);
  const lines = buildLines(pieces, hinges, v, d);
  const all = pieces.map((p) => p.rect);
  const bbox = { x0: Math.min(...all.map((q) => q.x0)), y0: Math.min(...all.map((q) => q.y0)), x1: Math.max(...all.map((q) => q.x1)), y1: Math.max(...all.map((q) => q.y1)) };
  return { pieces, hinges, lines, bbox, width: bbox.x1 - bbox.x0, height: bbox.y1 - bbox.y0, d, vr, v: { ...v } };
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
      else add("bevel", a, b, lean, t, p.id, { side: s, angle: e.kind === "bevel" ? e.a : 45 });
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
    const key = `${l.tool}|${l.angle || ""}|${horiz ? "h" : "v"}|${r3(horiz ? l.p1[1] : l.p1[0])}|${l.lean || ""}`;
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
  if (l.tool === "straight") return base;
  if (l.tool === "bevel") return `CUT_BEVEL_${Math.round((l.angle || 45) * 10) / 10}_${leanSide(l)}`;
  return `${base}_${leanSide(l)}`;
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
// Цепочка считается по «виртуальной» полосе (все шесть граней), деталь с её сдвигом по листу —
// через shift: мир = цепочка(p − shift) + (1 − k)·shift.
export function foldMatrices(net, k) {
  const phi = (Math.PI / 2) * Math.min(1, Math.max(0, k));
  const t = net.v.t, { vr } = net;
  const chain = {};
  const turn = (pivot, dir, mid) => {
    const sgn = Math.sign(dir[0] * mid[1] - dir[1] * mid[0]) || 1;
    return rotAbout(pivot, dir, sgn * phi);
  };
  chain.W1 = ident();
  for (let i = 2; i <= 4; i++) chain[`W${i}`] = mul(chain[`W${i - 1}`], turn([vr[`W${i}`].x0, 0], [0, 1], [1, 0]));
  chain.BOT = mul(chain.W1, turn([0, 0], [1, 0], [0, -1]));
  chain.TOP = mul(chain.W1, turn([0, net.v.H], [1, 0], [0, 1]));
  const move = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
  const res = {};
  for (const p of net.pieces) {
    if (!p.loose) {
      const [sx, sy] = p.shift;
      res[p.id] = mul(move((1 - k) * sx, (1 - k) * sy, 0), mul(chain[p.id], move(-sx, -sy, 0)));
      continue;
    }
    // Вставная крышка: поворот вокруг края и смещение на место внутри стенок.
    const bot = p.id === "BOT";
    const hy = bot ? p.rect.y1 : p.rect.y0;
    const rot = turn([p.rect.x0, hy], [1, 0], [0, bot ? -1 : 1]);
    const part = Math.min(1, Math.max(0, k));
    res[p.id] = mul(move((t - p.rect.x0) * part, (bot ? -hy : net.v.H - hy) * part, t * part), rot);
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

export function buildCutDxf(net, extras = []) {
  const extra = exportEntries(extras);
  const layers = [...new Set([...net.lines.map(layerOf), ...extra.map((e) => e.layer).filter((l) => l !== 0), "REF_OUTER", "INFO"])];
  let s = `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n`;
  s += `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${layers.length}\n`;
  for (const name of layers) s += `0\nLAYER\n2\n${name}\n70\n0\n62\n${LAYER_COLORS[name] || 7}\n6\nCONTINUOUS\n`;
  s += `0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n`;
  const line = (a, b, layer) => `0\nLINE\n8\n${layer}\n10\n${fmt(a[0])}\n20\n${fmt(a[1])}\n30\n0\n11\n${fmt(b[0])}\n21\n${fmt(b[1])}\n31\n0\n`;
  const text = (p, h, str, layer = "INFO") => `0\nTEXT\n8\n${layer}\n10\n${fmt(p[0])}\n20\n${fmt(p[1])}\n30\n0\n40\n${fmt(h)}\n1\n${str}\n`;
  for (const l of net.lines) s += line(l.p1, l.p2, layerOf(l));
  // Дорисованное (отверстия, вырезы) — ломаными по слою ножа.
  for (const e of extra) {
    const pts = e.points || [];
    for (let i = 0; i + (e.closed ? 0 : 1) < pts.length; i++) s += line([pts[i].x, pts[i].y], [pts[(i + 1) % pts.length].x, pts[(i + 1) % pts.length].y], e.layer || "0");
  }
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
    n: i + 1, tool: l.tool, layer: layerOf(l), angle: l.tool === "straight" ? 90 : l.tool === "bevel" ? l.angle || 45 : 45, tilt: leanSide(l), depth: r3(l.depth), length: l.length, from: l.p1.map(r3), to: l.p2.map(r3),
  }));
}

// Развёртка → объекты рисования (в мм развёртки, Y вверх): справочные контуры деталей и линии реза по ножам.
// Паз 90° — одна линия-ось с d; два прохода строятся при экспорте.
export function netToDrawSpecs(net) {
  const out = [];
  for (const p of net.pieces) {
    const { x0, y0, x1, y1 } = p.rect;
    out.push({ points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], closed: true, knife: { tool: "ref" } });
  }
  const grooves = {};
  for (const l of net.lines) {
    const pts = [{ x: l.p1[0], y: l.p1[1] }, { x: l.p2[0], y: l.p2[1] }];
    if (l.tool === "straight") out.push({ points: pts, closed: false, knife: { tool: "straight" } });
    else if (l.tool === "bevel") out.push({ points: pts, closed: false, knife: { tool: "bevel", angle: l.angle || 45, lean: leanSide(l) } });
    else (grooves[l.hinge] ||= []).push(l);
  }
  for (const pair of Object.values(grooves)) {
    if (pair.length < 2) continue;
    const [a, b] = pair;
    const mid = (u, w) => (u + w) / 2;
    const dd = Math.hypot(a.p1[0] - b.p1[0], a.p1[1] - b.p1[1]) / 2;
    out.push({ points: [{ x: mid(a.p1[0], b.p1[0]), y: mid(a.p1[1], b.p1[1]) }, { x: mid(a.p2[0], b.p2[0]), y: mid(a.p2[1], b.p2[1]) }], closed: false, knife: { tool: "vgroove", t: net.v.t, r: net.v.t - dd } });
  }
  return out;
}
