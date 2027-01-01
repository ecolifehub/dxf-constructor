// Своя 3D-модель (STL/OBJ) → срезы: разбор файла, сечение, вложенные контуры, форма «mesh».
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'meshslice-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export { parseStl, parseObj, parse3mf, meshBounds, sliceLoops, loopsToRegions, encodeMesh, decodeMesh, meshKey } from '@/lib/meshSlice'; export { buildRibs, validateRibs, ribContour } from '@/lib/ribForm';", resolveDir: root },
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

// ── 3MF ──
import { deflateRawSync } from 'node:zlib';
const zipOf = (files) => {
  const parts = [], central = [];
  let off = 0;
  for (const [name, str] of Object.entries(files)) {
    const nm = Buffer.from(name), raw = Buffer.from(str), comp = deflateRawSync(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    parts.push(lh, nm, comp);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, nm);
    off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  const all = Buffer.concat([...parts, cd, e]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength);
};
const CUBE3MF = (unit, build) => `<?xml version="1.0"?><model unit="${unit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>
<object id="1" type="model"><mesh><vertices>
<vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="10" y="10" z="0"/><vertex x="0" y="10" z="0"/>
<vertex x="0" y="0" z="10"/><vertex x="10" y="0" z="10"/><vertex x="10" y="10" z="10"/><vertex x="0" y="10" z="10"/></vertices><triangles>
<triangle v1="0" v2="2" v3="1"/><triangle v1="0" v2="3" v3="2"/><triangle v1="4" v2="5" v3="6"/><triangle v1="4" v2="6" v3="7"/>
<triangle v1="0" v2="1" v3="5"/><triangle v1="0" v2="5" v3="4"/><triangle v1="1" v2="2" v3="6"/><triangle v1="1" v2="6" v3="5"/>
<triangle v1="2" v2="3" v3="7"/><triangle v1="2" v2="7" v3="6"/><triangle v1="3" v2="0" v3="4"/><triangle v1="3" v2="4" v3="7"/></triangles></mesh></object>
<object id="2"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 100 0 0"/></components></object>
</resources><build>${build}</build></model>`;

test('3MF: ZIP + XML, единицы, компоненты и матрицы', async () => {
  const a = await M.parse3mf(zipOf({ '[Content_Types].xml': '<x/>', '3D/3dmodel.model': CUBE3MF('millimeter', '<item objectid="1"/>') }), 'c.3mf');
  assert.equal(a.idx.length / 3, 12);
  assert.deepEqual(M.meshBounds(a).size, [10, 10, 10]);
  const b = await M.parse3mf(zipOf({ '3D/3dmodel.model': CUBE3MF('centimeter', '<item objectid="2"/>') }), 'c.3mf');
  const bb = M.meshBounds(b);
  assert.deepEqual(bb.size, [100, 100, 100]);
  assert.equal(bb.min[0], 1000);                // сдвиг 100 см·… матрица в единицах модели: 100 см = 1000 мм
  const c = await M.parse3mf(zipOf({ '3D/3dmodel.model': CUBE3MF('millimeter', '<item objectid="1"/><item objectid="2"/>') }), 'c.3mf');
  assert.equal(c.idx.length / 3, 24);
  assert.equal(M.meshBounds(c).size[0], 110);
  await assert.rejects(() => M.parse3mf(new ArrayBuffer(40), 'x.3mf'), /ZIP|3MF/);
});

test('3MF режется как STL: куб даёт панели', async () => {
  const mesh = await M.parse3mf(zipOf({ '3D/3dmodel.model': CUBE3MF('millimeter', '<item objectid="1"/>') }), 'c.3mf');
  const loops = M.sliceLoops(mesh, 2, 5);
  assert.equal(loops.length, 1);
});

// Сфера (UV) как OBJ, центр в начале координат.
function sphereObj(R = 50, nu = 48, nv = 24) {
  const v = [[0, 0, R]]; const f = [];
  for (let j = 1; j < nv; j++) for (let i = 0; i < nu; i++) {
    const t = (Math.PI * j) / nv, a = (2 * Math.PI * i) / nu;
    v.push([R * Math.sin(t) * Math.cos(a), R * Math.sin(t) * Math.sin(a), R * Math.cos(t)]);
  }
  v.push([0, 0, -R]);
  const id = (j, i) => 2 + (j - 1) * nu + (i % nu);
  const S = v.length;
  for (let i = 0; i < nu; i++) f.push([1, id(1, i), id(1, i + 1)]);
  for (let j = 1; j < nv - 1; j++) for (let i = 0; i < nu; i++) { f.push([id(j, i), id(j + 1, i), id(j + 1, i + 1)]); f.push([id(j, i), id(j + 1, i + 1), id(j, i + 1)]); }
  for (let i = 0; i < nu; i++) f.push([S, id(nv - 1, i + 1), id(nv - 1, i)]);
  return v.map((p) => `v ${p.join(' ')}`).join('\n') + '\n' + f.map((t) => `f ${t.join(' ')}`).join('\n') + '\n';
}

test('вафельная сетка из своей модели: срезы в двух направлениях с пазами навстречу', () => {
  const mesh = M.parseObj(sphereObj(), 's.obj');
  const v = { S: 300, t: 6, up: 3, dir: 3, n: 5, nb: 4, fit: 0.3 };
  assert.equal(M.validateRibs('mesh', v, { mesh }), '');
  const out = M.buildRibs('mesh', v, { mesh });
  const A = out.ribs.filter((r) => r.kind === 'A'), B = out.ribs.filter((r) => r.kind === 'B');
  assert.equal(A.length, 5); assert.equal(B.length, 4);
  assert.equal(out.slots, 16);                                  // угловые пары за пределами шара пересечения не имеют
  assert.equal(out.slotFailed, 0);
  // На оси паза у продольного среза материал есть только снизу, у поперечного — только сверху.
  const runs = (rib, X) => { const ys = []; const ring = rib.outline; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if ((a.x > X) !== (b.x > X)) ys.push(a.y + ((X - a.x) * (b.y - a.y)) / (b.x - a.x)); } return ys.sort((p, q) => p - q); };
  const mid = A[2], cross = B[1];
  const xOnA = cross.x + v.t / 2, xOnB = mid.z + v.t / 2;
  const ra = runs(mid, xOnA), rb = runs(cross, xOnB);
  assert.equal(ra.length, 2); assert.equal(rb.length, 2);
  // Продольный срез внизу [низ, середина], поперечный вверху [середина, верх]: вместе — вся высота без наложения.
  assert.ok(Math.abs(ra[1] - rb[0]) < 0.6, `середины пазов совпадают: ${ra[1]} / ${rb[0]}`);
  assert.ok(ra[0] < ra[1] && rb[0] < rb[1]);
  // Ширина паза = толщина + допуск: рядом с осью (на полширины + 0,5 мм) материал снова на всю высоту.
  assert.equal(runs(mid, xOnA + v.t / 2 + 0.5).length, 2);
  assert.ok(runs(mid, xOnA + v.t / 2 + 0.5)[1] > ra[1] + 10);
  // Срезы перекрываются — ошибка.
  assert.notEqual(M.validateRibs('mesh', { ...v, nb: 60 }, { mesh }), '');
});
