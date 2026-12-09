import test from "node:test";
import assert from "node:assert/strict";
import { clampTextSize, defaultTextSize, figureToPlan, pinText, planToFigure, textPlanPoint, unpinText, validTexts } from "../src/lib/sheetTexts.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

test("mətn: fiqura bərkidilən mətn fiqurla birlikdə hərəkət edir və fırlanır", () => {
  const fig = { id: "f1", transform: { offsetX: 100, offsetY: 50, angle: 0 } };
  const t = { id: "t1", text: "A", x: 120, y: 60, size: 10 };
  const p = pinText(t, fig);
  assert.equal(p.figId, "f1");
  near(p.lx, 20); near(p.ly, 10);
  // fiqur sürüşür və 90° fırlanır — mətn onunla
  const moved = { ...fig, transform: { offsetX: 0, offsetY: 0, angle: 90 } };
  const q = textPlanPoint(p, [moved]);
  near(q.x, -10); near(q.y, 20);
  // ayırmaq — mətn olduğu yerdə qalır
  const u = unpinText(p, [moved]);
  assert.equal(u.figId, undefined);
  near(u.x, -10); near(u.y, 20);
  // fiqur silinibsə — son yerində
  const lost = textPlanPoint(p, []);
  near(lost.x, 120); near(lost.y, 60);
});

test("mətn: koordinat çevirmələri qarşılıqlıdır, ölçü hədləri", () => {
  const tf = { offsetX: 7, offsetY: -3, angle: 33 };
  const a = figureToPlan(tf, 12, 5), b = planToFigure(tf, a.x, a.y);
  near(b.x, 12); near(b.y, 5);
  assert.equal(clampTextSize(0), 1);
  assert.equal(clampTextSize(99999), 2000);
  assert.equal(defaultTextSize(1220, 2440), 31);
  const v = validTexts([{ id: "a", text: "x", x: "5", y: 2, size: 3, figId: "f", lx: 1, ly: 2 }, { id: 1, text: "bad" }, null]);
  assert.equal(v.length, 1);
  assert.deepEqual(v[0], { id: "a", text: "x", x: 5, y: 2, size: 3, figId: "f", lx: 1, ly: 2 });
});
