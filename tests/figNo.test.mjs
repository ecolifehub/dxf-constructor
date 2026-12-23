import test from "node:test";
import assert from "node:assert/strict";
import { assignFigNos, needsFigNo, maxFigNo, labelText, labelFlagsOf, labelPart } from "../src/lib/figNo.js";
import { isNumberText } from "../src/lib/sheetTexts.js";
import { stencilTextPaths } from "../src/lib/stencilDigits.js";

const never = () => false;

test("Номер фигуры: новые получают сквозные номера после наибольшего", () => {
  const list = [{ id: 1, figNo: 5 }, { id: 2 }, { id: 3, figNo: 0 }, { id: 4 }];
  const nums = assignFigNos(list, 0, never);
  assert.deepEqual([...nums.entries()], [[2, 6], [4, 7]]);
  // Выданные ранее (удалённые) номера не повторяются: floor выше наибольшего.
  assert.deepEqual([...assignFigNos([{ id: 9 }], 12, never).entries()], [[9, 13]]);
});

test("Номер фигуры: старые (0), рамки, копии «Заполнить» и пустые не нумеруются", () => {
  const empty = (f) => f.empty === true;
  assert.equal(needsFigNo({ id: 1, figNo: 0 }, empty), false);
  assert.equal(needsFigNo({ id: 1, figNo: 3 }, empty), false);
  assert.equal(needsFigNo({ id: 1, nestFrame: true }, empty), false);
  assert.equal(needsFigNo({ id: 1, nestSourceId: 7 }, empty), false);
  assert.equal(needsFigNo({ id: 1, empty: true }, empty), false);
  assert.equal(needsFigNo({ id: 1 }, empty), true);
  assert.equal(maxFigNo([{ figNo: 2 }, {}, { figNo: 9 }]), 9);
});

test("Метка детали: фигура-порядковый-группа, только включённые части", () => {
  const p = { fig: 25, serial: 3, group: 1 };
  assert.equal(labelText(p, { fig: true, serial: true, group: true }), "25-3-1");
  assert.equal(labelText(p, { fig: true, serial: true }), "25-3");
  assert.equal(labelText(p, { serial: true, group: true }), "3-1");
  assert.equal(labelText(p, { group: true }), "1");
  assert.equal(labelText(p, {}), "");
  // Нет части — она пропускается; девятка с точкой (отличить от 6).
  assert.equal(labelText({ fig: 0, serial: 9, group: 19 }, { fig: true, serial: true, group: true }), "9.-19.");
  assert.equal(labelPart(6), "6");
  assert.deepEqual(labelFlagsOf({ label: { parts: ["fig", "group"] } }), { fig: true, serial: false, group: true });
});

test("Метка — надпись-номер: и новый формат, и прежний 52/5", () => {
  for (const t of ["52", "9.", "25-3-1", "25-3", "9.-19.-3", "52/5", "9./3"]) assert.equal(isNumberText({ text: t }), true, t);
  for (const t of ["", "abc", "1-2-3-4", "-3", "3-", "25 - 3"]) assert.equal(isNumberText({ text: t }), false, t);
});

test("Трафарет: дефис режется линией, без неё метка не читается", () => {
  const dash = stencilTextPaths("-", 0, 0, 10);
  assert.equal(dash.length, 1);
  const withDash = stencilTextPaths("25-3-1", 0, 0, 10);
  const without = stencilTextPaths("2531", 0, 0, 10);
  assert.ok(withDash.length === without.length + 2);
});
