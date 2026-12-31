// «Заполнить» на новые листы: детали остаются на своём листе, раскладка — на
// листах раскроя выбранного размера, их столько, сколько нужно.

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

// Имя листа раскроя: «Раскрой 1 · 1222×2444» (в книге номера не повторяются).
export function nestSheetName(word, plane, taken) {
  let n = 1;
  while ([...taken].some((t) => t === `${word} ${n}` || t.startsWith(`${word} ${n} `))) n += 1;
  return `${word} ${n} · ${plane.width}×${plane.height}`;
}

// Раскладка по листам раскроя. sources — детали («Что»); counts { id: n }
// (нет числа — сколько поместится на один лист); existing — листы раскроя, на
// которых есть место: [{ id, figures, plane }]; even — всех поровну.
// → { pages, left, stop } как у nestExtraSheets | null (прервано).
export async function nestOnSheets({ sources, counts, plane, existing = [], run, even = false, max = MAX_EXTRA_SHEETS, onSheet = null }) {
  const has = (id) => Number(counts[id]) > 0;
  const open = sources.filter((f) => !has(f.id));
  const roles = Object.fromEntries(sources.map((f) => [f.id, "source"]));
  const away = sources.map((f) => ({ ...f, transform: { ...(f.transform || {}), offsetX: 1e7, offsetY: 0 } }));
  const pages = [];
  let own = { ...counts };
  let rest = existing;
  if (open.length || even) {
    // Есть детали без количества (или всех поровну) — заполняется один лист:
    // первый со свободным местом, иначе новый.
    let res = null, at = null;
    for (const sh of [...existing, null]) {
      onSheet?.(1);
      res = await run([...(sh?.figures || []), ...away], roles, own, sh?.plane || plane, even);
      if (!res) return null;
      at = sh;
      if (res.results.length) break;
    }
    if (!res.results.length && even) {
      // Полный комплект на лист не помещается — по одному, с переходом на новые листы.
      own = Object.fromEntries(sources.map((f) => [f.id, has(f.id) ? counts[f.id] : 1]));
    } else if (!res.results.length) {
      return { pages, left: Object.fromEntries(sources.map((f) => [f.id, has(f.id) ? counts[f.id] : 1])), stop: "nofit" };
    } else {
      pages.push({ sheetId: at ? at.id : null, results: res.results });
      own = leftCounts(own, roles, res.counts);
      rest = existing.filter((x) => x !== at);
    }
  }
  const left = leftCounts(own, roles, {});
  if (!Object.keys(left).length) return { pages, left: {}, stop: "" };
  const more = await nestExtraSheets({ sources: sources.filter((f) => left[f.id] !== undefined), left, plane, existing: rest, run, max: Math.max(0, max - pages.filter((p) => p.sheetId == null).length), onSheet: onSheet ? (n) => onSheet(n + pages.length) : null });
  return more && { ...more, pages: [...pages, ...more.pages] };
}

// Копия стоит не там, куда её положила раскладка, — её передвинули (повернули) вручную.
export function movedByHand(f) {
  const at = f?.nestAt;
  if (!f?.nestingGroup || !at) return false;
  const t = f.transform || {};
  const da = Math.abs((((Number(t.angle) || 0) - at.a) % 360 + 540) % 360 - 180);
  return Math.abs((Number(t.offsetX) || 0) - at.x) > 0.05 || Math.abs((Number(t.offsetY) || 0) - at.y) > 0.05 || da > 0.01;
}
export const nestAtOf = (t) => ({ x: Number(t.offsetX) || 0, y: Number(t.offsetY) || 0, a: Number(t.angle) || 0 });

// Что перекладывает «Пересчитать»: выделенные вручную (копии или их исходные
// детали), ничего не выделено (или выделены все «Что») — всё. Передвинутые
// вручную остаются на месте (keepMoved).
// → { ids: Set, partial, moved: сколько останется на месте как передвинутые }
export function redoPlan(copies, { selected = [], sourceIds = [], keepMoved = true } = {}) {
  const sel = new Set(selected);
  const picked = sourceIds.filter((id) => sel.has(id));
  const bySource = picked.length && picked.length < sourceIds.length ? new Set(picked) : new Set();
  const isMoved = (f) => keepMoved && movedByHand(f);
  const chosen = copies.filter((f) => (sel.has(f.id) || bySource.has(f.nestSourceId)) && !isMoved(f));
  const all = copies.filter((f) => !isMoved(f));
  // Выделены только что передвинутые — пересчитываются остальные вокруг них.
  const partial = chosen.length > 0 && chosen.length < all.length;
  const ids = new Set((partial ? chosen : all).map((f) => f.id));
  return { ids, partial, moved: copies.filter(isMoved).length };
}

// Меньше листов, потом меньше занятая полоса (sheetsUse, nestFill.js) — плотнее.
export const denserOrSame = (a, b) => a.sheets < b.sheets || (a.sheets === b.sheets && a.used <= b.used * 1.001);
