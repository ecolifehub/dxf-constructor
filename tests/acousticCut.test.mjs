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
