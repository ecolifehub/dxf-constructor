import test from "node:test";
import assert from "node:assert/strict";
import { leftCounts, nestExtraSheets, extraSheetName } from "../src/lib/nestSheets.js";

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

test("Доп. листы: имена не повторяются", () => {
  assert.equal(extraSheetName("Лист 1", new Set(["Лист 1", "Лист 1 · 2"])), "Лист 1 · 3");
});
