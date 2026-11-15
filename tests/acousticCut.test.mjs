// Раскрой акустики: развёртка коробки, пазы под сгиб, складывание в параллелепипед.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'acoustic-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export * from '@/lib/acousticCut';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile, logLevel: 'error',
});
const m = await import(pathToFileURL(outfile).href);
const base = { A: 400, B: 300, H: 200, t: 12, r: 1, lids: 2, vJoint: 'fold', lidHinge: 'fold', seam: 'miter', lidJoin: 'miter', passes: 2 };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('паз 90°: глубина t−r, линии на ±(t−r) от оси', () => {
  assert.equal(m.grooveOffset(12, 1), 11);
  const net = m.buildBoxNet(base);
  const g = net.lines.filter((l) => l.tool === 'vgroove' && l.hinge === 'W1-W2');
  assert.equal(g.length, 2);
  assert.deepEqual(g.map((l) => l.p1[0]).sort((a, b) => a - b), [389, 411]);
  assert.ok(g.every((l) => near(l.depth, 11)));
  assert.deepEqual(new Set(g.map(m.leanSide)), new Set(['L', 'R']));
});

test('развёртка: размеры ленты и крестовина крышек', () => {
  const net = m.buildBoxNet(base);
  assert.equal(net.width, 2 * 400 + 2 * 300);
  assert.equal(net.height, 200 + 2 * 300);
  assert.equal(net.pieces.length, 6);
});

test('собранная коробка: наружные грани лежат в параллелепипеде A×H×B', () => {
  for (const extra of [{}, { seam: 'butt' }, { vJoint: 'miter' }, { lidJoin: 'butt' }, { lids: 0 }]) {
    const v = { ...base, ...extra };
    const net = m.buildBoxNet(v);
    const M = m.foldMatrices(net, 1);
    for (const p of net.pieces) {
      const { bottom } = m.pieceSolid(p, v.t);
      for (const c of bottom) {
        const [x, y, z] = m.applyM(M[p.id], c);
        assert.ok(x > -1e-6 && x < v.A + 1e-6 && y > -1e-6 && y < v.H + 1e-6 && z > -1e-6 && z < v.B + 1e-6, `${p.id} ${JSON.stringify(extra)} (${x},${y},${z})`);
      }
    }
  }
});

test('шов замыкается: конец W4 совпадает с началом W1 (мitre) и касается внутренней грани (butt)', () => {
  let net = m.buildBoxNet({ ...base, lids: 0 });
  let M = m.foldMatrices(net, 1);
  const w4 = net.pieces.find((p) => p.id === 'W4').rect;
  let end = m.applyM(M.W4, [w4.x1, 0, 0]);
  assert.ok(near(end[0], 0, 1e-6) && near(end[2], 0, 1e-6));
  net = m.buildBoxNet({ ...base, lids: 0, seam: 'butt' });
  M = m.foldMatrices(net, 1);
  const r4 = net.pieces.find((p) => p.id === 'W4').rect;
  end = m.applyM(M.W4, [r4.x1, 0, 0]);
  assert.ok(near(end[0], 0, 1e-6) && near(end[2], base.t, 1e-6));
});

test('крышка, сложенная на W1, закрывает верх: углы сходятся со стенами', () => {
  const net = m.buildBoxNet(base);
  const M = m.foldMatrices(net, 1);
  const top = net.pieces.find((p) => p.id === 'TOP').rect;
  const c = m.applyM(M.TOP, [top.x1, top.y1, 0]);
  const w2 = net.pieces.find((p) => p.id === 'W2').rect;
  const c2 = m.applyM(M.W2, [w2.x1, w2.y1, 0]);
  assert.ok(near(c[0], base.A) && near(c[1], base.H) && near(c[2], base.B));
  assert.ok(near(c2[0], base.A) && near(c2[1], base.H) && near(c2[2], base.B));
});

test('прямой рез на открытых краях, косой — на стыках; открытая коробка без косых на верху', () => {
  const open = m.buildBoxNet({ ...base, lids: 0, seam: 'butt' });
  assert.equal(open.lines.filter((l) => l.tool === 'bevel').length, 0);
  assert.ok(open.lines.filter((l) => l.tool === 'straight').length >= 4);
  const closed = m.buildBoxNet(base);
  assert.ok(closed.lines.some((l) => l.tool === 'bevel'));
});

test('экспорт: слои по ножам, PLT с тремя перьями, метка', () => {
  const net = m.buildBoxNet(base);
  const dxf = m.buildCutDxf(net);
  assert.ok(dxf.includes('CUT_VGROOVE_90_L') && dxf.includes('CUT_BEVEL_45_R') && dxf.includes('ECOLIFE ACOUSTIC CUT'));
  assert.ok(dxf.endsWith('0\nEOF\n'));
  const plt = m.buildCutPlt(net);
  assert.ok(plt.includes('SP1;') && plt.includes('SP2;') && plt.includes('SP3;'));
  assert.equal(m.cutTable(net)[0].tool, 'vgroove');
});

test('проверка параметров', () => {
  assert.equal(m.validateBox(base), '');
  assert.ok(m.validateBox({ ...base, r: 12 }));
  assert.ok(m.validateBox({ ...base, A: 20 }));
});

const inBox = (net, v, k = 1) => {
  const M = m.foldMatrices(net, k);
  for (const p of net.pieces) for (const c of m.pieceSolid(p, v.t).bottom) {
    const [x, y, z] = m.applyM(M[p.id], c);
    assert.ok(x > -1e-6 && x < v.A + 1e-6 && y > -1e-6 && y < v.H + 1e-6 && z > -1e-6 && z < v.B + 1e-6, `${p.id} (${x},${y},${z})`);
  }
};

test('убранная грань: на открытых краях прямой рез, косых нет', () => {
  const v = { ...base, lids: 0, faces: { W1: true, W2: true, W3: true, W4: false, BOT: false, TOP: false }, seam: 'miter' };
  const net = m.buildBoxNet(v);
  assert.equal(net.pieces.length, 3);
  assert.equal(net.lines.filter((l) => l.tool === 'bevel').length, 0);
  inBox(net, v);
  // W3 края к убранной W4 — прямой рез
  assert.equal(net.pieces.find((p) => p.id === 'W3').edges.r.kind, 'straight');
  assert.equal(net.pieces.find((p) => p.id === 'W1').edges.l.kind, 'straight');
});

test('открытый край под заданным углом: косой рез со смещением t·tg(угол)', () => {
  const v = { ...base, lids: 0, rim: 'bevel', rimAngle: 30 };
  const net = m.buildBoxNet(v);
  const b = net.lines.filter((l) => l.tool === 'bevel' && l.angle === 30);
  assert.ok(b.length > 0);
  const w1 = net.pieces.find((p) => p.id === 'W1');
  assert.ok(Math.abs(w1.inset.t - 12 * Math.tan(Math.PI / 6)) < 1e-9);
  assert.ok(m.layerOf(b[0]).startsWith('CUT_BEVEL_30_'));
  assert.ok(m.validateBox({ ...v, rimAngle: 85 }));
});

test('убрана W2: полоса распадается на части, сборка всё равно в параллелепипеде', () => {
  const v = { ...base, faces: { W2: false } };
  const net = m.buildBoxNet(v);
  assert.equal(net.pieces.length, 5);
  inBox(net, v, 1);
  const rects = net.pieces.map((p) => p.rect);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    assert.ok(a.x1 <= b.x0 + 1e-6 || b.x1 <= a.x0 + 1e-6 || a.y1 <= b.y0 + 1e-6 || b.y1 <= a.y0 + 1e-6, `перекрытие ${i} ${j}`);
  }
});

test('отдельные панели под углом: нет пазов, все стыки усы, детали не пересекаются, сборка верна', () => {
  const v = { ...base, layout: 'separate' };
  const net = m.buildBoxNet(v);
  assert.equal(net.pieces.length, 6);
  assert.equal(net.lines.filter((l) => l.tool === 'vgroove').length, 0);
  assert.equal(net.hinges.length, 0);
  for (const p of net.pieces) assert.ok(['l', 'r', 'b', 't'].every((s) => p.edges[s].kind === 'miter'), p.id);
  // 6 деталей × 4 косых края
  assert.equal(net.lines.filter((l) => l.tool === 'bevel').length, 24);
  inBox(net, v, 1);
  const rects = net.pieces.map((p) => p.rect);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    assert.ok(a.x1 <= b.x0 + 1e-6 || b.x1 <= a.x0 + 1e-6 || a.y1 <= b.y0 + 1e-6 || b.y1 <= a.y0 + 1e-6);
  }
});

test('нужна хотя бы одна грань', () => {
  assert.ok(m.validateBox({ ...base, faces: { W1: false, W2: false, W3: false, W4: false, BOT: false, TOP: false } }));
});

// --- Ножи в рисовании ---
const tools = await (async () => {
  const out = path.join(root, 'node_modules', '.cache', 'acoustic-tests', 'tools.mjs');
  await build({
    stdin: { contents: "export * from '@/lib/cutTools'; export { buildDrawDxf } from '@/lib/exportDxf'; export { makeDrawObject } from '@/lib/drawObjects';", resolveDir: root },
    bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile: out, logLevel: 'error',
  });
  return import(pathToFileURL(out).href);
})();

test('нож: цвет и поля объекта, сброс на «обычный»', () => {
  const o = tools.makeDrawObject([{ x: 0, y: 0 }, { x: 100, y: 0 }], { closed: false });
  const g = tools.applyKnife(o, { tool: 'vgroove', t: 12, r: 1 });
  assert.equal(g.tool, 'vgroove'); assert.equal(g.d, 11); assert.equal(g.color, '#2563eb');
  const b = tools.applyKnife(g, { tool: 'bevel', angle: 30 });
  assert.equal(b.angle, 30); assert.equal(b.d, undefined);
  const plain = tools.applyKnife(b, { tool: '' });
  assert.equal(plain.tool, undefined); assert.equal(plain.color, null);
});

test('паз 90° по оси превращается в две линии ±d, наклон к оси', () => {
  const o = tools.applyKnife(tools.makeDrawObject([{ x: 100, y: 0 }, { x: 100, y: 200 }], { closed: false }), { tool: 'vgroove', t: 12, r: 1 });
  const e = tools.exportEntries([o]);
  assert.equal(e.length, 2);
  assert.deepEqual(e.map((x) => x.points[0].x).sort((a, b) => a - b), [89, 111]);
  assert.deepEqual(new Set(e.map((x) => x.layer)), new Set(['CUT_VGROOVE_90_L', 'CUT_VGROOVE_90_R']));
  // линия слева от оси (x=89) наклонена вправо по ходу вверх → «R»
  assert.equal(e.find((x) => x.points[0].x === 89).layer, 'CUT_VGROOVE_90_R');
});

test('косой рез замкнутого контура: сторона по обходу, угол в слое', () => {
  const sq = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]; // против часовой
  const o = tools.applyKnife(tools.makeDrawObject(sq, { closed: true }), { tool: 'bevel', angle: 30 });
  assert.equal(tools.exportEntries([o])[0].layer, 'CUT_BEVEL_30_R'); // «наружу» при обходе против часовой — справа
  assert.equal(tools.exportEntries([{ ...o, lean: 'in' }])[0].layer, 'CUT_BEVEL_30_L');
});

test('DXF рисунка: слои ножей и таблица слоёв; без ножей — как раньше (слой 0)', () => {
  const a = tools.applyKnife(tools.makeDrawObject([{ x: 0, y: 0 }, { x: 50, y: 0 }], { closed: false }), { tool: 'straight' });
  const dxf = tools.buildDrawDxf([a]);
  assert.ok(dxf.includes('CUT_STRAIGHT_90') && dxf.includes('LAYER'));
  const plain = tools.buildDrawDxf([tools.makeDrawObject([{ x: 0, y: 0 }, { x: 50, y: 0 }], { closed: false })]);
  assert.ok(!plain.includes('TABLES'));
});

test('развёртка → объекты рисования: контуры-справка, пазы одной осью', () => {
  const net = m.buildBoxNet(base);
  const specs = m.netToDrawSpecs(net);
  assert.equal(specs.filter((s) => s.knife.tool === 'ref').length, 6);
  const v = specs.filter((s) => s.knife.tool === 'vgroove');
  assert.equal(v.length, net.hinges.length);
  assert.ok(v.every((s) => Math.abs(tools.grooveD(s.knife.t, s.knife.r) - 11) < 1e-6));
  // ось W1-W2 на x=400
  assert.ok(v.some((s) => s.points.every((p) => Math.abs(p.x - 400) < 1e-6)));
});

test('метка тестового сайта: номер PR и цвет', async () => {
  const out = path.join(root, 'node_modules', '.cache', 'acoustic-tests', 'label.mjs');
  await build({ stdin: { contents: "export * from '@/lib/deployLabel';", resolveDir: root }, bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, define: { 'import.meta.env': '{}' }, outfile: out, logLevel: 'error' });
  const { deployLabel } = await import(pathToFileURL(out).href);
  assert.equal(deployLabel(''), null);
  assert.deepEqual(deployLabel('#20'), { text: '#20', color: '#2563eb' });
  assert.equal(deployLabel('#19').color, '#16a34a');
  assert.equal(deployLabel('#17').color, '#ea580c');
  assert.equal(deployLabel('TEST').color, '#2563eb');
});
