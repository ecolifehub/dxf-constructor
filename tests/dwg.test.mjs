// DWG idxalı: fayl testin özündə yazılır (DwgWriter), sonra saytın kodu ilə oxunur.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import * as cad from '@node-projects/acad-ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'dwg-tests', 'bundle.mjs');
await build({
  stdin: { contents: `
    export { importDwg, importCadFile } from '@/lib/importDwg';
    export { importDxf } from '@/lib/importDxf';
    export { splineSamples } from '@/lib/cadSpline';
  `, resolveDir: root },
  bundle: true, format: 'esm', platform: 'node', outfile, external: ['@node-projects/acad-ts'], alias: { '@': path.join(root, 'src') }, logLevel: 'error',
});
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const g = await import(pathToFileURL(outfile));

const xyz = (x, y, z = 0) => new cad.XYZ(x, y, z);
const line = (x1, y1, x2, y2) => new cad.Line(xyz(x1, y1), xyz(x2, y2));
const rect = (x, y, w, h, bulge = 0) => {
  const p = new cad.LwPolyline([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => new cad.LwPolylineVertex(new cad.XY(a, b))));
  p.vertices[1].bulge = bulge;
  p.isClosed = true;
  return p;
};
function dwg(fill, { units = 4, version = cad.ACadVersion.AC1032 } = {}) {
  const doc = new cad.CadDocument();
  doc.header.version = version;
  doc.header.insUnits = units;
  fill(doc, (e) => doc.modelSpace.entities.add(e));
  const bytes = cad.DwgWriter.writeToBuffer(doc);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

for (const version of ['AC1015', 'AC1018', 'AC1024', 'AC1032']) {
  test(`DWG ${version}: qapalı kontur fiqur, içəridəki dairə kəsik olur`, async () => {
    const r = await g.importDwg(dwg((doc, add) => { add(rect(0, 0, 200, 100)); add(new cad.Circle(xyz(50, 50), 20)); }, { version: cad.ACadVersion[version] }));
    assert.ok(!r.open, r.reason);
    near(r.width, 200); near(r.height, 100);
    assert.equal(r.custom_contour.polygons.length, 1);
    assert.equal(r.custom_contour.polygons[0].holes.length, 1);
  });
}

test('DWG: vahid (düym), blok, güzgülənmiş blok, açıq xətlər «Rəsm»-ə', async () => {
  const inch = await g.importDwg(dwg((doc, add) => add(rect(0, 0, 10, 5)), { units: 1 }));
  near(inch.width, 254); near(inch.height, 127);

  const file = dwg((doc, add) => {
    const block = new cad.BlockRecord('Detal');
    doc.blockRecords.add(block);
    block.entities.add(rect(0, 0, 40, 20, 1));
    const a = new cad.Insert(block); a.insertPoint = xyz(100, 0); add(a);
    const b = new cad.Insert(block); b.insertPoint = xyz(0, 0); b.xScale = -1; add(b);
  });
  const r = await g.importDwg(file);
  // Sağdakı: 100…150 (yarımdairə R10 çölə), güzgü: −50…0.
  near(r.width, 200); near(r.height, 20);
  assert.equal(r.custom_contour.polygons.length, 2);

  const open = await g.importDwg(dwg((doc, add) => { add(line(0, 0, 100, 0)); add(line(100, 0, 100, 50)); }));
  assert.equal(open.open, true);
  assert.equal(open.openCount, 1);
});

test('DWG: gizli lay, yazı və 3D buraxılır və hesabatda göstərilir', async () => {
  const r = await g.importDwg(dwg((doc, add) => {
    const off = new cad.Layer('gizli'); off.isOn = false; doc.layers.add(off);
    add(rect(0, 0, 100, 100));
    const hidden = rect(500, 0, 100, 100); hidden.layer = off; add(hidden);
    add(new cad.Line(xyz(0, 0, 0), xyz(10, 0, 300)));
    const text = new cad.TextEntity(); text.value = 'A'; text.height = 5; add(text);
  }));
  near(r.width, 100);
  assert.match(r.skipped, /: 1/);
  assert.match(r.skipped, /TEXT: 1/);
  assert.match(r.skipped, /LINE: 1/);
});

test('DWG: zədəli, boş və .dwg adlı DXF', async () => {
  const enc = (s) => new TextEncoder().encode(s).buffer;
  await assert.rejects(g.importDwg(enc('salam')), /DWG/);
  await assert.rejects(g.importDwg(enc('AC1032' + '\0'.repeat(400))), /2018/);
  await assert.rejects(g.importDwg(dwg(() => {})), /DWG/);
  const dxf = '0\nSECTION\n2\nENTITIES\n0\nCIRCLE\n10\n0\n20\n0\n40\n25\n0\nENDSEC\n0\nEOF\n';
  const r = await g.importCadFile(new File([dxf], 'plan.DWG'));
  near(r.width, 50, 1e-3);
});

const dxfOf = (e) => `0\nSECTION\n2\nENTITIES\n${e}0\nENDSEC\n0\nEOF\n`;
const codes = (type, list) => `0\n${type}\n` + list.map(([c, v]) => `${c}\n${v}\n`).join('');

test('SPLINE: çevrə (rasional) dəqiq oxunur, qövslərlə gedir', () => {
  // Dairə R50 — 9 nöqtəli rasional kvadratik NURBS.
  const w = Math.SQRT1_2, P = [[1, 0, 1], [1, 1, w], [0, 1, 1], [-1, 1, w], [-1, 0, 1], [-1, -1, w], [0, -1, 1], [1, -1, w], [1, 0, 1]];
  const list = [[70, 12], [71, 2], ...[0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4].map((k) => [40, k]), ...P.map((p) => [41, p[2]]), ...P.flatMap((p) => [[10, p[0] * 50], [20, p[1] * 50]])];
  const r = g.importDxf(dxfOf(codes('SPLINE', list)));
  assert.ok(!r.open, r.reason);
  near(r.width, 100, 0.05); near(r.height, 100, 0.05);
  // Yarısı — açıq: «Rəsm»-də qövslər, sıx nöqtələr yox.
  const half = g.importDxf(dxfOf(codes('SPLINE', [[70, 8], [71, 2], ...[0, 0, 0, 1, 1, 2, 2, 2].map((k) => [40, k]), ...P.slice(0, 5).map((p) => [41, p[2]]), ...P.slice(0, 5).flatMap((p) => [[10, p[0] * 50], [20, p[1] * 50]])])));
  assert.equal(half.open, true);
  const pts = half.drawPaths[0].points;
  assert.ok(pts.length <= 6 && pts.some((p) => p.bulge), `nöqtə: ${pts.length}`);
  near(Math.abs(pts.reduce((s, p) => s + 4 * Math.atan(p.bulge || 0), 0)), Math.PI, 0.02);
});

test('SPLINE yalnız keçid nöqtələri ilə (AutoCAD 2013+): nöqtələrdən və toxunandan keçir', () => {
  // AutoCAD-ın öz idarə nöqtələri ilə yoxlanmış əyri.
  const fit = [[250.4588, 17.426], [259.2246, 27.2875]], ctrl = [[250.4588, 17.426], [254.7138, 28.255], [259.388, 17.5031], [259.2246, 27.2875]];
  const e = { type: 'SPLINE', values: [[71, 3], ...fit.flatMap(([x, y]) => [[11, x], [21, y]]), [12, 12.764941], [22, 32.486872], [13, -0.490239], [23, 29.353149], ['knotParam', 2]] };
  const s = g.splineSamples(e).points;
  for (const [i, t] of [[0, 0], [Math.floor(s.length / 2), 0.5], [s.length - 1, 1]]) {
    const b = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    near(s[i].x, ctrl.reduce((q, p, k) => q + p[0] * b[k], 0), 1e-3);
    near(s[i].y, ctrl.reduce((q, p, k) => q + p[1] * b[k], 0), 1e-3);
  }
});

test('DXF: güzgülənmiş obyekt (normal −Z) yerində, tanınmayan tip idxalı dayandırmır', () => {
  const r = g.importDxf(dxfOf(codes('CIRCLE', [[10, 100], [20, 0], [40, 10], [210, 0], [220, 0], [230, -1]]) + codes('CIRCLE', [[10, 100], [20, 0], [40, 10]]) + codes('3DSOLID', [[8, 0]]) + codes('REGION', [[8, 0]])));
  // Mərkəzlər −100 və 100.
  near(r.width, 220, 1e-3);
  assert.match(r.skipped, /3DSOLID: 1, REGION: 1/);
  assert.throws(() => g.importDxf(dxfOf(codes('3DSOLID', [[8, 0]]))), /3DSOLID/);
});
