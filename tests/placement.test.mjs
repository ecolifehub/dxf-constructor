// Yeni fiqurun yeri: mövcud fiqurların üstünə düşmür, lövhədən çıxmır.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'placement-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export { placeBeside, figureBounds } from '@/lib/placement';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile, logLevel: 'error',
});
const { placeBeside, figureBounds } = await import(pathToFileURL(outfile).href);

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
