import test from "node:test";
import assert from "node:assert/strict";
import { splitByWorkspace, flattenWorkspaces, nextWorkspaceName } from "../src/lib/workspaces.js";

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
  assert.equal(nextWorkspaceName(["Рабочая область"]), "Рабочая область 2");
  assert.equal(nextWorkspaceName(["Рабочая область", "Рабочая область 2"]), "Рабочая область 3");
  assert.equal(nextWorkspaceName(["X", "Рабочая область 2"]), "Рабочая область 3");
});
