import test from "node:test";
import assert from "node:assert/strict";
import { splitByWorkspace, flattenWorkspaces, nextWorkspaceName, tableRow, putOnTable, takeOffTable } from "../src/lib/workspaces.js";

test("старое сохранение — одна область", () => {
  const r = splitByWorkspace({ books: [{ id: "b1" }], sheets: [{ id: "s1", bookId: "b1" }] });
  assert.equal(r.list.length, 1);
  assert.equal(r.list[0].books.length, 1);
  assert.equal(r.list[0].sheets.length, 1);
  assert.equal(r.activeId, r.list[0].id);
});

test("области делят книги и листы по wsId и обратно", () => {
  const saved = {
    workspaces: [{ id: "a", name: "A", activeSheetId: "s1" }, { id: "b", name: "B", activeSheetId: "s2" }],
    books: [{ id: "b1", wsId: "a" }, { id: "b2", wsId: "b" }],
    sheets: [{ id: "s1", bookId: "b1", wsId: "a" }, { id: "s2", bookId: "b2", wsId: "b" }, { id: "s3", bookId: "b2", wsId: "b" }],
    activeWorkspaceId: "b",
  };
  const r = splitByWorkspace(saved);
  assert.equal(r.activeId, "b");
  assert.deepEqual(r.list.map((w) => w.sheets.length), [1, 2]);
  const flat = flattenWorkspaces(r.list);
  assert.equal(flat.sheets.length, 3);
  assert.equal(flat.sheets.find((s) => s.id === "s3").wsId, "b");
  assert.equal(flat.workspaces[1].activeSheetId, "s2");
});

test("лист с неизвестной областью уходит в первую; неверная активная — первая", () => {
  const r = splitByWorkspace({ workspaces: [{ id: "a" }], books: [{ id: "b1", wsId: "zzz" }], sheets: [], activeWorkspaceId: "nope" });
  assert.equal(r.list[0].books.length, 1);
  assert.equal(r.activeId, "a");
});

test("имя новой области без повторов", () => {
  assert.equal(nextWorkspaceName(["Maket"]), "Maket 2");
  assert.equal(nextWorkspaceName(["Maket", "Maket 2"]), "Maket 3");
  assert.equal(nextWorkspaceName(["X", "Maket 2"]), "Maket 3");
});

test("листы рядом: вкладка встаёт слева или справа, остаётся в книге, убирается", () => {
  const list = [{ id: "a", bookId: "b1" }, { id: "b", bookId: "b1" }, { id: "c", bookId: "b1" }];
  const ids = (s, cur) => tableRow(s, cur).map((x) => x.id);
  assert.deepEqual(ids(list, "a"), ["a"]);
  const right = putOnTable(list, "a", ["b"], 1);
  assert.deepEqual(ids(right, "a"), ["a", "b"]);
  assert.deepEqual(ids(right, "b"), ["a", "b"]); // открыт другой лист — порядок тот же
  assert.equal(right.length, 3);
  assert.ok(right.every((x) => x.bookId === "b1"));
  const left = putOnTable(right, "a", ["c"], 0);
  assert.deepEqual(ids(left, "a"), ["c", "a", "b"]);
  assert.deepEqual(ids(putOnTable(left, "a", ["c"], 2), "a"), ["a", "b", "c"]); // перестановка
  assert.deepEqual(ids(takeOffTable(left, "c"), "a"), ["a", "b"]);
  assert.deepEqual(ids(takeOffTable(right, "b"), "a"), ["a"]);
  assert.deepEqual(ids(takeOffTable(right, "b"), "c"), ["c"]); // остался один — ряда нет
  assert.equal(putOnTable(list, "a", ["a"], 0), list); // открытый лист сам к себе
});
