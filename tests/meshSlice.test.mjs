// Своя 3D-модель (STL/OBJ) → срезы: разбор файла, сечение, вложенные контуры, форма «mesh».
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'meshslice-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export { parseStl, parseObj, meshBounds, sliceLoops, loopsToRegions, encodeMesh, decodeMesh, meshKey } from '@/lib/meshSlice'; export { buildRibs, validateRibs, ribContour } from '@/lib/ribForm';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, external: ['three'], outfile, logLevel: 'error',
});
const M = await import(pathToFileURL(outfile).href);

// Куб 10×10×10 как текстовый STL.
function cubeStl(s = 10) {
  const p = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return 'solid c\n' + f.map((t) => ` facet normal 0 0 0\n  outer loop\n${t.map((i) => `   vertex ${p[i].join(' ')}\n`).join('')}  endloop\n endfacet\n`).join('') + 'endsolid c\n';
}
// Тор (труба с отверстием) как OBJ: вокруг оси Z, большой радиус R, малый r.
function torusMesh(R = 40, r = 10, nu = 48, nv = 24) {
  const v = []; const f = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = (2 * Math.PI * i) / nu, b = (2 * Math.PI * j) / nv;
    v.push([(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)]);
  }
  const id = (i, j) => (i % nu) * nv + (j % nv) + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { f.push([id(i, j), id(i + 1, j), id(i + 1, j + 1)]); f.push([id(i, j), id(i + 1, j + 1), id(i, j + 1)]); }
  return v.map((p) => `v ${p.join(' ')}`).join('\n') + '\n' + f.map((t) => `f ${t.join(' ')}`).join('\n') + '\n';
}
const area = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;

test('STL (текстовый и двоичный) и OBJ читаются, вершины свариваются', () => {
  const a = M.parseStl(new TextEncoder().encode(cubeStl()).buffer, 'c.stl');
  assert.equal(a.idx.length / 3, 12);
  assert.equal(a.verts.length / 3, 8);
  // двоичный
  const buf = new ArrayBuffer(84 + 50 * 12); const dv = new DataView(buf);
  dv.setUint32(80, 12, true);
  const text = cubeStl(); const nums = [...text.matchAll(/vertex (\S+) (\S+) (\S+)/g)].map((m) => [+m[1], +m[2], +m[3]]);
  nums.forEach((p, i) => p.forEach((x, k) => dv.setFloat32(84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12 + k * 4, x, true)));
  const b = M.parseStl(buf, 'b.stl');
  assert.equal(b.verts.length / 3, 8);
  const o = M.parseObj(torusMesh(), 't.obj');
  assert.equal(o.verts.length / 3, 48 * 24);
});

test('сечение куба — квадрат 10×10, сечение тора вдоль оси — кольцо (внешний контур + отверстие)', () => {
  const cube = M.parseStl(new TextEncoder().encode(cubeStl()).buffer);
  const loops = M.sliceLoops(cube, 0, 5);
  const reg = M.loopsToRegions(loops);
  assert.equal(reg.length, 1);
  assert.ok(Math.abs(area(reg[0].outer) - 100) < 0.01);
  const torus = M.parseObj(torusMesh());
  const rings = M.loopsToRegions(M.sliceLoops(torus, 2, 0));    // плоскость z=0: кольцо R−r…R+r
  assert.equal(rings.length, 1);
  assert.equal(rings[0].holes.length, 1);
  const out = area(rings[0].outer), hole = area(rings[0].holes[0]);
  assert.ok(Math.abs(out - Math.PI * 50 * 50) < 60 && Math.abs(hole - Math.PI * 30 * 30) < 60, `${out} ${hole}`);
  // Вертикальный срез через ось: две отдельные области (две стороны трубы)
  const two = M.loopsToRegions(M.sliceLoops(torus, 1, 0));
  assert.equal(two.length, 2);
});

test('форма mesh: стоячие панели из куба, слои из тора, проверка параметров', () => {
  const cube = M.parseStl(new TextEncoder().encode(cubeStl()).buffer);
  const v = { S: 100, n: 5, t: 6, up: 3, dir: 1 };
  assert.match(M.validateRibs('mesh', v, {}), /STL/);
  assert.equal(M.validateRibs('mesh', v, { mesh: cube }), '');
  const { ribs, dims } = M.buildRibs('mesh', v, { mesh: cube });
  assert.equal(ribs.length, 5);
  assert.ok(ribs.every((r) => r.kind === 'A'));
  assert.deepEqual(ribs.map((r) => r.z), [0, 23.5, 47, 70.5, 94]);   // (100−6)/4 шаг
  assert.equal(ribs[0].height, 100);
  assert.deepEqual(dims, { L: 100, W: 100 });
  const torus = M.parseObj(torusMesh());
  const layers = M.buildRibs('mesh', { S: 160, n: 4, t: 4, up: 3, dir: 0 }, { mesh: torus });
  assert.ok(layers.ribs.every((r) => r.kind === 'R'));
  assert.ok(layers.ribs.length >= 3);
  assert.ok(layers.ribs.some((r) => r.holes.length === 1));       // середина тора — кольцо с отверстием
  const c = M.ribContour(layers.ribs[0]);
  assert.ok(c.outer.length >= 3);
  // слишком много срезов
  assert.match(M.validateRibs('mesh', { ...v, n: 100 }, { mesh: cube }), /перекрыв|üst-üstə/);
});

test('кодирование для библиотеки сохраняет сетку', () => {
  const m = M.parseObj(torusMesh());
  const back = M.decodeMesh(M.encodeMesh(m));
  assert.equal(back.verts.length, m.verts.length);
  assert.equal(back.idx.length, m.idx.length);
  assert.deepEqual([...back.idx.slice(0, 30)], [...m.idx.slice(0, 30)]);
  assert.equal(M.meshKey(back), M.meshKey(m));
});
