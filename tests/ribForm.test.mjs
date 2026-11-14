// Форма из панелей: число рёбер, контуры, купол, полоса.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'ribform-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export { buildRibs, validateRibs, ribCount, ribContour, packRibs, ribSummary } from '@/lib/ribForm';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile, logLevel: 'error',
});
const { buildRibs, validateRibs, ribCount, ribContour, packRibs, ribSummary } = await import(pathToFileURL(outfile).href);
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

test('перекрёстные панели: пазы сцепляются — дно паза сверху = потолок паза снизу', () => {
  const v = { ...base, gap: 40, W: 400, L: 500, h0: 300, A: 0, k: 1, nCross: 2 };
  const { ribs, total, totalCross } = buildRibs('wave', v);
  assert.equal(totalCross, 2);
  const A = ribs.filter((r) => r.kind === 'A'), B = ribs.filter((r) => r.kind === 'B');
  assert.equal(A.length, total);
  assert.equal(B.length, 2);
  // Сплошное ребро высотой 300: паз сверху до 150, паз снизу от 150.
  const ys = (r) => r.outline.map((p) => p.y);
  assert.ok(ys(A[0]).includes(150) && ys(B[0]).includes(150));
  // Пазов у продольного ребра — по одному на поперечное; у поперечного — по одному на продольное.
  const notches = (r, level) => r.outline.filter((p, i, a) => p.y === level && a[(i + 1) % a.length].y === level).length;
  assert.equal(notches(A[0], 150), 2);
  assert.equal(notches(B[0], 150), total);
});

test('без поперечных панелей контуры прежние, с узким зазором — отказ', () => {
  const v = { ...base, W: 600, L: 500, h0: 300, A: 100, k: 1 };
  assert.ok(buildRibs('wave', v).ribs.every((r) => r.kind === 'A'));
  assert.ok(validateRibs('wave', { ...v, nCross: 2 }));
  assert.equal(validateRibs('wave', { ...v, nCross: 2, gap: 20 }), '');
});

test('допуск паза расширяет паз, спецификация считает площадь и листы', () => {
  const v = { ...base, gap: 40, W: 400, L: 500, h0: 300, A: 0, k: 1, nCross: 1, fit: 0.4 };
  const { ribs } = buildRibs('wave', v);
  const xs = ribs.find((r) => r.kind === 'A').outline.filter((p) => p.y === 150).map((p) => p.x);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 18.4) < 0.02);
  const sum = ribSummary([{ outer: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }] }], { width: 1222, height: 2444 });
  assert.deepEqual(sum, { count: 1, areaM2: 1, sheets: 1 });
});

test('люстра-шар: линзовидные рёбра, пазы сцепляются на середине высоты', () => {
  const v = { ...base, gap: 40, W: 400, L: 400, H: 400, p: 2, nCross: 1, fit: 0 };
  const { ribs, total } = buildRibs('sphere', v);
  const A = ribs.filter((r) => r.kind === 'A'), B = ribs.filter((r) => r.kind === 'B');
  assert.ok(B.length === 1 && A.length >= 5 && A.length <= total);
  const mid = A[Math.floor(A.length / 2)];
  const ys = mid.outline.map((p) => p.y);
  assert.ok(Math.min(...ys) > 0 && Math.max(...ys) < 400);      // ребро линза, не до пола
  assert.ok(ys.includes(200) && B[0].outline.some((p) => p.y === 200));
});

test('подвесной потолок: верх плоский, низ волной', () => {
  const v = { ...base, W: 600, L: 800, h0: 100, A: 200, k: 1 };
  const { ribs } = buildRibs('ceiling', v);
  assert.ok(ribs.every((r) => r.height === 300));
  const hs = ribs.map((r) => r.outline.reduce((m, p) => Math.min(m, p.y), 300));
  assert.ok(Math.max(...hs) - Math.min(...hs) > 150);
});

test('кольца-капля: узкий верх, широкий низ, отверстия внутри ширины кольца', () => {
  const v = { t: 6, gap: 14, band: 40, holes: 3, holeD: 6, D: 400, H: 700, e: 1, tw: 0 };
  assert.equal(validateRibs('drop', v), '');
  const { ribs, total } = buildRibs('drop', v);
  assert.equal(total, ribs.length);
  assert.ok(ribs.length > 20);
  const w = (r) => Math.max(...r.outline.map((p) => p.x)) - Math.min(...r.outline.map((p) => p.x));
  const widest = Math.max(...ribs.map(w));
  assert.ok(widest <= 400.01 && widest > 380);
  assert.ok(w(ribs[ribs.length - 1]) < w(ribs[Math.floor(ribs.length / 3)]));
  const c = ribContour(ribs[5]);
  assert.equal(c.holes.length, 1 + 3);   // внутренний овал + 3 отверстия
});

test('овальные кольца с закруткой: отверстия смещаются, форма овальная', () => {
  const v = { t: 6, gap: 14, band: 40, holes: 3, holeD: 6, D: 500, H: 400, p: 2, e: 0.5, tw: 180 };
  const { ribs } = buildRibs('rings', v);
  const mid = ribs[Math.floor(ribs.length / 2)];
  const wx = Math.max(...mid.outline.map((p) => p.x)), wy = Math.max(...mid.outline.map((p) => p.y));
  assert.ok(Math.abs(wy / wx - 0.5) < 0.02);
  const first = ribs[0], last = ribs[ribs.length - 1];
  assert.notEqual(first.twist, last.twist);
  assert.ok(Math.abs(Math.abs(last.twist) - Math.PI) < 0.3);
});

test('кольца: проверка параметров', () => {
  const v = { t: 6, gap: 14, band: 40, holes: 3, holeD: 6, D: 500, H: 400, p: 2, e: 1, tw: 0 };
  assert.equal(validateRibs('rings', v), '');
  assert.ok(validateRibs('rings', { ...v, band: 10 }));         // узко под отверстие
  assert.ok(validateRibs('rings', { ...v, e: 0.1 }));
  assert.ok(validateRibs('rings', { ...v, holes: 2.5 }));
  assert.ok(validateRibs('rings', { ...v, H: 10 }));
});
