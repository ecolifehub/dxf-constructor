import test from "node:test";
import assert from "node:assert/strict";
import { leftCounts, nestExtraSheets, nestOnSheets, nestSheetName, nestAtOf, movedByHand, redoPlan, denserOrSame } from "../src/lib/nestSheets.js";

// Лист вмещает cap деталей (уже лежащие копии занимают место).
const fakeRun = (cap, log = []) => async (figures, roles, counts) => {
  log.push({ laid: figures.filter((f) => f.copy).length, counts: { ...counts } });
  let room = cap - figures.filter((f) => f.copy).length;
  const results = [], got = {};
  for (const id of Object.keys(roles)) {
    const n = Math.min(room, counts[id]);
    room -= n; got[id] = n;
    for (let i = 0; i < n; i++) results.push({ sourceId: id, transform: { offsetX: i, offsetY: 0, angle: 0 } });
  }
  return { results, counts: got };
};
const src = [{ id: "a", transform: {} }, { id: "b", transform: {} }];
const sum = (pages, id) => pages.flatMap((p) => p.results).filter((r) => r.sourceId === id).length;

test("Доп. листы: остаток считается только по заданным количествам", () => {
  assert.deepEqual(leftCounts({ a: 10, b: "" }, { a: "source", b: "source", c: "target" }, { a: 4 }), { a: 6 });
  assert.deepEqual(leftCounts({ a: 4 }, { a: "source" }, { a: 4 }), {});
});

test("Доп. листы: раскладывается ровно остаток, одинаковые листы — без пересчёта", async () => {
  const log = [];
  const r = await nestExtraSheets({ sources: src, left: { a: 23, b: 4 }, plane: {}, run: fakeRun(5, log) });
  assert.equal(r.stop, "");
  assert.deepEqual(r.left, {});
  assert.equal(r.pages.length, 6);
  assert.equal(sum(r.pages, "a"), 23);
  assert.equal(sum(r.pages, "b"), 4);
  assert.ok(log.length < r.pages.length);
});

test("Доп. листы: сначала дозаполняются добавленные раньше", async () => {
  const existing = [{ id: "s1", figures: [{ copy: true }, { copy: true }, { copy: true }], plane: {} }];
  const r = await nestExtraSheets({ sources: src, left: { a: 6 }, plane: {}, existing, run: fakeRun(5) });
  assert.deepEqual(r.pages.map((p) => [p.sheetId, p.results.length]), [["s1", 2], [null, 4]]);
});

test("Доп. листы: не помещается на пустой лист, предел листов, прерывание", async () => {
  const no = await nestExtraSheets({ sources: src, left: { a: 3 }, plane: {}, run: fakeRun(0) });
  assert.equal(no.stop, "nofit");
  assert.equal(no.pages.length, 0);
  const lim = await nestExtraSheets({ sources: src, left: { a: 30 }, plane: {}, run: fakeRun(5), max: 2 });
  assert.equal(lim.stop, "max");
  assert.deepEqual(lim.left, { a: 20 });
  assert.equal(await nestExtraSheets({ sources: src, left: { a: 3 }, plane: {}, run: async () => null }), null);
});

test("Листы раскроя: имена не повторяются, размер в имени", () => {
  const P = { width: 1222, height: 2444 };
  assert.equal(nestSheetName("Раскрой", P, new Set(["Лист 1"])), "Раскрой 1 · 1222×2444");
  assert.equal(nestSheetName("Раскрой", P, new Set(["Раскрой 1 · 1000×2000", "Раскрой 12"])), "Раскрой 2 · 1222×2444");
});

test("На новые листы: сколько нужно листов для количества; без количества — один лист", async () => {
  const all = await nestOnSheets({ sources: src, counts: { a: 7, b: 4 }, plane: {}, run: fakeRun(5) });
  assert.deepEqual(all.pages.map((p) => p.results.length), [5, 5, 1]);
  assert.ok(all.pages.every((p) => p.sheetId === null));
  const openRun = async (figs, roles, counts) => { const n = 5 - figs.filter((f) => f.copy).length; return { results: Array.from({ length: n }, () => ({ sourceId: "a" })), counts: { a: n } }; };
  const open = await nestOnSheets({ sources: [src[0]], counts: {}, plane: {}, run: openRun });
  assert.equal(open.pages.length, 1);
  assert.equal(open.pages[0].results.length, 5);
  // Прежний лист заполнен — следующий; есть место — сначала он.
  const full = { id: "s1", figures: Array(5).fill({ copy: true }), plane: {} }, half = { id: "s2", figures: [{ copy: true }], plane: {} };
  assert.equal((await nestOnSheets({ sources: [src[0]], counts: {}, plane: {}, existing: [full], run: openRun })).pages[0].sheetId, null);
  const more = await nestOnSheets({ sources: [src[0]], counts: {}, plane: {}, existing: [full, half], run: openRun });
  assert.deepEqual(more.pages.map((p) => [p.sheetId, p.results.length]), [["s2", 4]]);
  assert.equal((await nestOnSheets({ sources: src, counts: {}, plane: {}, run: fakeRun(0) })).stop, "nofit");
});

test("«Пересчитать»: выделенные — только они; ничего — все; передвинутые вручную остаются", () => {
  const copy = (id, src, dx = 0) => { const t = { offsetX: 10, offsetY: 5, angle: 90 }; return { id, nestSourceId: src, nestingGroup: "g", nestAt: nestAtOf(t), transform: { ...t, offsetX: t.offsetX + dx } }; };
  const list = [copy(1, "a"), copy(2, "a"), copy(3, "b"), copy(4, "b", 40)];
  assert.deepEqual(list.map(movedByHand), [false, false, false, true]);
  const ids = (p) => [...p.ids].sort();
  assert.deepEqual(ids(redoPlan(list)), [1, 2, 3]);
  assert.equal(redoPlan(list).moved, 1);
  assert.deepEqual(ids(redoPlan(list, { keepMoved: false })), [1, 2, 3, 4]);
  const some = redoPlan(list, { selected: [1, 4] });
  assert.deepEqual([ids(some), some.partial], [[1], true]);
  // Выделена только что передвинутая — пересчитываются остальные вокруг неё.
  assert.deepEqual(ids(redoPlan(list, { selected: [4] })), [1, 2, 3]);
  // Выделена исходная деталь на своём листе — её копии.
  assert.deepEqual(ids(redoPlan(list, { selected: ["b"], sourceIds: ["a", "b"] })), [3]);
  assert.equal(redoPlan(list, { selected: ["a", "b"], sourceIds: ["a", "b"] }).partial, false);
  assert.equal(movedByHand({ ...list[0], transform: { offsetX: 10, offsetY: 5, angle: 450 } }), false);
});

test("Плотнее: меньше листов, затем меньше занятая полоса", () => {
  assert.ok(denserOrSame({ sheets: 1, used: 9 }, { sheets: 2, used: 5 }));
  assert.ok(!denserOrSame({ sheets: 2, used: 9 }, { sheets: 2, used: 5 }));
  assert.ok(denserOrSame({ sheets: 2, used: 5 }, { sheets: 2, used: 5 }));
});
