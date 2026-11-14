// Форма из панелей: число рёбер, контуры, купол, полоса.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'ribform-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export { buildRibs, validateRibs, ribCount, ribContour, packRibs } from '@/lib/ribForm';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile, logLevel: 'error',
});
const { buildRibs, validateRibs, ribCount, ribContour, packRibs } = await import(pathToFileURL(outfile).href);
const base = { t: 18, gap: 12, band: 0 };

test('число панелей по длине набора', () => {
  assert.equal(ribCount({ W: 1800, ...base }), 60);
  assert.equal(ribCount({ W: 29, ...base }), 1);
});

test('скамья: у концов низкие, в середине высокие спинки', () => {
  const v = { ...base, W: 1800, L: 700, h0: 420, B: 480 };
  const { ribs } = buildRibs('bench', v);
  assert.equal(ribs.length, 60);
  const hs = ribs.map((r) => r.height);
  assert.ok(Math.max(...hs) > 800 && hs[0] < 500);
});

test('купол: рёбра сужаются к краям, пустые отбрасываются', () => {
  const v = { ...base, W: 600, L: 800, H: 400 };
  const { ribs, total } = buildRibs('dome', v);
  assert.ok(ribs.length <= total && ribs.length > 10);
  const mid = ribs[Math.floor(ribs.length / 2)];
  const w = (r) => Math.max(...r.outline.map((p) => p.x)) - Math.min(...r.outline.map((p) => p.x));
  assert.ok(w(mid) > w(ribs[0]));
});

test('полоса: контур не доходит до пола, центр в нуле', () => {
  const v = { ...base, band: 40, W: 600, L: 500, h0: 300, A: 100, k: 1 };
  const { ribs } = buildRibs('wave', v);
  assert.ok(ribs.every((r) => r.outline.some((p) => p.y > 0) && r.outline.every((p) => p.y >= 0)));
  const c = ribContour(ribs[0]).outer;
  const xs = c.map((p) => p.x);
  assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs)) < 0.02);
});

test('проверка параметров', () => {
  assert.ok(validateRibs('wave', { ...base, W: 20, L: 500, h0: 100, A: 100, k: 1 }));
  assert.ok(validateRibs('dome', { ...base, W: 600, L: 500, H: 0 }));
  assert.equal(validateRibs('bench', { ...base, W: 1800, L: 700, h0: 420, B: 480 }), '');
});

test('раскладка: в пределах листа, без наложений, лишние — на следующий лист', () => {
  const plane = { width: 1222, height: 2444 };
  const { ribs } = buildRibs('bench', { ...base, W: 1800, L: 700, h0: 420, B: 480 });
  const contours = ribs.map(ribContour);
  const { offsets, sheets } = packRibs(contours, plane, 10);
  assert.ok(sheets >= 1);
  const boxes = contours.map((c, i) => {
    const xs = c.outer.map((p) => p.x), ys = c.outer.map((p) => p.y);
    return { sheet: Math.round((offsets[i].offsetX + 611) / 1422), minX: offsets[i].offsetX + Math.min(...xs), maxX: offsets[i].offsetX + Math.max(...xs), minY: offsets[i].offsetY + Math.min(...ys), maxY: offsets[i].offsetY + Math.max(...ys) };
  });
  for (const b of boxes) { assert.ok(b.minY >= -1222 - 1 && b.maxY <= 1222 + 1); }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], c = boxes[j];
    assert.ok(!(a.minX < c.maxX && a.maxX > c.minX && a.minY < c.maxY && a.maxY > c.minY), `наложение ${i}/${j}`);
  }
});
