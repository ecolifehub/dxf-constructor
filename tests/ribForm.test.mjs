// Форма из панелей: число рёбер, контуры, купол, полоса.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'ribform-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export { buildRibs, validateRibs, ribCount, ribContour, packRibs, ribSummary, ribKey, ribBounds, trimRib, applyRibOverrides, syncRibsWithSheet, labelSpot } from '@/lib/ribForm';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile, logLevel: 'error',
});
const { buildRibs, validateRibs, ribCount, ribContour, packRibs, ribSummary, ribKey, ribBounds, trimRib, applyRibOverrides, syncRibsWithSheet, labelSpot } = await import(pathToFileURL(outfile).href);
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
  assert.deepEqual(sum, { count: 1, areaM2: 1, sheets: 1, nested: 0, tooBig: 0, groups: [] });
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

const ring = { t: 6, gap: 14, band: 40, holes: 3, holeD: 6, D: 500, H: 500, p: 2, e: 1, tw: 0 };
const sheetPlane = { width: 1222, height: 2444 };

test('вложение: малые кольца садятся в середину больших, листов меньше', () => {
  const { ribs } = buildRibs('rings', ring);
  const contours = ribs.map(ribContour);
  const flat = packRibs(contours, sheetPlane, 10, { nest: false });
  const nested = packRibs(contours, sheetPlane, 10, { nest: true });
  assert.ok(nested.nested > 5);
  assert.ok(nested.sheets < flat.sheets);
  // вложенное кольцо строго внутри пустой середины хозяина и соосно ему
  contours.forEach((c, i) => {
    const o = nested.offsets[i];
    const same = contours.findIndex((d, k) => k !== i && nested.offsets[k] === o && d.ellipse.a > c.ellipse.a);
    if (same >= 0) assert.ok(c.ellipse.a <= contours[same].ellipse.ia - 6 + 1e-9);
  });
});

test('вложение не пересекает отверстия под стяжки и номера хозяина', () => {
  const { ribs } = buildRibs('rings', ring, { numbers: true });
  const contours = ribs.map(ribContour);
  const { offsets } = packRibs(contours, sheetPlane, 10, { nest: true });
  // каждое кольцо с общим центром целиком внутри внутреннего овала хозяина (отверстия — в ободе)
  const hosts = new Map();
  contours.forEach((c, i) => { const k = `${offsets[i].offsetX},${offsets[i].offsetY}`; (hosts.get(k) || hosts.set(k, []).get(k)).push(c); });
  for (const list of hosts.values()) {
    list.sort((p, q) => q.ellipse.a - p.ellipse.a);
    for (let i = 1; i < list.length; i++) assert.ok(list[i].ellipse.a < list[i - 1].ellipse.ia);
  }
});

test('номер на детали: прорези внутри обода, не задевают отверстия', () => {
  const { ribs } = buildRibs('rings', ring, { numbers: true });
  const r = ribs[11];                       // кольцо № 12 — две цифры
  const c = ribContour(r);
  const plain = buildRibs('rings', ring).ribs[11];
  assert.ok(c.holes.length > ribContour(plain).holes.length + 6);   // добавились сегменты цифр
  const rects = c.holes.slice(ribContour(plain).holes.length);
  assert.ok(rects.every((h) => h.length === 4));
  const e = r.ellipse, cx = (Math.max(...r.outline.map((p) => p.x)) + Math.min(...r.outline.map((p) => p.x))) / 2;
  for (const h of rects) for (const p of h) {
    const d = Math.hypot(p.x, p.y);
    assert.ok(d <= e.a - 0.5 && d >= e.ia + 0.5);                 // внутри обода кольца
  }
  void cx;
});

test('сводка: слишком крупные детали замечаются, вложение считается', () => {
  const huge = { ...ring, D: 1500, H: 200 };
  const { ribs } = buildRibs('rings', huge);
  const sum = ribSummary(ribs.map(ribContour), sheetPlane, { nest: true });
  assert.ok(sum.tooBig > 0);
  const s2 = ribSummary(buildRibs('rings', ring).ribs.map(ribContour), sheetPlane, { nest: true });
  assert.ok(s2.nested > 0 && s2.tooBig === 0);
});

test('номера на панелях: А — цифры, поперечные — «b»+цифры, вне пазов', () => {
  const v = { ...base, gap: 40, W: 400, L: 500, h0: 300, A: 0, k: 1, nCross: 2, fit: 0.3 };
  const plain = buildRibs('wave', v).ribs;
  const marked = buildRibs('wave', v, { numbers: true }).ribs;
  assert.ok(marked.every((r, i) => r.holes.length > plain[i].holes.length));
  assert.ok(marked.filter((r) => r.kind === 'B').every((r) => r.holes.length > 6));
});

const crate = { nx: 4, nz: 3, cx: 100, cz: 100, H: 300, t: 18, fit: 0.3 };

test('клетка: габарит от ячеек, число перегородок на одну больше числа ячеек', () => {
  assert.equal(validateRibs('crate', crate), '');
  const { ribs, total, totalCross } = buildRibs('crate', crate);
  assert.equal(total, 4);                       // nz+1 продольных
  assert.equal(totalCross, 5);                  // nx+1 поперечных
  assert.equal(ribs.filter((r) => r.kind === 'A').length, 4);
  assert.equal(ribs.filter((r) => r.kind === 'B').length, 5);
  const w = (r) => Math.max(...r.outline.map((p) => p.x)) - Math.min(...r.outline.map((p) => p.x));
  assert.equal(w(ribs.find((r) => r.kind === 'A')), 4 * 100 + 5 * 18);   // 490
  assert.equal(w(ribs.find((r) => r.kind === 'B')), 3 * 100 + 4 * 18);   // 372
});

test('клетка: пазы вполовину высоты, у продольных сверху, у поперечных снизу, глубина совпадает', () => {
  const { ribs } = buildRibs('crate', crate);
  const A = ribs.find((r) => r.kind === 'A'), B = ribs.find((r) => r.kind === 'B');
  // продольная: прямоугольник 490×300 + 5 пазов сверху до 150 → верхняя кромка достигает 300, дно паза 150
  assert.ok(A.outline.some((p) => p.y === 150) && A.outline.every((p) => p.y >= 0 && p.y <= 300));
  assert.ok(A.outline.filter((p) => p.y === 0).length === 2);   // низ — чистая линия без пазов
  assert.ok(B.outline.some((p) => p.y === 150) && B.outline.filter((p) => p.y === 300).length === 2);
  // ширина паза = толщина + допуск
  const floor = A.outline.filter((p) => p.y === 150).map((p) => p.x).sort((p, q) => p - q);
  assert.ok(Math.abs(floor[1] - floor[0] - 18.3) < 0.02 || Math.abs(floor[1] - floor[0] - 18.15) < 0.02);
});

test('клетка: контур — чистый прямоугольник с пазами, без лишних точек на кромках', () => {
  const { ribs } = buildRibs('crate', crate);
  const A = ribs.find((r) => r.kind === 'A');
  // 4 угла + по 4 точки на каждый из 5 пазов, крайние пазы срезаны по торцу (по 2 точки)
  assert.ok(A.outline.length <= 4 + 3 * 4 + 2 * 2 + 2);
  assert.ok(A.outline.length >= 12);
});

test('клетка: детали складываются в раскладку и получают номера', () => {
  const { ribs } = buildRibs('crate', crate, { numbers: true });
  assert.ok(ribs.every((r) => r.holes.length >= 1));
  const contours = ribs.map(ribContour);
  const { sheets, offsets } = packRibs(contours, sheetPlane, 10, { nest: false });
  assert.equal(offsets.length, ribs.length);
  assert.ok(sheets >= 1);
});

test('клетка: проверка параметров', () => {
  assert.ok(validateRibs('crate', { ...crate, nx: 0 }));
  assert.ok(validateRibs('crate', { ...crate, nz: 2.5 }));
  assert.ok(validateRibs('crate', { ...crate, cx: 0 }));
  assert.ok(validateRibs('crate', { ...crate, fit: 9 }));
  assert.ok(validateRibs('crate', { ...crate, nx: 21 }));
});

test('клетка: внешний контур отдельно — своя толщина, общий размер = 2·стенка + n·ячейка + (n−1)·перегородка', () => {
  const v = { ...crate, tw: 12, nx: 4, nz: 3 };
  const { ribs } = buildRibs('crate', v);
  const w = (r) => Math.max(...r.outline.map((p) => p.x)) - Math.min(...r.outline.map((p) => p.x));
  const A = ribs.filter((r) => r.kind === 'A'), B = ribs.filter((r) => r.kind === 'B');
  assert.equal(A.length, 4);                                       // 2 стенки + 2 перегородки
  assert.equal(B.length, 5);                                       // 2 стенки + 3 перегородки
  assert.equal(w(A[0]), 2 * 12 + 4 * 100 + 3 * 18);                // 478
  assert.equal(w(B[0]), 2 * 12 + 3 * 100 + 2 * 18);                // 360
  assert.deepEqual(A.map((r) => r.t), [12, 18, 18, 12]);
  assert.deepEqual(A.map((r) => r.group), ['Внешний контур', 'Внутренние перегородки', 'Внутренние перегородки', 'Внешний контур']);
});

test('клетка: паз в перегородке под стенку шире на толщину стенки', () => {
  const { ribs } = buildRibs('crate', { ...crate, tw: 12 });
  const inner = ribs.find((r) => r.kind === 'A' && r.group === 'Внутренние перегородки');
  const xs = inner.outline.filter((p) => p.y === 150).map((p) => p.x).sort((p, q) => p - q);
  assert.ok(Math.abs(xs[1] - 12.15) < 0.02);                       // первый паз от торца 0 до tw + fit/2
});

test('клетка без внешних стенок: только внутренние перегородки, размер считается без стенок', () => {
  const v = { ...crate, outer: 0, nx: 3, nz: 2 };
  assert.equal(validateRibs('crate', v), '');
  const { ribs } = buildRibs('crate', v);
  assert.equal(ribs.filter((r) => r.kind === 'A').length, 1);
  assert.equal(ribs.filter((r) => r.kind === 'B').length, 2);
  assert.ok(ribs.every((r) => r.group === 'Внутренние перегородки'));
  assert.equal(validateRibs('crate', { ...crate, outer: 0, nx: 1, nz: 1 }) !== '', true);
});

test('клетка: общий размер задаётся одним числом, ячейка считается', () => {
  const v = { nx: 4, nz: 3, L: 800, W: 600, H: 300, t: 18, fit: 0.3 };
  assert.equal(validateRibs('crate', v), '');
  const { ribs } = buildRibs('crate', v);
  const w = (r) => Math.max(...r.outline.map((p) => p.x)) - Math.min(...r.outline.map((p) => p.x));
  assert.equal(w(ribs.find((r) => r.kind === 'A')), 800);
  assert.equal(w(ribs.find((r) => r.kind === 'B')), 600);
  assert.ok(validateRibs('crate', { ...v, L: 60 }));               // слишком мал для 4 ячеек
});

test('раскрой: внешний контур и внутренние перегородки — на разных листах', () => {
  const { ribs } = buildRibs('crate', { ...crate });
  const contours = ribs.map(ribContour);
  const { offsets, sheets } = packRibs(contours, sheetPlane, 10, { nest: false });
  const sheetOf = (i) => Math.floor((offsets[i].offsetX + 611) / 1422);
  const outerSheets = new Set(contours.map((c, i) => (c.group === 'Внешний контур' ? sheetOf(i) : null)).filter((x) => x !== null));
  const innerSheets = new Set(contours.map((c, i) => (c.group === 'Внутренние перегородки' ? sheetOf(i) : null)).filter((x) => x !== null));
  assert.equal([...outerSheets].filter((s) => innerSheets.has(s)).length, 0);
  assert.ok(sheets >= 2);
  const sum = ribSummary(contours, sheetPlane, { nest: false });
  assert.equal(sum.groups.length, 2);
  assert.equal(sum.sheets, sum.groups.reduce((a, g) => a + g.sheets, 0));
});

test('правки деталей: ключи уникальны, удаление и обрезка торцов', () => {
  const { ribs } = buildRibs('crate', crate);
  const keys = ribs.map(ribKey);
  assert.equal(new Set(keys).size, ribs.length);
  const A1 = ribs.find((r) => r.kind === 'A');
  const w0 = ribBounds(A1).maxX - ribBounds(A1).minX;
  const cut = trimRib(A1, 50, 30);
  const b = ribBounds(cut);
  assert.equal(Math.round((b.maxX - b.minX) * 100) / 100, w0 - 80);
  assert.ok(cut.outline.length >= 4 && cut.trim.left === 50);
  // у обрезанной детали нет точек за новыми торцами, высота прежняя
  assert.ok(cut.outline.every((p) => p.x >= b.minX - 1e-9 && p.x <= b.maxX + 1e-9));
  assert.equal(b.maxY, 300);
  // слишком большая обрезка — null
  assert.equal(trimRib(A1, w0, 0), null);
  // применение: удалить две детали, обрезать одну, скрыть одну
  const ov = { [keys[0]]: { deleted: true }, [keys[1]]: { deleted: true }, [keys[2]]: { trimL: 20 }, [keys[3]]: { hidden: true } };
  const res = applyRibOverrides(ribs, ov);
  assert.equal(res.ribs.length, ribs.length - 2);
  assert.equal(res.deleted, 2);
  assert.equal(res.ribs.filter((r) => r.hidden).length, 1);
  assert.ok(res.ribs.find((r) => ribKey(r) === keys[2]).trim);
  assert.deepEqual(applyRibOverrides(ribs, { [keys[0]]: { trimL: 99999 } }).errors, [keys[0]]);
});

test('правки деталей: обрезка наклонного среза сохраняет паз на торце, контур остаётся валидным', () => {
  const { ribs } = buildRibs('crate', crate);
  const A = ribs.find((r) => r.kind === 'A');
  // режем так, что торец попадает внутрь паза (паз у внешней стенки шириной ~18.3)
  const cut = trimRib(A, 10, 0);
  assert.ok(cut.outline.length >= 4);
  // площадь не больше исходной и положительна
  const area = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  assert.ok(area(cut.outline) > 0 && area(cut.outline) < area(A.outline));
});

// Область листа из детали: сдвиг и поворот на k·90° (как после раскладки/поворота на листе).
const asRegion = (outline, dx, dy, k = 0, figId = null, ribKeyHint = null) => {
  const rot = (p) => { let { x, y } = p; for (let i = 0; i < k; i++) [x, y] = [-y, x]; return { x: x + dx, y: y + dy }; };
  return { outer: outline.map(rot), holes: [], figId, ribKey: ribKeyHint };
};

test('синхронизация с листом: детали подвинуты и повёрнуты — правок нет', () => {
  const { ribs } = buildRibs('crate', crate);
  const regions = ribs.map((r, i) => asRegion(r.outline, 1000 + i * 700, 40 * i, i % 4, i + 1));
  const sync = syncRibsWithSheet(ribs, regions);
  assert.deepEqual(sync.overrides, {});
  assert.equal(sync.extras, 0);
  assert.equal(sync.figIds.length, ribs.length);
});

test('синхронизация: удалённая на листе деталь удаляется из модели', () => {
  const { ribs } = buildRibs('crate', crate);
  const regions = ribs.map((r, i) => asRegion(r.outline, 1000 + i * 700, 0, 0, i + 1, ribKey(r))).filter((_, i) => i !== 2 && i !== 5);
  const sync = syncRibsWithSheet(ribs, regions);
  assert.equal(sync.deleted, 2);
  assert.deepEqual(Object.keys(sync.overrides).sort(), [ribKey(ribs[2]), ribKey(ribs[5])].sort());
  assert.ok(Object.values(sync.overrides).every((o) => o.deleted));
  const final = applyRibOverrides(ribs, sync.overrides);
  assert.equal(final.ribs.length, ribs.length - 2);
});

test('синхронизация: обрезанная на листе деталь заменяет контур модели (с поворотом и сдвигом)', () => {
  const { ribs } = buildRibs('crate', crate);
  const target = ribs.find((r) => r.kind === 'A');
  const trimmed = trimRib(target, 40, 0);
  const regions = ribs.map((r, i) => asRegion(r === target ? trimmed.outline : r.outline, 500 + i * 650, 90, r === target ? 1 : 0, i + 1, ribKey(r)));
  const sync = syncRibsWithSheet(ribs, regions);
  assert.equal(sync.edited, 1);
  assert.equal(sync.deleted, 0);
  const ov = sync.overrides[ribKey(target)];
  assert.ok(ov && ov.outline);
  // контур модели после правки совпадает с обрезанным по габариту и по вершинам
  const b = ribBounds({ outline: ov.outline }), bt = ribBounds(trimmed);
  assert.ok(Math.abs((b.maxX - b.minX) - (bt.maxX - bt.minX)) < 0.1);
  assert.ok(Math.abs(b.minX - bt.minX) < 0.5 && Math.abs(b.minY - bt.minY) < 0.5);
  assert.equal(ov.outline.length, trimmed.outline.length);
  const final = applyRibOverrides(ribs, sync.overrides);
  assert.equal(final.ribs.length, ribs.length);
  assert.equal(final.ribs.find((r) => ribKey(r) === ribKey(target)).edited, true);
});

test('синхронизация: лишний контур на листе считается посторонним', () => {
  const { ribs } = buildRibs('crate', crate);
  const regions = ribs.map((r, i) => asRegion(r.outline, 1000 + i * 700, 0, 0, i + 1));
  regions.push({ outer: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }], holes: [], figId: 99 });
  const sync = syncRibsWithSheet(ribs, regions);
  assert.equal(sync.extras, 1);
  assert.deepEqual(sync.overrides, {});
  assert.ok(!sync.figIds.includes(99));
});

test('синхронизация без меток: число удалённых верно, одинаковые детали взаимозаменяемы', () => {
  const { ribs } = buildRibs('crate', crate);
  const regions = ribs.map((r, i) => asRegion(r.outline, 1000 + i * 700, 0, 0, i + 1)).filter((_, i) => i !== 2 && i !== 5);
  const sync = syncRibsWithSheet(ribs, regions);
  assert.equal(sync.deleted, 2);
  assert.equal(sync.edited, 0);
  assert.equal(applyRibOverrides(ribs, sync.overrides).ribs.length, ribs.length - 2);
});

const tenon = { n: 3, L: 600, W: 300, H: 200, k: 3, wt: 40, t: 9, tb: 12, fit: 0.3 };

test('шип-паз: плита-мама со сквозными пазами и рёбра-папы с шипами', () => {
  assert.equal(validateRibs('tenon', tenon), '');
  const { ribs } = buildRibs('tenon', tenon);
  const plate = ribs.filter((r) => r.kind === 'P'), caps = ribs.filter((r) => r.kind === 'B');
  assert.equal(plate.length, 1);
  assert.equal(caps.length, 3);
  assert.equal(plate[0].holes.length, 3 * 3);                      // пазов: рёбер × шипов
  assert.equal(plate[0].t, 12);
  assert.ok(caps.every((r) => r.t === 9));
  // ребро: основание W×H, шипы вниз на толщину плиты
  const b = ribBounds(caps[0]);
  assert.equal(b.minY, -12);
  assert.equal(b.maxY, 200);
  assert.equal(b.maxX - b.minX, 300);
  assert.equal(caps[0].outline.length, 1 + 3 * 4 + 3);            // 4 точки на шип + угол + 2 верхних + правый нижний
});

test('шип-паз: шип входит в паз с допуском со всех сторон (позиции совпадают)', () => {
  const { ribs } = buildRibs('tenon', tenon);
  const plate = ribs.find((r) => r.kind === 'P'), caps = ribs.filter((r) => r.kind === 'B');
  const fit = tenon.fit;
  caps.forEach((cap) => {
    // ширина шипа по контуру ребра (отрезки на глубине -tb)
    const bottoms = cap.outline.filter((p) => p.y === -12).map((p) => p.x).sort((a, b) => a - b);
    for (let j = 0; j < 3; j++) {
      const u0 = bottoms[2 * j], u1 = bottoms[2 * j + 1];
      assert.equal(Math.round((u1 - u0) * 100) / 100, 40);
      // паз с тем же номером: по x вокруг ребра, по y — зеркало (y = W − u)
      const slot = plate.holes.find((h) => Math.abs(h[0].x - (cap.x - fit / 2)) < 0.011 && Math.abs(h[0].y - (300 - u1 - fit / 2)) < 0.011);
      assert.ok(slot, `паз для шипа ${j} ребра ${cap.index}`);
      const sw = slot[1].x - slot[0].x, sh = slot[2].y - slot[0].y;
      assert.ok(Math.abs(sw - (9 + fit)) < 0.011 && Math.abs(sh - (40 + fit)) < 0.011);
    }
  });
});

test('шип-паз: плита и рёбра — разные группы, раскрой на разных листах', () => {
  const { ribs } = buildRibs('tenon', tenon);
  const contours = ribs.map(ribContour);
  const sum = ribSummary(contours, sheetPlane, { nest: false });
  assert.equal(sum.groups.length, 2);
  assert.deepEqual(sum.groups.map((g) => g.group).sort(), ['Плита (мама)', 'Рёбра (папа)']);
  assert.equal(sum.sheets, sum.groups.reduce((a, g) => a + g.sheets, 0));
  // отверстия плиты переходят в контур листа
  assert.equal(contours[0].holes.length, 9);
});

test('шип-паз: номера на деталях и проверка параметров', () => {
  const { ribs } = buildRibs('tenon', tenon, { numbers: true });
  assert.ok(ribs.find((r) => r.kind === 'P').holes.length > 9);        // 9 пазов сохранились + цифры
  // цифры не задевают пазы: каждый паз остаётся прямоугольником из 4 точек
  assert.equal(ribs.find((r) => r.kind === 'P').holes.filter((h) => h.length === 4).length, ribs.find((r) => r.kind === 'P').holes.length);
  assert.ok(validateRibs('tenon', { ...tenon, n: 0 }));
  assert.ok(validateRibs('tenon', { ...tenon, k: 2.5 }));
  assert.ok(validateRibs('tenon', { ...tenon, wt: 120 }));             // шипы не помещаются на ребре
  assert.ok(validateRibs('tenon', { ...tenon, n: 30, t: 30 }));        // рёбра не помещаются на плите
  assert.ok(validateRibs('tenon', { ...tenon, tb: 0 }));
});

test('шип-паз: синхронизация с листом — удалённое ребро убирается', () => {
  const { ribs } = buildRibs('tenon', tenon);
  const regions = ribs.map((r, i) => asRegion(r.outline, 1000 + i * 700, 0, 0, i + 1, ribKey(r))).filter((_, i) => i !== 2);
  const sync = syncRibsWithSheet(ribs, regions);
  assert.equal(sync.deleted, 1);
});

// Точка внутри многоугольника (для проверки места подписи).
const inside = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };

test('подпись детали: точка внутри материала, вне отверстий, с запасом до кромок', () => {
  // кольцо: середина — отверстие, подпись должна лечь в обод
  const ring = buildRibs('rings', { t: 6, gap: 14, band: 40, holes: 3, holeD: 6, D: 500, H: 500, p: 2, e: 1, tw: 0 }).ribs[10];
  const c = ribContour(ring);
  const spot = labelSpot(c);
  assert.ok(inside(c.outer, spot.x, spot.y));
  assert.ok(!c.holes.some((h) => inside(h, spot.x, spot.y)));
  assert.ok(spot.clearance > 8 && spot.clearance <= 20);          // обод шириной 40: запас до ~20
  // плита с пазами: точка между пазами
  const plate = ribContour(buildRibs('tenon', tenon).ribs.find((r) => r.kind === 'P'));
  const sp = labelSpot(plate);
  assert.ok(inside(plate.outer, sp.x, sp.y) && !plate.holes.some((h) => inside(h, sp.x, sp.y)));
  assert.ok(sp.clearance > 5);
  // ребро клетки с пазами
  const cr = ribContour(buildRibs('crate', crate).ribs[0]);
  const sc = labelSpot(cr);
  assert.ok(inside(cr.outer, sc.x, sc.y) && sc.clearance > 20);
});
