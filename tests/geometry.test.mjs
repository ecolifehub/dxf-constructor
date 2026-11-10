// Rəsm rejiminin həndəsəsi: CAD Trim, Boolean Union və qövslərin bərpası.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'geometry-tests', 'bundle.mjs');

await build({
  stdin: {
    contents: `
      export { trimAt } from '@/lib/drawTrim';
      export { unionDrawObjects } from '@/lib/shapeUnion';
      export { makeDrawObject, isCircleObject } from '@/lib/drawObjects';
      export { circleContour } from '@/lib/contourArcs';
      export { symmetricCuts, splitObjectsWithLines } from '@/lib/drawDividers';
      export { objectPolyline, figuresToObjects } from '@/lib/drawObjects';
      export { drawingToFigures, drawRegions } from '@/lib/drawToModel';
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

const g = await import(pathToFileURL(outfile).href);
const circle = (x, y, r) => g.makeDrawObject(g.circleContour(x, y, r), { closed: true });
const line = (x1, y1, x2, y2) => g.makeDrawObject([{ x: x1, y: y1 }, { x: x2, y: y2 }], { closed: false });
const round = (pts) => pts.map((p) => [Math.round(p.x) + 0, Math.round(p.y) + 0]);

const straight = (o) => !o.closed && o.points.length === 2 && !o.points.some((p) => p.bulge);
const sweepDeg = (o) => Math.abs(o.points.reduce((sum, p) => sum + 4 * Math.atan(p.bulge || 0), 0)) * 180 / Math.PI;

test('trim: dairənin içindəki xətt hissəsi kliklə silinir, qıraqlar qalır, dairə iki qövsə bölünür', () => {
  const objs = [circle(0, 0, 100), line(-500, 0, 500, 0)];
  const out = g.trimAt(objs, { x: 10, y: 1 }, 2);
  const lines = out.filter(straight).map((o) => round(o.points));
  assert.deepEqual(lines.sort(), [[[-500, 0], [-100, 0]], [[100, 0], [500, 0]]].sort());
  const arcs = out.filter((o) => !straight(o));
  assert.equal(arcs.length, 2, 'dairə kəsişmə nöqtələrində iki yarımdairəyə bölünür');
  for (const a of arcs) assert.ok(Math.abs(sweepDeg(a) - 180) < 0.5);
});

test('trim: iki kəsişən dairə dörd qövs verir, hər klik yalnız bir qövsü silir', () => {
  // Dairələrin kəsişmə nöqtələri (50, ±86.6).
  const two = () => [circle(0, 0, 100), circle(100, 0, 100)];
  // İlk klikdən sonra: 1-ci dairənin daxili qövsü 120°, 2-ci dairənin iki qövsü 120° və 240°.
  const first = g.trimAt(two(), { x: -100, y: 0 }, 2);
  assert.deepEqual(first.map((o) => Math.round(sweepDeg(o))).sort((a, b) => a - b), [120, 120, 240]);
  // 1-ci dairə tam silinəndə 2-ci dairənin qövsləri yenə bir qapalı kontur olur.
  const second = g.trimAt(first, { x: 100, y: 0 }, 2);
  assert.equal(second.length, 1);
  assert.ok(second[0].closed);
  assert.equal(g.trimAt(second, { x: 0, y: 0 }, 2).length, 0);
});

test('trim: iki dairənin daxili qövsləri silinəndə bir qapalı xarici kontur qalır', () => {
  let objs = [circle(0, 0, 250), circle(330, -80, 250)];
  objs = g.trimAt(objs, { x: 250, y: 0 }, 3);
  assert.equal(objs.length, 3);
  objs = g.trimAt(objs, { x: 80, y: -80 }, 3);
  assert.equal(objs.length, 1, 'iki xarici qövs bir obyektdir');
  const [outline] = objs;
  assert.ok(outline.closed, 'kontur qapalıdır');
  assert.ok(outline.points.every((p) => Number(p.bulge)), 'bütün tillər qövsdür');
  // Mərkəzlər arası d = 339.6: hər dairənin daxili qövsü 2·acos(d/2/250) = 94.45°, xarici 265.55°.
  const outer = 2 * (360 - 2 * Math.acos(Math.hypot(330, 80) / 2 / 250) * 180 / Math.PI);
  assert.ok(Math.abs(sweepDeg(outline) - outer) < 0.5, `xarici qövslərin cəmi: ${sweepDeg(outline)}°`);
});

test('trim: dairənin kliklənən qövsü silinir, qalan hissə qövs olaraq qalır', () => {
  const objs = [circle(0, 0, 100), line(-500, 0, 500, 0)];
  const out = g.trimAt(objs, { x: 0, y: 100 }, 2);
  const arc = out.find((o) => o.points.some((p) => p.bulge));
  assert.ok(arc && !arc.closed);
  assert.deepEqual(round(arc.points), [[-100, 0], [100, 0]]);
  assert.ok(Math.abs(arc.points[0].bulge - 1) < 1e-6, 'yarımdairə: bulge = 1');
});

test('trim: üç kəsişən dairədə daxili qövs silinir', () => {
  const objs = [circle(0, 0, 300), circle(300, 0, 300), circle(150, 260, 300)];
  // 1-ci dairənin -30° nöqtəsi 2-ci dairənin içindədir. Kəsişmələr: -60°, 0°, 60°, 120°.
  const click = { x: 300 * Math.cos(-Math.PI / 6), y: 300 * Math.sin(-Math.PI / 6) };
  const out = g.trimAt(objs, click, 2);
  // 1-ci dairə 4 kəsişmədə 4 qövsə bölünür, biri silinir (3 qalır); 2-ci və 3-cü
  // dairələr 1-ci ilə kəsişmə nöqtələrində ikiyə bölünür (2 + 2).
  assert.equal(out.length, 7);
  const total = out.reduce((sum, o) => sum + sweepDeg(o), 0);
  assert.ok(Math.abs(total - (300 + 360 + 360)) < 0.5, `yalnız -60°..0° arası silinir, cəmi: ${total}°`);
});

test('trim: heç nə ilə kəsişməyən xətt tam silinir, boş yerə klik heç nə etmir', () => {
  const objs = [line(0, 0, 100, 0), circle(500, 500, 50)];
  assert.equal(g.trimAt(objs, { x: 50, y: 0 }, 2).length, 1);
  assert.equal(g.trimAt(objs, { x: 50, y: 50 }, 2), null);
});

test('trim: dairəni kəsən xəttin içəridəki hissəsi kəsişmə nöqtələrinə qədər silinir', () => {
  const out = g.trimAt([circle(0, 0, 100), line(-200, 50, 200, 50)], { x: 0, y: 50 }, 2);
  const lines = out.filter(straight).map((o) => round(o.points));
  const x = Math.round(Math.sqrt(100 * 100 - 50 * 50));
  assert.deepEqual(lines.sort(), [[[-200, 50], [-x, 50]], [[x, 50], [200, 50]]].sort());
});

test('union: üç kəsişən dairə bir kontura birləşir, daxili xətlər yoxdur', () => {
  const objs = [circle(0, 0, 300), circle(300, 0, 300), circle(150, 260, 300)];
  const res = g.unionDrawObjects(objs, []);
  assert.equal(res.count, 1);
  assert.equal(res.objects.length, 1);
  const [outline] = res.objects;
  assert.ok(outline.closed);
  assert.equal(outline.points.length, 3, 'üç qövs');
  for (const p of outline.points) assert.ok(Math.abs(p.bulge) > 0.5);
});

test('union: seçilməyən obyektlərə toxunulmur, kəsişməyənlər ayrı qalır', () => {
  const far = circle(5000, 0, 100);
  const objs = [circle(0, 0, 100), circle(150, 0, 100), far, line(0, 500, 100, 500)];
  const res = g.unionDrawObjects(objs, [objs[0].id, objs[1].id]);
  assert.equal(res.count, 1);
  assert.ok(res.objects.includes(far));
  assert.equal(res.objects.length, 3);
  assert.equal(g.unionDrawObjects(objs, [objs[0].id]), null);
});

test('simmetrik bölmə kvadratın mərkəzindən keçir və 4 bərabər üçbucaq verir', () => {
  const sq = g.makeDrawObject([{ x: -100, y: -100 }, { x: 100, y: -100 }, { x: 100, y: 100 }, { x: -100, y: 100 }], { closed: true });
  const cuts = g.symmetricCuts(g.objectPolyline(sq), 'vertices', 4);
  for (const c of cuts) assert.deepEqual(round([c.p1]), [[0, 0]]);
  const pieces = g.splitObjectsWithLines([sq], cuts).filter((o) => o.closed);
  assert.equal(pieces.length, 4);
});

test('union: qövssüz iki kəsişən kvadrat bir L-şəkilli kontur verir', () => {
  const sq = (x, y) => g.makeDrawObject([{ x, y }, { x: x + 100, y }, { x: x + 100, y: y + 100 }, { x, y: y + 100 }], { closed: true });
  const res = g.unionDrawObjects([sq(0, 0), sq(50, 50)], []);
  assert.equal(res.count, 1);
  const [outline] = res.objects;
  assert.equal(outline.points.length, 8, 'səkkiz künc');
  assert.ok(outline.points.every((p) => !p.bulge));
});

test('modelə tətbiq: qapalı konturlar fiqur olur, daxili kontur deşikdir, açıq xətlər sayılır', () => {
  let seq = 0;
  const makeFigure = (data) => ({ id: ++seq, data: { ...data }, transform: { offsetX: 0, offsetY: 0, angle: 0 }, color: null });
  const objs = [circle(1000, 500, 300), circle(1000, 500, 100), circle(-800, 0, 50), line(0, 0, 100, 0)];
  const { figures } = g.drawingToFigures(objs, { baseData: { profile_type: 'rectangular', length: 1000 }, baseColor: '#2563eb', makeFigure });
  assert.equal(figures.length, 2, 'ayrıca xətt fiqur vermir');
  const big = figures.find((f) => f.transform.offsetX === 1000);
  assert.ok(big, 'fiqur rəsmdəki yerində qalır');
  assert.equal(big.transform.offsetY, 500);
  assert.equal(big.data.construction_type, 'custom');
  assert.equal(big.data.custom_contour.polygons[0].holes.length, 1, 'daxili dairə deşikdir');
  assert.equal(big.data.length, 1000, 'profil parametrləri saxlanır');
  assert.equal(big.color, '#2563eb');
  // Geri rəsmə: eyni yer və ölçü.
  const back = g.figuresToObjects(figures);
  const xs = back.flatMap((o) => g.objectPolyline(o).map((p) => p.x));
  assert.ok(Math.abs(Math.max(...xs) - 1300) < 1 && Math.abs(Math.min(...xs) + 850) < 1);
});

test('modelə tətbiq: bir dairənin daxili qövsü kəsiləndə iki sahə qalır — aypara və dairə', () => {
  let objs = [circle(0, 0, 100), circle(100, 0, 100)];
  objs = g.trimAt(objs, { x: 100, y: 0 }, 2);
  assert.ok(objs.every((o) => !o.closed), 'hamısı açıq qövslərdir');
  const regions = g.drawRegions(objs);
  assert.equal(regions.length, 2);
  const areas = regions.map((r) => {
    let a = 0;
    for (let i = 0; i < r.outer.length; i++) {
      const p = r.outer[i], q = r.outer[(i + 1) % r.outer.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) / 2;
  }).sort((a, b) => a - b);
  // Dairə: π·100² = 31416; aypara: dairə − lens (lens = 2·(r²·(π/3) − r²·sin(2π/3)/2) ≈ 12283).
  assert.ok(Math.abs(areas[1] - Math.PI * 1e4) < 150, `dairə sahəsi ${areas[1]}`);
  assert.ok(Math.abs(areas[0] - (Math.PI * 1e4 - 12283)) < 150, `aypara sahəsi ${areas[0]}`);
  assert.ok(regions.every((r) => !r.holes.length));
});

test('modelə tətbiq: dairəni kəsən xətt iki yarımdairə verir, kəsişməyən xətt nəzərə alınmır', () => {
  const regions = g.drawRegions([circle(0, 0, 100), line(-200, 0, 200, 0), line(500, 500, 600, 500)]);
  assert.equal(regions.length, 2);
});
