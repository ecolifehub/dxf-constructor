// Рабочие области: независимые наборы книг и листов. Открытая область живёт в
// обычных состояниях страницы, остальные хранят книги и листы снимками.
// В браузер всё пишется плоским списком с меткой wsId — так картинки листов
// всех областей одинаково уходят в IndexedDB (imageStash).

export const DEFAULT_WS_NAME = "Maket";

// Плоские books/sheets с wsId → [{ id, name, activeSheetId, books, sheets }].
// Без списка областей (старое сохранение) всё — одна область.
export function splitByWorkspace({ books = [], sheets = [], workspaces = null, activeWorkspaceId = null } = {}) {
  const raw = Array.isArray(workspaces) ? workspaces.filter((w) => w && w.id) : [];
  const list = raw.length ? raw.map((w) => ({ id: w.id, name: w.name || "", activeSheetId: w.activeSheetId ?? null, ...(w.collapsed ? { collapsed: true } : {}) })) : [{ id: "ws1", name: "", activeSheetId: null }];
  const known = new Set(list.map((w) => w.id));
  const first = list[0].id;
  const idOf = (x) => (known.has(x.wsId) ? x.wsId : first);
  const out = list.map((w) => ({ ...w, books: books.filter((b) => idOf(b) === w.id), sheets: sheets.filter((s) => idOf(s) === w.id) }));
  const activeId = known.has(activeWorkspaceId) ? activeWorkspaceId : first;
  return { list: out, activeId };
}

// Обратное: области → то, что пишется в сохранение.
export function flattenWorkspaces(list = []) {
  return {
    workspaces: list.map((w) => ({ id: w.id, name: w.name, activeSheetId: w.activeSheetId ?? null, ...(w.collapsed ? { collapsed: true } : {}) })),
    books: list.flatMap((w) => w.books.map((b) => ({ ...b, wsId: w.id }))),
    sheets: list.flatMap((w) => w.sheets.map((s) => ({ ...s, wsId: w.id }))),
  };
}

// Имя новой области: первое свободное «Рабочая область N».
export function nextWorkspaceName(names = [], base = DEFAULT_WS_NAME) {
  const taken = new Set(names);
  for (let n = names.length + 1; ; n++) {
    const name = `${base} ${n}`;
    if (!taken.has(name)) return name;
  }
}

// Кольца-контуры (массивы точек) → области для заливки: чётная вложенность — внешний
// контур, нечётная — вырез в ближайшем внешнем.
export function regionsFromRings(rings = []) {
  const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p.x * q.y - q.x * p.y; } return a / 2; };
  const inside = (pt, r) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i].y > pt.y) !== (r[j].y > pt.y) && pt.x < ((r[j].x - r[i].x) * (pt.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) c = !c;
    }
    return c;
  };
  const list = rings.filter((r) => r.length >= 3).map((pts) => ({ pts, a: Math.abs(area(pts)) })).sort((x, y) => y.a - x.a);
  const depth = [], parent = [];
  list.forEach((r, i) => {
    depth[i] = 0; parent[i] = -1;
    for (let j = i - 1; j >= 0; j--) if (inside(r.pts[0], list[j].pts)) { parent[i] = j; depth[i] = depth[j] + 1; break; }
  });
  const regions = [], at = [];
  list.forEach((r, i) => {
    if (depth[i] % 2 === 0) { at[i] = regions.length; regions.push({ outer: r.pts, holes: [] }); }
    else if (parent[i] >= 0 && at[parent[i]] !== undefined) regions[at[parent[i]]].holes.push(r.pts);
  });
  return regions;
}

// ---- Листы рядом ----
// Вкладка, перетащенная на рабочую область, видна рядом с открытым листом и
// остаётся в своей книге. table — место листа в ряду (1, 2, 3…).

// Листы, видимые в ряду, по порядку. Меньше двух отмеченных — только открытый.
export function tableRow(sheets = [], currentId = null) {
  const on = sheets.filter((x) => Number(x.table) > 0);
  if (on.length < 2) return sheets.filter((x) => x.id === currentId);
  const at = (x) => (Number(x.table) > 0 ? Number(x.table) : Infinity);
  return sheets.filter((x) => Number(x.table) > 0 || x.id === currentId).sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
}

// Поставить листы ids в ряд перед местом at (номер среди остальных листов ряда).
export function putOnTable(sheets = [], currentId = null, ids = [], at = Infinity) {
  const known = ids.filter((id) => sheets.some((x) => x.id === id));
  const rest = tableRow(sheets, currentId).map((x) => x.id).filter((id) => !known.includes(id));
  const i = Math.max(0, Math.min(rest.length, at));
  const row = [...rest.slice(0, i), ...known, ...rest.slice(i)];
  if (!known.length || row.length < 2) return sheets;
  const place = new Map(row.map((id, k) => [id, k + 1]));
  return sheets.map((x) => {
    const { table: _t, ...own } = x;
    return place.has(x.id) ? { ...own, table: place.get(x.id) } : own;
  });
}

// Убрать лист из ряда (сам лист остаётся в книге).
export const takeOffTable = (sheets = [], id) => sheets.map((x) => {
  if (x.id !== id || x.table === undefined) return x;
  const { table: _t, ...own } = x;
  return own;
});
