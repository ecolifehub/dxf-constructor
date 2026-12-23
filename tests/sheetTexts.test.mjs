import test from "node:test";
import assert from "node:assert/strict";
import { clampTextSize, defaultTextSize, figureToPlan, pinText, planToFigure, textPlanAngle, textPlanPoint, unpinText, validTexts } from "../src/lib/sheetTexts.js";
import { stencilTextPaths } from "../src/lib/stencilDigits.js";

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

test("mətn: saxlananda bağlantı fiqurun nömrəsi ilə yazılır, oxunanda yeni id-yə bağlanır", async () => {
  const { textsToSaved, textsFromSaved, validTexts } = await import("../src/lib/sheetTexts.js");
  const figs = [{ id: 7, transform: { offsetX: 0, offsetY: 0, angle: 0 } }, { id: 9, transform: { offsetX: 100, offsetY: 0, angle: 0 } }];
  const list = [{ id: "a", text: "P", x: 0, y: 0, size: 5, figId: 9, lx: 1, ly: 2 }, { id: "b", text: "F", x: 3, y: 4, size: 5 }];
  const saved = validTexts(JSON.parse(JSON.stringify(textsToSaved(list, figs))));
  assert.equal(saved[0].figIdx, 1);
  assert.equal(saved[0].figId, undefined);
  near(saved[0].x, 101); near(saved[0].y, 2);
  const fresh = [{ id: 1 }, { id: 2 }];
  const back = textsFromSaved(saved, fresh);
  assert.equal(back[0].figId, 2);
  near(back[0].lx, 1);
  assert.equal(back[1].figId, undefined);
  // köhnə yazı (figId ilə, figIdx-siz) — sərbəst olur, başqa fiqura bağlanmır
  const old = textsFromSaved(validTexts([{ id: "c", text: "O", x: 1, y: 1, size: 5, figId: 2, lx: 0, ly: 0 }]), fresh);
  assert.equal(old[0].figId, undefined);
});

test("mətn: silinmiş fiqura bağlı yazı saxlanmır (yenidən yükləyəndə sərbəst rəqəm kimi çıxmır)", async () => {
  const { textsToSaved, textsFromSaved } = await import("../src/lib/sheetTexts.js");
  const figs = [{ id: 7, transform: { offsetX: 0, offsetY: 0, angle: 0 } }];
  const list = [
    { id: "a", text: "1", x: 0, y: 0, size: 5, figId: 7, lx: 1, ly: 2 },
    { id: "b", text: "2", x: 50, y: 0, size: 5, figId: 99, lx: 1, ly: 2 },
    { id: "c", text: "N", x: 3, y: 4, size: 5 },
  ];
  const saved = textsToSaved(list, figs);
  assert.deepEqual(saved.map((t) => t.id), ["a", "c"]);
  const back = textsFromSaved(saved, [{ id: 1 }]);
  assert.equal(back.length, 2);
});

test("метка вдоль линий: угол идёт за фигурой, не вверх ногами, сохраняется при закреплении", () => {
  const t = { id: "t", text: "25-3-1", x: 0, y: 0, size: 10, la: 90 };
  assert.equal(textPlanAngle(t), 90);
  const fig = { id: "f", transform: { offsetX: 0, offsetY: 0, angle: 90 } };
  const p = pinText(t, fig);
  assert.equal(textPlanAngle(p, [fig]), 90);
  assert.equal(textPlanAngle(p, [{ ...fig, transform: { angle: 180 } }]), 0);
  assert.equal(textPlanAngle(unpinText(p, [fig])), 90);
  assert.equal(validTexts([t])[0].la, 90);
  assert.equal(textPlanAngle({ ...t, la: undefined }), 0);
});

test("трафаретные цифры поворачиваются вокруг центра надписи", () => {
  const box = (paths) => { const q = paths.flat(); const xs = q.map((p) => p.x), ys = q.map((p) => p.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
  const [w, h] = box(stencilTextPaths("25-3-1", 100, 50, 10));
  const [w2, h2] = box(stencilTextPaths("25-3-1", 100, 50, 10, false, 90));
  assert.ok(Math.abs(w - h2) < 1e-6 && Math.abs(h - w2) < 1e-6 && w > h);
});
