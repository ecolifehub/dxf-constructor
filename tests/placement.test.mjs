// Yeni fiqurun yeri: mövcud fiqurların üstünə düşmür, lövhədən çıxmır.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'placement-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export { placeBeside, figureBounds, placeNear } from '@/lib/placement';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile, logLevel: 'error',
});
const { placeBeside, figureBounds, placeNear } = await import(pathToFileURL(outfile).href);

const square = (size, offsetX = 0, offsetY = 0) => ({
  data: { construction_type: 'polygon', side_lengths: [size, size, size, size], angles: [90, 90, 90, 90], filled: true },
  transform: { offsetX, offsetY, angle: 0 },
});
const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
const plane = { width: 1222, height: 2444 };

test('ilk fiqur mərkəzə, növbətilər boş yerə düşür', () => {
  assert.deepEqual(placeBeside([], square(400), plane), { offsetX: 0, offsetY: 0 });
  const figures = [square(400)];
  // Mərkəzdəki ilk kvadratla bu lövhəyə 5 kvadrat sığır; 6-cı lövhədən kənara düşür, amma üst-üstə yox.
  for (let i = 0; i < 6; i++) {
    const next = square(400);
    next.transform = { ...placeBeside(figures, next, plane), angle: 0 };
    const b = figureBounds(next);
    for (const f of figures) assert.ok(!overlaps(b, figureBounds(f)), `fiqur ${i + 2} üst-üstə düşür`);
    if (i < 4) assert.ok(b.minX >= -611 && b.maxX <= 611 && b.minY >= -1222 && b.maxY <= 1222, 'lövhənin içində');
    figures.push(next);
  }
});

test('boş başlanğıc fiquru yer tutmur', () => {
  const empty = { data: { construction_type: 'custom', custom_contour: { polygons: [] } }, transform: { offsetX: 0, offsetY: 0, angle: 0 } };
  assert.deepEqual(placeBeside([empty], square(400), plane), { offsetX: 0, offsetY: 0 });
});

test('placeNear: копия у точки щелчка, на листе и не поверх других', () => {
  const plane = { width: 1000, height: 1000 };
  const own = { minX: -50, maxX: 50, minY: -50, maxY: 50 };
  // Свободная точка — центр копии ровно там.
  assert.deepEqual(placeNear([], own, plane, { x: 200, y: 100 }), { dx: 200, dy: 100 });
  // Щелчок у края — копия прижата к краю листа, не выходит за него.
  assert.deepEqual(placeNear([], own, plane, { x: 490, y: -600 }), { dx: 450, dy: -450 });
  // Щелчок на самом оригинале — копия рядом, без наложения.
  const r = placeNear([own], own, plane, { x: 0, y: 0 }, 10);
  const moved = { minX: own.minX + r.dx, maxX: own.maxX + r.dx, minY: own.minY + r.dy, maxY: own.maxY + r.dy };
  assert.ok(moved.minX >= own.maxX + 10 || moved.maxX <= own.minX - 10 || moved.minY >= own.maxY + 10 || moved.maxY <= own.minY - 10);
  assert.ok(Math.hypot(r.dx, r.dy) <= 111);
  assert.ok(moved.minX >= -500 && moved.maxX <= 500 && moved.minY >= -500 && moved.maxY <= 500);
  // Без точки (Ctrl+V) — рядом с оригиналом.
  const k = placeNear([own], own, plane, null, 10);
  assert.ok(Math.hypot(k.dx, k.dy) <= 111);
});
