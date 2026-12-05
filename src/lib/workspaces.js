// Рабочие области: независимые наборы книг и листов. Открытая область живёт в
// обычных состояниях страницы, остальные хранят книги и листы снимками.
// В браузер всё пишется плоским списком с меткой wsId — так картинки листов
// всех областей одинаково уходят в IndexedDB (imageStash).

export const DEFAULT_WS_NAME = "Рабочая область";

// Плоские books/sheets с wsId → [{ id, name, activeSheetId, books, sheets }].
// Без списка областей (старое сохранение) всё — одна область.
export function splitByWorkspace({ books = [], sheets = [], workspaces = null, activeWorkspaceId = null } = {}) {
  const raw = Array.isArray(workspaces) ? workspaces.filter((w) => w && w.id) : [];
  const list = raw.length ? raw.map((w) => ({ id: w.id, name: w.name || "", activeSheetId: w.activeSheetId ?? null })) : [{ id: "ws1", name: "", activeSheetId: null }];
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
    workspaces: list.map((w) => ({ id: w.id, name: w.name, activeSheetId: w.activeSheetId ?? null })),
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
