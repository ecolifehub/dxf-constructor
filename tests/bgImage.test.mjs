// Картинка-подложка: размещение, масштаб за угол и по двум точкам, данные для AI.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bgAiInfo, bgCalibrate, bgContains, bgCornerAt, bgResize, bgScale, fitBackground } from '../src/lib/bgImage.js';

test('подложка: вписывается в 90 % листа по центру, с пропорциями', () => {
  assert.deepEqual(fitBackground(2000, 1000, { width: 1222, height: 2444 }), { x: 0, y: 0, w: 1099.8, h: 549.9 });
  assert.deepEqual(fitBackground(500, 1000, { width: 1000, height: 1000 }), { x: 0, y: 0, w: 450, h: 900 });
});

test('подложка: попадание, угол, масштаб за угол — противоположный угол стоит', () => {
  const bg = { x: 0, y: 0, w: 200, h: 100 };
  assert.ok(bgContains(bg, { x: 99, y: -49 }));
  assert.ok(!bgContains(bg, { x: 101, y: 0 }));
  const c = bgCornerAt(bg, { x: 98, y: 52 }, 5);
  assert.deepEqual([c.sx, c.sy], [1, 1]);
  assert.equal(bgCornerAt(bg, { x: 50, y: 50 }, 5), null);
  const r = bgResize(bg, c, { x: 300, y: 0 });
  assert.deepEqual(r, { x: 100, y: 50, w: 400, h: 200 }, 'левый нижний угол (-100,-50) остаётся на месте');
  assert.deepEqual(bgScale(bg, 100), { x: 0, y: 0, w: 100, h: 50 });
});

test('подложка: масштаб по двум точкам — первая точка неподвижна, отмечается calibrated', () => {
  const bg = { x: 0, y: 0, w: 200, h: 100 };
  const k = bgCalibrate(bg, { x: -100, y: 0 }, { x: 100, y: 0 }, 1000);
  assert.deepEqual(k, { x: 400, y: 0, w: 1000, h: 500, calibrated: true });
  assert.equal(bgCalibrate(bg, { x: 0, y: 0 }, { x: 0, y: 0 }, 100), null);
  assert.equal(bgCalibrate(bg, { x: 0, y: 0 }, { x: 10, y: 0 }, 0), null);
  assert.deepEqual(bgAiInfo(k), { left: -100, right: 900, top: 250, bottom: -250, width: 1000, height: 500, calibrated: true });
});

test('несколько картинок: старый проект с одной картинкой, лимит сохранения, верхняя под курсором', async () => {
  const { validBgList, bgsForSave, bgAt } = await import('../src/lib/bgImage.js');
  const src = (n) => 'data:image/png;base64,' + 'A'.repeat(n);
  const one = validBgList(undefined, { src: src(10), w: 100, h: 50 });
  assert.equal(one.length, 1);
  assert.ok(one[0].id, 'старой картинке даётся id');
  assert.equal(validBgList([{ src: 'x', w: 1, h: 1 }, null]).length, 0, 'мусор отбрасывается');
  const list = validBgList([{ id: 'a', src: src(100), x: 0, y: 0, w: 100, h: 100 }, { id: 'b', src: src(100), x: 20, y: 0, w: 100, h: 100 }, { id: 'c', src: src(10), x: 500, y: 0, w: 10, h: 10 }]);
  assert.deepEqual(bgsForSave(list, 200).map((b) => b.id), ['a', 'c'], 'не влезшая пропускается, следующая берётся');
  assert.equal(bgAt(list, { x: 30, y: 0 }).id, 'b', 'сверху — последняя');
  assert.equal(bgAt([{ ...list[1], hidden: true }, list[0]], { x: 30, y: 0 }).id, 'a', 'скрытая не ловится');
  assert.equal(bgAt(list, { x: 300, y: 300 }), null);
});

test('размеры листа: стандартные + свои без повторов, по умолчанию без localStorage — 1222×2444', async () => {
  const { planeList, readDefaultPlane, samePlane, validPlane } = await import('../src/lib/planeSizes.js');
  assert.deepEqual(readDefaultPlane(), { width: 1222, height: 2444 });
  const list = planeList([{ width: 1222, height: 2444 }, { width: 12000, height: 8000 }, { width: 0, height: 5 }]);
  assert.equal(list.filter((p) => samePlane(p, { width: 1222, height: 2444 })).length, 1, 'повтор не добавляется');
  assert.ok(list.some((p) => p.width === 12000 && p.height === 8000 && !p.preset), 'свой размер в списке');
  assert.ok(!list.some((p) => p.width === 0), 'пустой размер отбрасывается');
  assert.equal(validPlane({ width: 12000, height: 8000 }), true);
});
