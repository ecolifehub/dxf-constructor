// İxrac reqressiya testləri: npm test
// src/ brauzer üçün yazılıb, ona görə əvvəlcə esbuild ilə Node-a yığılır.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'export-tests', 'bundle.mjs');

await build({
  stdin: {
    contents: `
      export * from '@/lib/exportDxf';
      export { buildPlt, buildPltMulti, buildPltDraw } from '@/lib/exportPlt';
      export * as cutTools from '@/lib/cutTools';
      export { computeBridges } from '@/lib/bridges';
      export { stencilTextPaths } from '@/lib/stencilDigits';
      export { importDxf } from '@/lib/importDxf';
    `,
    resolveDir: root,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  alias: { '@': path.join(root, 'src') },
  loader: { '.js': 'jsx' },
  external: ['three'],
  outfile,
  logLevel: 'error',
});

const { buildDxf, buildDxfMulti, buildDrawDxf, exportsAllFigures, buildPlt, buildPltMulti, buildPltDraw, importDxf, cutTools, computeBridges, stencilTextPaths, withNumbers, NUMBERS_LAYER } = await import(pathToFileURL(outfile).href);

// R12 POLYLINE başlığındakı boş nöqtə (10/20/30 = 0) sayılmır — yalnız təpələr.
// Yalnız ENTITIES bölməsi: başlıqda ($EXTMIN, VPORT) da 10/20/42 kodları var.
const entitiesOnly = (text) => (text.includes('\nENTITIES\n') ? text.slice(text.indexOf('\nENTITIES\n')) : text);
const stripPolylineHeaders = (text) => entitiesOnly(text).replace(/\nPOLYLINE\n8\n[^\n]*\n66\n1\n10\n0\n20\n0\n30\n0\n/g, '\nPOLYLINE\n');
const values = (text, code) => [...stripPolylineHeaders(text).matchAll(new RegExp(`\\n${code}\\n(-?[\\d.eE+-]+)(?=\\n)`, 'g'))].map((m) => Number(m[1]));
const entityCount = (text, name) => (text.match(new RegExp(`\\n${name}\\n`, 'g')) || []).length;

function pltPoints(text) {
  const points = [];
  for (const [, numbers] of text.matchAll(/P[UD]([\d,]+);/g)) {
    const list = numbers.split(',').map(Number);
    for (let i = 0; i + 1 < list.length; i += 2) points.push({ x: list[i] / 40, y: list[i + 1] / 40 });
  }
  return points;
}

const triangle = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 200 }];
const custom = (outer, holes = []) => ({ construction_type: 'custom', custom_contour: { polygons: [{ outer, holes }] }, filled: true });

test('ellips PLT faylında itmir', () => {
  const points = pltPoints(buildPlt({ construction_type: 'ellipse', ellipse_rx_mm: 500, ellipse_ry_mm: 300, width_mm: 50, filled: true }));
  assert.ok(points.length > 50, `nöqtə sayı: ${points.length}`);
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 1000) < 0.1);
  assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - 600) < 0.1);
});

test('ellips DXF-də (R12) bir neçə qövslə tam qapanır, ölçüləri dəqiqdir', () => {
  const dxf = buildDxf({ construction_type: 'ellipse', ellipse_rx_mm: 1000, ellipse_ry_mm: 333.333, width_mm: 50, filled: true });
  assert.match(dxf, /\$ACADVER\n1\nAC1009/);
  assert.equal(entityCount(dxf, 'ELLIPSE'), 0);
  assert.ok(entityCount(dxf, 'VERTEX') < 80, `təpə: ${entityCount(dxf, 'VERTEX')}`);
  const back = importDxf(dxf);
  assert.ok(Math.abs(back.width - 2000) < 0.1 && Math.abs(back.height - 666.666) < 0.1, `${back.width}×${back.height}`);
});

test('bulge yuvarlaqlaşdırma ilə təhrif olunmur', () => {
  const dxf = buildDxf({
    construction_type: 'polygon', side_lengths: [2000, 2000, 2000, 2000], angles: [90, 90, 90, 90],
    rounded_corners: true, corner_radius_mm: 700, filled: true, width_mm: 10,
  });
  const bulge = values(dxf, 42).find((b) => b !== 0);
  assert.ok(Math.abs(Math.abs(bulge) - Math.tan(Math.PI / 8)) < 1e-6, `bulge: ${bulge}`);
});

test('PLT qövsləri 0,1 mm dəqiqliklə çəkilir', () => {
  const points = pltPoints(buildPlt({
    construction_type: 'polygon', side_lengths: [2000, 2000, 2000, 2000], angles: [90, 90, 90, 90],
    rounded_corners: true, corner_radius_mm: 700, filled: true, width_mm: 10,
  }));
  // Sol alt küncün mərkəzi lövhə başlanğıcından (700; 700) məsafədədir.
  const center = { x: 700, y: 700 };
  const corner = points.filter((p) => p.x < 690 && p.y < 690);
  assert.ok(corner.length > 5);
  for (let i = 0; i + 1 < corner.length; i++) {
    const mid = { x: (corner[i].x + corner[i + 1].x) / 2, y: (corner[i].y + corner[i + 1].y) / 2 };
    if (Math.hypot(corner[i].x - corner[i + 1].x, corner[i].y - corner[i + 1].y) > 200) continue;
    assert.ok(700 - Math.hypot(mid.x - center.x, mid.y - center.y) < 0.1);
  }
});

test('bütün ixrac yolları eyni istiqamətdədir (ekran kimi Y yuxarı)', () => {
  const data = custom(triangle);
  const expected = [0, 0, 200];
  assert.deepEqual(values(buildDxf(data), 20), expected);
  assert.deepEqual(values(buildDxfMulti([{ data, transform: {} }], [], 0), 20), expected);
  assert.deepEqual(values(buildDrawDxf([{ points: triangle, closed: true }]), 20), expected);
});

test('çox fiqurda sürüşmə ekrandakı kimi tətbiq olunur', () => {
  const dxf = buildDxfMulti([{ data: custom(triangle), transform: { offsetY: 50 } }], [], 0);
  assert.deepEqual(values(dxf, 20), [50, 50, 250]);
});

test('DXF idxal və ixrac dövrü detalı güzgüləmir', () => {
  const imported = importDxf(buildDxf(custom(triangle)));
  const data = { construction_type: 'custom', custom_contour: imported.custom_contour, filled: true };
  assert.deepEqual(values(buildDxfMulti([{ data, transform: {} }], [], 0), 20), [-100, -100, 100]);
});

test('qövs işarəsi bütün yollarda eynidir', () => {
  const outer = [{ x: -200, y: -100 }, { x: 200, y: -100, bulge: 0.4 }, { x: 200, y: 100 }, { x: -200, y: 100 }];
  const data = custom(outer);
  const single = values(buildDxf(data), 42).filter(Boolean);
  assert.deepEqual(values(buildDxfMulti([{ data, transform: {} }], [], 0), 42).filter(Boolean), single);
  assert.deepEqual(values(buildDrawDxf([{ points: outer, closed: true }]), 42).filter(Boolean), single);
});

test('ixrac əhatəsi baxış rejiminə görə seçilir', () => {
  assert.equal(exportsAllFigures('model', 3), true);
  assert.equal(exportsAllFigures('all', 3), true);
  assert.equal(exportsAllFigures('active', 3), false);
  assert.equal(exportsAllFigures('pieces', 3), false);
  assert.equal(exportsAllFigures('model', 1), false);
});

test('çox fiqurda hər fiqurun öz deşikləri çıxır', () => {
  const square = [{ x: -100, y: -100 }, { x: 100, y: -100 }, { x: 100, y: 100 }, { x: -100, y: 100 }];
  const exportState = { addHoles: true, edgeOffset: 10, step: 50, diameter: 4 };
  const figures = [
    { data: custom(square), transform: {} },
    { data: custom(square), transform: { offsetX: 500 }, exportState },
  ];
  assert.ok(entityCount(buildDxfMulti(figures, [], 0), 'CIRCLE') > 0);
});

test('deşiyin tipi: kvadrat və altıbucaqlı DXF-də qapalı POLYLINE, dairə — CIRCLE', () => {
  const square = [{ x: -100, y: -100 }, { x: 100, y: -100 }, { x: 100, y: 100 }, { x: -100, y: 100 }];
  const es = (holeShape) => ({ addHoles: true, edgeOffset: 10, step: 50, diameter: 6, holeShape });
  const dxf = (shape) => buildDxfMulti([{ data: custom(square), transform: {}, exportState: es(shape) }], [], -1);
  const nCircle = entityCount(dxf('circle'), 'CIRCLE');
  assert.ok(nCircle > 0);
  for (const [shape, verts] of [['square', 4], ['hex', 6]]) {
    const text = dxf(shape);
    assert.equal(entityCount(text, 'CIRCLE'), 0, shape);
    // Xarici kontur + hər deşik bir POLYLINE.
    assert.equal(entityCount(text, 'POLYLINE'), 1 + nCircle, shape);
    assert.equal(entityCount(text, 'VERTEX'), 4 + verts * nCircle, shape);
  }
  // Kvadratın tərəfi = Ø: x koordinatları mərkəzdən ±3 mm.
  const xs = values(dxf('square'), 10).filter((x) => Math.abs(x) < 95 && Math.abs(x) > 80);
  assert.ok(xs.some((x) => Math.abs(Math.abs(x) - 87) < 1e-6 || Math.abs(Math.abs(x) - 93) < 1e-6), `xs ${xs.slice(0, 6)}`);
});

test('kəsiləndə qövs düz xəttə çevrilmir', () => {
  const outer = [{ x: -200, y: -100 }, { x: 200, y: -100, bulge: 0.4 }, { x: 200, y: 100 }, { x: -200, y: 100 }];
  const cut = { cutLines: [{ p1: { x: 0, y: -300 }, p2: { x: 0, y: 300 } }], gap: 0, pieceTransforms: [{}, {}] };
  const xs = values(buildDxf(custom(outer), [], cut), 10);
  // bulge 0,4 və 200 mm vətər: qövsün zirvəsi kənardan 40 mm uzaqdadır.
  assert.ok(Math.abs(Math.max(...xs) - 240) < 0.5, `maxX: ${Math.max(...xs)}`);
});

test('rəsmin PLT-si: qövslü kontur və dairə R12 DXF-dən plotter addımlarına düşür', () => {
  const plt = buildPltDraw([
    { points: [{ x: 0, y: 0 }, { x: 100, y: 0, bulge: 1 }, { x: 100, y: 100 }, { x: 0, y: 100 }], closed: true },
    { points: [{ x: 300, y: 50, bulge: 1 }, { x: 200, y: 50, bulge: 1 }], closed: true },
  ]);
  assert.match(plt, /^IN;/);
  const paths = plt.match(/PU/g) || [];
  assert.equal(paths.length, 2, 'iki kontur');
  const pts = pltPoints(plt);
  // Yarımdairə sağa 50 mm çıxır: x 150 mm-ə qədər (40 vahid/mm).
  assert.ok(Math.max(...pts.map((p) => p.x)) > 290, 'dairə və qövs çəkilib');
});

test('rəngləmə: tillər alətlər üzrə DXF laylarına (rəng 62) və PLT qələmlərinə düşür', () => {
  const sq = [{ x: 0, y: 0, tool: 't1' }, { x: 100, y: 0, tool: 't1' }, { x: 100, y: 100, tool: 't2' }, { x: 0, y: 100, tool: 't1' }];
  const dxf = buildDrawDxf([{ points: sq, closed: true }], { layers: { t2: 'laser gravur' } });
  assert.match(dxf, /\nPOLYLINE\n8\nCUT\n62\n1\n/);
  assert.match(dxf, /\nPOLYLINE\n8\nLASER_GRAVUR\n62\n5\n/);
  // Kəsim (t1) bir açıq zəncir: 3 til → 4 təpə; qravüra 1 til → 2 təpə.
  assert.equal(entityCount(dxf, 'POLYLINE'), 2);
  assert.equal(entityCount(dxf, 'VERTEX'), 6);
  const plt = buildPltDraw([{ points: sq, closed: true }]);
  assert.match(plt, /SP1;/);
  assert.match(plt, /SP2;/);
  // Rənglənməmiş kontur əvvəlki kimi bir qapalı polyline, lay 0.
  const plain = buildDrawDxf([{ points: sq.map(({ x, y }) => ({ x, y })), closed: true }]);
  assert.match(plain, /\nPOLYLINE\n8\n0\n66\n1\n/);
});

test('DXF rejimi: fiqur konturlarının alətləri, laylar və kəsim ardıcıllığı', () => {
  // Halqa: xarici dairə + daxili dairə (kəsik). Xarici — Резка, daxili — Гравировка.
  const ring = { construction_type: 'circle', ring_radius_mm: 100, width_mm: 30, side_lengths: [], angles: [], cut_tools: { outer: 't1', inner: 't2' } };
  cutTools.setToolPrefs({ order: ['t2', 't1', 't3', 't4', 't5', 't6'], innerFirst: true, layers: {} });
  const dxf = buildDxfMulti([{ data: ring, transform: {}, exportState: {} }], [], 0);
  const order = [...dxf.matchAll(/\n0\n(CIRCLE|POLYLINE)\n8\n([^\n]+)\n62\n(\d+)/g)].map((m) => m[2]);
  assert.deepEqual(order, ['ENGRAVE', 'CUT'], `ardıcıllıq: ${order}`);
  // Ardıcıllıq dəyişəndə fayl da dəyişir.
  cutTools.setToolPrefs({ order: ['t1', 't2', 't3', 't4', 't5', 't6'] });
  const dxf2 = buildDxf(ring, []);
  const order2 = [...dxf2.matchAll(/\n0\n(CIRCLE|POLYLINE)\n8\n([^\n]+)\n62\n(\d+)/g)].map((m) => m[2]);
  assert.deepEqual(order2, ['CUT', 'ENGRAVE']);
  // Alətsiz fiqur əvvəlki kimi (lay 0, rəng yoxdur).
  const plain = buildDxf({ ...ring, cut_tools: undefined }, []);
  assert.ok(!/\n62\n/.test(plain.split('ENTITIES')[1]));
  // Lay cədvəli (TABLES → LAYER): istifadə olunan bütün laylar rəngi ilə — FastView laylar siyahısını buradan götürür.
  assert.match(dxf, /\n2\nTABLES\n/);
  assert.match(dxf, /\n0\nLAYER\n2\nCUT\n70\n0\n62\n1\n/);
  assert.match(dxf, /\n0\nLAYER\n2\nENGRAVE\n70\n0\n62\n5\n/);
  assert.match(plain, /\n0\nLAYER\n2\n0\n/);
});

test('DXF: fiqurun tilləri öz alətləri ilə — lay və rəng 62 (rəngli DXF)', () => {
  const outer = [
    { x: -50, y: -50, tool: 't1' }, { x: 50, y: -50, tool: 't2' }, { x: 50, y: 50, tool: 't2' }, { x: -50, y: 50, tool: 't1' },
  ];
  const fig = { data: { construction_type: 'custom', custom_contour: { polygons: [{ outer, holes: [] }] } }, transform: { offsetX: 0, offsetY: 0, angle: 0 }, exportState: {} };
  const dxf = buildDxfMulti([fig], [], 0);
  assert.match(dxf, /\n8\nCUT\n/, 'kəsim layı');
  assert.match(dxf, /\n8\nENGRAVE\n/, 'qravüra layı');
  assert.match(dxf, /\n62\n5\n/, 'qravüra rəngi 5');
  // Tək fiqur (buildDxf) da rəngli yazılır.
  const one = buildDxf(fig.data, []);
  assert.match(one, /\n8\nENGRAVE\n/);
  // PLT həmin DXF-dən qələmlə.
  const plt = buildPlt(fig.data, []);
  assert.match(plt, /SP2/);
});

test('DXF/PLT: çoxrəngli model — hər rəng öz layında və öz qələmi ilə', () => {
  const sq = (x, color) => ({ data: { construction_type: 'custom', custom_contour: { polygons: [{ outer: [{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 10 }, { x: -10, y: 10 }], holes: [] }] } }, transform: { offsetX: x, offsetY: 0, angle: 0 }, exportState: {}, color });
  const dxf = buildDxfMulti([sq(0, '#ef4444'), sq(50, '#22c55e'), sq(100, null)], [], 0);
  assert.match(dxf, /\n8\nCOL_RED\n/);
  assert.match(dxf, /\n8\nCOL_GREEN\n/);
  assert.match(dxf, /\n8\nCOL_BLUE\n/, 'rəngsiz — susmaya görə mavi');
  assert.match(dxf, /\n62\n1\n/); assert.match(dxf, /\n62\n3\n/);
  const plt = buildPltMulti([sq(0, '#ef4444'), sq(50, '#22c55e'), sq(100, null)], [], 0);
  assert.match(plt, /SP1;/); assert.match(plt, /SP2;/); assert.match(plt, /SP3;/);
  // Rənglənmiş fiqur bir rəngdə də öz layında; rəngsiz fiqurlar — lay 0.
  const one = buildDxfMulti([sq(0, '#ef4444'), sq(50, '#ef4444')], [], 0);
  assert.match(one, /\n8\nCOL_RED\n62\n1\n/);
  const plain = buildDxfMulti([sq(0, null), sq(50, null)], [], 0);
  assert.doesNotMatch(plain, /COL_/);
  // Tək fiqur (buildDxf): rəng splitOpts.color ilə gəlir.
  const single = buildDxf(sq(0).data, [{ cx: 0, cy: 0, r: 2 }], { color: '#22c55e' }).split('ENTITIES')[1];
  assert.match(single, /\n8\nCOL_GREEN\n62\n3\n/);
  assert.match(single, /\n0\nCIRCLE\n8\nHOLES\n62\n1\n/, 'deşiklər yenə HOLES');
  // Rəsm: rəngli obyektlər.
  const obj = (x, color) => ({ id: String(x), closed: true, color, points: [{ x, y: 0 }, { x: x + 10, y: 0 }, { x: x + 10, y: 10 }, { x, y: 10 }] });
  const d2 = buildDrawDxf([obj(0, '#ef4444'), obj(20, '#a855f7')]);
  assert.match(d2, /\n8\nCOL_RED\n/); assert.match(d2, /\n8\nCOL_PURPLE\n/);
  const p2 = buildPltDraw([obj(0, '#ef4444'), obj(20, '#a855f7')]);
  assert.match(p2, /SP1;/); assert.match(p2, /SP2;/);
});

test('DXF: avtomatik deşiklər — ayrıca HOLES layı, qırmızı (62=1)', () => {
  const rect = { construction_type: 'custom', custom_contour: { polygons: [{ outer: [{ x: -50, y: -50 }, { x: 50, y: -50 }, { x: 50, y: 50 }, { x: -50, y: 50 }], holes: [] }] } };
  const holes = [{ cx: -40, cy: -40, r: 2 }, { cx: 40, cy: 40, r: 2 }];
  const one = buildDxf(rect, holes);
  const ents = one.split('ENTITIES')[1];
  assert.equal((ents.match(/\n0\nCIRCLE\n8\nHOLES\n62\n1\n/g) || []).length, 2, 'iki deşik HOLES layında, qırmızı');
  assert.match(one, /\n0\nLAYER\n2\nHOLES\n70\n0\n62\n1\n/, 'lay cədvəlində HOLES');
  // Bir neçə fiqur (rəngli model) — deşiklər yenə HOLES-da, rəng layına düşmür.
  const f = (x, color) => ({ data: rect, transform: { offsetX: x, offsetY: 0, angle: 0 }, exportState: {}, color });
  const multi = buildDxfMulti([f(0, '#ef4444'), f(200, '#22c55e')], holes, 0).split('ENTITIES')[1];
  assert.match(multi, /\n0\nCIRCLE\n8\nHOLES\n62\n1\n/);
  // Deşiklərə alət verilibsə — alət layı üstündür.
  const tooled = buildDxfMulti([{ ...f(0, null), data: { ...rect, cut_tools: { holes: 't2' } } }], holes, 0).split('ENTITIES')[1];
  assert.match(tooled, /\n0\nCIRCLE\n8\nENGRAVE\n62\n5\n/);
});

test('DXF R12 tam quruluş: HEADER (EXTMIN/EXTMAX) → TABLES (hamısı) → BLOCKS → ENTITIES (RDWorks üçün)', () => {
  const rect = { construction_type: 'custom', custom_contour: { polygons: [{ outer: [{ x: 100, y: 50 }, { x: 300, y: 50 }, { x: 300, y: 150 }, { x: 100, y: 150 }], holes: [] }] } };
  const dxf = buildDxf(rect, [{ cx: 200, cy: 100, r: 10 }]);
  const order = ['HEADER', 'TABLES', 'BLOCKS', 'ENTITIES'].map((n) => dxf.indexOf(`\n2\n${n}\n`));
  assert.ok(order.every((x, i) => x > (i ? order[i - 1] : -2)), `bölmələrin sırası: ${order}`);
  for (const t of ['VPORT', 'LTYPE', 'LAYER', 'STYLE', 'VIEW', 'UCS', 'APPID', 'DIMSTYLE']) assert.match(dxf, new RegExp(`\\n0\\nTABLE\\n2\\n${t}\\n`), t);
  assert.match(dxf, /\$EXTMIN\n10\n100\n20\n50\n/);
  assert.match(dxf, /\$EXTMAX\n10\n300\n20\n150\n/);
  assert.ok(dxf.endsWith('0\nEOF\n'));
  // Öz idxalımız oxuyur.
  assert.ok(importDxf(dxf).custom_contour.polygons.length >= 1);
});

test('körpücüklər: qonşu detallar N enində zolaqla bir ümumi kontur olur', () => {
  cutTools.setToolPrefs({ order: ['t1', 't2', 't3', 't4', 't5', 't6'], innerFirst: true, layers: {} });
  const rect = (x, y) => ({ data: custom([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }]), transform: { offsetX: x, offsetY: y }, exportState: { bridges: { count: 1, width: 0.5, gap: 2 } } });
  // Üç detal bir sırada, zazor 2: iki körpücük, DXF-də bir qapalı kontur.
  const row = [rect(0, 0), rect(102, 0), rect(204, 0)];
  const net = computeBridges(row);
  assert.equal(net.list.length, 2);
  // Zolağın eni 0,5, uzunluğu zazor qədər.
  const [a1, b1, b2, a2] = net.list[0].quad;
  assert.ok(Math.abs(Math.hypot(a2.x - a1.x, a2.y - a1.y) - 0.5) < 1e-6);
  assert.ok(Math.abs(Math.hypot(b1.x - a1.x, b1.y - a1.y) - 2) < 1e-6);
  assert.ok(Math.abs(Math.hypot(b2.x - a2.x, b2.y - a2.y) - 2) < 1e-6);
  const dxf = entitiesOnly(buildDxfMulti(row, [], 0));
  assert.equal(entityCount(dxf, 'POLYLINE'), 1, 'bir ümumi kontur');
  assert.match(dxf, /\n70\n1\n/, 'qapalı');
  // 2×2 tor, hər detala 1: hamısını bir yerə bağlamaq üçün 3 körpücük, bir kontur.
  const grid = [rect(0, 0), rect(102, 0), rect(0, 52), rect(102, 52)];
  assert.equal(computeBridges(grid).list.length, 3);
  const g2 = entitiesOnly(buildDxfMulti(grid, [], 0));
  assert.equal(entityCount(g2, 'POLYLINE'), 1);
  // Hər detala 2 — müxtəlif tərəflərdən (bir tərəfdə iki yox).
  const two = grid.map((f) => ({ ...f, exportState: { bridges: { count: 2, width: 0.5, gap: 2 } } }));
  const net2 = computeBridges(two);
  assert.equal(net2.list.length, 4);
  const sides = (i) => net2.list.filter((b) => b.ia === i || b.ib === i).map((b) => { const p = b.ia === i ? b.quad[0] : b.quad[1]; const f = two[i].transform; return Math.abs(p.x - f.offsetX) < 1e-6 || Math.abs(p.x - f.offsetX - 100) < 1e-6 ? 'x' : 'y'; });
  for (let i = 0; i < 4; i++) assert.deepEqual(sides(i).sort(), ['x', 'y'], `detal ${i}: ${sides(i)}`);
  // Əsas («все + основа»): tək detal çərçivəyə müxtəlif tərəflərdən bağlanır.
  const frame = { data: custom([{ x: -2, y: -2 }, { x: 102, y: -2 }, { x: 102, y: 300 }, { x: -2, y: 300 }]), transform: {}, exportState: { bridges: { count: 2, width: 0.5, gap: 2, frame: true } } };
  const lone = { ...rect(0, 0), exportState: { bridges: { count: 2, width: 0.5, gap: 2 } } };
  const nf = computeBridges([frame, lone]);
  assert.equal(nf.list.length, 2);
  const fd = entitiesOnly(buildDxfMulti([frame, lone], [], 0));
  // İki körpücük: ümumi kontur + aralarda qalan cib (ikisi də qapalı).
  assert.equal(entityCount(fd, 'POLYLINE'), 2);
  assert.equal((fd.match(/\n70\n1\n/g) || []).length, 2);
  // Uzaq detal körpücüksüz, öz konturu ilə qalır.
  const far = entitiesOnly(buildDxfMulti([...row, rect(500, 0)], [], 0));
  assert.equal(entityCount(far, 'POLYLINE'), 2);
  // Dairələr: qövslər qövs qalır, CIRCLE yox, bir kontur.
  const disc = (x) => ({ data: { construction_type: 'circle', ring_radius_mm: 50, width_mm: 0, side_lengths: [], angles: [] }, transform: { offsetX: x, offsetY: 0 }, exportState: { bridges: { count: 1, width: 0.5, gap: 2 } } });
  const dd = entitiesOnly(buildDxfMulti([disc(0), disc(102)], [], 0));
  assert.equal(entityCount(dd, 'CIRCLE'), 0);
  assert.equal(entityCount(dd, 'POLYLINE'), 1);
  assert.match(dd, /\n42\n/);
  // Körpücüksüz — əvvəlki kimi.
  const plain = row.map((f) => ({ ...f, exportState: {} }));
  assert.equal(entityCount(entitiesOnly(buildDxfMulti(plain, [], 0)), 'POLYLINE'), 3);
  // PLT həmin DXF-dən.
  assert.match(buildPltMulti(row, [], 0), /PD/);
  // Ümumi kontur fiqurun layında və rəngində (rəngli fiqur, alət).
  const layers = (t) => [...t.matchAll(/\n0\nPOLYLINE\n8\n([^\n]+)\n(?:62\n(\d+)\n)?/g)].map((m) => `${m[1]}|${m[2] || ''}`);
  const red = row.map((f) => ({ ...f, color: '#ef4444' }));
  const redPlain = layers(entitiesOnly(buildDxfMulti(red.map((f) => ({ ...f, exportState: {} })), [], 0)));
  const redBr = layers(entitiesOnly(buildDxfMulti(red, [], 0)));
  assert.equal(redBr.length, 1);
  assert.equal(redBr[0], redPlain[0]);
  assert.match(redBr[0], /^COL_/);
  const tooled = row.map((f) => ({ ...f, data: { ...f.data, cut_tools: { outer: 't2' } } }));
  assert.deepEqual(layers(entitiesOnly(buildDxfMulti(tooled, [], 0))), ['ENGRAVE|5']);
});

test('номера деталей: трафаретные цифры без островков (середина 0/4/6/8/9 не выпадает)', () => {
  for (const d of '0123456789') {
    const ps = stencilTextPaths(d, 0, 0, 100);
    assert.ok(ps.length >= 1, d);
    // Растр: рез шириной 1 мм — стена; всё остальное должно быть достижимо снаружи.
    const N = 140, off = 70, grid = new Uint8Array(N * N);
    const near = (x, y) => ps.some((p) => p.some((a, i) => {
      if (!i) return false;
      const b = p[i - 1], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L));
      return Math.hypot(x - a.x - t * dx, y - a.y - t * dy) < 1;
    }));
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (near(i - off, j - off)) grid[j * N + i] = 1;
    const st = [0]; grid[0] = 2;
    while (st.length) {
      const k = st.pop(), i = k % N, j = (k / N) | 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
        const q = jj * N + ii;
        if (grid[q] === 0) { grid[q] = 2; st.push(q); }
      }
    }
    assert.equal(grid.filter((v) => v === 0).length, 0, `островок у цифры ${d}`);
  }
});

test('номера деталей: DXF — слой NUMBERS, открытые полилинии, перед контуром; PLT — перо 2', () => {
  const fig = { data: { construction_type: 'polygon', faces: 4, side_lengths: [200, 100, 200, 100], angles: [90, 90, 90, 90], filled: true }, transform: {}, exportState: {} };
  const base = buildDxfMulti([fig], [], 0);
  const dxf = withNumbers(base, [{ text: '18', x: 50, y: 30, size: 20 }]);
  assert.ok(dxf.includes(`8\n${NUMBERS_LAYER}\n62\n5\n`));
  const ent = dxf.slice(dxf.indexOf('2\nENTITIES'));
  assert.ok(ent.indexOf(NUMBERS_LAYER) < ent.indexOf('8\n0\n'), 'номера раньше контура');
  // Таблица слоёв знает NUMBERS.
  assert.ok(/2\nLAYER\n[\s\S]*NUMBERS/.test(dxf));
  // Без номеров файл не меняется.
  assert.equal(withNumbers(base, []), base);
  const plt = buildPltMulti([fig], [], 0, { numbers: [{ text: '8', x: 50, y: 30, size: 20 }] });
  assert.ok(plt.includes('SP2'));
});

test('Трафарет: «9.» — точка отдельным кольцом справа от девятки', () => {
  const a = stencilTextPaths('9', 0, 0, 100), b = stencilTextPaths('9.', 0, 0, 100);
  assert.equal(b.length, a.length + 1);
  const dot = b[b.length - 1];
  const maxX9 = Math.max(...b.slice(0, -1).flat().map((p) => p.x));
  assert.ok(Math.min(...dot.map((p) => p.x)) > maxX9, 'точка правее цифры');
  assert.ok(Math.max(...dot.map((p) => p.y)) < -30, 'точка внизу');
});
