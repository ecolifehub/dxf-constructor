// «Заполнить»: деталям с заданным количеством не хватило листа — остаток
// раскладывается по дополнительным листам, пока не закончится.

export const MAX_EXTRA_SHEETS = 50;

// Остаток по деталям после листа: { id: n } (только заданные количества).
export function leftCounts(counts, roles, placed = {}) {
  const left = {};
  for (const [id, role] of Object.entries(roles)) {
    const want = Math.floor(Number(counts[id]) || 0);
    const n = want - (placed[id] || 0);
    if (role === "source" && want > 0 && n > 0) left[id] = n;
  }
  return left;
}

// sources — исходные детали; left — остаток { id: n }; plane — новый лист;
// existing — листы, добавленные раньше: [{ id, figures, plane }] (сначала
// заполняется их свободное место); run(figures, roles, counts, plane) →
// Promise<{ results, counts } | null> (null — расчёт прерван).
// → { pages: [{ sheetId | null, results }], left, stop: "" | "nofit" | "max" } | null
export async function nestExtraSheets({ sources, left: start, plane, existing = [], run, max = MAX_EXTRA_SHEETS, onSheet = null }) {
  const left = { ...start };
  const pages = [];
  // Образцы — далеко за листом: на новом листе их нет, место они не занимают.
  const away = sources.map((f) => ({ ...f, transform: { ...(f.transform || {}), offsetX: 1e7, offsetY: 0 } }));
  const active = () => Object.keys(left).length > 0;
  const take = (sheetId, res) => {
    pages.push({ sheetId, results: res.results });
    for (const [id, n] of Object.entries(res.counts || {})) {
      if (left[id] === undefined || !n) continue;
      left[id] -= n;
      if (left[id] <= 0) delete left[id];
    }
  };
  const nest = (figs, pl) => run(
    [...figs, ...away.filter((f) => left[f.id] !== undefined)],
    Object.fromEntries(Object.keys(left).map((id) => [id, "source"])), { ...left }, pl,
  );
  for (const sh of existing) {
    if (!active()) break;
    onSheet?.(pages.length + 1);
    const res = await nest(sh.figures, sh.plane || plane);
    if (!res) return null;
    if (res.results.length) take(sh.id, res);
  }
  let fresh = 0, prev = null, stop = "";
  while (active()) {
    if (fresh >= max) { stop = "max"; break; }
    onSheet?.(pages.length + 1);
    // Остатка хватает на такой же лист, как предыдущий, — раскладка повторяется
    // без расчёта (много одинаковых листов — мгновенно).
    const same = prev && Object.entries(prev.counts).every(([id, n]) => !n || (left[id] || 0) >= n);
    const res = same ? prev : await nest([], plane);
    if (!res) return null;
    if (!res.results.length) { stop = "nofit"; break; }
    take(null, res);
    prev = res;
    fresh += 1;
  }
  return { pages, left, stop };
}

// Свободное имя листа: «Имя · 2», «Имя · 3»… (в книге имена не повторяются).
export function extraSheetName(base, taken) {
  let n = 2;
  while (taken.has(`${base} · ${n}`)) n += 1;
  return `${base} · ${n}`;
}
