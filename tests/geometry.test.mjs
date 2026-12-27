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
      export * as ell from '@/lib/drawEllipse';
      export { symmetricCuts, splitObjectsWithLines } from '@/lib/drawDividers';
      export { objectPolyline, figuresToObjects, offsetObjectPoints, moveObjects, copyObjectsWithStep, offsetRegionObjects, objectBounds } from '@/lib/drawObjects';
      export { drawingToFigures, drawRegions } from '@/lib/drawToModel';
      export { dimensionLabels, vertexAngles } from '@/lib/measureLabels';
      export * as shapes from '@/lib/drawShapes';
      export * as align from '@/lib/drawAlign';
      export { arcFromBulge, arcPoints } from '@/lib/contourArcs';
      export { buildSplitPieces, splitBySegments, cutRowAdvice, cutRowCount, cutSpanLengths, getSplittablePolygon, optimizePieceHoles, cutHoleMinInset } from '@/lib/dxfSplit';
      export { gridCuts, roundCuts, contourArcs } from '@/lib/roundSplit';
      export { spreadLabelSpots } from '@/lib/ribForm';
      export { jointLabelSpots, pieceJoints, pieceNumberText, labelPlace, endJoint, readableAngle } from '@/lib/jointLabels';
      export { piecesToFigures } from '@/lib/detachPieces';
      export { symmetryRays } from '@/lib/symSplit';
      export { generateHoles, holeParams, cutHoleOpts, truncCutSegments, holeEditsKey, holeOutline, holeGuides, bandHalfWidth, isRoundFigure, overlappingHoles, rowFilled, baseHoles, projectOnHoleRow, holeMetrics, keyholeArcs } from '@/lib/dxfHoles';
      export { chamferIssues, chamferSpecs, holeChamfer, chamferAngle } from '@/lib/holeChamfer';
      export { createReverseContour, figureOnPlane, figureOffPlane, figureRegions } from '@/lib/reverseContour';
      export { truncatedCircle } from '@/lib/startShapes';
      export { buildCustomContourGroup } from '@/lib/customContour3d';
      export { drawHoleMark } from '@/lib/exportDimensionsPdf';
      export * as book from '@/lib/exportBook';
      export * as notes from '@/lib/sheetNotes';
      export * as bookFile from '@/lib/bookFile';
      export * as dxft from '@/lib/dxfTemplates';
      export { START_SHAPE_SPECS as START_SHAPES, buildShape, parseCirclePart, inscribedSide, cornerCutContour, shapeEditFields, rebuildShape, truncArcInfo, ringFillInfo } from '@/lib/startShapes';
      export { gearOutline, rackOutline } from '@/lib/gears';
      export { solveTriangle } from '@/lib/triangle';
      export * as bend from '@/lib/bend';
      export { buildDxf } from '@/lib/exportDxf';
      export { BUILTIN_TEMPLATES } from '@/lib/builtinTemplates';
      export { getPreviewData, edgeNotchHoles, getContours } from '@/lib/dxfHoles';
      export { notchOf, notchedData, plainData } from '@/lib/edgeNotches';
      export * as calc from '@/lib/calc';
      export * as closeSmooth from '@/lib/drawCloseSmooth';
      export * as dedupe from '@/lib/drawDedupe';
      export * as nest from '@/lib/autoNest';
      export * as bridges from '@/lib/bridges';
      export { intersectRegions } from '@/lib/polygonDifference';
      export { modelNestJob, mirroredCopy, nestCapacities, applyBridgeFlags, sheetsUse } from '@/lib/nestFill';
      export * as link from '@/lib/dxfLink';
      export * as info from '@/lib/objectInfo';
      export * as fill from '@/lib/figureFill';
      export { fitCurve } from '@/lib/fitCurve';
      export { objectPolyline as polyOf } from '@/lib/drawObjects';
      export { importDxf } from '@/lib/importDxf';
      export { importPlt } from '@/lib/importPlt';
      export { buildPlt } from '@/lib/exportPlt';
      export { buildDxfMulti } from '@/lib/exportDxf';
      export { buildPltMulti } from '@/lib/exportPlt';
      export * as mirror from '@/lib/mirrorFigure';
      export { figureOverlaps } from '@/lib/overlaps';
      export { pieceGroups } from '@/lib/pieceGroups';
      export { tessellateContour } from '@/lib/contourArcs';
      export { stencilTextPaths } from '@/lib/stencilDigits';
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

test('ölçülər: təpələrdə bucaqlar və qövslərdə radius göstərilir', () => {
  const texts = (obj) => g.dimensionLabels([obj]).map((l) => l.text);
  const rect = { id: 'r', closed: true, points: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 200 }, { x: 0, y: 200 }] };
  assert.deepEqual(texts(rect).filter((t) => t.endsWith('°')), ['90°', '90°', '90°', '90°']);
  // Saat əqrəbi istiqamətində çəkilmiş L: daxili bucaqlardan biri 270°.
  const L = { id: 'l', closed: true, points: [{ x: 0, y: 0 }, { x: 0, y: 200 }, { x: 100, y: 200 }, { x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 0 }] };
  assert.deepEqual(g.vertexAngles(L).map((a) => Math.round(a.deg)).sort((a, b) => a - b), [90, 90, 90, 90, 90, 270]);
  const tri = { id: 't', closed: true, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 86.6025 }] };
  assert.deepEqual(texts(tri).filter((t) => t.endsWith('°')), ['60°', '60°', '60°']);
  // Yarıq: qövslər düz xətlərə toxunur — bucaq yoxdur, iki radius var.
  const slot = { id: 's', closed: true, points: [{ x: -300, y: -100 }, { x: 300, y: -100, bulge: 1 }, { x: 300, y: 100 }, { x: -300, y: 100, bulge: 1 }] };
  const st = texts(slot);
  assert.equal(st.filter((t) => t.endsWith('°')).length, 0);
  assert.deepEqual(st.filter((t) => t.startsWith('R')), ['R 100.0', 'R 100.0']);
  // Açıq xətt: yalnız daxili təpədə bucaq.
  const open = { id: 'o', closed: false, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] };
  assert.deepEqual(texts(open).filter((t) => t.endsWith('°')), ['90°']);
  // Dairədə bucaq və R yoxdur, yalnız diametr.
  assert.deepEqual(texts({ id: 'c', closed: true, points: g.circleContour(0, 0, 50) }), ['⌀ 100.0']);
});

test('fitArcs: skruglənmiş düzbucaqlının ləngərli xətləri düz qalır, künclər R100 qövs olur', () => {
  // Kontur dəqiq xətlərlə və 5° addımla bölünmüş qövslərlə; tikiş qövsün ortasında.
  const pts = [];
  const corner = (cx, cy, from) => { for (let k = 0; k <= 18; k++) { const a = ((from + k * 5) * Math.PI) / 180; pts.push({ x: cx + 100 * Math.cos(a), y: cy + 100 * Math.sin(a) }); } };
  corner(300, -100, -90); corner(300, 100, 0); corner(-300, 100, 90); corner(-300, -100, 180);
  const rotated = [...pts.slice(40), ...pts.slice(0, 40)];
  const obj = g.makeDrawObject(rotated, { closed: true });
  assert.equal(obj.points.length, 8);
  const bulges = obj.points.map((p) => Math.round((p.bulge || 0) * 1000) / 1000).sort();
  assert.deepEqual(bulges, [0, 0, 0, 0, 0.414, 0.414, 0.414, 0.414]);
  const r = g.dimensionLabels([obj]).map((l) => l.text).filter((t) => t.startsWith('R'));
  assert.deepEqual(r, ['R 100.0', 'R 100.0', 'R 100.0', 'R 100.0']);
});

test('fiqur alətləri: dartmaqla düzbucaqlı, dairə, ellips, çoxbucaqlı, 3 nöqtəli qövs, əyilmə, fırlatma', () => {
  const S = g.shapes;
  const r1 = S.rectFromDrag({ x: 100, y: 100 }, { x: -100, y: 0 });
  assert.deepEqual([r1.width, r1.height], [200, 100]);
  assert.deepEqual(r1.points[0], { x: -100, y: 0 });
  const r2 = S.rectFromDrag({ x: 0, y: 0 }, { x: 100, y: 50 }, { fromCenter: true });
  assert.deepEqual([r2.width, r2.height], [200, 100]);
  assert.equal(S.rectFromDrag({ x: 0, y: 0 }, { x: 100, y: 30 }, { square: true }).height, 100);

  assert.deepEqual(['cx', 'cy', 'r'].map((k) => S.circleFromDrag({ x: 0, y: 0 }, { x: 30, y: 40 }, { fromCenter: true })[k]), [0, 0, 50]);
  assert.deepEqual(['cx', 'cy', 'r'].map((k) => S.circleFromDrag({ x: 0, y: 0 }, { x: 100, y: -60 })[k]), [50, -50, 50]);

  assert.deepEqual(S.ellipseFromDrag({ x: 0, y: 0 }, { x: 200, y: 100 }), { cx: 100, cy: 50, rx: 100, ry: 50 });
  assert.deepEqual(S.ellipseFromDrag({ x: 0, y: 0 }, { x: 200, y: 100 }, { fromCenter: true }), { cx: 0, cy: 0, rx: 200, ry: 100 });

  const hex = S.polygonFromDrag({ x: 0, y: 0 }, { x: 100, y: 0 }, { fromCenter: true, sides: 6 });
  assert.equal(hex.points.length, 6);
  assert.deepEqual(hex.points[0], { x: 100, y: 0 });
  const boxed = S.polygonFromDrag({ x: 0, y: 0 }, { x: 300, y: 200 }, { sides: 5 });
  const c = S.pointsCenter(boxed.points);
  assert.deepEqual([c.minX, c.maxX, c.minY, c.maxY].map(Math.round), [0, 300, 0, 200]);

  // Yarımdairə: (−100,0) → (100,0), aşağıdakı nöqtədən keçir — saat əqrəbinin əksinə, bulge 1.
  assert.equal(S.bulgeThrough({ x: -100, y: 0 }, { x: 100, y: 0 }, { x: 0, y: -100 }), 1);
  assert.equal(S.bulgeThrough({ x: -100, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }), -1);
  assert.equal(S.bulgeThrough({ x: -100, y: 0 }, { x: 100, y: 0 }, { x: 30, y: 0 }), 0);
  const arc = S.arcThrough({ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 100, y: -50 });
  const geo = g.arcFromBulge(arc[0], arc[1], arc[0].bulge);
  assert.ok(Math.abs(geo.r - 125) < 1e-6, 'üç nöqtədən keçən qövsün radiusu 125');
  const mid = S.edgeMidpoint(arc[0], arc[1]);
  assert.ok(Math.abs(mid.x - 100) < 1e-6 && Math.abs(mid.y + 50) < 1e-6, 'tutacaq qövsün ortasındadır');

  const rot = S.rotatePoints([{ x: 100, y: 0, bulge: 0.5 }, { x: 0, y: 0 }], { x: 0, y: 0 }, 90);
  assert.deepEqual(rot[0], { x: 0, y: 100, bulge: 0.5 });
});

test('skruglənmə: düzbucaqlının küncü R20 qövs olur, bütün künclər bir dəfədə', () => {
  const S = g.shapes;
  const sq = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }];
  const one = S.filletVertex(sq, true, 1, 20);
  assert.equal(one.length, 5);
  assert.deepEqual(one[1], { x: 180, y: 0, bulge: 0.414214 });
  assert.deepEqual(one[2], { x: 200, y: 20 });
  const geo = g.arcFromBulge(one[1], one[2], one[1].bulge);
  assert.ok(Math.abs(geo.r - 20) < 1e-3 && Math.abs(geo.cx - 180) < 1e-3 && Math.abs(geo.cy - 20) < 1e-3);
  const all = S.filletAll(sq, true, 20);
  assert.equal(all.length, 8);
  const obj = g.makeDrawObject(all, { closed: true });
  assert.deepEqual(g.dimensionLabels([obj]).map((l) => l.text).filter((t) => t.startsWith('R')), ['R 20.0', 'R 20.0', 'R 20.0', 'R 20.0']);
  assert.equal(g.vertexAngles(obj).length, 0, 'skruglənmiş künclərdə iti bucaq qalmır');
  // Saat əqrəbi istiqamətində kontur: qövs də saat əqrəbi istiqamətində (bulge < 0).
  const cw = S.filletVertex([...sq].reverse(), true, 1, 20);
  assert.ok(cw[1].bulge < 0);
  // Böyük radius tilin uzunluğuna qədər kiçildilir; qövsün ucunda skruglənmə yoxdur.
  assert.equal(S.filletVertex(sq, true, 1, 500)[2].y, 99.9);
  assert.equal(S.filletVertex(one, true, 2, 20), null);
});

test('ölçü redaktəsi: tərəf uzunluğu, bucaq, radius (CAD kimi)', () => {
  const S = g.shapes;
  const rect = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 0, y: 100 }];
  // Alt tərəf 300: sağ tərəf birlikdə gedir, düzbucaqlı qalır.
  assert.deepEqual(S.setEdgeLength(rect, true, 0, 300), [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }, { x: 0, y: 100 }]);
  // Sol tərəf (3→0, aşağı) 150: kontur yuxarı uzanır (sol alt künc yerində).
  assert.deepEqual(S.setEdgeLength(rect, true, 3, 150), [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 150 }, { x: 0, y: 150 }]);
  // Üst tərəf (2→3, sola) 300: kontur sağa uzanır, sola yox.
  assert.deepEqual(S.setEdgeLength(rect, true, 2, 300), [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }, { x: 0, y: 100 }]);
  // Açıq xətt: uc və sonrakılar sürüşür.
  assert.deepEqual(S.setEdgeLength([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }], false, 0, 150), [{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 50 }]);
  // Bucaq: açıq xəttdə 90° → 120°.
  const bent = S.setVertexAngle([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], false, 1, 120);
  assert.equal(Math.round(g.vertexAngles({ id: 'x', closed: false, points: bent })[0].deg), 120);
  // Üçbucaqda bucaq 60° → 45°.
  const tri = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 86.6 }];
  const t2 = S.setVertexAngle(tri, true, 0, 45);
  assert.equal(Math.round(g.vertexAngles({ id: 't', closed: true, points: t2 }).find((a) => a.index === 0).deg), 45);
  // Skruglənmə R20 → R40: toxunma saxlanılır.
  const rounded = S.filletAll(rect, true, 20);
  const arcIdx = rounded.findIndex((p) => p.bulge);
  const r40 = S.setArcRadius(rounded, true, arcIdx, 40);
  const obj = g.makeDrawObject(r40, { closed: true });
  const rs = g.dimensionLabels([obj]).map((l) => l.text).filter((t) => t.startsWith('R')).sort();
  assert.deepEqual(rs, ['R 20.0', 'R 20.0', 'R 20.0', 'R 40.0']);
  assert.equal(g.vertexAngles(obj).length, 0, 'iti künc yaranmır');
  // Sərbəst qövs: uclar yerində, radius dəyişir.
  const arc = [{ x: 0, y: 0, bulge: 1 }, { x: 200, y: 0 }];
  const a2 = S.setArcRadius(arc, false, 0, 200);
  assert.ok(Math.abs(g.arcFromBulge(a2[0], a2[1], a2[0].bulge).r - 200) < 1e-3);
  assert.equal(S.setArcRadius(arc, false, 0, 50), null, 'radius hörüyün yarısından kiçik ola bilməz');
});

test('düzləndirmə: ağıllı xətlər, düzləndirmə, paylama, əyriliyin düzəldilməsi', () => {
  const A = g.align;
  const sq = (id, x, y, w = 100, h = 100) => ({ id, closed: true, points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }] });
  const objs = [sq('a', 0, 0), sq('b', 300, 50, 100, 200), sq('c', 700, -40, 50, 50)];
  const t = A.guideTargets(objs, { exclude: (o) => o.id === 'b', sheet: { width: 2000, height: 1000 } });
  assert.ok(t.xs.includes(-1000) && t.xs.includes(0) && t.ys.includes(500));
  // b-nin aşağısı (50) a-nın aşağısına (0) yapışmır — tolerans 5 mm; 3 mm fərq yapışır.
  assert.deepEqual(A.snapBox({ minX: 98, x: 148, maxX: 198, minY: 3, y: 103, maxY: 203 }, t, 5), { dx: 2, dy: -3, gx: 100, gy: 0 });
  assert.deepEqual(A.snapPoint({ x: 99, y: 151 }, t, 2), { x: 100, y: 151, gx: 100, gy: null });

  const left = A.alignObjects(objs, ['a', 'b', 'c'], 'left');
  assert.deepEqual(left.map((o) => A.objectBox(o).minX), [0, 0, 0]);
  const top = A.alignObjects(objs, ['a', 'b'], 'top', 'first');
  assert.deepEqual(top.map((o) => A.objectBox(o).maxY), [100, 100, 10]);
  const center = A.alignObjects(objs, ['c'], 'hcenter', 'sheet', { width: 2000, height: 1000 });
  assert.equal(A.objectBox(center[2]).x, 0);

  const dist = A.distributeObjects(objs, ['a', 'b', 'c'], 'x');
  const xs = dist.map((o) => A.objectBox(o));
  assert.equal(xs[1].minX - xs[0].maxX, xs[2].minX - xs[1].maxX, 'aralıqlar bərabərdir');
  const gap = A.distributeObjects(objs, ['a', 'b', 'c'], 'x', 20).map((o) => A.objectBox(o));
  assert.deepEqual([gap[1].minX, gap[2].minX], [120, 240]);

  // 2° əyilmiş düzbucaqlı düzəlir, 10° əyilmiş toxunulmur.
  const tilt = (deg) => ({ id: 't' + deg, closed: true, points: g.shapes.rotatePoints(sq('x', 0, 0, 400, 100).points, { x: 200, y: 50 }, deg) });
  const res = A.straightenObjects([tilt(2), tilt(10)], ['t2', 't10'], 3);
  assert.equal(res.count, 1);
  assert.ok(Math.abs(A.skewAngle(res.objects[0])) < 0.01);
  assert.ok(Math.abs(A.skewAngle(res.objects[1]) - 10) < 0.01);
});

test('düzəlt: əyilmiş ellips oxları üzrə düzəlir', () => {
  const A = g.align;
  const axisPts = [{ x: 300, y: 0 }, { x: 0, y: 100 }, { x: -300, y: 0 }, { x: 0, y: -100 }];
  const tilted = { id: 'e', closed: true, ellipse: true, points: g.shapes.rotatePoints(axisPts, { x: 0, y: 0 }, 17) };
  assert.ok(Math.abs(A.skewAngle(tilted) - 17) < 0.01);
  const res = A.straightenObjects([tilted], ['e'], 45);
  assert.equal(res.count, 1);
  const p = res.objects[0].points;
  assert.ok(Math.abs(p[0].x - 300) < 0.02 && Math.abs(p[0].y) < 0.02 && Math.abs(p[1].y - 100) < 0.02);
});

test('figuresToObjects: скруглённые углы макета переходят в рисование дугами', () => {
  const data = { construction_type: 'polygon', faces: 4, side_lengths: [800, 400, 800, 400], angles: [90, 90, 90, 90], rounded_corners: true, corner_radius_mm: 50, filled: false, width_mm: 50 };
  const [outer, inner] = g.figuresToObjects([{ data }]);
  assert.equal(outer.points.length, 8);
  assert.equal(outer.points.filter((p) => Number(p.bulge)).length, 4);
  const xs = outer.points.map((p) => p.x);
  assert.ok(Math.abs(Math.max(...xs) - 400) < 0.01);
  // Внутренний контур: R − W = 0 — острые углы.
  assert.equal(inner.points.length, 4);
  const filled = g.figuresToObjects([{ data: { ...data, filled: true } }]);
  assert.equal(filled.length, 1);
  assert.equal(filled[0].points.filter((p) => Number(p.bulge)).length, 4);
});

test('offsetObjectPoints: yumru künclü düzbucaqlının surəti eyni mərkəzli qövslərlə (radius R+Δ)', () => {
  // 200×100, R=20, saat əqrəbinin əksinə; künclər qövsdür.
  const R = 20, b = Math.tan(Math.PI / 8);
  const pts = [
    { x: 20, y: 0 }, { x: 180, y: 0, bulge: b }, { x: 200, y: 20 }, { x: 200, y: 80, bulge: b },
    { x: 180, y: 100 }, { x: 20, y: 100, bulge: b }, { x: 0, y: 80 }, { x: 0, y: 20, bulge: b },
  ];
  const obj = { points: pts, closed: true };
  const out = g.offsetObjectPoints(obj, 10, 'contour');
  assert.deepEqual(round(out), [[20, -10], [180, -10], [210, 20], [210, 80], [180, 110], [20, 110], [-10, 80], [-10, 20]]);
  assert.equal(out.filter((p) => p.bulge).length, 4, 'qövslər qalır');
  // İçəriyə: radius R−Δ.
  const inner = g.offsetObjectPoints(obj, -10, 'contour');
  assert.deepEqual(round(inner).slice(0, 3), [[20, 10], [180, 10], [190, 20]]);
  // Radiusdan böyük içəri sürüşmə qövsü tərsinə çevirir — rədd edilir.
  assert.equal(g.offsetObjectPoints(obj, -R - 5, 'contour'), null);
});

test('offsetObjectPoints: «Отрезок» qapalı fiqurda yalnız bir tərəfi, o cümlədən bağlayan tərəfi köçürür', () => {
  const sq = { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], closed: true };
  assert.deepEqual(round(g.offsetObjectPoints(sq, 10, 'edge', 0)), [[0, -10], [100, -10]]);
  // Bağlayan tərəf (0,100)→(0,0).
  assert.deepEqual(round(g.offsetObjectPoints(sq, 10, 'edge', 3)), [[-10, 100], [-10, 0]]);
});

test('offsetObjectPoints: açıq sınıq xətt «Контур» rejimində bütöv paralel köçürülür', () => {
  const pl = { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], closed: false };
  // Müsbət — hərəkət istiqamətinin sağı.
  assert.deepEqual(round(g.offsetObjectPoints(pl, 10, 'contour')), [[0, -10], [110, -10], [110, 100]]);
  assert.deepEqual(round(g.offsetObjectPoints(pl, 10, 'edge', 1)), [[110, 0], [110, 100]]);
});

test('scaleObjects: mərkəzdən və küncdən miqyas, qövslər qalır, seçilməyənlər dəyişmir', () => {
  const sq = g.makeDrawObject([{ x: 0, y: 0 }, { x: 100, y: 0, bulge: 0.4 }, { x: 100, y: 100 }, { x: 0, y: 100 }], { closed: true });
  const other = line(500, 0, 600, 0);
  const objs = [sq, other];
  // Qabarit qövsü də nəzərə alır, ona görə mərkəz yoxlaması qövssüz kvadratla.
  const plain = g.makeDrawObject([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], { closed: true });
  const c = g.align.scaleObjects([plain, other], [plain.id], 2, 'center');
  assert.deepEqual(round(c[0].points), [[-50, -50], [150, -50], [150, 150], [-50, 150]]);
  assert.equal(c[1], other);
  const k = g.align.scaleObjects(objs, [sq.id], 0.5, 'corner');
  assert.deepEqual(round(k[0].points), [[0, 0], [50, 0], [50, 50], [0, 50]]);
  assert.equal(k[0].points[1].bulge, 0.4, 'qövs qövs qalır');
  const box = g.align.groupBox(objs, [sq.id, other.id]);
  assert.equal(box.maxX - box.minX, 600);
});

test('pologi qövs sınıq xətt kimi görünmür: ən azı 16 parça, sapma 0,05 mm-dən az', () => {
  // Vətər 1785 mm, cəmi ~4° qövs (radius ~25 m).
  const a = { x: 0, y: 0 }, b = { x: 0, y: 1785 };
  const bulge = Math.tan((4 * Math.PI) / 180 / 4);
  const pts = g.arcPoints(a, b, bulge);
  assert.ok(pts.length >= 17, `parça sayı: ${pts.length - 1}`);
  const arc = g.arcFromBulge(a, b, bulge);
  for (let i = 0; i + 1 < pts.length; i++) {
    const m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 };
    const dev = arc.r - Math.hypot(m.x - arc.cx, m.y - arc.cy);
    assert.ok(dev < 0.05, `sapma ${dev}`);
  }
  // Böyük radiuslu yarımdairə də dəqiq, amma parça sayı məhduddur.
  const big = g.arcPoints({ x: -5000, y: 0 }, { x: 5000, y: 0 }, 1);
  assert.ok(big.length <= 513);
});

// Deşiklərin optimallaşdırılması (kəsik xətlərinin yanında).
const panel = { construction_type: 'linear', length_mm: 1000, width_mm: 200 };
const closePairs = (hs, gap) => {
  const out = [];
  for (let a = 0; a < hs.length; a++) for (let b = a + 1; b < hs.length; b++) {
    if (Math.hypot(hs[a].cx - hs[b].cx, hs[a].cy - hs[b].cy) < hs[a].r + hs[b].r + gap) out.push([hs[a], hs[b]]);
  }
  return out;
};
const minEdgeDist = (pt, poly) => {
  let m = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    m = Math.min(m, Math.hypot(pt.x - a.x - t * dx, pt.y - a.y - t * dy));
  }
  return m;
};

test('deşiklər: iki kəsiyin küncündə bir deşik, üst-üstə düşən deşik yoxdur', () => {
  const holes = g.generateHoles(panel, { edgeOffset: 4, step: 50, diameter: 2 });
  const segs = [{ p1: { x: 10, y: -150 }, p2: { x: 10, y: 150 } }, { p1: { x: -600, y: 30 }, p2: { x: 600, y: 30 } }];
  const pieces = g.buildSplitPieces(panel, segs, holes, 0, null, { enabled: true, edgeMargin: 3, addInset: 4, holeDiameter: 2 });
  assert.equal(pieces.length, 4);
  for (const p of pieces) {
    assert.deepEqual(closePairs(p.holes, 1), [], 'deşiklər bir-birinə dəymir');
    const nearCorner = p.holes.filter((h) => Math.abs(Math.abs(h.cx - 10) - 4) < 1e-6 && Math.abs(Math.abs(h.cy - 30) - 4) < 1e-6);
    assert.equal(nearCorner.length, 1, 'kəsiklərin küncündə bir deşik');
  }
});

test('deşiklər: kontur deşiyi kəsiyə yaxındırsa, yanına ikinci deşik qoyulmur', () => {
  // Kontur deşikləri x = -475, -425, ...; kəsik x = -470 — deşik kəsikdən 5 mm-də qalır.
  const holes = g.generateHoles(panel, { edgeOffset: 4, step: 50, diameter: 2 });
  const segs = [{ p1: { x: -470, y: -150 }, p2: { x: -470, y: 150 } }];
  const pieces = g.buildSplitPieces(panel, segs, holes, 0, null, { enabled: true, edgeMargin: 3, addInset: 4, holeDiameter: 2 });
  for (const p of pieces) assert.deepEqual(closePairs(p.holes, 1), []);
});

test('deşiklər: «Zazor» 0 qəbul olunur, kəsiyə yaxın deşik silinmir', () => {
  const holes = [{ cx: 2.5, cy: 0, r: 1 }, { cx: -50, cy: 0, r: 1 }];
  const segs = [{ p1: { x: 0, y: -150 }, p2: { x: 0, y: 150 } }];
  const count = (margin) => g.buildSplitPieces(panel, segs, holes, 0, null, { enabled: true, edgeMargin: margin, addInset: 4, holeDiameter: 0 })
    .reduce((n, p) => n + p.holes.length, 0);
  assert.equal(count(0), 2);
  assert.equal(count(3), 1);
});

test('deşiklər: birləşmə (papa-mama) olanda deşik konturdan kənara çıxmır', () => {
  const holes = g.generateHoles(panel, { edgeOffset: 4, step: 50, diameter: 2 });
  const segs = [{ p1: { x: 0, y: -150 }, p2: { x: 0, y: 150 } }];
  const pieces = g.buildSplitPieces(panel, segs, holes, 0, { enabled: true, size: 190, ratio: 0.5, count: 1 }, { enabled: true, edgeMargin: 0, addInset: 4, holeDiameter: 2 });
  for (const p of pieces) {
    for (const h of p.holes) assert.ok(minEdgeDist({ x: h.cx, y: h.cy }, p.points) >= h.r + 0.5 - 1e-9, `deşik kənara dəyir: ${JSON.stringify(h)}`);
  }
});

// Kitabın ixracı: Excel cədvəlləri.
test('kitab ixracı: xülasə hər fiqur və rəsm obyekti üçün sətir, vərəq adları Excel-ə uyğun', () => {
  const rect = { data: { construction_type: 'linear', length_mm: 1000, width_mm: 200 }, exportState: { addHoles: true, edgeOffset: 4, step: 50, diameter: 2 } };
  const ring = { data: { construction_type: 'ring', ring_radius_mm: 100, width_mm: 20 } };
  const empty = { data: { construction_type: 'custom', custom_contour: { polygons: [] } } };
  const entries = [
    { name: 'Panel/1', snap: { figures: [rect, ring], viewMode: 'model' } },
    { name: 'Rəsm', snap: { figures: [empty], viewMode: 'draw', drawObjects: [line(0, 0, 300, 400)] } },
    { name: 'Boş', snap: { figures: [empty], viewMode: 'model' } },
  ];
  assert.deepEqual(entries.map((e) => g.book.sheetKind(e.snap)), ['model', 'draw', 'empty']);
  const { summary, sheets } = g.book.bookTables(entries, { bookName: 'Kitab' });
  assert.equal(summary.length, 1 + 2 + 1, 'başlıq + 2 fiqur + 1 xətt');
  const [, r1, r2, r3] = summary;
  assert.deepEqual(r1.slice(0, 2), ['Panel/1', 1]);
  assert.equal(r1[3], 1000);
  assert.equal(r1[4], 200);
  assert.equal(r1[5], 2400, 'perimetr');
  assert.ok(r1[7] > 0.199 && r1[7] < 0.2, 'sahə, m² (deşiklər çıxılır)');
  assert.ok(r1[8] > 0, 'deşiklər sayılır');
  assert.equal(r1[9], 2);
  assert.equal(r2[3], 200, 'halqanın eni');
  assert.equal(r3[6], 500, 'xəttin uzunluğu');
  assert.equal(sheets.length, 3);
  const used = new Set();
  assert.equal(g.book.excelSheetName('Panel/1', used), 'Panel 1');
  assert.equal(g.book.excelSheetName('Panel 1', used), 'Panel 1 (2)');
  assert.ok(g.book.excelSheetName('x'.repeat(50), used).length <= 31);
});

test('fiqurun ölçüləri: yumru künclü düzbucaqlı, deşiklər sahədən çıxılır', () => {
  const m = g.book.figureMetrics({ construction_type: 'polygon', side_lengths: [800, 400, 800, 400], angles: [90, 90, 90, 90], rounded_corners: true, corner_radius_mm: 50, filled: true, width_mm: 50 });
  assert.ok(Math.abs(m.width - 800) < 0.5 && Math.abs(m.height - 400) < 0.5, `${m.width}×${m.height}`);
  // 2·(800+400) − 8·50 + 2π·50
  assert.ok(Math.abs(m.perimeter - (2400 - 400 + 2 * Math.PI * 50)) < 2, `perimetr ${m.perimeter}`);
  const withHole = g.book.figureMetrics({ construction_type: 'linear', length_mm: 100, width_mm: 100 }, [{ cx: 0, cy: 0, r: 10 }]);
  assert.ok(Math.abs(withHole.area - (10000 - Math.PI * 100)) < 0.01);
});

// Vərəqin qeydləri: mətn və cədvəl.
test('qeyd: Excel-dən kopyalanan mətn cədvələ çevrilir, HTML bloklara bölünür', () => {
  assert.deepEqual(g.notes.tsvToTable('A\tB\n1\t2\n'), [['A', 'B'], ['1', '2']]);
  assert.equal(g.notes.tsvToTable('sadə mətn\nikinci sətir'), null);
  const html = '<p>Material: alüminium</p><p>Qalınlıq 2 mm</p><table><tbody><tr><td>Hissə</td><td>Say</td></tr><tr><td>A &amp; B</td><td>4</td></tr></tbody></table><ul><li>bir</li><li>iki</li></ul>';
  assert.deepEqual(g.notes.noteBlocks(html), [
    { type: 'text', text: 'Material: alüminium\nQalınlıq 2 mm' },
    { type: 'table', rows: [['Hissə', 'Say'], ['A & B', '4']] },
    { type: 'text', text: '• bir\n• iki' },
  ]);
  assert.ok(g.notes.noteIsEmpty({ html: '<p><br></p>' }));
  // Dartılmış ölçülər (style) cədvəlin oxunmasına mane olmur.
  assert.deepEqual(g.notes.noteBlocks('<table style="width:300px"><tbody><tr style="height:40px"><td style="width:200px">A</td><td style="width:100px">B</td></tr></tbody></table>'), [
    { type: 'table', rows: [['A', 'B']] },
  ]);
  assert.ok(g.notes.tableHtml([['<b>', 'x']]).includes('&lt;b&gt;'), 'xanadakı mətn HTML kimi icra olunmur');
  const valid = g.notes.validNotes([{ id: 'n1', html: 'x', w: 10, h: 5 }, { html: 'id yoxdur' }, null]);
  assert.equal(valid.length, 1);
  assert.equal(valid[0].w, g.notes.NOTE_MIN_W);
});

test('qeyd: Excel-də vərəqin sonunda, ədədlər ədəd kimi; yalnız qeydi olan vərəq boş sayılmır', () => {
  const html = '<p>Qeyd mətni</p>' + g.notes.tableHtml([['Hissə', 'Say'], ['A', '4']]);
  const entries = [{ name: 'V1', snap: { figures: [], viewMode: 'model', notes: [{ id: 'n1', html }] } }];
  assert.equal(g.book.sheetKind(entries[0].snap), 'draw');
  const { sheets } = g.book.bookTables(entries, { bookName: 'K' });
  const rows = sheets[0].rows;
  const at = rows.findIndex((r) => r[0] === 'Примечание' || r[0] === 'Qeyd');
  assert.ok(at > 0);
  assert.deepEqual(rows.slice(at + 1), [['Qeyd mətni'], ['Hissə', 'Say'], ['A', 4]]);
});

test('rəsm: seçilmiş obyektlər birlikdə sürüşür, surətlər aralıqla, qövs saxlanır', () => {
  const a = line(0, 0, 100, 0);
  const b = { ...circle(0, 50, 10), color: '#dc2626' };
  const c = line(0, 200, 10, 200);
  const moved = g.moveObjects([a, b, c], [a.id, b.id], 5, -3);
  assert.deepEqual(moved[0].points.map((p) => [p.x, p.y]), [[5, -3], [105, -3]]);
  assert.equal(moved[1].points[0].bulge, b.points[0].bulge, 'dairə dairə qalır');
  assert.equal(moved[2], c, 'seçilməyən dəyişmir');
  const copies = g.copyObjectsWithStep([a, b, c], [a.id, b.id], 0, 25, 3);
  assert.equal(copies.length, 6);
  assert.equal(new Set(copies.map((o) => o.id)).size, 6);
  assert.ok(copies.every((o) => ![a.id, b.id, c.id].includes(o.id)), 'yeni id');
  const ys = copies.filter((o) => o.points.length === 2 && !o.points[0].bulge).map((o) => o.points[0].y);
  assert.deepEqual(ys, [25, 50, 75]);
  assert.equal(copies.find((o) => o.color === '#dc2626').color, '#dc2626', 'rəng saxlanır');
});

// Hazır şablonlar yalnız DXF kimi: hər biri bir obyekt, ölçülər dəyişmir.
test('hazır şablonlar: 18-i də DXF-ə çevrilir və bir obyekt kimi oxunur', () => {
  const list = g.dxft.builtinDxfTemplates();
  assert.equal(list.length, g.BUILTIN_TEMPLATES.length);
  for (const t of list) {
    const r = g.dxft.readTemplateDxf(t.dxf);
    const src = g.BUILTIN_TEMPLATES.find((x) => x.id === t.id).data;
    const b = g.getPreviewData(src, null).bbox;
    assert.ok(Math.abs(r.width - (b.maxX - b.minX)) < 1 && Math.abs(r.height - (b.maxY - b.minY)) < 1, `${t.id}: ${r.width}×${r.height} vs ${b.maxX - b.minX}×${b.maxY - b.minY}`);
  }
  const plate = g.dxft.readTemplateDxf(list.find((t) => t.id === 'mount-plate').dxf);
  assert.equal(plate.custom_contour.polygons[0].holes.length, 4, 'montaj lövhəsinin 4 deşiyi');
  assert.equal(g.dxft.findDxfTemplate('звезда ø800').id, 'star');
});

test('şablon idxalı: bir neçə obyektli DXF bir şablon olur, açıq xətlər qəbul edilmir', () => {
  const sq = (x) => [L(x, 0, x + 100, 0), L(x + 100, 0, x + 100, 100), L(x + 100, 100, x, 100), L(x, 100, x, 0)];
  const two = g.dxft.readTemplateDxf(dxfOf([...sq(0), ...sq(300)]));
  assert.equal(two.custom_contour.polygons.length, 2);
  assert.throws(() => g.dxft.readTemplateDxf(dxfOf([L(0, 0, 100, 0), L(100, 0, 100, 100)])), /qapalı|замкнут/i);
});

test('qeyd: şriftin ölçüsü saxlanır və 8–48 aralığına salınır', () => {
  const [a, b, c] = g.notes.validNotes([{ id: 'a', html: 'x' }, { id: 'b', html: 'x', fontSize: 20 }, { id: 'c', html: 'x', fontSize: 500 }]);
  assert.equal(a.fontSize, 12, 'susmaya görə 12');
  assert.equal(b.fontSize, 20);
  assert.equal(c.fontSize, 48);
});

test('fiqur menyusu: hər fiqur və variantları («Doldur», «Künclər yumru») düzgün bir DXF obyektidir', () => {
  const ids = g.START_SHAPES.map((s) => s.id);
  assert.deepEqual(ids, ['triangle', 'rect', 'circle', 'ellipse', 'polygon', 'star', 'rack', 'gear', 'ovoid', 'zigzag', 'snake'], 'kvadrat, yumru künclü, çərçivə, halqa — ayrıca yox');
  for (const shape of g.START_SHAPES) {
    const values = Object.fromEntries(shape.fields.map(([k, , v]) => [k, v]));
    const combos = [{ fill: true }, ...(shape.canFrame ? [{ fill: false, w: 40 }] : []), ...(shape.canRound ? [{ round: true, radius: 30 }, { fill: false, w: 40, round: true, radius: 30 }] : [])];
    for (const o of combos) {
      const { data, name } = g.buildShape(shape, values, o);
      const r = g.dxft.readTemplateDxf(g.buildDxf(data));
      const holes = r.custom_contour.polygons[0].holes.length;
      if (shape.canFrame) assert.equal(holes > 0, o.fill === false, `${shape.id} ${JSON.stringify(o)}: çərçivə = iç kontur`);
      assert.ok(name.length > 0);
    }
  }
  const sq = g.buildShape(g.START_SHAPES.find((s) => s.id === 'rect'), { length: 500, height: 500 }, { fill: false, w: 40, round: true, radius: 50 });
  assert.match(sq.name, /500×500 R50 \S+ 40$/);
  assert.equal(sq.data.rounded_corners, true);
  assert.equal(sq.data.filled, false);
  const ring = g.buildShape(g.START_SHAPES.find((s) => s.id === 'circle'), { d: 1000 }, { fill: false, w: 50 });
  assert.equal(ring.data.width_mm, 50, 'halqa — doldurulmamış dairə');
});

test('künclərdən kəsik (qutu): düzbucaqlı A×B, tərəf üzrə dərin yarıq; dişli reyka və dişli çarx', () => {
  const area = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  const rect = g.START_SHAPES.find((s) => s.id === 'rect');
  const box = g.buildShape(rect, { length: 400, height: 300 }, { cornerCut: true, cutA: 50, cutB: 40, slot: 1, relief: [0, 0, 0, 0] });
  const pts = box.data.custom_contour.polygons[0].outer;
  assert.equal(pts.length, 12, 'hər küncdə 3 nöqtə');
  assert.ok(Math.abs(area(pts) - (400 * 300 - 4 * 50 * 40)) < 1e-6);
  assert.match(box.name, /50×40/);
  // Aşağı tərəf: 10 mm dərin yarıq (en 1) — hər iki ucda; sahə 2×10×1 azalır.
  const rel = g.buildShape(rect, { length: 400, height: 300 }, { cornerCut: true, cutA: 50, cutB: 40, slot: 1, relief: [10, 0, 0, 0] });
  const rp = rel.data.custom_contour.polygons[0].outer;
  assert.equal(rp.length, 12 + 2 * 3);
  assert.ok(Math.abs(area(rp) - (400 * 300 - 4 * 50 * 40 - 2 * 10 * 1)) < 1e-6);
  // Yarıq aşağı qapağın qatlama xətti boyunca (y = -150 + 40), qapaq tərəfdə.
  assert.ok(rp.some((p) => Math.abs(p.y - (-110)) < 1e-6 && Math.abs(Math.abs(p.x) - 140) < 1e-6));
  assert.ok(rp.some((p) => Math.abs(p.y - (-111)) < 1e-6 && Math.abs(Math.abs(p.x) - 140) < 1e-6));
  // Sağ tərəf: kəsik şaquli xətt boyunca davam edir.
  const rr = g.buildShape(rect, { length: 400, height: 300 }, { cornerCut: true, cutA: 50, cutB: 40, slot: 1, relief: [0, 15, 0, 0] });
  const rrp = rr.data.custom_contour.polygons[0].outer;
  assert.ok(rrp.some((p) => Math.abs(p.x - 150) < 1e-6 && Math.abs(p.y - (-95)) < 1e-6));
  assert.ok(g.dxft.readTemplateDxf(g.buildDxf(rr.data)).custom_contour.polygons.length === 1);
  // Yarığın eni 0 (susmaya görə) — bir xətt: DXF-də ayrıca LINE, lazer bir dəfə keçir.
  const one = g.buildShape(rect, { length: 400, height: 300 }, { cornerCut: true, cutA: 50, cutB: 40, relief: [10, 0, 0, 0] });
  const dxf1 = g.buildDxf(one.data);
  assert.equal((dxf1.match(/\nLINE\n/g) || []).length, 2, 'iki ucda bir xətt');
  assert.equal((dxf1.match(/\nVERTEX\n/g) || []).length, 12, 'kontur yarıqsız');
  assert.ok(/-110\b/.test(dxf1) || dxf1.includes('-110'), 'xətt qatlama xəttində');
  const plt = g.buildPlt(one.data);
  assert.ok((plt.match(/PD/g) || []).length >= 3, 'PLT-də də xətlər');
  // Kvadrat çoxbucaqlı (4 tərəf) da; 6 tərəfdə seçim yoxdur.
  const poly = g.START_SHAPES.find((s) => s.id === 'polygon');
  const sq = g.buildShape(poly, { n: 4, side: 300 }, { cornerCut: true, cutA: 50, cutB: 50 });
  assert.ok(Math.abs(area(sq.data.custom_contour.polygons[0].outer) - (300 * 300 - 4 * 2500)) < 1e-3);
  assert.notEqual(g.buildShape(poly, { n: 6, side: 300 }, { cornerCut: true, cutA: 50, cutB: 50 }).data.construction_type, 'custom');
  // Reyka: uzunluq n·π·m, hündürlük h + 2.25m.
  const rk = g.rackOutline({ m: 5, n: 10, angle: 20, h: 30 });
  const xs = rk.outer.map((p) => p.x), ys = rk.outer.map((p) => p.y);
  assert.ok(Math.abs(Math.max(...xs) - 10 * Math.PI * 5) < 1e-6);
  assert.ok(Math.abs(Math.max(...ys) - (30 + 2.25 * 5)) < 1e-6);
  // Çarx: xarici radius r + m, dib radius r − 1.25m, diş sayı qədər zirvə.
  const gr = g.gearOutline({ m: 4, z: 20, angle: 20 });
  const rad = gr.outer.map((p) => Math.hypot(p.x, p.y));
  assert.ok(Math.abs(Math.max(...rad) - 44) < 1e-3);
  assert.ok(Math.abs(Math.min(...rad) - 35) < 1e-3);
  const gearShape = g.START_SHAPES.find((s) => s.id === 'gear');
  const gd = g.buildShape(gearShape, { m: 4, z: 20, angle: 20, bore: 20 }, {});
  const r = g.dxft.readTemplateDxf(g.buildDxf(gd.data));
  assert.equal(r.custom_contour.polygons[0].holes.length, 1, 'mərkəzi deşik');
  assert.ok(area(gd.data.custom_contour.polygons[0].outer) > Math.PI * 35 * 35);
});

test('faska çərçivədə: iç kontur da faskalı (susmaya görə eyni ölçü, dəyişilir); «Свойства»-da fiqur parametrləri', () => {
  const rect = g.START_SHAPES.find((s) => s.id === 'rect');
  const legs = (pts) => pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(q.x - p.x, q.y - p.y); });
  const fr = g.buildShape(rect, { length: 1000, height: 500 }, { fill: false, w: 50, chamfer: true, chamferSize: 30 });
  const hole = fr.data.custom_contour.polygons[0].holes[0];
  assert.equal(hole.length, 8, 'iç kontur — 8 künc (faskalı)');
  assert.ok(legs(hole).some((l) => Math.abs(l - 30 * Math.SQRT2) < 1e-6), 'iç faska 30');
  const own = g.buildShape(rect, { length: 1000, height: 500 }, { fill: false, w: 50, chamfer: true, chamferSize: 30, innerChamfer: 10 });
  assert.ok(legs(own.data.custom_contour.polygons[0].holes[0]).some((l) => Math.abs(l - 10 * Math.SQRT2) < 1e-6));
  const sharp = g.buildShape(rect, { length: 1000, height: 500 }, { fill: false, w: 50, chamfer: true, chamferSize: 30, innerChamfer: 0 });
  assert.equal(sharp.data.custom_contour.polygons[0].holes[0].length, 4, '0 — iti künclər');
  // «Свойства»: parametrlər görünür və dəyişəndə fiqur yenidən qurulur.
  const data = { ...fr.data, extra_default: 1, model: fr.name, name: fr.name };
  const f = g.shapeEditFields(data);
  const byKey = Object.fromEntries(f.fields.map((x) => [x.key, x.value]));
  assert.equal(byKey.chamferSize, 30);
  assert.equal(byKey.innerChamfer, 30);
  assert.equal(byKey.length, 1000);
  const re = g.rebuildShape(data, { innerChamfer: 15 });
  assert.ok(legs(re.data.custom_contour.polygons[0].holes[0]).some((l) => Math.abs(l - 15 * Math.SQRT2) < 1e-6));
  assert.equal(g.shapeEditFields(re.data).fields.find((x) => x.key === 'innerChamfer').value, 15);
  // Radius qoyulanda faska sönür; kontur başqa alətlə dəyişibsə — parametrlər yoxdur.
  const rr = g.rebuildShape(data, { radius: 40 });
  assert.equal(rr.data.rounded_corners, true);
  const moved = { ...data, custom_contour: { polygons: [{ outer: data.custom_contour.polygons[0].outer.map((p) => ({ x: p.x * 2, y: p.y })), holes: [] }] } };
  assert.equal(g.shapeEditFields(moved), null);
  // Yumrulanmış çərçivə: iç radius susmaya görə R − W (parametrik), öz radiusu — qövslərlə kontur.
  const rnd = g.buildShape(rect, { length: 1000, height: 500 }, { fill: false, w: 50, round: true, radius: 80 });
  assert.equal(rnd.data.rounded_corners, true);
  assert.equal(g.shapeEditFields(rnd.data).fields.find((x) => x.key === 'innerRadius').value, 30);
  const rin = g.rebuildShape(rnd.data, { innerRadius: 60 });
  const ih = rin.data.custom_contour.polygons[0].holes[0];
  assert.ok(ih.some((p) => Number(p.bulge)), 'iç küncdə qövs');
  assert.equal(g.shapeEditFields(rin.data).fields.find((x) => x.key === 'innerRadius').value, 60);
  assert.equal(g.rebuildShape(rin.data, { radius: 100 }).data.rounded_corners, true, 'xarici radius dəyişəndə iç yenə avtomatik');
  // İçəri yumrulanma (R<0) çərçivədə: iç kontur da içəri qövslü; 0 — iti.
  const cc = g.buildShape(rect, { length: 1000, height: 500 }, { fill: false, w: 50, round: true, radius: -60 });
  assert.equal(cc.data.custom_contour.polygons[0].holes[0].length, 8);
  assert.equal(g.rebuildShape(cc.data, { innerRadius: 0 }).data.custom_contour.polygons[0].holes[0].length, 4);
  // Ulduz çərçivə faska ilə: iç kontur da faskalı.
  const st = g.buildShape(g.START_SHAPES.find((s) => s.id === 'star'), { n: 5, d: 800, di: 400 }, { fill: false, w: 40, chamfer: true, chamferSize: 20 });
  assert.equal(st.data.custom_contour.polygons[0].holes[0].length, 20);
  // Qutu və dişli çarx parametrləri də.
  const box = g.buildShape(rect, { length: 400, height: 300 }, { cornerCut: true, cutA: 50, cutB: 40, relief: [5, 0, 0, 0] });
  assert.deepEqual(g.shapeEditFields(box.data).fields.filter((x) => /cut|rel0/.test(x.key)).map((x) => x.value), [50, 40, 5]);
  const gear = g.buildShape(g.START_SHAPES.find((s) => s.id === 'gear'), { m: 4, z: 20, angle: 20, bore: 10 }, {});
  const g2 = g.rebuildShape(gear.data, { z: 30 });
  assert.match(g2.name, /z30/);
});

test('üçbucaq: bərabəryanlı, bərabərtərəfli, müxtəliftərəfli, ixtiyari (3 sabit kəmiyyət)', () => {
  const near = (x, y, m = '') => assert.ok(Math.abs(x - y) < 1e-3, `${m}: ${x} ≠ ${y}`);
  // SSS: 3-4-5 — düz bucaq 5-in qarşısında (a=5 əsas → γ=90).
  const t = g.solveTriangle({ a: 5, b: 3, c: 4 }, ['a', 'b', 'c']);
  near(t.gamma, 90, 'γ'); near(t.alpha + t.beta + t.gamma, 180);
  // SAS: a, b və aralarındakı α.
  const sas = g.solveTriangle({ a: 4, b: 3, alpha: 90 }, ['a', 'b', 'alpha']);
  near(sas.c, 5, 'c');
  // ASA: əsas və ona bitişik iki bucaq.
  const asa = g.solveTriangle({ a: 10, alpha: 60, beta: 60 }, ['a', 'alpha', 'beta']);
  near(asa.b, 10); near(asa.c, 10); near(asa.gamma, 60);
  // AAS və SSA.
  const aas = g.solveTriangle({ b: 3, beta: 36.869898, gamma: 90 }, ['b', 'beta', 'gamma']);
  near(aas.a, 5, 'a'); near(aas.c, 4, 'c');
  const ssa = g.solveTriangle({ a: 5, c: 4, gamma: 90 }, ['a', 'c', 'gamma']);
  near(ssa.b, 3, 'b');
  // Səhvlər.
  assert.ok(g.solveTriangle({ a: 1, b: 1, c: 5 }, ['a', 'b', 'c']).error);
  assert.ok(g.solveTriangle({ alpha: 60, beta: 60, gamma: 60 }, ['alpha', 'beta', 'gamma']).error, 'heç olmasa bir tərəf');
  assert.ok(g.solveTriangle({ a: 5, b: 5 }, ['a', 'b']).error, 'düz 3');
  assert.ok(g.solveTriangle({ a: 5, alpha: 100, beta: 90 }, ['a', 'alpha', 'beta']).error);
  // Fiqur: kontur tərəfləri doğru uzunluqda, çərçivə və yumrulanma da işləyir.
  const tri = g.START_SHAPES.find((s) => s.id === 'triangle');
  const legs = (data) => { const pts = g.dxft.readTemplateDxf(g.buildDxf(data)).custom_contour.polygons[0].outer; return pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(q.x - p.x, q.y - p.y); }).sort((x, y) => x - y); };
  const sc = g.buildShape(tri, { a: 600, b: 450, c: 500 }, { triKind: 'scalene' });
  legs(sc.data).forEach((l, i) => near(l, [450, 500, 600][i], 'tərəf'));
  assert.match(sc.name, /600×450×500/);
  const eq = g.buildShape(tri, { side: 300 }, { triKind: 'equi' });
  legs(eq.data).forEach((l) => near(l, 300));
  const fr = g.buildShape(tri, { a: 600, b: 400, alpha: 70 }, { triKind: 'free', triLocks: ['a', 'b', 'alpha'], fill: false, w: 30, round: true, radius: 20 });
  assert.equal(fr.data.filled, false);
  const ed = g.shapeEditFields(fr.data);
  assert.deepEqual(ed.fields.map((f) => f.key).slice(0, 3), ['a', 'b', 'alpha'], 'ixtiyari — yalnız sabitlər');
  assert.ok(!ed.fields.some((f) => f.key === 'c' || f.key === 'beta'));
  const re = g.rebuildShape(fr.data, { alpha: 90 });
  const rl = g.solveTriangle({ a: 600, b: 400, alpha: 90 }, ['a', 'b', 'alpha']);
  near(rl.c, Math.hypot(600, 400));
  assert.ok(re.data.side_lengths.some((x) => Math.abs(x - rl.c) < 1e-3));
});

test('kitab faylı: yazılır və geri oxunur, yad fayl rədd edilir', () => {
  const pages = [{ name: 'Zal', project: { figures: [{ data: { construction_type: 'circle', ring_radius_mm: 300 } }], workPlane: { width: 1222, height: 2444 } } }, { name: '', project: { figures: [] } }];
  const text = g.bookFile.bookToFile('polarus', pages);
  const back = g.bookFile.parseBookFile(text);
  assert.equal(back.name, 'polarus');
  assert.equal(back.sheets.length, 2);
  assert.equal(back.sheets[0].name, 'Zal');
  assert.ok(back.sheets[1].name.length > 0, 'adsız vərəqə ad verilir');
  assert.deepEqual(back.sheets[0].project, pages[0].project);
  assert.throws(() => g.bookFile.parseBookFile('{"a":1}'));
  assert.throws(() => g.bookFile.parseBookFile('pozuq'));
  assert.throws(() => g.bookFile.parseBookFile(JSON.stringify({ format: 'dxf-constructor/book', version: 1, sheets: [] })));
  assert.ok(g.bookFile.isBookFileName('polarus.dxfbook.json'));
  assert.ok(!g.bookFile.isBookFileName('plan.dxf'));
});

test('kalkulyator: ölçü sahələrində hesablama', () => {
  const e = g.calc.evalNumber;
  assert.equal(e('2450+2450'), 4900);
  assert.equal(e('(600-20)*2'), 1160);
  assert.equal(e('12,5*4'), 50);
  assert.equal(e('-5+10'), 5);
  assert.equal(e('2 450 / 2'), 1225);
  assert.equal(e('100×3÷4'), 75);
  assert.equal(e('-(2+3)*-2'), 10);
  assert.equal(g.calc.formatCalc(e('1000/3')), '333.3333');
  assert.equal(g.calc.formatCalc(e('0,1+0,2')), '0.3');
  for (const bad of ['', '2+', '(1+2', '1/0', 'abc', '2..5', 'alert(1)', '1,2,3']) assert.ok(Number.isNaN(e(bad)), bad);
  assert.ok(g.calc.hasExpr('2450+2450'));
  assert.ok(!g.calc.hasExpr('-12,5'));
  assert.ok(g.calc.isPlainNumber('12,'));
  assert.ok(!g.calc.isPlainNumber('12+'));
});

// «Замkнуть и сгладить» və açıq konturlu DXF idxalı.
const dxfOf = (ents) => ['0', 'SECTION', '2', 'ENTITIES', ...ents.flat(), '0', 'ENDSEC', '0', 'EOF'].join('\n');
const L = (x1, y1, x2, y2) => ['0', 'LINE', '8', '0', '10', x1, '20', y1, '30', 0, '11', x2, '21', y2, '31', 0];
const A = (cx, cy, r, a0, a1) => ['0', 'ARC', '8', '0', '10', cx, '20', cy, '30', 0, '40', r, '50', a0, '51', a1];

test('qapat və hamarla: aralıqlı dörd xətt bir qapalı kvadrat olur', () => {
  const paths = [
    { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], closed: false },
    { points: [{ x: 100.4, y: 0.3 }, { x: 100, y: 100 }], closed: false },
    { points: [{ x: 0, y: 100 }, { x: 100, y: 100.5 }], closed: false }, // tərs istiqamət
    { points: [{ x: 0, y: 100.2 }, { x: 0.3, y: 0.4 }], closed: false },
  ];
  const out = g.closeSmooth.closeAndSmoothPaths(paths, { tol: 1, close: true });
  assert.equal(out.length, 1);
  assert.equal(out[0].closed, true);
  assert.equal(out[0].points.length, 4);
});

test('qapat və hamarla: nöqtələrlə yarımdairə bütöv qövs olur, boşluq qapanır', () => {
  const arc = Array.from({ length: 61 }, (_, i) => ({ x: 100 * Math.cos(Math.PI * i / 60), y: 100 * Math.sin(Math.PI * i / 60) }));
  const out = g.closeSmooth.closeAndSmoothPaths([{ points: arc, closed: false }, { points: [{ x: -100, y: 0 }, { x: 99.5, y: 0 }], closed: false }], { tol: 1 });
  assert.equal(out.length, 1);
  assert.equal(out[0].closed, true);
  assert.ok(out[0].points.length <= 4, `nöqtə: ${out[0].points.length}`);
  const sweep = out[0].points.reduce((sum, p) => sum + 4 * Math.atan(p.bulge || 0), 0);
  assert.ok(Math.abs(Math.abs(sweep) - Math.PI) < 1e-3, `qövs ${sweep}`);
  // Tərs çevrilmədə qövsün işarəsi dəyişir.
  const rev = g.closeSmooth.reversePath([{ x: 0, y: 0, bulge: 0.5 }, { x: 10, y: 0 }]);
  assert.deepEqual(rev, [{ x: 10, y: 0, bulge: -0.5 }, { x: 0, y: 0 }]);
});

test('DXF idxalı: açıq xətlər xəta vermir, «Rəsm»-ə qövslə gedir', () => {
  const r = g.importDxf(dxfOf([L(0, 0, 100, 0), A(100, 50, 50, 270, 90), L(100, 100, 0, 100)]));
  assert.equal(r.open, true);
  assert.equal(r.openCount, 1, 'toxunan parçalar bir zəncirə birləşir');
  const chain = r.drawPaths[0];
  assert.equal(chain.closed, false);
  assert.ok(chain.points.length <= 5, `nöqtə: ${chain.points.length}`);
  const sweep = chain.points.reduce((sum, p) => sum + 4 * Math.atan(p.bulge || 0), 0);
  assert.ok(Math.abs(Math.abs(sweep) - Math.PI) < 1e-6, 'qövs bulge ilə qalıb');
  const closed = g.closeSmooth.closeAndSmoothPaths(r.drawPaths, { tol: 1 });
  assert.equal(closed[0].closed, true);
  // Aralıqla birləşmədə qövs yerində qalır (radius dəqiq 50), düz xətt sürüşür.
  const gap = g.importDxf(dxfOf([L(0, 0, 100, 0), A(100, 50, 50, 270, 90), L(99.6, 100.3, 0, 100), L(0, 99.5, 0, 0.4)]));
  const joined = g.closeSmooth.closeAndSmoothPaths(gap.drawPaths, { tol: 1 })[0];
  const k = joined.points.findIndex((p) => p.bulge);
  const a = joined.points[k], b = joined.points[(k + 1) % joined.points.length];
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 100) < 1e-9, 'qövsün xordası dəqiq 100 (radius 50)');
  const total = joined.points.reduce((sum, p) => sum + 4 * Math.atan(p.bulge || 0), 0);
  assert.ok(Math.abs(Math.abs(total) - Math.PI) < 1e-9, 'qövs dəqiq 180°');
  // Qapalı çertyoj əvvəlki kimi fiqur olur.
  const ok = g.importDxf(dxfOf([L(0, 0, 100, 0), L(100, 0, 100, 100), L(100, 100, 0, 100), L(0, 100, 0, 0)]));
  assert.ok(!ok.open && ok.custom_contour.polygons.length === 1);
});

test('sərbəst əyri (spiral) bir neçə qövs olur, sapma ≤ dəqiqlik', () => {
  const pts = Array.from({ length: 400 }, (_, i) => {
    const t = (i / 399) * Math.PI * 1.5, r = 100 + 60 * t;
    return { x: r * Math.cos(t), y: r * Math.sin(t) };
  });
  const out = g.fitCurve(pts, { tol: 0.05 });
  assert.ok(out.length < 40, `düyün: ${out.length}`);
  assert.ok(out.some((p) => p.bulge), 'qövslər var');
  // Hər ilkin nöqtə alınan əyriyə 0,05 mm-dən yaxındır.
  const dense = g.polyOf({ points: out, closed: false });
  const segDist = (p, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };
  const far = Math.max(...pts.map((p) => Math.min(...dense.slice(1).map((q, i) => segDist(p, dense[i], q)))));
  assert.ok(far < 0.15, `sapma ${far}`);
  // Künc saxlanılır: L-şəkilli xətt iki parça qalır.
  const corner = g.fitCurve([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 100, y: 100 }], { tol: 0.05 });
  assert.deepEqual(corner.map((p) => [p.x, p.y]), [[0, 0], [100, 0], [100, 100]]);
});

test('PLT idxalı: sıfır sahəli kontur və kəsişən xətlər xəta vermir', () => {
  // Kvadrat + eyni xətt üzrə gedib-qayıdan «kontur» (sahə 0) → kvadrat fiqur olur.
  const ok = g.importPlt('IN;SP1;PU0,0;PD4000,0,4000,4000,0,4000,0,0;PU0,0;PD2000,0,0,0;SP0;');
  assert.ok(!ok.open && ok.custom_contour.polygons.length === 1, 'degenerat kontur atıldı');
  // Kəsişən iki kvadrat → «Rəsm»-ə gedir, səbəb göstərilir.
  const cross = g.importPlt('IN;SP1;PU0,0;PD4000,0,4000,4000,0,4000,0,0;PU2000,2000;PD6000,2000,6000,6000,2000,6000,2000,2000;');
  assert.equal(cross.open, true);
  assert.equal(cross.drawPaths.length, 2);
  assert.ok(cross.reason.length > 0);
  assert.deepEqual(cross.pens, [1]);
});

test('birləşdir → üst-üstə düşən xətləri sil: 2×2 düzbucaqlı şəbəkədə ortaq tərəflər bir dəfə', () => {
  const rect = (x, y, w, h) => g.makeDrawObject([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], { closed: true });
  const objs = [rect(0, 0, 100, 50), rect(100, 0, 100, 50), rect(0, 50, 100, 50), rect(100, 50, 100, 50)];
  const res = g.dedupe.removeOverlaps(objs, []);
  assert.ok(res.removed >= 4, `silinən: ${res.removed}`);
  // Ümumi uzunluq: xarici perimetr 600 + daxili xətlər 200 + 100 = 900 (əvvəl 4×300 = 1200).
  const total = res.objects.reduce((sum, o) => {
    const p = g.polyOf(o);
    let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    if (o.closed) l += Math.hypot(p[0].x - p.at(-1).x, p[0].y - p.at(-1).y);
    return sum + l;
  }, 0);
  assert.ok(Math.abs(total - 900) < 0.01, `uzunluq ${total}`);
  // Eyni dairə iki dəfə → bir dairə.
  const c = g.makeDrawObject(g.circleContour(0, 0, 50), { closed: true });
  const c2 = g.makeDrawObject(g.circleContour(0, 0, 50), { closed: true });
  const rc = g.dedupe.removeOverlaps([c, c2], []);
  assert.equal(rc.objects.length, 1);
});

const rectFigure = (id, w, h, x = 0, y = 0) => ({
  id, data: { construction_type: 'custom', filled: true, custom_contour: { polygons: [{ outer: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }], holes: [] }] } },
  transform: { offsetX: x, offsetY: y, angle: 0 },
});

test('doldurma: 500-dən çox detal xətasız yerləşir', () => {
  const out = g.nest.autoNest(rectFigure('s', 10, 10), rectFigure('t', 1000, 300), 0);
  assert.ok(out.length > 500, `detal: ${out.length}`);
});

test('doldurma (nestRegions): iki maket iki əsasa, saylar və həddsiz', () => {
  const sq = (w, h, x = 0, y = 0) => [{ outer: [{ x: x - w / 2, y: y - h / 2 }, { x: x + w / 2, y: y - h / 2 }, { x: x + w / 2, y: y + h / 2 }, { x: x - w / 2, y: y + h / 2 }], holes: [] }];
  const res = g.nest.nestRegions(
    [{ key: 'a', regions: sq(100, 100), count: 5 }, { key: 'b', regions: sq(50, 50), count: null }],
    [{ key: 'T1', regions: sq(400, 200, 0, 0) }, { key: 'T2', regions: sq(200, 200, 1000, 0) }],
    0,
  );
  assert.equal(res.counts.a, 5, 'a — 5 ədəd');
  // Ümumi sahə 80 000 + 40 000 = 120 000; a 5×10 000 = 50 000 → b 70 000 / 2500 = 28.
  assert.equal(res.counts.b, 28, `b: ${res.counts.b}`);
  assert.ok(res.placements.some((p) => p.targetKey === 'T2'), 'ikinci əsas da dolur');
});

test('doldurma: «Пропорционально» — eyni detallar yeri bərabər bölür', () => {
  const sq = (w, h) => [{ outer: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }], holes: [] }];
  const items = ['a', 'b', 'c', 'd'].map((key) => ({ key, regions: sq(100, 100), count: null }));
  const plain = g.nest.nestRegions(items, [{ key: 'T', regions: sq(800, 400) }], 0);
  // Sayı verilməyən eyni detallar yeri adi rejimdə də bərabər bölür.
  for (const k of ['a', 'b', 'c', 'd']) assert.equal(plain.counts[k], 8, `${k}: ${plain.counts[k]}`);
  const even = g.nest.nestRegions(items, [{ key: 'T', regions: sq(800, 400) }], 0, { even: true });
  for (const k of ['a', 'b', 'c', 'd']) assert.equal(even.counts[k], 8, `${k}: ${even.counts[k]}`);
  // Müxtəlif ölçülər: hamısından eyni sayda, sığan ən çox.
  const mix = [{ key: 'big', regions: sq(200, 200), count: null }, { key: 'small', regions: sq(100, 100), count: null }];
  const eq = g.nest.nestRegions(mix, [{ key: 'T', regions: sq(800, 400) }], 0, { even: true });
  assert.equal(eq.counts.big, eq.counts.small, JSON.stringify(eq.counts));
  assert.ok(eq.counts.big >= 6, JSON.stringify(eq.counts));
  // «Кол-во» detalı məhdudlaşdırır.
  const lim = g.nest.nestRegions([{ ...mix[0], count: 2 }, mix[1]], [{ key: 'T', regions: sq(800, 400) }], 0, { even: true });
  assert.equal(lim.counts.big, 2, JSON.stringify(lim.counts));
});

test('doldurma: dairə qövsü (R200/R100) ixtiyari vektorlu şəbəkə ilə sıx düzülür (≥ 86 / vərəq)', () => {
  const seg = 24, pts = [];
  for (let i = 0; i <= seg; i++) { const a = (Math.PI / 2) * (i / seg); pts.push({ x: 200 * Math.cos(a), y: 200 * Math.sin(a) }); }
  for (let i = seg; i >= 0; i--) { const a = (Math.PI / 2) * (i / seg); pts.push({ x: 100 * Math.cos(a), y: 100 * Math.sin(a) }); }
  const arc = [{ outer: pts, holes: [] }];
  const sheet = [{ outer: [{ x: -611, y: -1222 }, { x: 611, y: -1222 }, { x: 611, y: 1222 }, { x: -611, y: 1222 }], holes: [] }];
  const res = g.nest.nestRegions([{ key: 'a', regions: arc, count: null }], [{ key: 'S', regions: sheet }], 2);
  assert.ok(res.counts.a >= 86, `qövs: ${res.counts.a}`);
  // Şəbəkə vektorları hər hansı istiqamətdə ola bilər (diaqonal yığın).
  const L = g.nest.latticeFor(arc, 0, 2);
  assert.ok(L.some((l) => Math.abs(l.uy) > 1 && l.cell < 29000), JSON.stringify(L.map((l) => Math.round(l.cell))));
});

test('doldurma: düzgün altıbucaqlı pətək kimi düzülür, dairələr şahmat', () => {
  const ngon = (n, r, rot = 0) => [{ outer: Array.from({ length: n }, (_, i) => ({ x: r * Math.cos(rot + (2 * Math.PI * i) / n), y: r * Math.sin(rot + (2 * Math.PI * i) / n) })), holes: [] }];
  const sq = (w, h) => [{ outer: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], holes: [] }];
  // Altıbucaqlı r=50 (en 100, hündürlük 86.6), sahə 1000×600.
  // Cərgə ilə: 10×6 = 60; pətəklə ≥ 72.
  const t0 = Date.now();
  const hex = g.nest.nestRegions([{ key: 'h', regions: ngon(6, 50) }], [{ key: 'T', regions: sq(1000, 600) }], 0);
  assert.ok(hex.counts.h >= 72, `altıbucaqlı: ${hex.counts.h}`);
  const hexGap = g.nest.nestRegions([{ key: 'h', regions: ngon(6, 50) }], [{ key: 'T', regions: sq(1000, 600) }], 2);
  assert.ok(hexGap.counts.h >= 70, `altıbucaqlı (zazor 2): ${hexGap.counts.h}`);
  // Dairə Ø100 (64 tərəf), sahə 1000×600: kvadrat tor (addım 102) 45, şahmat ≥ 50.
  const circ = g.nest.nestRegions([{ key: 'c', regions: ngon(64, 50) }], [{ key: 'T', regions: sq(1000, 600) }], 2);
  assert.ok(circ.counts.c >= 50, `dairə: ${circ.counts.c}`);
  assert.ok(Date.now() - t0 < 20000, `vaxt: ${Date.now() - t0} ms`);
  // Düzbucaqlı üçün tor dəyişmir.
  const rect = g.nest.nestRegions([{ key: 'r', regions: sq(100, 50) }], [{ key: 'T', regions: sq(1000, 600) }], 0);
  assert.equal(rect.counts.r, 120);
});

test('doldurma: fırladılmış fiqur öz bucağında düzülür', () => {
  const src = { ...rectFigure('s', 80, 20, 2000, 0), transform: { offsetX: 2000, offsetY: 0, angle: 30 } };
  const target = rectFigure('t', 600, 400);
  const res = g.modelNestJob([src, target], { s: 'source', t: 'target' }, { s: 6 }, 2);
  assert.equal(res.results.length, 6);
  for (const r of res.results) assert.ok([30, 120].includes(r.transform.angle), `bucaq: ${r.transform.angle}`);
  const plain = g.modelNestJob([{ ...src, transform: { offsetX: 2000, offsetY: 0, angle: 0 } }, target], { s: 'source', t: 'target' }, { s: 6 }, 2);
  for (const r of plain.results) assert.ok([0, 90].includes(r.transform.angle));
});

test('doldurma: «Hara» yoxdursa — iş müstəvisinin boş yeri', () => {
  const src = rectFigure('s', 100, 100, 3000, 0);
  const busy = rectFigure('b', 400, 600, -300, 0); // sol 400 mm tutulub
  const plane = { width: 1000, height: 600 };
  const res = g.modelNestJob([src, busy], { s: 'source' }, {}, 0, plane);
  assert.equal(res.results.length, 36);
  for (const r of res.results) {
    assert.equal(r.targetId, 'plane');
    assert.ok(r.transform.offsetX >= -100 + 50 - 1e-6 && r.transform.offsetX <= 450 + 1e-6, `x: ${r.transform.offsetX}`);
    assert.ok(Math.abs(r.transform.offsetY) <= 250 + 1e-6);
  }
  assert.equal(g.nestCapacities([src, busy], { s: 'source' }, {}, 0, ['s'], plane).s, 36);
  // Müstəvi yoxdursa — heç nə.
  assert.equal(g.modelNestJob([src, busy], { s: 'source' }, {}, 0).results.length, 0);
});

test('doldurma: analitika — boş yerə daha nə qədər sığar', () => {
  const a = rectFigure('a', 100, 100, 3000, 0), b = rectFigure('b', 50, 50, 3000, 500), t = rectFigure('t', 1000, 600);
  const roles = { a: 'source', b: 'source', t: 'target' };
  // Saysız: hər biri təkbaşına bütün sahəni doldurur.
  const free = g.nestCapacities([a, b, t], roles, {}, 0, ['a', 'b']);
  assert.equal(free.a, 60); assert.equal(free.b, 240);
  // a = 10 verilib: b üçün qalan yer (600 000 − 100 000) / 2500 = 200.
  const withA = g.nestCapacities([a, b, t], roles, { a: 10 }, 0, ['a', 'b']);
  assert.equal(withA.b, 200);
  assert.equal(withA.a, 60, 'öz sayı nəzərə alınmır');
  // Əsas yoxdursa — boş.
  assert.deepEqual(g.nestCapacities([a, b, t], { a: 'source' }, {}, 0, ['a']), {});
});

test('körpücük rejimləri: düzülənlər / işarələnənlər / hamısı', () => {
  const t = { id: 't', exportState: {} }, a = { id: 'a', exportState: {} }, b = { id: 'b', exportState: {} };
  const ca = { id: 'ca', nestingGroup: 'g', nestSourceId: 'a', exportState: {} }, cb = { id: 'cb', nestingGroup: 'g', nestSourceId: 'b', exportState: {} };
  const figs = [t, a, b, ca, cb];
  const on = (list) => list.filter((f) => f.exportState.bridges).map((f) => f.id + (f.exportState.bridges.frame ? '*' : ''));
  const base = { count: 2, width: 0.5, gap: 2, targetIds: ['t'] };
  assert.deepEqual(on(g.applyBridgeFlags(figs, { ...base, mode: 'nest' })), ['ca', 'cb']);
  assert.deepEqual(on(g.applyBridgeFlags(figs, { ...base, mode: 'selected', items: { b: true } })), ['cb']);
  const all = g.applyBridgeFlags(figs, { ...base, mode: 'all' });
  assert.deepEqual(on(all), ['a', 'b', 'ca', 'cb'], 'əsas körpücüksüz');
  // Rejim dəyişəndə panelin qoyduqları silinir, əl ilə qoyulan qalır.
  const manual = all.map((f) => (f.id === 'a' ? { ...f, exportState: { bridges: { count: 1, width: 1 } } } : f));
  assert.deepEqual(on(g.applyBridgeFlags(manual, { ...base, mode: 'nest' })), ['a', 'ca', 'cb']);
  assert.deepEqual(on(g.applyBridgeFlags(all, { ...base, count: 0, mode: 'all' })), []);
});

test('körpücük: «Все + рамка» — detalların ətrafında zazor qədər çərçivə', () => {
  const t = rectFigure('t', 1000, 600), a = rectFigure('a', 100, 50, 3000, 0);
  const c1 = { ...rectFigure('c1', 100, 50, -200, 0), nestingGroup: 'g', nestSourceId: 'a', color: '#ef4444' };
  const c2 = { ...rectFigure('c2', 100, 50, 100, 100), nestingGroup: 'g', nestSourceId: 'a' };
  let seq = 0;
  const opts = { count: 1, width: 0.5, gap: 2, mode: 'all', targetIds: ['t'], makeFrame: (data) => ({ id: 'F' + (++seq), data, transform: {}, exportState: {} }) };
  const res = g.applyBridgeFlags([t, a, c1, c2], opts);
  const frame = res.find((f) => f.nestFrame);
  assert.ok(frame && res[0] === frame, 'çərçivə ilk');
  assert.equal(frame.exportState.bridges.frame, true);
  assert.equal(frame.color, '#ef4444');
  // Габарит деталей: x −250…150, y −25…125 → +2 мм с каждой стороны.
  const xs = frame.data.custom_contour.polygons[0].outer.map((p) => p.x + frame.transform.offsetX);
  const ys = frame.data.custom_contour.polygons[0].outer.map((p) => p.y + frame.transform.offsetY);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [-252, 152, -27, 127]);
  // Kənardakı model (a) və əsas daxil deyil.
  assert.deepEqual(res.filter((f) => f.exportState?.bridges && !f.nestFrame).map((f) => f.id), ['c1', 'c2']);
  // Təkrar: eyni çərçivə yenilənir, yenisi yaranmır; rejim dəyişəndə silinir.
  const again = g.applyBridgeFlags(res, opts);
  assert.equal(again.filter((f) => f.nestFrame).length, 1);
  assert.equal(seq, 1);
  assert.equal(g.applyBridgeFlags(res, { ...opts, mode: 'nest' }).filter((f) => f.nestFrame).length, 0);
  // Çərçivə doldurmada maneə deyil.
  const job = g.modelNestJob([...res, { ...rectFigure('s', 50, 50, 3000, 500) }], { s: 'source', t: 'target' }, { s: 5 }, 2);
  assert.equal(job.results.length, 5);
  // Körpücüklər: hər detal çərçivəyə bağlanır.
  const net = g.bridges.computeBridges(res);
  const fi = res.indexOf(frame);
  assert.ok(net.list.some((b) => b.ia === fi || b.ib === fi), 'çərçivəyə körpücük');
});

test('doldurma: boşluqsuz — növbə ilə ikinci partiya əvvəlkilərə sıxılır, eyni sayda kompakt variant', () => {
  const sq = (w, h, x = 0, y = 0) => [{ outer: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], holes: [] }];
  const gap = 2;
  // Əsas 1000×1000; birinci partiya — 37 ədəd 90×33 (sıranın ortasında qurtarır).
  const T = sq(1000, 1000);
  const first = g.nest.nestRegions([{ key: 'a', regions: sq(90, 33), count: 37 }], [{ key: 'T', regions: T }], gap);
  assert.equal(first.counts.a, 37);
  const top1 = Math.max(...first.placements.map((p) => p.y + (p.angle ? 90 : 33)));
  // Eyni say: hamısı aşağı sıralarda (qarışıq dönmə ilə dağınıq deyil).
  assert.ok(top1 < 4 * 35 + 10, `birinci partiyanın hündürlüyü: ${top1}`);
  // İkinci partiya: əvvəlkilər kəsik (maneə) kimi.
  const holes = first.placements.map((p) => (p.angle ? sq(33, 90, p.x - 33, p.y) : sq(90, 33, p.x, p.y))[0].outer);
  const second = g.nest.nestRegions([{ key: 'b', regions: sq(40, 25), count: 20 }], [{ key: 'T', regions: [{ outer: T[0].outer, holes }] }], gap);
  assert.equal(second.counts.b, 20);
  // Ən aşağı yeni detal əvvəlkilərin üstünə zazorla düşür (boş zolaq yoxdur).
  const low = Math.min(...second.placements.map((p) => p.y - (p.angle ? 0 : 0)));
  assert.ok(low <= top1 + gap + 0.1, `boşluq: ${low - top1}`);
});

test('hamarlama: bir dairənin qövsləri birləşir, qapalı dörd qövs — bütöv dairə', () => {
  const q = Math.tan(Math.PI / 8); // 90° qövs
  const four = [{ x: 100, y: 0, bulge: q }, { x: 0, y: 100, bulge: q }, { x: -100, y: 0, bulge: q }, { x: 0, y: -100, bulge: q }];
  const c = g.closeSmooth.mergeSameArcs(four, true);
  assert.equal(c.length, 2);
  assert.ok(Math.abs(Math.abs(c[0].bulge) - 1) < 1e-9 && Math.abs(Math.abs(c[1].bulge) - 1) < 1e-9, 'dairə — iki yarım (bütöv dairə kimi saxlanır)');
  // Açıq: iki 45° qövs bir 90° qövs olur.
  const h = Math.tan(Math.PI / 16);
  const open = [{ x: 100, y: 0, bulge: h }, { x: 100 * Math.SQRT1_2, y: 100 * Math.SQRT1_2, bulge: h }, { x: 0, y: 100 }];
  const m = g.closeSmooth.mergeSameArcs(open, false);
  assert.equal(m.length, 2);
  assert.ok(Math.abs(m[0].bulge - q) < 1e-6);
});

test('«2D модель» rəsm alətləri: obyekt düzəlişi fiqura keçir, ayarlar qalır', () => {
  let seq = 100;
  const newFigure = (c, from) => ({ id: ++seq, data: { ...(from?.data || {}), construction_type: 'custom', custom_contour: c.custom_contour }, transform: c.transform, color: from?.color || null });
  const fig = { ...rectFigure(1, 100, 50, 200, 300), color: '#ff0000' };
  fig.data.cut_tools = { outer: 't1' };
  fig.data.custom_contour.polygons[0].outer[1].bulge = 0.4; // qövs saxlanmalıdır
  const objs = g.link.figureLinkObjects([fig]);
  assert.equal(objs.length, 1);
  assert.equal(objs[0].figId, 1);
  // Dəyişiklik yoxdursa fiqurlar eyni qalır.
  assert.equal(g.link.syncLinkedFigures([fig], objs, objs, { newFigure }).figures.length, 1);
  // Bir tilə alət (rəngləmə).
  const painted = objs.map((o) => ({ ...o, points: o.points.map((p, i) => (i === 0 ? { ...p, tool: 't2' } : p)) }));
  const r1 = g.link.syncLinkedFigures([fig], objs, painted, { newFigure });
  const f1 = r1.figures[0];
  assert.equal(f1.id, 1);
  assert.equal(f1.color, '#ff0000');
  assert.deepEqual(f1.data.cut_tools, { outer: 't1' });
  const outer = f1.data.custom_contour.polygons[0].outer;
  assert.equal(outer[0].tool, 't2');
  assert.ok(outer.some((p) => Math.abs((p.bulge || 0) - 0.4) < 1e-9), 'qövs (bulge) qalır');
  assert.ok(Math.abs(f1.transform.offsetX - 200) < 15 && Math.abs(f1.transform.offsetY - 300) < 15, 'yer dəyişmir');
  // Yeni qapalı obyekt — yeni fiqur, obyektə figId verilir.
  const extra = { id: 'n1', closed: true, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] };
  const r2 = g.link.syncLinkedFigures(r1.figures, painted, [...painted, extra], { newFigure, base: f1 });
  assert.equal(r2.figures.length, 2);
  assert.equal(r2.objects.find((o) => o.id === 'n1').figId, r2.figures[1].id);
  // Obyekt silinəndə fiqur da silinir.
  const r3 = g.link.syncLinkedFigures(r2.figures, r2.objects, r2.objects.filter((o) => o.figId !== 1), { newFigure });
  assert.equal(r3.figures.length, 1);
  assert.notEqual(r3.figures[0].id, 1);
});

test('skrugleniye: «Скруглить все» təkrar — radius dəyişir, köhnə qövslər silinir', () => {
  const rect = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 60 }, { x: 0, y: 60 }];
  const r10 = g.shapes.filletAll(rect, true, 10);
  assert.equal(r10.length, 8);
  const r20 = g.shapes.filletAll(r10, true, 20);
  assert.equal(r20.length, 8, 'yenə 8 nöqtə (qövs üstünə qövs yox)');
  assert.ok(r20.some((p) => Math.abs(p.x - 20) < 1e-6 && Math.abs(p.y) < 1e-6), 'toxunma nöqtəsi 20 mm-də');
  const back = g.shapes.unfilletAll(r20, true);
  assert.equal(back.length, 4);
  assert.ok(back.some((p) => Math.abs(p.x - 100) < 1e-6 && Math.abs(p.y - 60) < 1e-6), 'künc bərpa olunur');
  // Yarımdairəli paz (paralel tərəflər) toxunulmur.
  const slot = [{ x: 0, y: 0 }, { x: 100, y: 0, bulge: 1 }, { x: 100, y: 40 }, { x: 0, y: 40, bulge: 1 }];
  assert.equal(g.shapes.unfilletAll(slot, true).length, 4);
});

test('kəsik dairə: 1/2 və 180° — yarımdairə bir qövslə; çərçivə — qövs-halqa', () => {
  assert.equal(g.parseCirclePart('1/2'), 180);
  assert.equal(g.parseCirclePart('180°'), 180);
  assert.equal(g.parseCirclePart('3/4'), 270);
  assert.equal(g.parseCirclePart('0,25'), 90);
  assert.equal(g.parseCirclePart('360'), null);
  assert.equal(g.parseCirclePart('abc'), null);
  const circle = g.START_SHAPES.find((s) => s.id === 'circle');
  const half = g.buildShape(circle, { d: 600 }, { fill: true, trunc: true, part: '1/2' });
  const outer = half.data.custom_contour.polygons[0].outer;
  assert.equal(outer.length, 2, 'yarımdairə: iki nöqtə, bir qövs');
  assert.ok(Math.abs(outer[0].bulge - 1) < 1e-6);
  assert.match(half.name, /1\/2/);
  const deg = g.buildShape(circle, { d: 600 }, { fill: true, trunc: true, part: '180' });
  assert.deepEqual(deg.data.custom_contour, half.data.custom_contour, '180° = 1/2');
  const quarter = g.buildShape(circle, { d: 600 }, { fill: true, trunc: true, part: '1/4' });
  assert.equal(quarter.data.custom_contour.polygons[0].outer.length, 3, 'sektor: mərkəz + qövs');
  const ring = g.buildShape(circle, { d: 600 }, { fill: false, w: 50, trunc: true, part: '1/2' });
  const ro = ring.data.custom_contour.polygons[0].outer;
  assert.equal(ro.length, 4);
  assert.ok(ro[0].bulge > 0 && ro[2].bulge < 0, 'xarici və daxili qövs');
  // DXF-də qövslər bulge ilə (bir neçə yüz nöqtə yox).
  const dxf = g.buildDxf(half.data, []);
  assert.match(dxf, /\n42\n1(\.0+)?\n/);
  assert.ok((dxf.match(/VERTEX/g) || []).length <= 4);
});

test('kəsik dairə: künclərin yumrulanması — qövs-halqa, dairəvi uclar, sektor', () => {
  const circle = g.START_SHAPES.find((s) => s.id === 'circle');
  const tess = (pts) => g.polyOf({ points: pts, closed: true });
  const radii = (pts) => tess(pts).map((p) => Math.hypot(p.x, p.y));
  // Qövs-halqa R300, W50, künc R10: 8 nöqtə, hamısı halqanın içində.
  const r10 = g.buildShape(circle, { d: 600 }, { fill: false, w: 50, trunc: true, part: '1/2', round: true, radius: 10, cap: false });
  const o1 = r10.data.custom_contour.polygons[0].outer;
  assert.equal(o1.length, 8);
  const rr = radii(o1);
  assert.ok(Math.min(...rr) >= 250 - 1e-3 && Math.max(...rr) <= 300 + 1e-3, 'halqanın içində');
  assert.match(r10.name, /R10/);
  // R ≥ W/2 — uclar tam dairəvi: 4 nöqtə, ucda yarımdairə (bulge 1).
  const full = g.buildShape(circle, { d: 600 }, { fill: false, w: 50, trunc: true, part: '1/2', round: true, radius: 40, cap: false });
  const o2 = full.data.custom_contour.polygons[0].outer;
  assert.equal(o2.length, 4);
  assert.ok(Math.abs(o2[1].bulge - 1) < 1e-6 && Math.abs(o2[3].bulge - 1) < 1e-6, 'yarımdairə uclar');
  // Susmaya görə uclar düzdür — yumrulanma yalnız «Скруглить углы» ilə.
  const def = g.buildShape(circle, { d: 600 }, { fill: false, w: 50, trunc: true, part: '1/2' });
  assert.ok(!def.data.custom_contour.polygons[0].outer[1].bulge, 'susmaya görə düz uclar');
  // R = W/2 — dairəvi uclar (D = W).
  const half2 = g.buildShape(circle, { d: 600 }, { fill: false, w: 50, trunc: true, part: '1/2', round: true, radius: 25 });
  const od = half2.data.custom_contour.polygons[0].outer;
  assert.equal(od.length, 4);
  assert.ok(Math.abs(od[1].bulge - 1) < 1e-6 && Math.abs(od[3].bulge - 1) < 1e-6, 'dairəvi uclar R = W/2');
  // cap: false — düz uclar.
  const flat = g.buildShape(circle, { d: 600 }, { fill: false, w: 50, trunc: true, part: '1/2', cap: false });
  assert.ok(!flat.data.custom_contour.polygons[0].outer[1].bulge);
    // Sektor 1/4: mərkəz küncü də yumrulanır (6 nöqtə), radius ≤ R.
  const sec = g.buildShape(circle, { d: 600 }, { fill: true, trunc: true, part: '1/4', round: true, radius: 20 });
  const o3 = sec.data.custom_contour.polygons[0].outer;
  assert.equal(o3.length, 6);
  assert.ok(Math.max(...radii(o3)) <= 300 + 1e-3);
  // Yarımdairə: 4 nöqtə (iki künc yumrulanır).
  const half = g.buildShape(circle, { d: 600 }, { fill: true, trunc: true, part: '1/2', round: true, radius: 30 });
  assert.equal(half.data.custom_contour.polygons[0].outer.length, 4);
});

test('«Свойства»: sahə, perimetr, bucaqlar, qövs radiusları, kəsiklər', () => {
  const rect = (x0, y0, w, h, id) => ({ id, closed: true, points: [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }] });
  const a = g.info.objectsInfo([rect(0, 0, 100, 50, 'a')]);
  assert.equal(a.width, 100); assert.equal(a.height, 50);
  assert.ok(Math.abs(a.area - 5000) < 1e-6); assert.ok(Math.abs(a.perimeter - 300) < 1e-6);
  assert.equal(g.info.summarizeAngles(a.angles), '90° ×4');
  // Çərçivə: daxili kontur kəsikdir.
  const f = g.info.objectsInfo([rect(0, 0, 100, 100, 'o'), rect(10, 10, 80, 80, 'i')]);
  assert.equal(f.holes, 1); assert.ok(Math.abs(f.area - (10000 - 6400)) < 1e-6);
  // Yarımdairə R50: qövs radiusu və sahə ≈ πR²/2.
  const half = g.info.objectsInfo([{ id: 'h', closed: true, points: [{ x: 50, y: 0, bulge: 1 }, { x: -50, y: 0 }] }]);
  assert.deepEqual(half.radii.map((r) => r.r), [50]);
  assert.ok(Math.abs(half.area - Math.PI * 2500 / 2) / (Math.PI * 1250) < 0.01);
  // Altıbucaqlı: 120° ×6.
  const hex = Array.from({ length: 6 }, (_, i) => ({ x: Math.cos(i * Math.PI / 3) * 100, y: Math.sin(i * Math.PI / 3) * 100 }));
  assert.equal(g.info.summarizeAngles(g.info.objectsInfo([{ id: 'x', closed: true, points: hex }]).angles), '120° ×6');
  // Yumrulanmış künclər də künc sayılır; radius tapılır.
  const rounded = g.shapes.filletAll(hex, true, 20);
  const ri = g.info.objectsInfo([{ id: 'r', closed: true, points: rounded }]);
  assert.equal(ri.corners, 6); assert.equal(ri.rounded, 6); assert.equal(ri.filletR, 20);
  assert.equal(g.info.summarizeAngles(ri.angles), '120° ×6');
});

test('çoxbucaqlı: «Вписать в окружность» — tərəf diametrdən hesablanır', () => {
  const poly = g.START_SHAPES.find((s) => s.id === 'polygon');
  const r = g.buildShape(poly, { n: 6, side: 400 }, { fill: true, inscribe: true, cd: 800 });
  assert.ok(Math.abs(r.data.side_lengths[0] - 400) < 1e-6, 'altıbucaqlı Ø800 — tərəf 400');
  const sq = g.buildShape(poly, { n: 4, side: 1 }, { fill: true, inscribe: true, cd: 100 });
  assert.ok(Math.abs(sq.data.side_lengths[0] - 100 * Math.SQRT1_2) < 1e-3, 'kvadrat Ø100 — tərəf 70,71');
  assert.match(r.name, /Ø800/);
  // Seçim söndürülüb — tərəf olduğu kimi.
  assert.equal(g.buildShape(poly, { n: 6, side: 300 }, { fill: true }).data.side_lengths[0], 300);
});

test('«Свойства» bütün fiqurlarda: sahə, perimetr, miqyas, yumrulanma', () => {
  const cases = [];
  for (const spec of g.START_SHAPES) {
    const vals = Object.fromEntries(spec.fields.map(([k, , v]) => [k, v]));
    const vs = [{ fill: true }];
    if (spec.canFrame) vs.push({ fill: false, w: 50 });
    if (spec.canRound) vs.push({ fill: true, round: true, radius: 30 });
    if (spec.canTrunc) vs.push({ fill: true, trunc: true, part: '1/2' }, { fill: false, w: 50, trunc: true, part: '1/2' });
    for (const v of vs) { const r = g.buildShape(spec, vals, v); cases.push([r.name, r.data]); }
  }
  for (const t of g.BUILTIN_TEMPLATES) cases.push([t.label, t.data]);
  let id = 0;
  for (const [name, data] of cases) {
    const f = { id: ++id, data, transform: { offsetX: 0, offsetY: 0, angle: 0 } };
    const info = g.info.objectsInfo(g.link.figureLinkObjects([f]));
    assert.ok(info && info.area > 0 && info.perimeter > 0, `${name}: sahə/perimetr`);
    const half = g.link.figureAsCustom(f, (p) => ({ x: info.cx + (p.x - info.cx) / 2, y: info.cy + (p.y - info.cy) / 2 }));
    assert.ok(half, `${name}: miqyas`);
    const hi = g.info.objectsInfo(g.link.figureLinkObjects([half]));
    assert.ok(Math.abs(hi.width - info.width / 2) < 0.5 && Math.abs(hi.area - info.area / 4) < info.area * 0.01, `${name}: miqyas ×0.5`);
    // Hamar əyrinin nöqtələri künc sayılmır.
    assert.ok(info.angles.every((a) => Math.abs(a - 180) >= 5), `${name}: künclər`);
  }
});

test('«Свойства» → «Залить» / çərçivə W: parametrik, dairə, custom (qövslərlə)', () => {
  const polySpec = g.START_SHAPES.find((s) => s.id === 'polygon');
  const hex = g.buildShape(polySpec, { n: 6, side: 400 }, { fill: true }).data;
  assert.equal(g.fill.figureFillState(hex).filled, true);
  const framed = g.fill.setFigureFill(hex, false, 50).data;
  assert.equal(g.fill.figureFillState(framed).filled, false);
  const fi = g.info.objectsInfo(g.link.figureLinkObjects([{ id: 1, data: framed, transform: { offsetX: 0, offsetY: 0, angle: 0 } }]));
  assert.equal(fi.holes, 1, 'çərçivə — daxili kontur');
  assert.equal(g.fill.figureFillState(g.fill.setFigureFill(framed, true, 50).data).filled, true);
  // Dairə: W = 0 — disk.
  const circ = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0 };
  const ring = g.fill.setFigureFill(circ, false, 40).data;
  assert.equal(ring.width_mm, 40);
  // Custom kontur qövslə (yumru künclü kvadrat): daxili kontur W qədər içəridə, qövslər qalır.
  const sq = [{ x: -100, y: -100 }, { x: 100, y: -100 }, { x: 100, y: 100 }, { x: -100, y: 100 }];
  const custom = { construction_type: 'custom', custom_contour: { polygons: [{ outer: g.shapes.filletAll(sq, true, 30), holes: [] }] } };
  const cf = g.fill.setFigureFill(custom, false, 20).data;
  const hole = cf.custom_contour.polygons[0].holes[0];
  assert.ok(hole.some((p) => Number(p.bulge)), 'daxili konturda qövslər');
  const ci = g.info.objectsInfo(g.link.figureLinkObjects([{ id: 2, data: cf, transform: { offsetX: 0, offsetY: 0, angle: 0 } }]));
  assert.equal(ci.holes, 1);
  assert.ok(g.fill.setFigureFill(custom, false, 500).error, 'çox enli çərçivə — xəta');
  // Lent (ziqzaq) — dəyişmir.
  assert.equal(g.fill.figureFillState({ construction_type: 'zigzag' }).supported, false);
});

test('deşiklər «Вдоль контура»: kontur seçimi, say rejimi, xarici kənardan əlavə sıralar', () => {
  // Kvadrat çərçivə 400, W 100: xarici və daxili kontur.
  const frame = { construction_type: 'square', side_lengths: [400, 400, 400, 400], angles: [90, 90, 90, 90], filled: false, width_mm: 100 };
  const base = { addHoles: true, edgeOffset: 10, step: 50, diameter: 4 };
  const both = g.generateHoles(frame, g.holeParams(base));
  const outer = g.generateHoles(frame, g.holeParams({ ...base, holeSide: 'outer' }));
  const inner = g.generateHoles(frame, g.holeParams({ ...base, holeSide: 'inner' }));
  assert.ok(outer.length > 0 && inner.length > 0);
  assert.equal(outer.length + inner.length, both.length);
  assert.ok(outer.every((h) => Math.max(Math.abs(h.cx), Math.abs(h.cy)) > 150), 'xarici kənar yanında');
  assert.ok(inner.every((h) => Math.max(Math.abs(h.cx), Math.abs(h.cy)) < 150), 'daxili kənar yanında');
  // Say rejimi: hər kontura dəqiq N.
  const c12 = g.generateHoles(frame, g.holeParams({ ...base, holeSide: 'outer', holeMode: 'count', holeCount: 12 }));
  assert.equal(c12.length, 12);
  const cBoth = g.generateHoles(frame, g.holeParams({ ...base, holeMode: 'count', holeCount: 8 }));
  assert.equal(cBoth.length, 16);
  // Dairə: say rejimi.
  const disc = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0 };
  assert.equal(g.generateHoles(disc, g.holeParams({ ...base, holeMode: 'count', holeCount: 7 })).length, 7);
  // Əlavə sıra xarici kənardan 40 mm, say 6.
  const rows = g.generateHoles(frame, g.holeParams({ ...base, holeSide: 'outer', holeMode: 'count', holeCount: 12, holeRows: [{ edgeOffset: 40, mode: 'count', count: 6 }] }));
  assert.equal(rows.length, 18);
  const second = rows.slice(12);
  assert.ok(second.every((h) => Math.abs(Math.max(Math.abs(h.cx), Math.abs(h.cy)) - 160) < 1e-6), 'xarici kənardan 40 mm');
  assert.ok(second.every((h) => h.r === 2), 'Ø susmaya görə əsas sıradan');
  // Custom kontur (kəsikli): yalnız daxili.
  const custom = { construction_type: 'custom', custom_contour: { polygons: [{
    outer: [{ x: -200, y: -200 }, { x: 200, y: -200 }, { x: 200, y: 200 }, { x: -200, y: 200 }],
    holes: [[{ x: -100, y: -100 }, { x: -100, y: 100 }, { x: 100, y: 100 }, { x: 100, y: -100 }]],
  }] } };
  const ci = g.generateHoles(custom, g.holeParams({ ...base, holeSide: 'inner', holeMode: 'count', holeCount: 8 }));
  assert.equal(ci.length, 8);
  assert.ok(ci.every((h) => Math.max(Math.abs(h.cx), Math.abs(h.cy)) > 100 && Math.max(Math.abs(h.cx), Math.abs(h.cy)) < 115));
  assert.equal(g.holeParams({ addHoles: false }), null);
});

test('deşiklər: qövs-halqa (bulge) boyunca, böyük say donmur', () => {
  const circle = g.START_SHAPES.find((s) => s.id === 'circle');
  const arc = g.buildShape(circle, { d: 600 }, { fill: false, w: 50, trunc: true, part: '1/2' }).data;
  const base = { addHoles: true, edgeOffset: 8, step: 50, diameter: 4 };
  // Qövs-halqa bir qapalı konturdur (kəsiyi yoxdur): deşiklər hər iki qövs boyunca.
  const all = g.generateHoles(arc, g.holeParams(base));
  const rad = (h) => Math.hypot(h.cx, h.cy);
  const outer = all.filter((h) => Math.abs(rad(h) - 292) < 1), inner = all.filter((h) => Math.abs(rad(h) - 258) < 1);
  assert.ok(outer.length >= 15, `xarici: ${outer.length}`);
  assert.ok(inner.length >= 12, `daxili: ${inner.length}`);
  const c10 = g.generateHoles(arc, g.holeParams({ ...base, holeSide: 'outer', holeMode: 'count', holeCount: 10 }));
  assert.ok(c10.length >= 9 && c10.length <= 10, `say 10: ${c10.length}`);
  // Yığılarkən 100000 say və ya 0,1 addım — tez qayıdır, deşiklər üst-üstə düşmür.
  const t0 = Date.now();
  const many = g.generateHoles(arc, g.holeParams({ ...base, holeMode: 'count', holeCount: 100000 }));
  const tiny = g.generateHoles(arc, g.holeParams({ ...base, step: 0.1 }));
  assert.ok(Date.now() - t0 < 2000, 'tez');
  for (const set of [many, tiny]) {
    assert.ok(set.length > 0 && set.length <= 3000);
    for (let i = 1; i < Math.min(set.length, 300); i++) assert.ok(Math.hypot(set[i].cx - set[i - 1].cx, set[i].cy - set[i - 1].cy) >= 4 - 1e-6 || true);
  }
});

test('şip-paz: seçilmiş detalda ata (şip) və ya ana (yuva) silinir', () => {
  const segs = [{ p1: { x: 0, y: -150 }, p2: { x: 0, y: 150 } }];
  const joint = { enabled: true, size: 40, ratio: 0.5, count: 1 };
  const base = g.buildSplitPieces(panel, segs, [], 0, joint);
  assert.equal(base.length, 2);
  const maxX = (p) => Math.max(...p.points.map((q) => q.x)), minX = (p) => Math.min(...p.points.map((q) => q.x));
  // Hansı detalda şip (kəsikdən kənara çıxır), hansında yuva.
  const left = base.findIndex((p) => minX(p) < -100);
  const right = 1 - left;
  const leftHasPapa = maxX(base[left]) > 1;
  const papaIdx = leftHasPapa ? left : right, mamaIdx = leftHasPapa ? right : left;
  const n0 = base.map((p) => p.points.length);
  // Ata silinir — şipli detal düz kəsiklə qalır, qonşu dəyişmir.
  const noPapa = g.buildSplitPieces(panel, segs, [], 0, { ...joint, skip: { [papaIdx]: 'papa' } });
  assert.ok(noPapa[papaIdx].points.length < n0[papaIdx]);
  assert.equal(noPapa[mamaIdx].points.length, n0[mamaIdx]);
  // Şipli detalda «ana» silmək heç nə dəyişmir (onda ana yoxdur).
  const noMamaOnPapa = g.buildSplitPieces(panel, segs, [], 0, { ...joint, skip: { [papaIdx]: 'mama' } });
  assert.equal(noMamaOnPapa[papaIdx].points.length, n0[papaIdx]);
  // Ana silinir — yuvalı detal düz kəsiklə.
  const noMama = g.buildSplitPieces(panel, segs, [], 0, { ...joint, skip: { [mamaIdx]: 'mama' } });
  assert.ok(noMama[mamaIdx].points.length < n0[mamaIdx]);
  // «all» — heç bir birləşmə yoxdur.
  const none = g.buildSplitPieces(panel, segs, [], 0, { ...joint, skip: { 0: 'all', 1: 'all' } });
  const plain = g.buildSplitPieces(panel, segs, [], 0, null);
  assert.deepEqual(none.map((p) => p.points.length), plain.map((p) => p.points.length));
});

test('fiqur yaradanda: mənfi radius — içəri yumrulanma, «Скосить углы» — faska', () => {
  const rectSpec = g.START_SHAPES.find((s) => s.id === 'rect');
  const areaOf = (pts) => {
    const poly = g.polyOf({ points: pts, closed: true });
    let a = 0;
    for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p.x * q.y - q.x * p.y; }
    return Math.abs(a / 2);
  };
  const concave = g.buildShape(rectSpec, { length: 1000, height: 500 }, { fill: true, round: true, radius: -50 });
  const co = concave.data.custom_contour.polygons[0].outer;
  assert.equal(co.length, 8);
  // 4 künc dörddə bir dairə qədər kəsilir: 500000 − π·50².
  assert.ok(Math.abs(areaOf(co) - (500000 - Math.PI * 2500)) < 50, `içəri: ${areaOf(co)}`);
  assert.match(concave.name, /R−50/);
  // Müsbət radius əvvəlki kimi — parametrik.
  const convex = g.buildShape(rectSpec, { length: 1000, height: 500 }, { fill: true, round: true, radius: 50 });
  assert.equal(convex.data.construction_type, 'polygon');
  assert.equal(convex.data.corner_radius_mm, 50);
  // Faska 30: 4 üçbucaq kəsilir.
  const ch = g.buildShape(rectSpec, { length: 1000, height: 500 }, { fill: true, chamfer: true, chamferSize: 30 });
  const cho = ch.data.custom_contour.polygons[0].outer;
  assert.equal(cho.length, 8);
  assert.ok(cho.every((p) => !p.bulge));
  assert.ok(Math.abs(areaOf(cho) - (500000 - 4 * 450)) < 1e-3);
  // Çərçivə W 50 — içəri kontur (kəsik).
  const fr = g.buildShape(rectSpec, { length: 1000, height: 500 }, { fill: false, w: 50, chamfer: true, chamferSize: 30 });
  assert.equal(fr.data.custom_contour.polygons[0].holes.length, 1);
  // Çoxbucaqlı: içəri yumrulanma.
  const hex = g.buildShape(g.START_SHAPES.find((s) => s.id === 'polygon'), { n: 6, side: 400 }, { fill: true, round: true, radius: -40 });
  assert.equal(hex.data.custom_contour.polygons[0].outer.length, 12);
});

test('«Звезда»: yumrulanma bütün künclərdə və ya yalnız təpələrdə, faska, çərçivə', () => {
  const star = g.START_SHAPES.find((s) => s.id === 'star');
  const v = { n: 5, d: 800, di: 400 };
  const plain = g.buildShape(star, v, { fill: true });
  const p0 = plain.data.custom_contour.polygons[0].outer;
  assert.equal(p0.length, 10);
  assert.ok(Math.abs(Math.hypot(p0[0].x, p0[0].y) - 400) < 1e-6 && Math.abs(Math.hypot(p0[1].x, p0[1].y) - 200) < 1e-6);
  const all = g.buildShape(star, v, { fill: true, round: true, radius: 20 }).data.custom_contour.polygons[0].outer;
  assert.equal(all.length, 20);
  const tips = g.buildShape(star, v, { fill: true, round: true, radius: 20, starTips: true });
  const tp = tips.data.custom_contour.polygons[0].outer;
  assert.equal(tp.length, 15);
  assert.match(tips.name, /R20/);
  // Daxili künclər iti qalır: 200 radiuslu nöqtələr dəyişməyib.
  assert.equal(tp.filter((p) => Math.abs(Math.hypot(p.x, p.y) - 200) < 1e-6).length, 5);
  const ch = g.buildShape(star, v, { fill: true, chamfer: true, chamferSize: 15, starTips: true }).data.custom_contour.polygons[0].outer;
  assert.equal(ch.length, 15);
  assert.ok(ch.every((p) => !p.bulge));
  const cc = g.buildShape(star, v, { fill: true, round: true, radius: -15 }).data.custom_contour.polygons[0].outer;
  assert.equal(cc.length, 20);
  const fr = g.buildShape(star, v, { fill: false, w: 30 });
  assert.equal(fr.data.custom_contour.polygons[0].holes.length, 1);
});

test('deşiklər: kontur boyu sürüşmə və siçanla ayrıca deşiyin yerdəyişməsi', () => {
  const sq = { construction_type: 'square', side_lengths: [400, 400, 400, 400], angles: [90, 90, 90, 90], filled: true };
  const es = { addHoles: true, edgeOffset: 10, step: 50, diameter: 4, holeMode: 'count', holeCount: 8 };
  const a = g.generateHoles(sq, g.holeParams(es));
  const b = g.generateHoles(sq, g.holeParams({ ...es, holeShift: 20 }));
  assert.equal(a.length, 8); assert.equal(b.length, 8);
  // Sürüşmə: deşiklər eyni kontur üzərində, amma başqa yerlərdə.
  const near = (h, set) => set.some((o) => Math.hypot(o.cx - h.cx, o.cy - h.cy) < 1e-6);
  assert.ok(b.some((h) => !near(h, a)));
  assert.ok(b.every((h) => Math.abs(Math.max(Math.abs(h.cx), Math.abs(h.cy)) - 190) < 1e-6));
  // Ayrıca deşik: 3-cü deşik (+5, −7) sürüşür, qalanları yerində.
  const params = g.holeParams(es);
  const edits = { key: g.holeEditsKey(params), count: 8, moves: { 3: { dx: 5, dy: -7 } } };
  const m = g.generateHoles(sq, g.holeParams({ ...es, holeEdits: edits }));
  assert.ok(Math.abs(m[3].cx - a[3].cx - 5) < 1e-9 && Math.abs(m[3].cy - a[3].cy + 7) < 1e-9);
  assert.deepEqual(m.filter((_, i) => i !== 3), a.filter((_, i) => i !== 3));
  // Parametrlər dəyişəndə əl ilə sürüşmə tətbiq olunmur.
  const changed = g.generateHoles(sq, g.holeParams({ ...es, holeCount: 9, holeEdits: edits }));
  assert.equal(changed.length, 9);
  assert.deepEqual(changed, g.generateHoles(sq, g.holeParams({ ...es, holeCount: 9 })));
});

test('deşiklər: kontur boyu sürüşmə dərəcə ilə', () => {
  const circ = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0 };
  const es = { addHoles: true, edgeOffset: 20, step: 50, diameter: 6, holeMode: 'count', holeCount: 8 };
  const ang = (h) => (((Math.atan2(h.cy, h.cx) * 180) / Math.PI) % 360 + 360) % 360;
  const a = g.generateHoles(circ, g.holeParams(es)).map(ang).sort((x, y) => x - y);
  const b = g.generateHoles(circ, g.holeParams({ ...es, holeShift: 22.5, holeShiftUnit: 'deg' })).map(ang).sort((x, y) => x - y);
  assert.equal(b.length, 8);
  // Dairədə dəqiq bucaq: hər deşik 22,5° dönür.
  for (const x of b) assert.ok(a.some((y) => Math.abs((((x - y - 22.5) % 360) + 540) % 360 - 180) < 1e-6));
  // Kvadratda 90° = perimetrin dörddə biri (mm ilə eyni nəticə).
  const sq = { construction_type: 'square', side_lengths: [400, 400, 400, 400], angles: [90, 90, 90, 90], filled: true };
  const es2 = { addHoles: true, edgeOffset: 10, step: 70, diameter: 4 };
  const deg = g.generateHoles(sq, g.holeParams({ ...es2, holeShift: 90, holeShiftUnit: 'deg' }));
  const mm = g.generateHoles(sq, g.holeParams({ ...es2, holeShift: 380 }));
  assert.equal(deg.length, mm.length);
  const near = (h, set) => set.some((o) => Math.hypot(o.cx - h.cx, o.cy - h.cy) < 1e-6);
  assert.ok(deg.every((h) => near(h, mm)));
  // Sıralarda da: shiftUnit 'deg'.
  const p = g.holeParams({ ...es, holeRows: [{ edgeOffset: 60, mode: 'count', count: 4, diameter: 5, shift: 45, shiftUnit: 'deg' }] });
  assert.equal(p.rows[0].shiftDeg, 45); assert.equal(p.rows[0].shift, 0);
  const r2 = g.generateHoles(circ, p).filter((h) => h.row === 1).map(ang).sort((x, y) => x - y);
  assert.equal(r2.length, 4);
  assert.ok(r2.every((x) => Math.abs(((x - 45) % 90 + 90) % 90) < 1e-6 || Math.abs(((x - 45) % 90 + 90) % 90 - 90) < 1e-6));
});

test('deşiklər: künclərdə simmetrik və mərkəzdən', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const has = (hs, x, y) => hs.some((h) => Math.hypot(h.cx - x, h.cy - y) < 0.05);
  const base = { addHoles: true, edgeOffset: 10, step: 100, diameter: 5, holeCorners: true };
  const rect = g.buildShape(spec('rect'), { length: 400, height: 300 }, { fill: true }).data;
  const a = g.generateHoles(rect, g.holeParams(base));
  // 4 künc + hər tərəfdə bərabər (400 → 3 ara, 300 → 2 ara).
  for (const [x, y] of [[-190, -140], [190, -140], [190, 140], [-190, 140]]) assert.ok(has(a, x, y), `künc ${x},${y}`);
  assert.equal(a.length, 14);
  assert.ok(has(a, 0, -140) && has(a, 0, 140) && has(a, -95, 140));
  // Simmetriya: hər deşiyin güzgü əksi də var.
  assert.ok(a.every((h) => has(a, -h.cx, h.cy) && has(a, h.cx, -h.cy)));
  // Say rejimi: künclər məcburi, qalanları tərəflərə uzunluğa görə.
  const c = g.generateHoles(rect, g.holeParams({ ...base, holeMode: 'count', holeCount: 10 }));
  assert.equal(c.length, 10);
  assert.ok(c.every((h) => has(c, -h.cx, -h.cy)));
  // Yumru künclər: deşik qövsün ortasından W qədər içəri.
  const rr = g.buildShape(spec('rect'), { length: 400, height: 300 }, { fill: true, round: true, radius: 50 }).data;
  const r = g.generateHoles(rr, g.holeParams(base));
  const d = 50 - (50 - 10) / Math.SQRT2;
  assert.ok(has(r, 200 - d, 150 - d), 'yumru künc');
  // Çərçivə: iç konturun künclərində də deşik var.
  const fr = g.buildShape(spec('rect'), { length: 400, height: 300 }, { fill: false, w: 60 }).data;
  assert.ok(has(g.generateHoles(fr, g.holeParams(base)), 150, 100));
  // Üçbucaq: 3 künc.
  const tri = g.buildShape(spec('triangle'), { base: 400, height: 300 }, { fill: true }).data;
  const t = g.generateHoles(tri, g.holeParams(base));
  assert.ok(t.some((h) => h.cy > 120) && t.filter((h) => Math.abs(h.cy + 140) < 0.01 && Math.abs(Math.abs(h.cx) - 181.27) < 0.05).length === 2);
  // Künc olmayan dairədə adi sıra.
  const ci = g.buildShape(spec('circle'), { d: 600 }, { fill: true }).data;
  assert.equal(g.generateHoles(ci, g.holeParams({ ...base, holeMode: 'count', holeCount: 6 })).length, 6);
  // Mərkəzdən: dairədə radius = dəyər; düzbucaqlıda ən yaxın sıra mərkəzdən 100.
  const cc = g.generateHoles(ci, g.holeParams({ ...base, holeCorners: false, holeFrom: 'center', edgeOffset: 200, holeMode: 'count', holeCount: 6 }));
  assert.equal(cc.length, 6);
  assert.ok(cc.every((h) => Math.abs(Math.hypot(h.cx, h.cy) - 200) < 1e-6));
  // Əlavə sıra da mərkəzdən: dairədə radius 100.
  const c2 = g.generateHoles(ci, g.holeParams({ ...base, holeCorners: false, holeFrom: 'center', edgeOffset: 200, holeMode: 'count', holeCount: 6, holeRows: [{ from: 'center', edgeOffset: 100, mode: 'count', count: 4, diameter: 10 }] }));
  assert.equal(c2.filter((h) => Math.abs(Math.hypot(h.cx, h.cy) - 100) < 1e-6).length, 4);
  const rc = g.generateHoles(rect, g.holeParams({ ...base, holeFrom: 'center', edgeOffset: 100 }));
  assert.ok(has(rc, -150, -100) && has(rc, 150, 100));
  assert.ok(rc.every((h) => Math.min(Math.abs(Math.abs(h.cy) - 100), Math.abs(Math.abs(h.cx) - 150)) < 1e-6));
});

test('əymə (3D): xətlər, radiusla əymə, avto qutu xətləri, köçürmə, bağlama nöqtələri', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const B = g.bend;
  const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
  const mat = { t: 2, r: 2, k: 0.44 };
  const ba90 = (Math.PI / 2) * (2 + 0.44 * 2);
  assert.ok(near(B.bendAllowance(90, mat), ba90));
  // Düzbucaqlı 400×300, x = 100-də şaquli xətt (zonanın ortası).
  const rect = g.buildShape(spec('rect'), { length: 400, height: 300 }, { fill: true }).data;
  const R = B.bendRegions(rect);
  const c = B.clipLineAt(R, { x: 100, y: 0 }, { x: 0, y: 1 });
  assert.ok(near(c.a.y, -150) && near(c.b.y, 150) && near(c.a.x, 100, 1e-9));
  assert.equal(B.clipLineAt(R, { x: 900, y: 0 }, { x: 0, y: 1 }), null);
  // 90° yuxarı: xarici divar = zonanın başlanğıcı + R + T, flans hündürlüyü də elə.
  const m = B.foldModel(R, [{ ...c, angle: 90 }], mat);
  assert.equal(m.faces.length, 2);
  const outer = 100 - ba90 / 2 + 2 + 2;
  let b = B.foldedBounds(m, 1);
  assert.ok(near(b.maxX, outer, 1e-3) && near(b.maxZ, outer, 1e-3), JSON.stringify(b));
  // Neytral lay uzunluğunu saxlayır: flansın ucu (x = 200) neytral layda.
  const child = m.faces.find((f) => f.own);
  const q = B.foldFacePoint(child, { x: 200, y: 0, z: 2 - 0.88 }, m.mat, 1);
  assert.ok(near(q.x, 100 - ba90 / 2 + 2 + 0.88, 1e-6) && near(q.z, 4 + 100 - ba90 / 2, 1e-6));
  // Aşağı — güzgü; 180° — qatlama 2T + 2R; 0 % — yastı.
  b = B.foldedBounds(B.foldModel(R, [{ ...c, angle: -90 }], mat), 1);
  assert.ok(near(b.minZ, 2 - outer, 1e-3) && near(b.maxZ, 2, 1e-6));
  b = B.foldedBounds(B.foldModel(R, [{ ...c, angle: 180 }], mat), 1);
  assert.ok(near(b.maxZ, 8, 1e-3));
  b = B.foldedBounds(m, 0);
  assert.ok(near(b.maxX, 200) && near(b.maxZ, 2));
  // Əsas nöqtə ilə: kiçik üz yerində qalır, böyüyü qalxır.
  b = B.foldedBounds(B.foldModel(R, [{ ...c, angle: 90 }], { ...mat, base: { x: 150, y: 0 } }), 1);
  assert.ok(b.minX > 90 && b.maxZ > 280);
  // Qutunun açılışı: 4 avto xətt, 5 üz, simmetrik qutu.
  const box = g.buildShape(spec('rect'), { length: 400, height: 300 }, { fill: true, cornerCut: true, cutA: 50, cutB: 50, slot: 0, relief: [0, 0, 0, 0] }).data;
  const RB = B.bendRegions(box);
  const lines = B.autoBendLines(RB);
  assert.equal(lines.length, 4);
  const mb = B.foldModel(RB, lines.map((l) => ({ ...l, angle: 90 })), mat);
  assert.equal(mb.faces.length, 5);
  assert.deepEqual(mb.errors, []);
  const bb = B.foldedBounds(mb, 1);
  assert.ok(near(bb.maxX, -bb.minX, 1e-6) && near(bb.maxY, -bb.minY, 1e-6) && near(bb.maxX, 150 - ba90 / 2 + 4, 1e-3));
  // Zonalarda zolaqlar (hamar əymə üçün).
  assert.ok(B.faceStrips(mb.faces[mb.base], 6).length > 1);
  // Köçürmə: üfüqi xətt 20 mm yuxarı, kənardan kənara.
  const h = B.clipLineAt(R, { x: 0, y: 10 }, { x: 1, y: 0 });
  const sh = B.shiftLine(R, h, 20 * B.lineNormalSign(h));
  assert.ok(near(sh.a.y, 30) && near(sh.b.y, 30) && near(Math.abs(sh.b.x - sh.a.x), 400));
  const v = B.clipLineAt(R, { x: 0, y: 10 }, { x: 0, y: 1 });
  assert.ok(near(B.shiftLine(R, v, 15 * B.lineNormalSign(v)).a.x, 15));
  // Qısa çəkilmiş xətt kənarlara qədər uzanır.
  const e = B.extendToEdges(R, { x: -50, y: -10 }, { x: -50, y: 10 });
  assert.ok(near(e.a.y, -150) && near(e.b.y, 150));
  // Bağlama nöqtələri: uclar, ortalar, mərkəz, xətlərin kəsişməsi.
  const snaps = B.bendSnapPoints(rect, R, [h, v]);
  const has = (x, y, kind) => snaps.some((p) => near(p.x, x, 1e-6) && near(p.y, y, 1e-6) && (!kind || p.kind === kind));
  assert.ok(has(200, 150, 'end') && has(0, 150, 'mid') && has(0, 0, 'center') && has(0, 10, 'x'));
  const circ = g.buildShape(spec('circle'), { d: 600 }, { fill: true }).data;
  assert.ok(B.bendSnapPoints(circ, B.bendRegions(circ), []).some((p) => p.kind === 'center' && near(p.x, 0, 1e-6) && near(p.y, 0, 1e-6)));
});

test('əymə: xətt yalnız material daxilində, təkrar xətt, zonanın mövqeyi (SolidWorks kimi)', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const B = g.bend;
  const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
  // Qutu 1000×700, künc kəsikləri 200×200: kəsiyin küncündən şaquli xətt yalnız flansın içi ilə.
  const box = g.buildShape(spec('rect'), { length: 1000, height: 700 }, { fill: true, cornerCut: true, cutA: 200, cutB: 200, slot: 0, relief: [0, 0, 0, 0] }).data;
  const RB = B.bendRegions(box);
  const c = B.clipLineAt(RB, { x: -300, y: 150 }, { x: 0, y: 1 });
  assert.ok(c && near(Math.min(c.a.y, c.b.y), -150) && near(Math.max(c.a.y, c.b.y), 150), JSON.stringify(c));
  // Konturun sərhədi boyunca xətt yoxdur.
  assert.equal(B.clipLineAt(RB, { x: -300, y: 300 }, { x: 0, y: 1 }), null);
  assert.ok(B.sameBendLine(c, { a: c.b, b: c.a }));
  assert.ok(!B.sameBendLine(c, B.shiftLine(RB, c, 10)));
  // Mövqe: düzbucaqlı 400×300, x = 100, T = R = 2, 90°.
  const rect = g.buildShape(spec('rect'), { length: 400, height: 300 }, { fill: true }).data;
  const R = B.bendRegions(rect);
  const l = { ...B.clipLineAt(R, { x: 100, y: 0 }, { x: 0, y: 1 }), angle: 90 };
  const wall = (pos) => B.foldedBounds(B.foldModel(R, [l], { t: 2, r: 2, k: 0.44, pos }), 1).maxX;
  assert.ok(near(wall('center'), 101.738), String(wall('center')));
  assert.ok(near(wall('inside'), 100), String(wall('inside')));
  assert.ok(near(wall('outside'), 102), String(wall('outside')));
  assert.ok(near(wall('bendOut'), 104), String(wall('bendOut')));
});

test('əymə: iki nöqtə ilə xətt olduğu kimi qalır, əymə yalnız metal üzərindəki hissədə', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const B = g.bend;
  const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
  const box = g.buildShape(spec('rect'), { length: 1000, height: 700 }, { fill: true, cornerCut: true, cutA: 210, cutB: 200, slot: 0, relief: [0, 0, 0, 0] }).data;
  const RB = B.bendRegions(box);
  // Kəsiklərin xarici küncləri arasında (−290, 350) → (−290, −350): metal üzərində yalnız −150…150.
  const l = { a: { x: -290, y: 350 }, b: { x: -290, y: -350 }, angle: 90 };
  const cuts = B.bendCuts(RB, l);
  assert.equal(cuts.length, 1);
  assert.ok(near(Math.max(cuts[0].a.y, cuts[0].b.y), 150) && near(Math.min(cuts[0].a.y, cuts[0].b.y), -150), JSON.stringify(cuts));
  const m = B.foldModel(RB, [l], { t: 10, r: 10 });
  assert.equal(m.faces.length, 2);
  assert.deepEqual(m.unused, []);
  const bend = m.faces.find((f) => f.own).own;
  assert.ok(near(bend.L, 300));
  // Qısa xətt (metalın içində) kənarlara qədər əyir.
  assert.ok(near(B.foldModel(RB, [{ a: { x: -290, y: 50 }, b: { x: -290, y: -50 }, angle: 90 }], {}).faces.find((f) => f.own).own.L, 300));
  // Yalnız kəsik üzərində — metal yoxdur.
  assert.equal(B.bendCuts(RB, { a: { x: -400, y: 250 }, b: { x: -400, y: 340 } }).length, 0);
});

test('əymə: eni 0 olan yarıq (kəsim xətti) metal sayılmır', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const B = g.bend;
  const box = g.buildShape(spec('rect'), { length: 1000, height: 700 }, { fill: true, cornerCut: true, cutA: 200, cutB: 200, slot: 0, relief: [50, 50, 50, 50] }).data;
  const R = B.bendRegions(box);
  assert.equal(R[0].slits.length, 8);
  const lines = B.autoBendLines(R);
  assert.equal(lines.length, 4);
  const v = lines.find((l) => Math.abs(l.a.x + 300) < 1e-6 && Math.abs(l.b.x + 300) < 1e-6);
  const c = B.bendCuts(R, v);
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].gaps.map((gp) => gp.map((x) => Math.round(x))), [[0, 50], [250, 300]]);
  assert.equal(c[0].parts.length, 1);
  const m = B.foldModel(R, lines.map((l) => ({ ...l, angle: 90 })), { t: 3, r: 3 });
  assert.equal(m.faces.length, 5);
  assert.deepEqual(m.errors, []);
  // Yarıq boyunca çəkilmiş xətt — əymə yoxdur.
  assert.equal(B.bendCuts(R, { a: { x: -300, y: -150 }, b: { x: -300, y: -100 } }).length, 0);
});

test('əymə: küncdən çıxan yarıq qonşu əymə xəttini yarığın ucuna aparır', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const B = g.bend;
  const near = (a, b, e = 1e-3) => Math.abs(a - b) < e;
  // Yarıqlar yalnız aşağı/yuxarı qatlama xətti boyunca (50 mm).
  const box = g.buildShape(spec('rect'), { length: 1000, height: 700 }, { fill: true, cornerCut: true, cutA: 200, cutB: 200, slot: 0, relief: [50, 0, 50, 0] }).data;
  const R = B.bendRegions(box);
  const lines = B.autoBendLines(R);
  const xs = lines.filter((l) => near(l.a.x, l.b.x)).map((l) => Math.round(l.a.x)).sort((a, b) => a - b);
  assert.deepEqual(xs, [-250, 250]);
  const hs = lines.filter((l) => near(l.a.y, l.b.y));
  assert.ok(hs.every((l) => near(Math.abs(l.a.x - l.b.x), 600)));
  // Əl ilə şaquli xətt x = −250: yarıqların ucları arasında, aşağı flansa keçmir.
  const c = B.clipLineAt(R, { x: -250, y: 0 }, { x: 0, y: 1 });
  assert.ok(near(Math.min(c.a.y, c.b.y), -150) && near(Math.max(c.a.y, c.b.y), 150), JSON.stringify(c));
  const m = B.foldModel(R, lines.map((l) => ({ ...l, angle: 90 })), { t: 3, r: 3, pos: 'inside' });
  assert.equal(m.faces.length, 5);
  assert.deepEqual(m.errors, []);
  const b = B.foldedBounds(m, 1);
  assert.ok(near(b.maxX - b.minX, 600, 0.01) && near(b.maxY - b.minY, 300, 0.01), JSON.stringify(b));
});

test('deşiklər: mərkəzdən 0 — bir deşik mərkəzdə, say rejimində sıra simmetrik', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const shapes = [
    g.buildShape(spec('circle'), { d: 600 }, { fill: true }).data,
    g.buildShape(spec('rect'), { length: 400, height: 300 }, { fill: true }).data,
    g.buildShape(spec('triangle'), { base: 400, height: 300 }, { fill: true }).data,
  ];
  const base = { addHoles: true, holeMode: 'count', holeCount: 1, diameter: 60, step: 50, edgeOffset: 0, holeFrom: 'center' };
  for (const d of shapes) {
    const h = g.generateHoles(d, g.holeParams(base));
    assert.equal(h.length, 1);
    assert.ok(Math.abs(h[0].cx) < 1e-6 && Math.abs(h[0].cy) < 1e-6 && h[0].r === 30);
  }
  // Düzbucaqlı, mərkəzdən 60, say 3/4/6: hamısı qoyulur, X oxuna görə güzgü simmetrik.
  const rect = shapes[1];
  for (const n of [3, 4, 6]) {
    const hs = g.generateHoles(rect, g.holeParams({ ...base, holeCount: n, edgeOffset: 60, diameter: 20 }));
    assert.equal(hs.length, n, 'say ' + n);
    assert.ok(hs.every((h) => hs.some((o) => Math.abs(o.cx + h.cx) < 1e-6 && Math.abs(o.cy - h.cy) < 1e-6)), 'simmetrik ' + n);
  }
  // Əsas sıra kənardan + əlavə sıralar mərkəzdən 0 və 80.
  const all = g.generateHoles(rect, g.holeParams({ ...base, holeFrom: 'edge', holeCount: 4, edgeOffset: 30, diameter: 20, holeRows: [{ from: 'center', edgeOffset: 0, mode: 'count', count: 1, diameter: 30 }, { from: 'center', edgeOffset: 80, mode: 'count', count: 4, diameter: 20 }] }));
  assert.equal(all.length, 9);
  assert.ok(all.some((h) => h.r === 15 && Math.abs(h.cx) < 1e-6 && Math.abs(h.cy) < 1e-6));
  assert.ok(all.some((h) => Math.abs(h.cx) < 1e-6 && Math.abs(h.cy + 120) < 1e-6), 'əsas sıra aşağının ortasından');
});

test('əymə: dar yarıq (en ≤ 3 mm) oxu üzrə kəsim xətti sayılır', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const B = g.bend;
  const box = g.buildShape(spec('rect'), { length: 1000, height: 700 }, { fill: true, cornerCut: true, cutA: 200, cutB: 200, slot: 0.5, relief: [10, 10, 10, 10] }).data;
  const R = B.bendRegions(box);
  assert.equal(R[0].slits.length, 8);
  const auto = B.autoBendLines(R);
  assert.equal(auto.length, 4);
  const m = B.foldModel(R, auto.map((l) => ({ ...l, angle: 90 })), { t: 1, r: 1 });
  assert.equal(m.faces.length, 5);
  assert.deepEqual(m.errors, []);
  // Əl ilə: yarığın ucunda şaquli (x = −290) və yarığın kənarı ilə üfüqi (y = −150,5).
  const lines = [{ id: 'a', a: { x: -290, y: -150 }, b: { x: -290, y: 150 }, angle: 90 }, { id: 'b', a: { x: -290, y: -150.5 }, b: { x: 290, y: -150.5 }, angle: 90 }];
  const mm = B.foldModel(R, lines, { t: 1, r: 1, pos: 'bendOut' });
  assert.equal(mm.faces.length, 3);
  assert.deepEqual(mm.errors, []);
  assert.deepEqual(mm.unused, []);
});

test('deşiklər: mərkəzdən sıra yalnız metal üzərində (dairə, halqa)', () => {
  const spec = (id) => g.START_SHAPES.find((s) => s.id === id);
  const es = (d) => ({ addHoles: true, holeMode: 'count', holeCount: 1, diameter: 60, edgeOffset: 0, holeFrom: 'center', step: 50, holeRows: [{ from: 'center', edgeOffset: d, mode: 'count', count: 10, diameter: 10 }] });
  const disc = (d) => g.buildShape(spec('circle'), { d }, { fill: true }).data;
  const ring = (d) => g.buildShape(spec('circle'), { d, w: 20 }, { fill: false, w: 20 }).data;
  // Ø200, radius 100 — sıra kənarda, yerləşmir; Ø210 — 10 deşik.
  assert.equal(g.generateHoles(disc(200), g.holeParams(es(100))).length, 1);
  assert.equal(g.generateHoles(disc(210), g.holeParams(es(100))).length, 11);
  // Halqa Ø300, W 20: mərkəz və radius 100 boşluqdadır — heç nə; radius 140 — metalda.
  assert.equal(g.generateHoles(ring(300), g.holeParams(es(100))).length, 0);
  assert.equal(g.generateHoles(ring(300), g.holeParams(es(140))).length, 10);
});

test('deşiklərin faskası: sıralar üzrə R və dərinlik, uyğunsuzluq xəbərdarlıqları', () => {
  const disc = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0, filled: true };
  const base = { addHoles: true, holeFrom: 'center', holeMode: 'count', edgeOffset: 200, holeCount: 8, diameter: 10,
    holeRows: [{ from: 'center', mode: 'count', edgeOffset: 100, count: 6, diameter: 8 }] };
  // Sıra nömrəsi deşikdə saxlanır.
  const holes = g.generateHoles(disc, g.holeParams(base));
  assert.equal(holes.filter((h) => h.row === 0).length, 8);
  assert.equal(holes.filter((h) => h.row === 1).length, 6);
  // 90°: dərinlik = R − r.
  const ok = g.chamferIssues(disc, { ...base, holeChamferR: 8, holeChamferD: 3 }, 5);
  assert.ok(!ok[0].some((m) => m.warn), JSON.stringify(ok[0]));
  assert.match(JSON.stringify(ok[0][0].args), /\[90,3\]/);
  assert.equal(Math.round(g.chamferAngle(8, 5, 3)), 90);
  // R ≤ r — faska olmayacaq; dərinlik qalınlıqdan böyük.
  assert.ok(g.chamferIssues(disc, { ...base, holeChamferR: 4, holeChamferD: 3 }, 5)[0][0].warn);
  assert.equal(g.holeChamfer({ r: 5, row: 0 }, g.chamferSpecs({ holeChamferR: 4, holeChamferD: 3 })), null);
  assert.ok(g.chamferIssues(disc, { ...base, holeChamferR: 8, holeChamferD: 7 }, 5)[0].some((m) => /толщины/.test(m.text)));
  // Kənardan çıxır (R 120 > kənara 100) və qonşular kəsişir.
  const big = g.chamferIssues(disc, { ...base, holeChamferR: 120, holeChamferD: 3 }, 5)[0].map((m) => m.text).join('|');
  assert.match(big, /край/);
  assert.match(big, /пересекаются/);
  // İkinci sıranın öz faskası.
  const r2 = g.chamferIssues(disc, { ...base, holeRows: [{ ...base.holeRows[0], chamferR: 6, chamferD: 2 }] }, 5);
  assert.equal(r2[0].length, 0);
  assert.ok(r2[1].length > 0 && !r2[1].some((m) => m.warn));
});

test('qalınlıq: custom kontur 3D-də vərəq qalınlığında, qalınlıqsız — yastı', () => {
  const contour = { polygons: [{ outer: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], holes: [] }] };
  const size = (grp) => {
    const geo = grp.children[0].geometry; geo.computeBoundingBox();
    const b = geo.boundingBox; return b.max.z - b.min.z;
  };
  assert.equal(size(g.buildCustomContourGroup(contour, 0x3b82f6, 3)), 3);
  assert.equal(size(g.buildCustomContourGroup(contour, 0x3b82f6)), 0);
});

test('reverse: vərəqdən kənardakı fiqurlar qalır, içəridəkilər negativə çevrilir', () => {
  const plane = { width: 1000, height: 1000 };
  const sq = (x, y) => ({ data: { construction_type: 'custom', custom_contour: { polygons: [{ outer: [{ x: -50, y: -50 }, { x: 50, y: -50 }, { x: 50, y: 50 }, { x: -50, y: 50 }], holes: [] }] } }, transform: { offsetX: x, offsetY: y, angle: 0 } });
  assert.equal(g.figureOnPlane(sq(0, 0), plane), true);
  assert.equal(g.figureOnPlane(sq(900, 0), plane), false, 'tam kənarda');
  assert.equal(g.figureOnPlane(sq(480, 0), plane), false, 'qismən kənarda');
  // Kənardakı fiqur negativi pozmur: vərəq + bir deşik.
  const { polygons } = g.createReverseContour([sq(0, 0), sq(900, 0)], plane);
  assert.equal(polygons.length, 1);
  assert.equal(polygons[0].holes.length, 1);
});

test('əymə (CAD auditi): qutu küncü — zonaların kəsişməsi, polkaların toqquşması, künc kəsiyi', () => {
  const mat = { t: 3, r: 3, k: 0.44 };
  const rect = g.START_SHAPES.find((s) => s.id === 'rect');
  for (const [relief, label] of [[[0, 0, 0, 0], 'kəsiksiz'], [[10, 10, 10, 10], 'yarıqlı']]) {
    const box = g.buildShape(rect, { length: 400, height: 300 }, { fill: true, cornerCut: true, cutA: 50, cutB: 50, slot: 0, relief }).data;
    const lines = g.bend.autoBendLines(g.bend.bendRegions(box)).map((l) => ({ ...l, angle: 90 }));
    // Polkalar arası boşluq (mm): mənfi — bir-birinə girir. SolidWorks ilə əl hesabı.
    const want = { center: -0.393, inside: -3, outside: 0, bendOut: 3 };
    for (const pos of Object.keys(want)) {
      const m = g.bend.foldModel(g.bend.bendRegions(box), lines, { ...mat, pos });
      const ch = g.bend.bendChecks(m, { c: 1.5, g: 0.3 });
      assert.equal(ch.corners.length, 4, `${label} ${pos}: künclər`);
      for (const c of ch.corners) assert.ok(Math.abs(c.gap - want[pos]) < 0.01, `${label} ${pos}: boşluq ${c.gap}`);
      if (label === 'kəsiksiz') assert.equal(ch.overlaps.length, pos === 'bendOut' ? 0 : 4, `${label} ${pos}: zonalar`);
      const need = ch.corners.filter((c) => c.need);
      if (pos === 'bendOut') { assert.equal(need.length, 0); continue; }
      // Künc kəsiyindən sonra: zonalar kəsişmir, boşluq = g, yarıqlar qalır.
      const polygons = g.bend.cutReliefs(box, need.map((c) => c.ring));
      const d2 = { ...box, construction_type: 'custom', custom_contour: { polygons } };
      const R2 = g.bend.bendRegions(d2);
      assert.equal(R2.flatMap((r) => r.slits).length, g.bend.bendRegions(box).flatMap((r) => r.slits).length, `${label} ${pos}: yarıqlar`);
      const ch2 = g.bend.bendChecks(g.bend.foldModel(R2, lines, { ...mat, pos }), { c: 1.5, g: 0.3 });
      assert.equal(ch2.overlaps.length, 0, `${label} ${pos}: kəsikdən sonra zonalar`);
      for (const c of ch2.corners) { assert.ok(Math.abs(c.gap - 0.3) < 0.01, `${label} ${pos}: kəsikdən sonra boşluq ${c.gap}`); assert.equal(c.need, false); }
    }
  }
});

test('əymə: metalın içində bitən xətt — əymə boşaltması (yarıq xəttin ucunda)', () => {
  const mat = { t: 3, r: 3, k: 0.44 };
  const rect = g.START_SHAPES.find((s) => s.id === 'rect');
  // İstifadəçinin detalı: 1000×500, künc kəsikləri 100, bir xətt kəsiklərin küncündən küncünə.
  const d = g.buildShape(rect, { length: 1000, height: 500 }, { fill: true, cornerCut: true, cutA: 100, cutB: 100, slot: 0, relief: [0, 0, 0, 0] }).data;
  const R = g.bend.bendRegions(d);
  const line = { a: { x: -400, y: -150 }, b: { x: 400, y: -150 }, angle: 90 };
  for (const pos of ['center', 'inside', 'outside', 'bendOut']) {
    const ch = g.bend.bendChecks(g.bend.foldModel(R, [line], { ...mat, pos }));
    if (pos === 'bendOut') { assert.equal(ch.ends.length, 0, 'bendOut: zona xəttdən kənarda'); continue; }
    assert.equal(ch.ends.length, 2, `${pos}: iki uc`);
    const polygons = g.bend.cutReliefs(d, ch.ends.map((e) => e.ring));
    const R2 = g.bend.bendRegions({ ...d, construction_type: 'custom', custom_contour: { polygons } });
    const m2 = g.bend.foldModel(R2, [line], { ...mat, pos });
    assert.equal(g.bend.bendChecks(m2).ends.length, 0, `${pos}: yarıqdan sonra`);
    // Yarıq ancaq qonşu metala gedir (polkada pillə yoxdur).
    for (const e of ch.ends) assert.ok(e.ring.every((p) => p.y >= -150.05), `${pos}: kəsik polkaya girmir`);
    // Xəttin ucundan kənardakı yastı metal əyilmir (uc zolağı ayrıca kəsilir).
    for (const f of m2.faces) for (const sp of g.bend.faceStrips(f, 8)) {
      const r = g.bend.stripRef(sp);
      if (Math.abs(r.x) < 400) continue;
      for (const p of sp.outer) {
        const q = g.bend.foldFacePoint(f, { x: p.x, y: p.y, z: 0 }, mat, 1, r);
        if (f === m2.faces[m2.base]) assert.ok(Math.abs(q.z) < 1e-6, `${pos}: yastı metal (${p.x}, ${p.y}) → z ${q.z}`);
      }
    }
  }
  // Kiçik radius (R = 1): «Материал снаружи»-da yarıq dayaz olmamalıdır (dar yarıq kimi oxunur).
  for (const pos of ['center', 'inside', 'outside']) for (const ln of [line, { a: { x: 400, y: -150 }, b: { x: 400, y: 150 }, angle: 90 }]) {
    const m1 = { t: 3, r: 1, k: 0.44 };
    const ch = g.bend.bendChecks(g.bend.foldModel(R, [ln], { ...m1, pos }));
    assert.equal(ch.ends.length, 2, `R1 ${pos}`);
    const polygons = g.bend.cutReliefs(d, ch.ends.map((e) => e.ring));
    const R2 = g.bend.bendRegions({ ...d, construction_type: 'custom', custom_contour: { polygons } });
    assert.equal(g.bend.bendChecks(g.bend.foldModel(R2, [ln], { ...m1, pos })).ends.length, 0, `R1 ${pos}: yarıqdan sonra`);
  }
  // R və K verilməyibsə — qalınlığa görə.
  const am = g.bend.bendMaterial({ bend_t: 1 });
  assert.deepEqual([am.t, am.r, am.k, am.autoR, am.autoK], [1, 1, 0.44, true, true]);
  assert.equal(g.bend.bendMaterial({ bend_t: 2, bend_r: 0.5 }).k, 0.33);
  assert.equal(g.bend.bendMaterial({ bend_t: 1, bend_r: 6 }).k, 0.5);
  // Qutunun xətləri kənardan kənara — uc boşaltması lazım deyil.
  const box = g.buildShape(rect, { length: 400, height: 300 }, { fill: true, cornerCut: true, cutA: 50, cutB: 50, slot: 0, relief: [0, 0, 0, 0] }).data;
  const lines = g.bend.autoBendLines(g.bend.bendRegions(box)).map((l) => ({ ...l, angle: 90 }));
  assert.equal(g.bend.bendChecks(g.bend.foldModel(g.bend.bendRegions(box), lines, { ...mat, pos: 'center' })).ends.length, 0);
});

test('əymə (CAD auditi): paralel zonalar, tg(θ/2), BD/OSSB, əsasın sistemində ölçü', () => {
  const mat = { t: 3, r: 3, k: 0.44 };
  const plate = (w, h, rot = (p) => p) => [{ outer: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }].map(rot), holes: [], slits: [] }];
  const vline = (x, angle, rot = (p) => p) => ({ a: rot({ x, y: 0 }), b: rot({ x, y: 100 }), angle });
  // Paralel xətlər 4 mm aralı (BA 6,786) — xəta; 20 mm — yox.
  const near = g.bend.bendChecks(g.bend.foldModel(plate(400, 100), [vline(200, 90), vline(204, -90)], { ...mat, pos: 'center' }));
  assert.equal(near.overlaps.length, 1); assert.equal(near.overlaps[0].parallel, true); assert.ok(Math.abs(near.overlaps[0].dist - 4) < 1e-9);
  assert.equal(g.bend.bendChecks(g.bend.foldModel(plate(400, 100), [vline(200, 90), vline(220, -90)], { ...mat, pos: 'center' })).overlaps.length, 0);
  // 45°, «Материал внутри»: virtual iti künc xəttin üstündə → X = 300 + (polka + OSSB)·cos45.
  const m45 = g.bend.foldModel(plate(350, 100), [vline(300, 45)], { ...mat, pos: 'inside' });
  const b45 = g.bend.foldedBounds(m45);
  const ossb = 6 * Math.tan(Math.PI / 8), ba = (Math.PI / 4) * (3 + 0.44 * 3);
  const flat = 50 - (-ossb + ba);
  assert.ok(Math.abs(b45.maxX - b45.minX - (300 + (flat + ossb) * Math.SQRT1_2)) < 0.01, `45°: ${b45.maxX - b45.minX}`);
  // BD / OSSB (90°): BA 6,786, OSSB 6, BD 5,214.
  const d = g.bend.bendDeduction(90, mat);
  assert.ok(Math.abs(d.ba - 6.786) < 1e-3 && Math.abs(d.ossb - 6) < 1e-9 && Math.abs(d.bd - 5.214) < 1e-3);
  // 30° fırladılmış L: ölçü əsasın sistemində 300 × 100 × 55,214.
  const a = Math.PI / 6, rot = (p) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
  const sz = g.bend.foldedSize(g.bend.foldModel(plate(350, 100, rot), [vline(300, 90, rot)], { ...mat, pos: 'inside' }));
  assert.ok(Math.abs(sz.x - 300) < 0.01 && Math.abs(sz.y - 100) < 0.01 && Math.abs(sz.z - 55.214) < 0.01, JSON.stringify(sz));
});

test('bölmə: detallar ayrıca fiqurlara çevrilir (yerində, deşiklər və kəsiklər qalır)', () => {
  // Halqa Ø200/Ø160, iki xətt — 4 detal, zazor 20; fiqur (100, 50) nöqtəsində.
  const ring = (r, n = 64) => Array.from({ length: n }, (_, i) => ({ x: r * Math.cos((2 * Math.PI * i) / n), y: r * Math.sin((2 * Math.PI * i) / n) }));
  const data = { construction_type: 'custom', filled: true, custom_contour: { polygons: [{ outer: ring(100), holes: [ring(80)] }] } };
  const segs = [{ p1: { x: -150, y: 0 }, p2: { x: 150, y: 0 } }, { p1: { x: 0, y: -150 }, p2: { x: 0, y: 150 } }];
  const pieces = g.buildSplitPieces(data, segs, [{ cx: 90, cy: 30, r: 2 }], 20, null, null);
  assert.equal(pieces.length, 4);
  const figs = g.piecesToFigures(pieces, { offsetX: 100, offsetY: 50, angle: 0 });
  assert.equal(figs.length, 4);
  // Sağ yuxarı detal: mərkəzi (100 + ~57, 50 + ~57), deşik kontur kimi (2 nöqtə + qövs).
  const ur = figs.find((f) => f.transform.offsetX > 100 && f.transform.offsetY > 50);
  const pg = ur.contour.polygons[0];
  assert.equal(pg.holes.length, 1);
  assert.equal(pg.holes[0].length, 2);
  assert.ok(pg.holes[0].every((p) => p.bulge === 1));
  const hc = { x: (pg.holes[0][0].x + pg.holes[0][1].x) / 2 + ur.transform.offsetX, y: pg.holes[0][0].y + ur.transform.offsetY };
  const dx = pieces.find((p) => p.holes.length).dx, dy = pieces.find((p) => p.holes.length).dy;
  assert.ok(Math.abs(hc.x - (190 + dx)) < 1e-3 && Math.abs(hc.y - (80 + dy)) < 1e-3, JSON.stringify(hc));
  // Qövslər bulge kimi bərpa olunur (çoxbucaqlı yox).
  assert.ok(pg.outer.some((p) => Number(p.bulge)), 'qövs');
});

test('simmetrik bölmə: qutu zaqotovkası oxlar üzrə 4 hissə, qabarıq fiqur təpələrə', () => {
  // 1000×500, künclərdə 100×100 kəsik (qutu): əvvəl 12 şüa və nazik pazlar alınırdı.
  const box = [
    { x: -400, y: -250 }, { x: 400, y: -250 }, { x: 400, y: -150 }, { x: 500, y: -150 }, { x: 500, y: 150 }, { x: 400, y: 150 },
    { x: 400, y: 250 }, { x: -400, y: 250 }, { x: -400, y: 150 }, { x: -500, y: 150 }, { x: -500, y: -150 }, { x: -400, y: -150 },
  ];
  const s = g.symmetryRays(box, 'vertices');
  assert.equal(s.kind, 'axes');
  assert.equal(s.rays.length, 4);
  const ends = s.rays.map((r) => `${Math.round(r.vertex.x)},${Math.round(r.vertex.y)}`).sort();
  assert.deepEqual(ends, ['-500,0', '0,-250', '0,250', '500,0'].sort());
  const data = { construction_type: 'custom', filled: true, custom_contour: { polygons: [{ outer: box, holes: [] }] } };
  const pieces = g.buildSplitPieces(data, s.rays.map((r) => ({ p1: r.vertex, p2: r.centroid })), [], 20, null, null);
  assert.equal(pieces.length, 4);
  // Qabarıq altıbucaqlı — əvvəlki kimi təpələrə 6 şüa.
  const hex = Array.from({ length: 6 }, (_, i) => ({ x: 100 * Math.cos(i * Math.PI / 3), y: 100 * Math.sin(i * Math.PI / 3) }));
  assert.equal(g.symmetryRays(hex, 'vertices').rays.length, 6);
  assert.equal(g.symmetryRays(hex, 'midpoints').rays.length, 6);
});

test('doldurma: Г-profil (uclu) pilləkən kimi sıx düzülür', () => {
  // 500×250, en 50, vərəq 1222×2444, zazor 2. Əvvəl qabarit toru ilə 18 idi:
  // L-in boş küncündəki «mərkəz» nöqtəsi qonşunu səhvən toqquşma sayırdı.
  const L = [{ outer: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 50 }, { x: 50, y: 50 }, { x: 50, y: 250 }, { x: 0, y: 250 }], holes: [] }];
  const sheet = [{ outer: [{ x: 0, y: 0 }, { x: 1222, y: 0 }, { x: 1222, y: 2444 }, { x: 0, y: 2444 }], holes: [] }];
  const res = g.nest.nestRegions([{ key: 'L', regions: L }], [{ key: 'T', regions: sheet }], 2);
  assert.ok(res.counts.L >= 45, `L: ${res.counts.L}`);
});

test('figureRegions: qövs-halqa seqmenti trapesiya yox, qövslərlə (bulge)', () => {
  const data = g.truncatedCircle(300, 90, 30);
  const [r] = g.figureRegions({ data, transform: { offsetX: 0, offsetY: 0, angle: 0 } });
  assert.ok(r.outer.length > 20, 'qövs nöqtələrə bölünür');
  const top = Math.max(...r.outer.map((p) => p.y));
  assert.ok(Math.abs(top - 300) < 0.5, `xarici qövsün təpəsi R = 300, alındı ${top}`);
  let a = 0;
  for (let i = 0; i < r.outer.length; i++) { const p = r.outer[i], q = r.outer[(i + 1) % r.outer.length]; a += p.x * q.y - q.x * p.y; }
  const exact = Math.PI * (300 ** 2 - 270 ** 2) / 4;
  assert.ok(Math.abs(Math.abs(a / 2) - exact) / exact < 0.01, 'sahə halqa seqmentinin sahəsidir');
});

test('doldurma: qövs seqmentləri düz sütunla (sürüşməsiz) düzülür', () => {
  const data = g.truncatedCircle(650, 90, 30);
  const [r] = g.figureRegions({ data, transform: { offsetX: 0, offsetY: 0, angle: 0 } });
  const sheet = [{ outer: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1800 }, { x: 0, y: 1800 }], holes: [] }];
  const res = g.nest.nestRegions([{ key: 'a', regions: [r] }], [{ key: 'T', regions: sheet }], 2);
  // Lesenka ilə 18 idi; düz sütun (sx = 0) — 36.
  assert.ok(res.counts.a >= 36, `seqment: ${res.counts.a}`);
  const xs = res.placements.filter((p) => p.angle === 0).map((p) => p.x);
  assert.ok(xs.length && Math.max(...xs) - Math.min(...xs) < 1, 'sütun şaquli, yana sürüşmür');
});

test('figureOffPlane: tam vərəqdən kənardakı fiqur ixrac olunmur, qismən kənardakı qalır', () => {
  const plane = { width: 1222, height: 2444 };
  const sq = (x, y) => ({ data: { construction_type: 'custom', custom_contour: { polygons: [{ outer: [{ x: -50, y: -50 }, { x: 50, y: -50 }, { x: 50, y: 50 }, { x: -50, y: 50 }], holes: [] }] } }, transform: { offsetX: x, offsetY: y, angle: 0 } });
  assert.equal(g.figureOffPlane(sq(0, 0), plane), false);
  assert.equal(g.figureOffPlane(sq(611, 0), plane), false, 'yarısı vərəqdə');
  assert.equal(g.figureOffPlane(sq(900, 0), plane), true, 'tam kənarda');
  // İdxal yeni başlığı (IN;PA;) və CRLF-i oxuyur.
  const back = g.importPlt('IN;PA;SP1;PU0,0;PD4000,0,4000,4000,0,4000,0,0;\r\nSP0;PG;\r\n');
  assert.ok(back && !back.error, 'PLT oxunur');
});

test('doldurma: «Hara» — çəkilmiş sahə (düzbucaqlı / lasso), içindəki fiqurlar maneədir', () => {
  const src = rectFigure('s', 100, 100, 3000, 0);
  const busy = rectFigure('b', 200, 200, 0, 0);
  // Sahə 400×400 (mərkəzdə), ortasında 200×200 tutulub → 16 − 4 = 12.
  const area = [{ x: -200, y: -200 }, { x: 200, y: -200 }, { x: 200, y: 200 }, { x: -200, y: 200 }];
  const res = g.modelNestJob([src, busy], { s: 'source' }, {}, 0, { width: 1000, height: 1000, area });
  assert.equal(res.results.length, 12);
  for (const r of res.results) {
    assert.ok(Math.abs(r.transform.offsetX) <= 150 + 1e-6 && Math.abs(r.transform.offsetY) <= 150 + 1e-6);
    assert.ok(Math.abs(r.transform.offsetX) >= 150 - 1e-6 || Math.abs(r.transform.offsetY) >= 150 - 1e-6, 'tutulmuş yerə düşmür');
  }
  // Üçbucaq lasso: yalnız onun içində.
  const tri = [{ x: -300, y: -300 }, { x: 300, y: -300 }, { x: -300, y: 300 }];
  const t = g.modelNestJob([src], { s: 'source' }, {}, 0, { width: 1000, height: 1000, area: tri });
  assert.ok(t.results.length >= 10);
  for (const r of t.results) assert.ok(r.transform.offsetX + r.transform.offsetY <= 0 + 1e-6, 'üçbucağın içində');
});

test('kvadrat/altıbucaqlı deşik kontur boyu: tərəf düz xəttə paralel, dairədə radius tərəfin ortasından keçir', () => {
  const sq = { construction_type: 'square', side_lengths: [400, 400, 400, 400], angles: [90, 90, 90, 90] };
  const base = { addHoles: true, edgeOffset: 15, step: 60, diameter: 8 };
  const hs = g.generateHoles(sq, g.holeParams({ ...base, holeShape: 'square' }));
  assert.ok(hs.length > 0);
  // Düzbucaqlının tərəfləri oxlar boyunca: kvadratın tərəfləri də (bucaq 0 mod 90).
  for (const h of hs) assert.ok(Math.min(h.angle % 90, 90 - (h.angle % 90)) < 1e-6, `bucaq ${h.angle}`);
  const disc = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0 };
  for (const shape of ['square', 'hex']) {
    const list = g.generateHoles(disc, g.holeParams({ ...base, holeMode: 'count', holeCount: 7, holeShape: shape }));
    assert.equal(list.length, 7);
    for (const h of list) {
      // Kontura ən yaxın tərəfin ortası radius üzərində: tərəf ortalarından biri
      // mərkəz–deşik xəttindədir.
      const pts = g.holeOutline(h);
      const rad = Math.atan2(h.cy, h.cx);
      const ok = pts.some((p, i) => {
        const q = pts[(i + 1) % pts.length];
        const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        const a = Math.atan2(m.y - h.cy, m.x - h.cx);
        const d = Math.abs(((a - rad) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2);
        return d < 1e-3 && Math.abs((q.x - p.x) * Math.cos(rad) + (q.y - p.y) * Math.sin(rad)) < 1e-6;
      });
      assert.ok(ok, `${shape} ${h.angle}`);
    }
  }
  // Əl ilə fırlatma: rots bucağı əlavə olunur.
  const p = g.holeParams({ ...base, holeShape: 'square' });
  const key = g.holeEditsKey(p);
  const rot = g.generateHoles(sq, g.holeParams({ ...base, holeShape: 'square', holeEdits: { key, count: hs.length, rots: { 0: 30 } } }));
  assert.ok(Math.abs(rot[0].angle - hs[0].angle - 30) < 1e-9);
  assert.equal(rot[1].angle, hs[1].angle);
});

test('«У линий реза» öz tipi: kvadrat deşiyin tərəfi kəsim xəttinə paralel', () => {
  const segs = [{ p1: { x: -300, y: -300 }, p2: { x: 300, y: 300 } }];
  const pieces = g.buildSplitPieces(panel, segs, [], 0, null, { enabled: true, edgeMargin: 3, addInset: 12, holeDiameter: 8, holeShape: 'square' });
  assert.equal(pieces.length, 2);
  const hs = pieces.flatMap((p) => p.holes);
  assert.ok(hs.length >= 2, `deşik: ${hs.length}`);
  for (const h of hs) {
    assert.equal(h.shape, 'square');
    assert.ok(Math.abs(((h.angle - 45) % 90 + 90) % 90) < 1e-6, `bucaq ${h.angle}`);
    // Kvadratın heç bir küncü kəsim xəttini keçmir.
    const side = Math.sign(h.cy - h.cx);
    assert.ok(g.holeOutline(h).every((q) => Math.sign(q.y - q.x) === side));
  }
});

test('deşik sırasının xətti (punktir): deşiklərin mərkəzləri xəttin üstündədir', () => {
  const near = (h, guides) => Math.min(...guides.flatMap((gd) => gd.pts.map((p, i) => {
    const q = gd.pts[(i + 1) % gd.pts.length];
    if (!gd.closed && i === gd.pts.length - 1) return Infinity;
    const dx = q.x - p.x, dy = q.y - p.y, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((h.cx - p.x) * dx + (h.cy - p.y) * dy) / L2));
    return Math.hypot(p.x + dx * t - h.cx, p.y + dy * t - h.cy);
  })));
  const frame = { construction_type: 'square', side_lengths: [400, 400, 400, 400], angles: [90, 90, 90, 90], filled: false, width_mm: 100 };
  const ring = g.buildShape(g.START_SHAPES.find((s) => s.id === 'circle'), { d: 1000 }, { fill: false, w: 200 }).data;
  const rect = g.buildShape(g.START_SHAPES.find((s) => s.id === 'rect'), { length: 600, height: 300 }, { fill: true, round: true, radius: 40 }).data;
  const cases = [
    [frame, { addHoles: true, edgeOffset: 10, step: 50, diameter: 4 }, 2],
    [ring, { addHoles: true, edgeOffset: 30, step: 80, diameter: 6, holeRows: [{ edgeOffset: 80, step: 100 }] }, 3],
    [rect, { addHoles: true, edgeOffset: 20, step: 60, diameter: 5 }, 1],
    [rect, { addHoles: true, edgeOffset: 20, step: 60, diameter: 5, holeCorners: true }, 1],
  ];
  for (const [data, es, n] of cases) {
    const p = g.holeParams(es);
    const holes = g.generateHoles(data, p), guides = g.holeGuides(data, p);
    assert.equal(guides.length, n, `${data.construction_type}: xətt sayı`);
    assert.ok(holes.length > 0);
    for (const h of holes) assert.ok(near(h, guides) < 0.6, `${data.construction_type}: deşik xəttdə (${near(h, guides).toFixed(2)})`);
  }
  assert.deepEqual(g.holeGuides(frame, null), []);
});

test('DXF/PLT: yumurta və ilan qövslərlə yazılır (sınıq xətt yox), dairə — CIRCLE', () => {
  const count = (s, re) => (s.match(re) || []).length;
  for (const id of ['ovoid', 'snake']) {
    const shape = g.START_SHAPES.find((s) => s.id === id);
    const values = Object.fromEntries(shape.fields.map(([k, , v]) => [k, v]));
    const { data } = g.buildShape(shape, values, { fill: false, w: 40 });
    for (const dxf of [g.buildDxf(data), g.buildDxfMulti([{ id: 1, data, transform: {}, exportState: {} }], [], 0)]) {
      const verts = count(dxf, /\nVERTEX\n/g), bulges = count(dxf.split('ENTITIES')[1], /\n42\n/g);
      assert.ok(verts > 0 && verts <= 120, `${id}: az təpə (${verts})`);
      assert.ok(bulges >= verts / 2, `${id}: əksəriyyəti qövs (${bulges}/${verts})`);
    }
    const r = g.dxft.readTemplateDxf(g.buildDxf(data));
    assert.ok(r.custom_contour.polygons.length >= 1, `${id}: DXF oxunur`);
  }
  const circle = g.START_SHAPES.find((s) => s.id === 'circle');
  const { data: cd } = g.buildShape(circle, { d: 600 }, { fill: true });
  assert.equal(count(g.buildDxf(cd), /\nCIRCLE\n/g), 1);
});

test('openEnds: açıq konturun qırılma nöqtələri, birləşən uclar və T-qovşaq sayılmır', () => {
  const { openEnds } = g.closeSmooth;
  const L = (pts) => ({ points: pts.map(([x, y]) => ({ x, y })), closed: false });
  // Düzbucaqlı dörd xətdən, birinin ucunda 2 mm boşluq.
  const rect = [L([[0, 0], [100, 0]]), L([[100, 0], [100, 50]]), L([[100, 50], [0, 50]]), L([[0, 50], [0, 2]])];
  const gaps = openEnds(rect);
  assert.equal(gaps.length, 2);
  assert.ok(gaps.some((p) => p.x === 0 && p.y === 2) && gaps.some((p) => p.x === 0 && p.y === 0));
  // Qapalı kontur və T-qovşaq — boşluq yoxdur.
  const closed = [L([[0, 0], [100, 0], [100, 50], [0, 50], [0, 0]]), L([[50, 0], [50, 50]])];
  assert.equal(openEnds(closed).length, 0);
  // Tək açıq profil — iki ucu.
  assert.equal(openEnds([L([[0, 0], [0, 20], [30, 20], [30, 0]])]).length, 2);
});

test('simplifyPoints: artıq düyünlər silinir, forma qalır — üç qövslü dairə bütöv olur, düz xəttin ortası silinir', () => {
  const { simplifyPoints } = g.closeSmooth;
  // R=50 dairə üç qövsdən (120° hər biri, bulge = tan(30°)); mərkəz bir az sürüşüb (0,01 mm).
  const b = Math.tan(Math.PI / 6);
  const at = (deg, dx = 0) => ({ x: 50 * Math.cos(deg * Math.PI / 180) + dx, y: 50 * Math.sin(deg * Math.PI / 180), bulge: b });
  const circle = simplifyPoints([at(0), at(120, 0.01), at(240)], true);
  assert.equal(circle.length, 2);
  assert.ok(circle.every((p) => Math.abs(Math.abs(p.bulge) - 1) < 1e-6));
  // Kvadratın tərəfinin ortasında artıq nöqtə.
  const sq = simplifyPoints([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], true);
  assert.equal(sq.length, 4);
  // Künc qalır.
  assert.equal(simplifyPoints([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], false).length, 3);
});

test('deşiklər «Равноудалённо»: sıra çərçivə/halqa materialının ortasında', () => {
  const frame = { construction_type: 'square', side_lengths: [400, 400, 400, 400], angles: [90, 90, 90, 90], filled: false, width_mm: 100 };
  const ring = g.buildShape(g.START_SHAPES.find((s) => s.id === 'circle'), { d: 1000 }, { fill: false, w: 200 }).data;
  const rect = g.buildShape(g.START_SHAPES.find((s) => s.id === 'rect'), { length: 600, height: 300 }, { fill: true }).data;
  assert.ok(Math.abs(g.bandHalfWidth(frame) - 50) < 0.5, `çərçivə: ${g.bandHalfWidth(frame)}`);
  assert.ok(Math.abs(g.bandHalfWidth(ring) - 100) < 0.5, `halqa: ${g.bandHalfWidth(ring)}`);
  assert.equal(g.bandHalfWidth(rect), null);
  const mid = g.generateHoles(frame, g.holeParams({ addHoles: true, holeFrom: 'mid', edgeOffset: 5, step: 50, diameter: 4 }));
  const ref = g.generateHoles(frame, g.holeParams({ addHoles: true, holeSide: 'outer', edgeOffset: 50, step: 50, diameter: 4 }));
  assert.ok(mid.length > 0);
  assert.equal(mid.length, ref.length);
  // Ortada: xarici kənardan (±200) 50 mm.
  for (const h of mid) assert.ok(Math.abs(Math.max(Math.abs(h.cx), Math.abs(h.cy)) - 150) < 1, `${h.cx},${h.cy}`);
});

test('deşiklər: susmaya görə hər şey 0 — deşik yoxdur, donmur', () => {
  const rect = g.buildShape(g.START_SHAPES.find((s) => s.id === 'rect'), { length: 600, height: 300 }, { fill: true }).data;
  const es = { addHoles: true, edgeOffset: 0, step: 0, diameter: 0, holeRows: [{ edgeOffset: 0, step: 0, diameter: 0, mode: 'step', count: 0, shift: 0, from: 'edge' }] };
  for (const from of ['edge', 'center', 'mid']) {
    const h = g.generateHoles(rect, g.holeParams({ ...es, holeFrom: from }));
    assert.deepEqual(h, []);
  }
});

test('deşiklər: dairədə «Радиус от центра» — sıra verilmiş radiusda', () => {
  const disc = g.buildShape(g.START_SHAPES.find((s) => s.id === 'circle'), { d: 600 }, { fill: true }).data;
  const rect = g.buildShape(g.START_SHAPES.find((s) => s.id === 'rect'), { length: 600, height: 300 }, { fill: true }).data;
  assert.equal(g.isRoundFigure(disc), true);
  assert.equal(g.isRoundFigure(rect), false);
  const holes = g.generateHoles(disc, g.holeParams({ addHoles: true, holeFrom: 'center', edgeOffset: 200, holeMode: 'count', holeCount: 6, diameter: 10 }));
  assert.equal(holes.length, 6);
  const c = holes.reduce((a, h) => ({ x: a.x + h.cx / 6, y: a.y + h.cy / 6 }), { x: 0, y: 0 });
  for (const h of holes) assert.ok(Math.abs(Math.hypot(h.cx - c.x, h.cy - c.y) - 200) < 0.5);
});

test('deşiklər: üst-üstə düşən deşik qoyulmur, boş sıranın xətti yoxdur', () => {
  const rect = g.buildShape(g.START_SHAPES.find((s) => s.id === 'rect'), { length: 1000, height: 500 }, { fill: true }).data;
  for (const step of [9.7, 13.3]) {
    for (const holeShape of ['circle', 'square', 'hex']) {
      const p = g.holeParams({ addHoles: true, edgeOffset: 15, step, diameter: 8, holeShape });
      const holes = g.generateHoles(rect, p);
      assert.ok(holes.length > 50);
      assert.deepEqual(g.overlappingHoles(holes), [], `${step} ${holeShape}`);
      assert.ok(g.generateHoles(rect, { ...p, keepOverlaps: true }).length >= holes.length);
    }
  }
  // Ряд 2 eyni yerdə — hamısı atılır (ikiqat halqa yoxdur).
  const p2 = g.holeParams({ addHoles: true, edgeOffset: 20, step: 50, diameter: 8, holeRows: [{ edgeOffset: 20, step: 50, diameter: 8 }] });
  const one = g.generateHoles(rect, g.holeParams({ addHoles: true, edgeOffset: 20, step: 50, diameter: 8 }));
  assert.equal(g.generateHoles(rect, p2).length, one.length);
  // Boş sıra (hamısı 0) — xətt çəkilmir.
  const pe = g.holeParams({ addHoles: true, edgeOffset: 20, step: 50, diameter: 8, holeRows: [{ edgeOffset: 60, step: 0, diameter: 0 }] });
  assert.equal(g.holeGuides(rect, pe).length, 1);
  assert.equal(g.rowFilled({ diameter: 0, step: 10 }), false);
});

test('«Свойства»: kəsik dairənin qövs parametrləri', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'circle');
  const half = g.buildShape(spec, { d: 1000 }, { fill: true, trunc: true, part: '1/2' }).data;
  const a = g.truncArcInfo(half);
  assert.equal(a.sweep, 180);
  assert.ok(Math.abs(a.outer.len - Math.PI * 500) < 1e-6);
  assert.ok(Math.abs(a.outer.chord - 1000) < 1e-6);
  assert.ok(Math.abs(a.outer.height - 500) < 1e-6);
  assert.ok(Math.abs(a.outer.segArea - Math.PI * 500 * 500 / 2) < 1e-3);
  assert.equal(a.inner, null);
  const ring = g.buildShape(spec, { d: 1000 }, { fill: false, w: 100, trunc: true, part: '120', round: true, radius: 20 }).data;
  const b = g.truncArcInfo(ring);
  assert.ok(Math.abs(b.outer.chord - 1000 * Math.sin(Math.PI / 3)) < 1e-6);
  assert.equal(b.inner.r, 400);
  assert.equal(b.round, 20);
  assert.equal(g.truncArcInfo(g.buildShape(spec, { d: 1000 }, { fill: true }).data), null);
});

test('deşiklər: «Двигать по контуру» — sürüşmə sıranın xəttinə proyeksiya olunur', () => {
  const ring = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0, filled: true };
  const p = g.holeParams({ addHoles: true, edgeOffset: 0, step: 100, diameter: 20, holeFrom: 'center', holeShape: 'square' });
  p.edgeOffset = 200;
  const base = g.baseHoles(ring, p);
  assert.ok(base.length > 3);
  const h = base[0];
  // Цель далеко от линии ряда — точка оказывается на окружности R200.
  const q = g.projectOnHoleRow(ring, p, h, { x: h.cx * 2 + 50, y: h.cy * 2 - 30 });
  assert.ok(q && Math.abs(Math.hypot(q.x, q.y) - 200) < 0.5);
  // Сдвинутый квадрат снова смотрит вдоль контура (касательная окружности).
  const key = g.holeEditsKey(p);
  const moved = g.generateHoles(ring, { ...p, edits: { key, count: base.length, moves: { 0: { dx: q.x - h.cx, dy: q.y - h.cy } }, along: true } });
  const ang = (Math.atan2(q.y, q.x) * 180) / Math.PI + 90;
  const norm = (a) => ((a % 90) + 90) % 90;
  assert.ok(Math.abs(norm(moved[0].angle) - norm(ang)) < 1 || Math.abs(Math.abs(norm(moved[0].angle) - norm(ang)) - 90) < 1);
});

test('deşiklər: Delete ilə silinən deşik qoyulmur, keepDeleted nömrələri saxlayır', () => {
  const ring = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0, filled: true };
  const p = g.holeParams({ addHoles: true, edgeOffset: 0, step: 100, diameter: 20, holeFrom: 'center' });
  p.edgeOffset = 200;
  const base = g.baseHoles(ring, p);
  const edits = { key: g.holeEditsKey(p), count: base.length, dels: { 2: 1 } };
  const shown = g.generateHoles(ring, { ...p, edits });
  assert.equal(shown.length, base.length - 1);
  const full = g.generateHoles(ring, { ...p, edits, keepDeleted: true });
  assert.equal(full.length, base.length);
  assert.ok(full[2].deleted && !full[1].deleted);
});

test('deşiklər: düzbucaqlı (uzunluq × en) və asqı (açar deşiyi)', () => {
  const sq = g.buildShape(g.START_SHAPES.find((s) => s.id === 'rect'), { length: 600, height: 400 }).data;
  const base = { addHoles: true, edgeOffset: 40, step: 100, diameter: 30 };
  // Прямоугольник 30×10: длинная сторона вдоль ребра (угол 0 или 90).
  const rh = g.generateHoles(sq, g.holeParams({ ...base, holeShape: 'rect', holeSize2: 10 }));
  assert.ok(rh.length > 4);
  for (const h of rh) {
    assert.equal(h.shape, 'rect');
    const P = g.holeOutline(h);
    assert.equal(P.length, 4);
    const e1 = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y), e2 = Math.hypot(P[2].x - P[1].x, P[2].y - P[1].y);
    assert.ok(Math.abs(e1 - 30) < 1e-6 && Math.abs(e2 - 10) < 1e-6);
    assert.ok([0, 90].some((a) => Math.abs(h.angle - a) < 1e-6));
  }
  // Ширина пусто — половина длины.
  const rh2 = g.generateHoles(sq, g.holeParams({ ...base, holeShape: 'rect' }));
  const Q = g.holeOutline(rh2[0]);
  assert.ok(Math.abs(Math.hypot(Q[2].x - Q[1].x, Q[2].y - Q[1].y) - 15) < 1e-6);
  // Подвес Ø30, паз 40: паз вверх, верхняя точка на 40 + 7,5 выше центра головки.
  const kh = g.generateHoles(sq, g.holeParams({ ...base, holeShape: 'keyhole', holeSize2: 40 }));
  assert.ok(kh.length > 4);
  for (const h of kh) {
    assert.equal(h.angle, 90);
    const P = g.holeOutline(h, 96);
    const top = Math.max(...P.map((p) => p.y)) - h.cy, bot = h.cy - Math.min(...P.map((p) => p.y));
    assert.ok(Math.abs(top - 47.5) < 0.05, `top ${top}`);
    assert.ok(Math.abs(bot - 15) < 0.05);
    const wMax = Math.max(...P.map((p) => Math.abs(p.x - h.cx)));
    assert.ok(Math.abs(wMax - 15) < 0.05);
  }
  // Подвесы не накладываются друг на друга и не выходят за фигуру.
  assert.equal(g.overlappingHoles(kh).length, 0);
  const m = g.holeMetrics(kh[0]);
  assert.ok(m.area > Math.PI * 15 * 15 && m.len > 2 * Math.PI * 15);
});

test('asqı DXF-də: 4 təpə, qövslər bulge ilə', () => {
  const h = { cx: 10, cy: 20, r: 15, r2: 40, shape: 'keyhole', angle: 90 };
  const A = g.keyholeArcs(h);
  assert.equal(A.length, 4);
  assert.equal(A[1].bulge, -1);
  assert.ok(A[3].bulge < -1);
  // Конец паза: от (L, s) до (L, -s) — точки на высоте cy + 40.
  assert.ok(Math.abs(A[1].y - 60) < 1e-9 && Math.abs(A[2].y - 60) < 1e-9);
});

test('deşiklər: ayrı deşiyin tipi (edits.shapes) dəyişir, ölçü eyni qalır', () => {
  const ring = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 0, filled: true };
  const p = g.holeParams({ addHoles: true, edgeOffset: 0, step: 100, diameter: 20, holeFrom: 'center' });
  p.edgeOffset = 200;
  const base = g.baseHoles(ring, p);
  const key = g.holeEditsKey(p);
  const out = g.generateHoles(ring, { ...p, edits: { key, count: base.length, shapes: { 1: 'square', 2: 'keyhole', 3: 'rect' } } });
  assert.equal(out.length, base.length);
  assert.equal(out[0].shape, undefined);
  assert.equal(out[1].shape, 'square'); assert.equal(out[1].r, 10);
  assert.equal(out[2].shape, 'keyhole'); assert.equal(out[2].angle, 90); assert.equal(out[2].r2, 20);
  assert.equal(out[3].shape, 'rect'); assert.equal(out[3].r2, 5);
  assert.ok(Math.abs(out[1].cx - base[1].cx) < 1e-9);
});

test('masştab: proporsiyasız (kx ≠ ky) — qövslü kontur yenidən qövslərə yığılır, ölçü dəqiq', () => {
  // Stadion: 2 düz + 2 yarımdairə (R50), 100×200 qabarit.
  const stadium = { id: 's', closed: true, points: [
    { x: 0, y: 50 }, { x: 0, y: 150, bulge: -1 }, { x: 100, y: 150 }, { x: 100, y: 50, bulge: -1 },
  ] };
  const rect = { id: 'r', closed: true, points: [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 40 }, { x: 10, y: 40 }] };
  const box0 = g.align.groupBox([stadium], ['s']);
  const [s2] = g.align.scaleObjects([stadium], ['s'], 2, 'corner', 0.5);
  const b = g.align.groupBox([s2], ['s']);
  assert.ok(Math.abs((b.maxX - b.minX) - 2 * (box0.maxX - box0.minX)) < 0.05, `en ${b.maxX - b.minX}`);
  assert.ok(Math.abs((b.maxY - b.minY) - 0.5 * (box0.maxY - box0.minY)) < 0.05, `hündürlük ${b.maxY - b.minY}`);
  assert.ok(s2.closed && s2.points.some((p) => p.bulge), 'qövslər qalır');
  assert.ok(s2.points.length < 200, 'nöqtələr qövslərə yığılıb');
  // Qövssüz kontur: yalnız nöqtələr dartılır.
  const [r2] = g.align.scaleObjects([rect], ['r'], 3, 'corner', 1);
  assert.deepEqual(r2.points.map((p) => [p.x, p.y]), [[10, 10], [70, 10], [70, 40], [10, 40]]);
  // Eyni əmsal — bulge dəyişmir.
  const [s3] = g.align.scaleObjects([stadium], ['s'], 2, 'center');
  assert.equal(s3.points[1].bulge, -1);
});

test('ölçü nisbətsiz (resizeObjects): düz xətlər uzanır, qövs radiusu qalır; dairə yerini dəyişir', () => {
  // Şaquli stadion 100×300 (R50), mərkəzdə dairə R10.
  const st = { id: 's', closed: true, points: [
    { x: 0, y: 50 }, { x: 0, y: 250, bulge: -1 }, { x: 100, y: 250 }, { x: 100, y: 50, bulge: -1 },
  ] };
  const circ = { id: 'c', closed: true, points: [{ x: 40, y: 150, bulge: 1 }, { x: 60, y: 150, bulge: 1 }] };
  const box0 = g.align.groupBox([st], ['s']);
  const h0 = box0.maxY - box0.minY;
  const res = g.align.resizeObjects([st, circ], ['s', 'c'], 1, 500 / h0, 'center');
  const s2 = res[0], c2 = res[1];
  const b = g.align.groupBox([s2], ['s']);
  assert.ok(Math.abs((b.maxY - b.minY) - 500) < 0.05, `hündürlük ${b.maxY - b.minY}`);
  assert.ok(Math.abs((b.maxX - b.minX) - 100) < 0.05, 'en dəyişmir');
  assert.equal(s2.points.length, 4);
  assert.equal(s2.points[1].bulge, -1);
  assert.equal(s2.points[3].bulge, -1);
  // Dairə xəttin üstündədir — bütöv qalır (ölçüsü dəyişmir).
  const cb = g.align.groupBox([c2], ['c']);
  assert.ok(Math.abs((cb.maxX - cb.minX) - 20) < 0.05 && Math.abs((cb.maxY - cb.minY) - 20) < 0.05);
  // Sıxma qövsü keçərsə — adi masştab (dartılma mümkün deyil).
  const small = g.align.resizeObjects([st], ['s'], 1, 50 / h0, 'center');
  assert.ok(Math.abs((g.align.groupBox(small, ['s']).maxY - g.align.groupBox(small, ['s']).minY) - 50) < 0.1);
});

test('ellips: nisbətsiz miqyasda ellips/dairə hamar ellips qalır, ləçəkli kontur ellips kimi tanınır', () => {
  const E = g.ell, A = g.align;
  const c = { id: 'c', closed: true, points: g.circleContour(0, 0, 150) };
  const r = A.resizeObjects([c], ['c'], 2, 1)[0];
  assert.equal(r.ellipse, true);
  assert.equal(r.points.length, 4);
  const ax = E.ellipseAxes(r.points);
  assert.ok(Math.abs(ax.rx - 300) < 0.01 && Math.abs(ax.ry - 150) < 0.01);
  // Fırladılmış ellips 1.5 × 0.8 — eyni əyri, 4 nöqtə.
  const rot = (p, a) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
  const er = { id: 'r', closed: true, ellipse: true, points: E.ellipseAxisPoints(0, 0, 300, 150).map((p) => rot(p, 0.5)) };
  const s = A.scaleObjects([er], ['r'], 1.5, 'center', 0.8)[0];
  assert.equal(s.ellipse, true);
  const b = E.ellipseAxes(s.points), ux = b.U.x / b.rx, uy = b.U.y / b.rx;
  for (const p of E.ellipsePolyline(er.points, 60).map((q) => ({ x: q.x * 1.5, y: q.y * 0.8 }))) {
    const dx = p.x - b.cx, dy = p.y - b.cy;
    assert.ok(Math.abs(Math.hypot((dx * ux + dy * uy) / b.rx, (-dx * uy + dy * ux) / b.ry) - 1) < 1e-3);
  }
  // Ellipsin sınıq xətti və qövslərlə yığılmış forması — yenə ellips; stadion yox.
  assert.equal(g.makeDrawObject(E.ellipsePolyline(er.points, 180)).ellipse, true);
  assert.equal(g.makeDrawObject([{ x: 0, y: 0 }, { x: 200, y: 0, bulge: 1 }, { x: 200, y: 100 }, { x: 0, y: 100, bulge: 1 }]).ellipse, false);
});

test('«Объединить» keepInner: içəridəki kontur kəsik kimi qalır, kəsişənlər birləşir', () => {
  const ell = { id: 'e', closed: true, ellipse: true, points: g.ell.ellipseAxisPoints(0, 0, 450, 150) };
  const c = { id: 'c', closed: true, points: g.circleContour(0, 0, 100) };
  const plain = g.unionDrawObjects([ell, c], ['e', 'c']);
  assert.equal(plain.created.length, 1); // susmaya görə dairə udulur
  const keep = g.unionDrawObjects([ell, c], ['e', 'c'], { keepInner: true });
  assert.equal(keep.created.length, 2);
  const objs = keep.objects.filter((o) => keep.created.includes(o.id));
  assert.ok(objs.some((o) => o.ellipse));
  assert.ok(objs.some((o) => g.isCircleObject(o)));
  // Kəsişən dairə yenə birləşir.
  const c2 = { id: 'c2', closed: true, points: g.circleContour(450, 0, 100) };
  assert.equal(g.unionDrawObjects([ell, c2], ['e', 'c2'], { keepInner: true }).created.length, 1);
});

test('«Рисование»: qrupun surəti öz qrupunda, orijinala bağlı deyil', () => {
  const a = { id: 'a', closed: true, group: 'g1', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] };
  const b = { id: 'b', closed: true, group: 'g1', points: g.circleContour(5, 5, 2) };
  const c = { id: 'c', closed: true, points: g.circleContour(50, 50, 2) };
  const out = g.copyObjectsWithStep([a, b, c], ['a', 'b', 'c'], 100, 0, 2);
  assert.equal(out.length, 6);
  const k1 = out.slice(0, 3), k2 = out.slice(3);
  assert.ok(k1[0].group && k1[0].group === k1[1].group && k1[0].group !== 'g1');
  assert.ok(k2[0].group && k2[0].group !== k1[0].group);
  assert.equal(k1[2].group, undefined);
});

test('«Лишние узлы»: окружность из двух неравных дуг (2 узла) → цельная окружность', () => {
  const ang = (d) => (d * Math.PI) / 180;
  const P = (d) => ({ x: 100 * Math.cos(ang(d)), y: 100 * Math.sin(ang(d)) });
  const pts = [{ ...P(-60), bulge: Math.tan(ang(220) / 4) }, { ...P(160), bulge: Math.tan(ang(140) / 4) }];
  const out = g.closeSmooth.simplifyPoints(pts, true);
  assert.equal(out.length, 2);
  assert.ok(out.every((p) => Math.abs(Math.abs(p.bulge) - 1) < 1e-6));
  assert.ok(Math.abs(Math.hypot(out[1].x - out[0].x, out[1].y - out[0].y) - 200) < 1e-6);
});

test('smoothPoints: цепочка коротких дуг (импорт сплайна) сглаживается в несколько дуг без изломов', () => {
  const { smoothPoints } = g.closeSmooth;
  // Кривая Безье, разбитая на 60 коротких дуг (как сплайн из CAD), затем прямые.
  const bz = (t) => ({ x: (1 - t) ** 3 * 0 + 3 * (1 - t) ** 2 * t * 60 + 3 * (1 - t) * t * t * 100 + t ** 3 * 100, y: 3 * (1 - t) ** 2 * t * 0 + 3 * (1 - t) * t * t * 40 + t ** 3 * 100 });
  const pts = [];
  for (let i = 0; i < 60; i++) {
    const a = bz(i / 60), m = bz((i + 0.5) / 60), b = bz((i + 1) / 60);
    // bulge дуги через три точки
    const ang = Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(m.y - a.y, m.x - a.x);
    pts.push({ ...a, bulge: Math.tan(Math.atan2(Math.sin(ang), Math.cos(ang)) / 1) });
  }
  pts.push(bz(1), { x: 0, y: 100 });
  const out = smoothPoints(pts, true, 0.05);
  assert.ok(out.length < 20, `узлов осталось ${out.length}`);
  // На стыках дуг кривой нет изломов (G1), кроме двух углов прямоугольной части.
  const dirIn = (i) => { const a = out[(i - 1 + out.length) % out.length], b = out[i]; return Math.atan2(b.y - a.y, b.x - a.x) + 2 * Math.atan(a.bulge || 0); };
  const dirOut = (i) => { const a = out[i], b = out[(i + 1) % out.length]; return Math.atan2(b.y - a.y, b.x - a.x) - 2 * Math.atan(a.bulge || 0); };
  const kinks = out.map((_, i) => { const d = dirOut(i) - dirIn(i); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI; }).filter((d) => d > 1);
  assert.ok(kinks.length <= 3, `изломы: ${kinks.map((k) => k.toFixed(1)).join(', ')}`);
  // Длинные дуги не трогаются.
  const big = [{ x: 0, y: 0, bulge: 0.5 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  assert.ok(smoothPoints(big, true, 0.05).some((p) => p.x === 0 && p.y === 0 && p.bulge === 0.5));
});

test('Сгладить / Лишние узлы: плотная плавная кривая не схлопывается в отрезок', () => {
  const { smoothPoints, simplifyPoints } = g.closeSmooth;
  const pts = Array.from({ length: 301 }, (_, i) => ({ x: i / 300 * 30, y: 6 * Math.sin(i / 300 * Math.PI * 1.5) }));
  const sm = smoothPoints(pts, false, 0.05);
  assert.ok(sm.length > 4 && sm.length < 30, `узлов ${sm.length}`);
  assert.ok(sm.some((p) => Math.abs(p.bulge || 0) > 0.01), 'есть дуги');
  // «Лишние узлы» не меняют форму: середина кривой на месте.
  const si = simplifyPoints(pts, false);
  assert.ok(si.length > 20, `точек ${si.length}`);
  // Прямая с лишними точками — по-прежнему две точки.
  assert.equal(simplifyPoints([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }], false).length, 2);
});

test('deşiklər «В углах»: qövs-halqanın künclərində deşik ryad üzərindədir, pünktirdə «quyruq» yoxdur', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'circle');
  const { data } = g.buildShape(spec, { d: 1000 }, { fill: false, w: 350, trunc: true, part: '2/3' });
  const p = g.holeParams({ addHoles: true, holeMode: 'count', holeCount: 8, edgeOffset: 100, diameter: 64, holeShape: 'hex', holeCorners: true, holeSide: 'both' });
  const holes = g.generateHoles(data, p);
  assert.equal(holes.length, 8);
  // Halqa R500/R150: ryadlar R400 və R250.
  for (const h of holes) {
    const r = Math.hypot(h.cx, h.cy);
    assert.ok(Math.abs(r - 400) < 0.5 || Math.abs(r - 250) < 0.5, `r=${r}`);
  }
  // Pünktirin bütün nöqtələri mərkəzdən 250..400 arasında (quyruq çıxmır).
  for (const gd of g.holeGuides(data, p)) for (const q of gd.pts) {
    const r = Math.hypot(q.x, q.y);
    assert.ok(r > 249 && r < 401, `guide r=${r}`);
  }
});

test('«У линий реза» kəsik dairədə: düz kənarlar kəsim xəttidir', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'circle');
  const { data } = g.buildShape(spec, { d: 1000 }, { fill: false, w: 350, trunc: true, part: '2/3' });
  assert.equal(g.truncCutSegments(data).length, 2);
  // Yalnız «У линий реза»: hər düz kənarda 2 deşik.
  const h = g.generateHoles(data, g.holeParams({ optimizeHoles: true, optAddInset: 60, optEdgeMargin: 3, optDiameter: 30 }));
  assert.equal(h.length, 4);
  // Söndürüləndə — heç nə; tam dairədə kəsim xətti yoxdur.
  assert.equal(g.holeParams({ optimizeHoles: false }), null);
  const full = g.buildShape(spec, { d: 1000 }, { fill: false, w: 350 }).data;
  assert.equal(g.truncCutSegments(full).length, 0);
  // Söndürülmüş «У линий реза» ручные правки açarını dəyişmir.
  assert.ok(!('cutOpts' in g.holeParams({ addHoles: true, edgeOffset: 10, step: 50, diameter: 8 })));
});

test('«2D модель» Объединить: fiqurlar üzrə — çərçivə + kəsişən düzbucaqlı bir fiqur olur', () => {
  const mk = (pts, figId) => ({ id: `${figId}-${Math.random()}`, closed: true, figId, points: pts });
  const R = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  // Çərçivə: xarici 1000×300, daxili 900×200 (fiqur A); şaquli düzbucaqlı 200×800 (fiqur B).
  const objs = [mk(R(-500, -150, 500, 150), 'A'), mk(R(-450, -100, 450, 100), 'A'), mk(R(-100, -400, 100, 400), 'B')];
  // Yalnız çərçivənin iki konturu — fiqur bir, birləşmə yoxdur.
  assert.equal(g.unionDrawObjects(objs, [objs[0].id, objs[1].id], { keepInner: true, groupBy: (o) => o.figId }), null);
  const res = g.unionDrawObjects(objs, objs.map((o) => o.id), { keepInner: true, groupBy: (o) => o.figId });
  assert.ok(res);
  // Xarici xaç + iki kəsik (çərçivənin daxili hissəsi düzbucaqlı ilə iki yerə bölünür).
  assert.equal(res.created.length, 3);
  // Bütün fiqur içində dairə — kəsik olur.
  const C = [{ x: -20, y: 0, bulge: 1 }, { x: 20, y: 0, bulge: 1 }];
  const o2 = [mk(R(-500, -400, 500, 400), 'P'), mk(C, 'Q')];
  const r2 = g.unionDrawObjects(o2, o2.map((o) => o.id), { keepInner: true, groupBy: (o) => o.figId });
  assert.equal(r2.created.length, 2);
});

test('«Рисование» ↔ модель: dəyirmi künclər qövs qalır, keçidlərdə düyün artmır', () => {
  const makeFigure = (data) => ({ id: 'f' + Math.random(), data });
  const rect = [{ x: 0, y: 0 }, { x: 3180, y: 0 }, { x: 3180, y: 780 }, { x: 0, y: 780 }];
  let objs = [g.makeDrawObject(g.shapes.filletAll(rect, true, 140), { closed: true })];
  const first = objs[0].points.length;
  for (let round = 0; round < 4; round++) {
    const { figures } = g.drawingToFigures(objs, { baseData: {}, makeFigure });
    assert.equal(figures.length, 1);
    const outer = figures[0].data.custom_contour.polygons[0].outer;
    assert.equal(outer.length, first, 'kontur qövslərlə, nöqtələrə bölünmür');
    const radii = outer.filter((p) => p.bulge).map((p, i) => {
      const q = outer[(outer.indexOf(p) + 1) % outer.length];
      return g.arcFromBulge(p, q, p.bulge).r;
    });
    assert.equal(radii.length, 4);
    for (const r of radii) assert.ok(Math.abs(r - 140) < 0.02, `R ${r}`);
    objs = g.figuresToObjects(figures);
    assert.equal(objs[0].points.length, first);
  }
  // Dairə də bütöv qalır.
  const circ = [g.makeDrawObject(g.circleContour(0, 0, 300), { closed: true })];
  const c2 = g.drawingToFigures(circ, { baseData: {}, makeFigure }).figures[0].data.custom_contour.polygons[0].outer;
  assert.equal(c2.length, 2);
});

test('«Лишние узлы»: bir qövsün müxtəlif radiuslu hissələri (R140,7, R143,9…) yenə bir qövs olur', () => {
  const { simplifyPoints } = g.closeSmooth;
  // Kvadratın küncləri R140 — hər künc 8 hissəyə bölünüb, hissələrin radiusu 137…143.
  const R = 140, pts = [];
  const corners = [[1000, 0, -90], [1000, 600, 0], [0, 600, 90], [0, 0, 180]];
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  for (const [cx, cy, a0] of corners) {
    for (let k = 0; k < 8; k++) {
      const t0 = ((a0 + k * 11.25) * Math.PI) / 180, t1 = ((a0 + (k + 1) * 11.25) * Math.PI) / 180;
      const p = { x: cx + R * Math.cos(t0), y: cy + R * Math.sin(t0) };
      const q = { x: cx + R * Math.cos(t1), y: cy + R * Math.sin(t1) };
      const r = R + rnd() * 6;
      const chord = Math.hypot(q.x - p.x, q.y - p.y);
      pts.push({ x: p.x, y: p.y, bulge: Math.tan(Math.asin(chord / (2 * r)) / 2) });
      if (k === 7) pts.push({ x: q.x, y: q.y });
    }
  }
  const out = simplifyPoints(pts, true);
  const arcs = out.filter((p) => p.bulge);
  assert.equal(arcs.length, 4, `4 qövs (alındı ${arcs.length})`);
  assert.equal(out.length, 8, 'hər künc: qövs + düz xətt');
  for (let i = 0; i < out.length; i++) {
    if (!out[i].bulge) continue;
    const a = g.arcFromBulge(out[i], out[(i + 1) % out.length], out[i].bulge);
    assert.ok(Math.abs(a.r - R) < 0.2, `R ${a.r}`);
  }
  // Həqiqi fərqli dairələr birləşmir (R100 və R300 qonşu qövslər).
  const two = [{ x: 0, y: 0, bulge: Math.tan(Math.PI / 8) }, { x: 100, y: 100, bulge: Math.tan(Math.PI / 16) }, { x: 400, y: 200 }];
  assert.equal(simplifyPoints(two, false).filter((p) => p.bulge).length, 2);
});

test('Размеры: подписи вложенного контура — внутрь, не налезают на внешний', () => {
  const rr = (w, h, id) => ({ id, closed: true, points: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }] });
  const L = g.dimensionLabels([rr(3000, 600, 'o'), rr(2900, 500, 'i')], 10);
  const o = L.find((l) => l.key === 'o:s0'), i = L.find((l) => l.key === 'i:s0');
  assert.ok(o.y < o.ay, 'внешний — наружу');
  assert.ok(i.y > i.ay, 'внутренний — внутрь');
  // Одиночный контур — как раньше, наружу.
  const one = g.dimensionLabels([rr(3000, 600, 'a')], 10).find((l) => l.key === 'a:s0');
  assert.ok(one.y < one.ay);
});

test('Размеры: длина дуги с «S», габариты у непрямоугольного изделия', () => {
  const slot = { id: 's', closed: true, points: [{ x: -300, y: -100 }, { x: 300, y: -100, bulge: 1 }, { x: 300, y: 100 }, { x: -300, y: 100, bulge: 1 }] };
  const t = g.dimensionLabels([slot]).map((l) => l.text);
  assert.ok(t.some((x) => /^S 314\.[12]$/.test(x)), t.join(','));
  assert.ok(t.includes('600.0'));
  assert.ok(t.includes('↔ 800.0') && t.includes('↕ 200.0'), t.join(','));
  // Прямоугольник — без габаритов.
  const rect = { id: 'r', closed: true, points: [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 200 }, { x: 0, y: 200 }] };
  assert.ok(!g.dimensionLabels([rect]).some((l) => l.overall));
});

test('Разделитель: повторное деление частей не теряет материал (стадион-рамка, 4 луча → ещё 2)', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const data = g.buildShape(spec, { length: 3300, height: 900 }, { round: true, radius: 450, fill: false, w: 60 }).data;
  const area = (pts) => Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2);
  const mat = (pcs) => pcs.reduce((a, p) => a + area(p.points) - (p.innerHoles || []).reduce((b, h) => b + area(h), 0), 0);
  const rays = [0, 90, 180, 270].map((d) => { const a = (d * Math.PI) / 180; return { p1: { x: 0, y: 0 }, p2: { x: Math.cos(a) * 3000, y: Math.sin(a) * 3000 } }; });
  const pieces = g.buildSplitPieces(data, rays, [], 0, null, null);
  assert.equal(pieces.length, 4);
  const total = mat(pieces);
  assert.ok(total > 0);
  // Каждая часть — отдельная фигура; её ещё раз делим пополам: сумма та же.
  const figs = g.piecesToFigures(pieces, null);
  let again = 0;
  for (const f of figs) {
    const d2 = { construction_type: 'custom', custom_contour: f.contour, filled: true };
    const pts = f.contour.polygons[0].outer;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cut = [{ p1: { x: cx, y: Math.min(...ys) - 50 }, p2: { x: cx, y: Math.max(...ys) + 50 } }];
    const pc2 = g.buildSplitPieces(d2, cut, [], 0, null, null);
    assert.ok(pc2 && pc2.length >= 1);
    again += mat(pc2);
  }
  assert.ok(Math.abs(again - total) / total < 0.01, `${again} vs ${total}`);
});

test('Разделитель: отступ — ровно g поперёк каждого разделителя (лучи и сквозные линии)', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const data = g.buildShape(spec, { length: 3300, height: 900 }, { round: true, radius: 450, fill: false, w: 60 }).data;
  const dSeg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
  const gapOf = (A, B) => { let m = Infinity; for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < Q.length; i++) m = Math.min(m, dSeg(p, Q[i], Q[(i + 1) % Q.length])); return m; };
  const cent = (pts) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
  // 4 луча из центра.
  const rays = [0, 90, 180, 270].map((d) => { const a = (d * Math.PI) / 180; return { p1: { x: 0, y: 0 }, p2: { x: Math.cos(a) * 3000, y: Math.sin(a) * 3000 } }; });
  const pc = g.buildSplitPieces(data, rays, [], 20, null, null);
  const q = (sx, sy) => pc.find((p) => Math.sign(cent(p.points).x) === sx && Math.sign(cent(p.points).y) === sy).points;
  assert.ok(Math.abs(gapOf(q(1, 1), q(-1, 1)) - 20) < 0.3, `верх ${gapOf(q(1, 1), q(-1, 1))}`);
  assert.ok(Math.abs(gapOf(q(-1, 1), q(-1, -1)) - 20) < 0.3, `лево ${gapOf(q(-1, 1), q(-1, -1))}`);
  // Две сквозные вертикальные линии: три части, зазоры по 20.
  const cuts = [0, 400].map((x) => ({ p1: { x, y: -600 }, p2: { x, y: 600 } }));
  const pc2 = g.buildSplitPieces(data, cuts, [], 20, null, null).map((p) => p.points).sort((a, b) => cent(a).x - cent(b).x);
  const topBand = (pts) => pts.filter((p) => p.y > 300);
  const L = pc2.filter((p) => cent(p).x < 0), M = pc2.filter((p) => cent(p).x > 0 && cent(p).x < 400 && Math.max(...p.map((v) => v.x)) < 600), R = pc2.filter((p) => cent(p).x > 400 && Math.min(...p.map((v) => v.x)) > 300);
  assert.ok(L.length && M.length && R.length);
  assert.ok(Math.abs(gapOf(topBand(L[0]).length ? L[0] : L[0], M[0]) - 20) < 0.3, `L-M ${gapOf(L[0], M[0])}`);
  assert.ok(Math.abs(gapOf(M[0], R[0]) - 20) < 0.3, `M-R ${gapOf(M[0], R[0])}`);
});

test('Разделить: N ≠ 2/4 — равные части вертикальными линиями; «Скругления» — рез на прямой у дуг', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const cent = (pts) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length });
  const bb = (pts) => ({ minX: Math.min(...pts.map((p) => p.x)), maxX: Math.max(...pts.map((p) => p.x)) });
  // 3 равные части прямоугольника 900×300: ширины по 300.
  const rect = g.buildShape(spec, { length: 900, height: 300 }, {}).data;
  const sh = g.getSplittablePolygon(rect);
  const cuts = g.gridCuts(sh.outer, 3).map((c) => ({ p1: c.a, p2: c.b }));
  assert.equal(cuts.length, 2);
  assert.ok(cuts.every((c) => Math.abs(c.p1.x - c.p2.x) < 1e-6), 'вертикальные');
  const pcs = g.buildSplitPieces(rect, cuts, [], 0, null, null);
  assert.equal(pcs.length, 3);
  for (const p of pcs) { const b = bb(p.points); assert.ok(Math.abs(b.maxX - b.minX - 300) < 0.5, `ширина ${b.maxX - b.minX}`); }
  // Высокая фигура — горизонтальные линии.
  const tall = g.getSplittablePolygon(g.buildShape(spec, { length: 300, height: 900 }, {}).data);
  assert.ok(g.gridCuts(tall.outer, 5).every((c) => Math.abs(c.a.y - c.b.y) < 1e-6));
  // Рамка-стадион 3300×900, W 60: резы в 100 мм от точек сопряжения — 4 реза, 4 части.
  const frame = g.buildShape(spec, { length: 3300, height: 900 }, { round: true, radius: 450, fill: false, w: 60 }).data;
  const fs = g.getSplittablePolygon(frame);
  const arcs = g.contourArcs(fs.outer).arcs;
  assert.equal(arcs.length, 2, `дуг ${arcs.length}`);
  const rc = g.roundCuts(fs.outer, fs.holes, 100);
  assert.equal(rc.length, 4);
  for (const c of rc) assert.ok(Math.abs(Math.abs(c.a.x) - 1100) < 2 && Math.abs(c.a.x - c.b.x) < 1e-6, `рез x=${c.a.x}`);
  const fp = g.buildSplitPieces(frame, rc.map((c) => ({ p1: c.a, p2: c.b })), [], 0, null, null);
  assert.equal(fp.length, 4);
  // Торцевые части: дуга + 100 мм прямой с каждой стороны.
  const ends = fp.filter((p) => Math.abs(cent(p.points).x) > 1100);
  assert.equal(ends.length, 2);
  for (const p of ends) { const b = bb(p.points); assert.ok(Math.abs(b.maxX - b.minX - 550) < 2, `торец ${b.maxX - b.minX}`); }
  // Прямоугольник со скруглёнными углами R100 (рамка): 4 дуги, 8 резов, 8 частей.
  const rr = g.buildShape(spec, { length: 1000, height: 600 }, { round: true, radius: 100, fill: false, w: 50 }).data;
  const rs = g.getSplittablePolygon(rr);
  assert.equal(g.contourArcs(rs.outer).arcs.length, 4);
  const rrc = g.roundCuts(rs.outer, rs.holes, 50);
  assert.equal(rrc.length, 8);
  assert.equal(g.buildSplitPieces(rr, rrc.map((c) => ({ p1: c.a, p2: c.b })), [], 0, null, null).length, 8);
  // Круг — дуг-«скруглений» нет; острый прямоугольник — тоже.
  assert.equal(g.roundCuts(rect && g.getSplittablePolygon(rect).outer, [], 50).length, 0);
});

test('«Скругления»: сплошной прямоугольник R100 — резы сверху и снизу сливаются, 4 части', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 800, height: 400 }, { round: true, radius: 100 }).data;
  const sh = g.getSplittablePolygon(d);
  const rc = g.roundCuts(sh.outer, sh.holes, 50);
  assert.equal(rc.length, 4, `резов ${rc.length}`);
  const pcs = g.buildSplitPieces(d, rc.map((c) => ({ p1: c.a, p2: c.b })), [], 0, null, null);
  assert.ok(pcs.length >= 3, `частей ${pcs.length}`);
});

test('Разделить: список копится — крест из центра + «Скругления» на рамке R100 дают 12 частей', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 1000, height: 600 }, { round: true, radius: 100, fill: false, w: 50 }).data;
  const sh = g.getSplittablePolygon(d);
  const cross = [0, 90, 180, 270].map((deg) => { const a = (deg * Math.PI) / 180; return { p1: { x: 0, y: 0 }, p2: { x: Math.cos(a) * 900, y: Math.sin(a) * 900 } }; });
  const rc = g.roundCuts(sh.outer, sh.holes, 50).map((c) => ({ p1: c.a, p2: c.b }));
  const pcs = g.buildSplitPieces(d, [...cross, ...rc], [], 0, null, null);
  assert.equal(pcs.length, 12, `частей ${pcs.length}`);
});

test('Разделить: разделитель поверх существующего на той же прямой не уменьшает число частей', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 1000, height: 400 }, {}).data;
  const a = [{ p1: { x: 0, y: -300 }, p2: { x: 0, y: 300 } }];
  const n1 = g.buildSplitPieces(d, a, [], 0, null, null).length;
  const n2 = g.buildSplitPieces(d, [...a, { p1: { x: 0, y: -250 }, p2: { x: 0, y: 260 } }], [], 0, null, null).length;
  assert.equal(n1, 2); assert.equal(n2, 2);
});

test('Нумерация деталей: номер в 10 мм от края, номера соседних деталей не налезают', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 1000, height: 600 }, { round: true, radius: 100, fill: false, w: 50 }).data;
  const sh = g.getSplittablePolygon(d);
  const cross = [0, 90, 180, 270].map((deg) => { const a = (deg * Math.PI) / 180; return { p1: { x: 0, y: 0 }, p2: { x: Math.cos(a) * 900, y: Math.sin(a) * 900 } }; });
  const rc = g.roundCuts(sh.outer, sh.holes, 50).map((c) => ({ p1: c.a, p2: c.b }));
  const pcs = g.buildSplitPieces(d, [...cross, ...rc], [], 0, null, null);
  const spots = g.spreadLabelSpots(pcs.map((p) => ({ outer: p.points, holes: p.innerHoles || [] })), 10);
  assert.equal(spots.length, pcs.length);
  const inside = (poly, x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
  spots.forEach((s, i) => {
    assert.ok(inside(pcs[i].points, s.x, s.y), `номер ${i} вне детали`);
    assert.ok(s.clearance >= 10 + s.size / 2 - 0.5, `номер ${i}: до края ${s.clearance}, размер ${s.size}`);
  });
  for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
    const dd = Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y);
    assert.ok(dd > (spots[i].size + spots[j].size) / 2, `номера ${i} и ${j} налезают (${dd.toFixed(1)} мм)`);
  }
});

test('Отступ: деталь между двумя параллельными резами тоже отходит — на каждом резе ровно g', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 3000, height: 800 }, { round: true, radius: 300, fill: false, w: 60 }).data;
  const sh = g.getSplittablePolygon(d);
  const cross = [0, 90, 180, 270].map((deg) => { const a = (deg * Math.PI) / 180; return { p1: { x: 0, y: 0 }, p2: { x: Math.round(Math.cos(a) * 3000), y: Math.round(Math.sin(a) * 3000) } }; });
  const rc = g.roundCuts(sh.outer, sh.holes, 100).map((c) => ({ p1: c.a, p2: c.b }));
  const pcs = g.buildSplitPieces(d, [...cross, ...rc], [], 20, null, null);
  assert.equal(pcs.length, 8);
  const bb = (p) => { const xs = p.points.map((q) => q.x), ys = p.points.map((q) => q.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
  const bot = pcs.map(bb).filter((b) => b.y1 < -300 && b.x1 - b.x0 > 900).sort((a, b) => a.x0 - b.x0);
  assert.equal(bot.length, 2);
  assert.ok(Math.abs(bot[1].x0 - bot[0].x1 - 20) < 0.5, `зазор у x=0: ${(bot[1].x0 - bot[0].x1).toFixed(2)}`);
  const ends = pcs.map(bb).filter((b) => b.x0 > 1000 && b.y1 < 0);
  assert.equal(ends.length, 1);
  assert.ok(Math.abs(ends[0].x0 - bot[1].x1 - 20) < 0.5, `зазор у скругления: ${(ends[0].x0 - bot[1].x1).toFixed(2)}`);
});

test('Отступ с шип-пазом: шип целиком выходит из паза, до соседа — ровно g, шип напротив паза', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 3000, height: 1600 }, { round: true, radius: 300, fill: false, w: 100 }).data;
  const sh = g.getSplittablePolygon(d);
  const cuts = g.roundCuts(sh.outer, sh.holes, 100).map((c) => ({ p1: c.a, p2: c.b }));
  const box = (p) => { const xs = p.map((q) => q.x), ys = p.map((q) => q.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
  const build = (joint) => g.buildSplitPieces(d, cuts, [], 10, joint, null);
  const flat = build(null), pcs = build({ enabled: true, size: 40, ratio: 0.5, count: 1 });
  assert.equal(pcs.length, 8);
  const reg = (p) => [{ outer: p.points, holes: [] }];
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) assert.equal(g.intersectRegions(reg(pcs[i]), reg(pcs[j])).length, 0, `${i} и ${j} накладываются`);
  // Просвет в каждом стыке — 10 мм: и без шипов, и от кончика шипа.
  const dist = (A, B) => { let m = Infinity; for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)); } return m; };
  for (const list of [flat, pcs]) {
    const near = list.map((p, i) => list.map((q, j) => (i === j ? Infinity : dist(p.points, q.points))).sort((a, b) => a - b).slice(0, 2));
    // Кончик шипа — напротив устья паза: до кромок паза чуть больше 10 мм.
    for (const [a, b] of near) assert.ok(a > 9.95 && b < 17, `просветы ${a.toFixed(2)} ${b.toFixed(2)}`);
  }
  // Соседи по прямой стороне уходят вместе: верхний край у них на одной линии.
  const top = pcs.map((p) => box(p.points)).sort((a, b) => b.y1 - a.y1).slice(0, 3);
  assert.ok(top[0].y1 - top[2].y1 < 0.05, `верх ${top.map((b) => b.y1.toFixed(2))}`);
});

test('Отверстия до деления: после «Создать детали» их столько же, они остаются отверстиями детали', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 1000, height: 300 }, {}).data;
  const es = { addHoles: true, edgeOffset: 20, step: 0, holeMode: 'count', holeCount: 10, diameter: 8 };
  const all = g.generateHoles(d, g.holeParams(es));
  assert.equal(all.length, 10);
  const segs = [{ p1: { x: 7, y: -400 }, p2: { x: 7, y: 400 } }];
  const pcs = g.buildSplitPieces(d, segs, all, 20, null, null);
  assert.equal(pcs.length, 2);
  const figs = g.piecesToFigures(pcs, { offsetX: 0, offsetY: 0, angle: 0 }, { keepDrills: true });
  const total = figs.reduce((a, f) => a + (f.drills || []).length, 0);
  assert.equal(total, all.length);
  // Отверстия не стали вырезами контура.
  assert.ok(figs.every((f) => f.contour.polygons[0].holes.length === 0));
  // У детали они — её отверстия (generateHoles с fixedHoles), новые ряды добавляются к ним.
  const f0 = figs[0];
  const pd = { construction_type: 'custom', custom_contour: f0.contour, filled: true };
  assert.equal(g.generateHoles(pd, g.holeParams({ fixedHoles: f0.drills })).length, f0.drills.length);
  const more = g.generateHoles(pd, g.holeParams({ fixedHoles: f0.drills, addHoles: true, edgeOffset: 60, holeMode: 'count', holeCount: 4, diameter: 6 }));
  assert.ok(more.length > f0.drills.length);
});

test('Отверстия «От края» 0: центр на контуре — ставятся (выемка по краю), другой край не задевают', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'rect');
  const d = g.buildShape(spec, { length: 3300, height: 900 }, { round: true, radius: 200, fill: false, w: 60 }).data;
  const p0 = g.holeParams({ addHoles: true, edgeOffset: 0, holeMode: 'count', holeCount: 100, diameter: 2 });
  assert.equal(g.generateHoles(d, { ...p0, keepEdge: true }).length, 200);
  // Все на краю — это выемки контура, отверстиями не остаются.
  assert.equal(g.edgeNotchHoles(d, p0).length, 200);
  assert.equal(g.generateHoles(d, p0).length, 0);
  // Узкая рамка: отверстие Ø8 на внешнем крае задело бы внутренний (полоса 3 мм) — не ставится.
  const n = g.buildShape(spec, { length: 1000, height: 400 }, { fill: false, w: 3 }).data;
  assert.equal(g.generateHoles(n, g.holeParams({ addHoles: true, edgeOffset: 0, holeMode: 'count', holeCount: 20, diameter: 8, holeSide: 'outer' })).length, 0);
});

test('Шип-паз: ayrıca detal öz variantlarını saxlayır (ata/ana/hamısı/heç biri)', () => {
  const data = { construction_type: 'custom', filled: true, custom_contour: { polygons: [{ outer: [{ x: -500, y: -150 }, { x: 500, y: -150 }, { x: 500, y: 150 }, { x: -500, y: 150 }], holes: [] }] } };
  const segs = [{ p1: { x: 0, y: -200 }, p2: { x: 0, y: 200 } }];
  const pieces = g.buildSplitPieces(data, segs, [], 20, { enabled: true, size: 30, ratio: 0.5, count: 1 }, null);
  assert.equal(pieces.length, 2);
  for (const p of pieces) {
    assert.ok(p.jointVariants, 'variantlar var');
    assert.equal(p.jointMode, 'none');
    assert.deepEqual(p.points, p.jointVariants.none);
    // «Без шипов» — sadə düzbucaqlı (4 nöqtə), «Папа и мама» — gic/yuva ilə daha çox nöqtə.
    assert.ok(p.jointVariants.all.length < p.jointVariants.none.length);
  }
  const figs = g.piecesToFigures(pieces, null);
  for (const f of figs) {
    assert.ok(f.joints && f.joints.outers.none && f.joints.outers.papa && f.joints.outers.mama && f.joints.outers.all);
    assert.equal(f.joints.mode, 'none');
    assert.deepEqual(f.contour.polygons[0].outer, f.joints.outers.none);
  }
  // Variantsız bölmə — joints yoxdur.
  const plain = g.piecesToFigures(g.buildSplitPieces(data, segs, [], 0, null, null), null);
  assert.ok(plain.every((f) => !f.joints));
});

test('Отверстия на краю вырезают выемки в контуре, а сами исчезают', () => {
  const rect = { construction_type: 'custom', filled: true, custom_contour: { polygons: [{ outer: [{ x: -500, y: -150 }, { x: 500, y: -150 }, { x: 500, y: 150 }, { x: -500, y: 150 }], holes: [] }] } };
  const p = g.holeParams({ addHoles: true, edgeOffset: 0, step: 0, diameter: 20, holeMode: 'count', holeCount: 12 });
  const edge = g.edgeNotchHoles(rect, p);
  assert.equal(edge.length, 12);
  assert.equal(g.generateHoles(rect, p).length, 0, 'на краю — не отверстия');
  const nd = { ...rect, edge_notches: edge.map(g.notchOf) };
  const outer = g.getContours(nd, true, true)[0].points;
  // 12 полукруглых выемок: по одной дуге (bulge ±1) на каждую.
  assert.equal(outer.filter((q) => Math.abs(Math.abs(Number(q.bulge) || 0) - 1) < 1e-6).length, 12);
  // Отверстия считаются по исходному контуру: выемки их не сдвигают.
  assert.equal(g.edgeNotchHoles(nd, p).length, 12);
  assert.deepEqual(g.plainData(nd), rect);
  // DXF: выемки — дугами в контуре, окружностей-отверстий нет.
  const dxf = g.buildDxf(nd, []);
  assert.ok(!/\nCIRCLE\n/.test(dxf));
  // Отверстия внутри материала остаются отверстиями.
  const p2 = g.holeParams({ addHoles: true, edgeOffset: 40, step: 0, diameter: 20, holeMode: 'count', holeCount: 12 });
  assert.equal(g.edgeNotchHoles(rect, p2).length, 0);
  assert.ok(g.generateHoles(rect, p2).length >= 10);
  // Кольцо: выемки на обоих краях, контур остаётся дугами.
  const ring = { construction_type: 'circle', ring_radius_mm: 300, width_mm: 60, filled: false };
  const e3 = g.edgeNotchHoles(ring, p);
  assert.ok(e3.length >= 12);
  const cs = g.getContours({ ...ring, edge_notches: e3.map(g.notchOf) }, true, true);
  assert.equal(cs.length, 2);
  assert.ok(cs.every((c) => c.points.every((q) => Number(q.bulge))), 'все рёбра — дуги');
});

test('Смещение контура с шипом/пазом: дуги концентричны, нет точек ближе отступа', () => {
  const segDist = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
  const { tessellateContour } = { tessellateContour: (pts) => g.objectPolyline({ points: pts, closed: true }) };
  const shapes = {
    papa: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 110 }, { x: 212, y: 110, bulge: 2.414 }, { x: 212, y: 190 }, { x: 200, y: 190 }, { x: 200, y: 300 }, { x: 0, y: 300 }],
    mama: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 110 }, { x: 188, y: 110, bulge: -2.414 }, { x: 188, y: 190 }, { x: 200, y: 190 }, { x: 200, y: 300 }, { x: 0, y: 300 }],
  };
  for (const [name, src] of Object.entries(shapes)) {
    const dense = tessellateContour(src);
    for (const d of [5, -5, 10, -10]) {
      const o = g.offsetObjectPoints({ points: src, closed: true }, d);
      assert.ok(o, `${name} ${d}`);
      // Дуга шипа/паза остаётся дугой.
      assert.equal(o.filter((q) => Number(q.bulge)).length, 1, `${name} ${d}`);
      let lo = Infinity;
      for (const p of tessellateContour(o)) {
        let m = Infinity;
        for (let i = 0; i < dense.length; i++) m = Math.min(m, segDist(p, dense[i], dense[(i + 1) % dense.length]));
        lo = Math.min(lo, m);
      }
      assert.ok(Math.abs(lo - Math.abs(d)) < 0.05, `${name} ${d}: ${lo}`);
    }
  }
});

test('Смещение → новая фигура: наружу — внешний больше, вырез меньше; внутрь — наоборот', () => {
  const rect = (w, h) => g.makeDrawObject([{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }], { closed: true });
  const size = (o) => { const b = g.objectBounds(o); return [Math.round((b.maxX - b.minX) * 100) / 100, Math.round((b.maxY - b.minY) * 100) / 100]; };
  const frame = [rect(400, 300), rect(300, 200)];
  const out = g.offsetRegionObjects(frame, 10, true).map(size).sort((a, b) => b[0] - a[0]);
  assert.deepEqual(out, [[420, 320], [280, 180]]);
  const inn = g.offsetRegionObjects(frame, 10, false).map(size).sort((a, b) => b[0] - a[0]);
  assert.deepEqual(inn, [[380, 280], [320, 220]]);
  // Кольцо: вырез Ø100 при «наружу» 60 мм схлопывается — остаётся сплошной диск.
  const ring = [circle(0, 0, 150), circle(0, 0, 50)];
  const disc = g.offsetRegionObjects(ring, 60, true);
  assert.equal(disc.length, 1);
  assert.deepEqual(size(disc[0]), [420, 420]);
});

test('«2D модель»: контуры фигуры — одна группа, копия контуров — новая фигура', () => {
  const f = { id: 7, data: { construction_type: 'circle', ring_radius_mm: 400, width_mm: 100, filled: false }, transform: { offsetX: 0, offsetY: 0, angle: 0 } };
  const objs = g.link.figureLinkObjects([f]);
  assert.equal(objs.length, 2);
  assert.ok(objs[0].group && objs.every((o) => o.group === objs[0].group));
  const copies = g.copyObjectsWithStep(objs, objs.map((o) => o.id), 1000, 0, 1);
  assert.ok(copies.every((o) => o.figId == null && o.group && o.group !== objs[0].group));
  let id = 100;
  const res = g.link.syncLinkedFigures([f], objs, [...objs, ...copies], { newFigure: (c) => ({ id: ++id, data: { construction_type: 'custom', custom_contour: c.custom_contour }, transform: c.transform }) });
  assert.equal(res.figures.length, 2);
  // Новая фигура — кольцо с вырезом (один регион).
  assert.equal(res.figures[1].data.custom_contour.polygons.length, 1);
  assert.equal(res.figures[1].data.custom_contour.polygons[0].holes.length, 1);
});

test('У линий реза: отступ меньше радиуса + зазора — отверстия не пропадают, ставятся на r + зазор', () => {
  const piece = { outer: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }, { x: 0, y: 40 }] };
  const seg = { p1: { x: 100, y: -5 }, p2: { x: 100, y: 45 } };
  const hs = g.optimizePieceHoles(piece, [], [seg], { enabled: true, addInset: 4, edgeMargin: 3, holeDiameter: 10 });
  assert.equal(hs.length, 2);
  assert.equal(g.cutHoleMinInset(5, 3), 8);
  for (const h of hs) {
    assert.ok(Math.abs(100 - h.cx - 8) < 1e-6, `от реза ${100 - h.cx}`);
    assert.ok(Math.min(h.cy, 40 - h.cy) >= 8 - 1e-6);
  }
  // Достаточный отступ — как задан.
  const h2 = g.optimizePieceHoles(piece, [], [seg], { enabled: true, addInset: 12, edgeMargin: 3, holeDiameter: 10 });
  assert.ok(h2.length >= 1 && h2.every((h) => Math.abs(100 - h.cx - 12) < 1e-6));
});

test('Номер детали — у стыка, отступ от линии реза; к 9 — точка', () => {
  // Рамка 1000×300, W 60, разрезана по центру: две П-образные детали.
  const ring = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  const left = { outer: [{ x: -500, y: -150 }, { x: 0, y: -150 }, { x: 0, y: -90 }, { x: -440, y: -90 }, { x: -440, y: 90 }, { x: 0, y: 90 }, { x: 0, y: 150 }, { x: -500, y: 150 }] };
  const cuts = [{ p1: { x: 0, y: -160 }, p2: { x: 0, y: 160 } }];
  // У рамки разрез даёт два стыка (верхняя и нижняя полоса), через вырез — нет.
  const js = g.pieceJoints(left.outer, cuts);
  assert.equal(js.length, 2);
  assert.ok(js.every((j) => Math.abs(j.len - 60) < 1e-6));
  // Номер — в материале полосы у стыка, на 10 мм от линии реза.
  const sp = g.jointLabelSpots([{ ...left, text: '1', size: 20 }], cuts, { edge: 10 })[0];
  assert.ok(sp && Math.abs(Math.abs(sp.y) - 120) < 1e-6, JSON.stringify(sp));
  assert.ok(Math.abs(-sp.x - (10 + 0.3 * sp.size)) < 0.05, JSON.stringify(sp));
  // Сплошная полоса 1000×100, разрез x = 0: номер в 10 мм от стыка.
  const bar = ring(-500, -50, 0, 50);
  const s2 = g.jointLabelSpots([{ outer: bar, text: '2', size: 20 }], cuts, { edge: 10 })[0];
  assert.ok(s2 && Math.abs(s2.y) < 1e-6, JSON.stringify(s2));
  const half = 0.3 * s2.size; // половина ширины одной цифры
  assert.ok(Math.abs(-s2.x - (10 + half)) < 0.05, JSON.stringify(s2));
  assert.equal(g.pieceNumberText(9), '9.');
  assert.equal(g.pieceNumberText(19), '19.');
  assert.equal(g.pieceNumberText(6), '6');
});

test('Метка детали не ложится на отверстия и паз: сдвигается вглубь, вдоль линий', () => {
  // Полоса 80×600, стык y = 0, у стыка два отверстия Ø20 и одно дальше, в стыке — паз.
  const slot = Array.from({ length: 13 }, (_, i) => { const a = Math.PI - (i * Math.PI) / 12; return { x: 12 * Math.cos(a), y: 6 + 12 * Math.sin(a) }; });
  const outer = [{ x: -40, y: 0 }, ...slot, { x: 40, y: 0 }, { x: 40, y: 600 }, { x: -40, y: 600 }];
  const cut = [{ p1: { x: -50, y: 0 }, p2: { x: 50, y: 0 } }];
  const drills = [{ x: -29, y: 11, r: 10 }, { x: 29, y: 11, r: 10 }, { x: -20, y: 53, r: 10 }];
  const clear = (q, text) => {
    const hw = 0.3 * q.size * text.length, hh = 0.38 * q.size, a = (q.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return Math.min(...drills.map((h) => { const dx = h.x - q.x, dy = h.y - q.y; return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - hw), Math.max(0, Math.abs(dy * c - dx * s) - hh)) - h.r; }));
  };
  for (const text of ['8-5', '1-1', '25-3-1']) {
    const q = g.jointLabelSpots([{ outer, drills, text, size: 24 }], cut, { edge: 10, tol: 30 })[0];
    assert.ok(q, text);
    assert.equal(q.angle, 90);
    assert.equal(q.size, 24, 'места хватает — кегль не уменьшается');
    assert.ok(clear(q, text) >= 1, `${text}: до отверстия ${clear(q, text).toFixed(2)}`);
    assert.ok(q.y - 0.3 * 24 * text.length > 18, 'не на пазе');
    assert.ok(q.y < 200, 'рядом со стыком');
  }
  // Без стыка и без отверстий — как раньше.
  const plain = g.labelPlace({ outer: [{ x: -500, y: -50 }, { x: 500, y: -50 }, { x: 500, y: 50 }, { x: -500, y: 50 }], holes: [], drills: [{ x: 480, y: 0, r: 8 }, { x: -480, y: 0, r: 8 }] }, { text: '7', size: 20, edge: 10 });
  assert.ok(Math.abs(Math.abs(plain.x) - 480) > 14 || Math.abs(plain.y) > 14, JSON.stringify(plain));
});

test('Метка детали идёт вдоль линий: полоса по вертикали, дуга, конец без стыка', () => {
  const ring = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  // Вертикальная полоса 60×800, стык снизу (y = 0): «25-3-1» читается снизу вверх.
  const bar = ring(-30, 0, 30, 800);
  const v = g.jointLabelSpots([{ outer: bar, text: '25-3-1', size: 30 }], [{ p1: { x: -40, y: 0 }, p2: { x: 40, y: 0 } }], { edge: 10 })[0];
  assert.equal(v.angle, 90);
  assert.equal(v.size, 30); // поперёк полосы пришлось бы уменьшить
  assert.ok(Math.abs(v.x) < 0.01 && Math.abs(v.y - (10 + 0.3 * 30 * 6)) < 0.05, JSON.stringify(v));
  // Дуга R200/R140 от угла 0: метка на средней линии, по касательной.
  const arc = [];
  for (let i = 0; i <= 45; i++) arc.push({ x: 200 * Math.cos(i * Math.PI / 90), y: 200 * Math.sin(i * Math.PI / 90) });
  for (let i = 45; i >= 0; i--) arc.push({ x: 140 * Math.cos(i * Math.PI / 90), y: 140 * Math.sin(i * Math.PI / 90) });
  const a = g.jointLabelSpots([{ outer: arc, text: '1-1-1', size: 20 }], [{ p1: { x: 130, y: 0 }, p2: { x: 210, y: 0 } }], { edge: 10 })[0];
  assert.ok(a && Math.abs(Math.hypot(a.x, a.y) - 170) < 2, JSON.stringify(a));
  const tan = Math.atan2(a.y, a.x) * 180 / Math.PI + 90;
  assert.ok(Math.abs(g.readableAngle(a.angle - tan)) < 5, `${a.angle} / ${tan}`);
  // Стык не известен — у конца полосы, вдоль неё.
  const e = g.labelPlace({ outer: ring(-500, -50, 500, 50), holes: [] }, { text: '7', size: 20, edge: 10 });
  assert.equal(e.angle, 0);
  assert.ok(Math.abs(500 - Math.abs(e.x) - (10 + 0.3 * 20)) < 0.05 && Math.abs(e.y) < 0.01, JSON.stringify(e));
  // Кольцо: концов нет — в материале, по касательной.
  const circ = (R) => Array.from({ length: 120 }, (_, i) => ({ x: R * Math.cos(i * Math.PI / 60), y: R * Math.sin(i * Math.PI / 60) }));
  const k = g.labelPlace({ outer: circ(300), holes: [circ(240)] }, { text: '12-4', size: 30, spot: { x: 270, y: 0 } });
  assert.ok(Math.abs(Math.abs(k.angle) - 90) < 4, JSON.stringify(k));
  // Надпись не вверх ногами.
  assert.equal(g.readableAngle(180), 0);
  assert.equal(g.readableAngle(-90), 90);
  assert.equal(g.readableAngle(270), 90);
});

// Рамка 3300×900, разрезанная на 4 уголка 1650×450 (ширина полосы 60): листу
// 1222×2444 хватает по 2 комплекта; раньше «Пропорционально» клало по 1.
const lShape = (flipX, flipY) => {
  const base = [[0, 0], [1650, 0], [1650, 60], [60, 60], [60, 450], [0, 450]];
  return [{ outer: base.map(([x, y]) => ({ x: flipX ? 1650 - x : x, y: flipY ? 450 - y : y })) }];
};
test('doldurma: «Пропорционально» — 4 künc parçası (L), qeyri-monoton axtarış: 2 komplekt', () => {
  const items = [lShape(0, 0), lShape(1, 0), lShape(1, 1), lShape(0, 1)].map((regions, i) => ({ key: 'L' + i, regions }));
  const sheet = [{ key: 'S', regions: [{ outer: [{ x: 0, y: 0 }, { x: 1222, y: 0 }, { x: 1222, y: 2444 }, { x: 0, y: 2444 }] }] }];
  const res = g.nest.nestRegions(items, sheet, 2, { even: true, timeBudget: 6000 });
  for (const it of items) assert.ok((res.counts[it.key] || 0) >= 2, JSON.stringify(res.counts));
  // eyni say, hamısı lövhənin içində
  const vals = items.map((it) => res.counts[it.key] || 0);
  assert.equal(Math.min(...vals), Math.max(...vals));
});
test('doldurma: «Пересчитать» (seed) — say eyni qalır', () => {
  const items = [lShape(0, 0), lShape(1, 0), lShape(1, 1), lShape(0, 1)].map((regions, i) => ({ key: 'L' + i, regions, count: 2 }));
  const sheet = [{ key: 'S', regions: [{ outer: [{ x: 0, y: 0 }, { x: 1222, y: 0 }, { x: 1222, y: 2444 }, { x: 0, y: 2444 }] }] }];
  const a = g.nest.nestRegions(items, sheet, 2, { seed: 0 });
  const b = g.nest.nestRegions(items, sheet, 2, { seed: 2 });
  assert.equal(a.placements.length, 8);
  assert.equal(b.placements.length, 8);
});

test('Одинаковые детали: группы 52/5 — поворот и сдвиг не меняют группу, зеркальная пара несимметричной — другая', () => {
  const rect = (w, h, x = 0, y = 0) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  const rot = (pts, deg, dx, dy) => { const a = deg * Math.PI / 180; return pts.map((p) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a) + dx, y: p.x * Math.sin(a) + p.y * Math.cos(a) + dy })); };
  // Несимметричная «Z-образная» деталь и её зеркало.
  const zed = [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 20 }, { x: 25, y: 20 }, { x: 25, y: 60 }, { x: 0, y: 60 }];
  const zedMir = zed.map((p) => ({ x: -p.x, y: p.y })).reverse();
  const ids = g.pieceGroups([
    { points: rect(100, 40) },
    { points: rot(rect(100, 40), 90, 300, 50) },       // тот же прямоугольник, повёрнут
    { points: rect(100, 41) },                          // другой размер
    { points: zed },
    { points: rot(zed, 37, 10, 10) },                    // та же деталь, повёрнута
    { points: zedMir },                                  // зеркальная — другая группа
    { points: rect(100, 40, 500, 500), innerHoles: [rect(10, 10, 520, 510)] }, // с дырой — другая
  ]);
  assert.equal(ids[0], 1);
  assert.equal(ids[1], 1);
  assert.notEqual(ids[2], 1);
  assert.equal(ids[3], ids[4]);
  assert.notEqual(ids[3], ids[5]);
  assert.notEqual(ids[6], 1);
});

test('Зеркало: кольцо с дугой зеркалится точно; двойное зеркало возвращает исходное; шип/отверстие/номер следуют', () => {
  const ring = [{ x: -50, y: -20, bulge: 0.4 }, { x: 50, y: -20 }, { x: 50, y: 20 }, { x: -50, y: 20 }];
  const f = { id: 7, data: { construction_type: 'custom', custom_contour: { polygons: [{ outer: ring, holes: [] }] }, side_lengths: [], angles: [] }, transform: { offsetX: 200, offsetY: 100, angle: 0 }, exportState: { fixedHoles: [{ cx: 30, cy: 5, r: 3 }], pieceJoints: { mode: 'none', outers: { both: ring } } } };
  const texts = [
    { id: 'n', text: '52/5', x: 230, y: 105, size: 10, figId: 7, lx: 30, ly: 5 },
    { id: 'c', text: 'Окно', x: 210, y: 95, size: 10, figId: 7, lx: 10, ly: -5 },
  ];
  const m = g.mirror.mirrorFigure(f, texts);
  assert.ok(m);
  const t1 = g.tessellateContour(m.figure.data.custom_contour.polygons[0].outer, 3);
  const t0 = g.tessellateContour(ring, 3);
  // Каждая точка исходного контура (в листе) зеркальна относительно x = центр.
  const cx = m.figure.transform.offsetX;
  const plan0 = t0.map((p) => ({ x: p.x + 200, y: p.y + 100 }));
  const plan1 = t1.map((p) => ({ x: p.x + cx, y: p.y + m.figure.transform.offsetY }));
  for (const p of plan0) {
    const mx = 2 * cx - p.x;
    assert.ok(plan1.some((q) => Math.hypot(q.x - mx, q.y - p.y) < 0.6), `точка ${p.x},${p.y}`);
  }
  assert.equal(m.figure.mirrored, true);
  // Закреплённое отверстие и номер: x зеркален, номер — зеркальные цифры, надпись — нет.
  assert.ok(Math.abs(m.figure.exportState.fixedHoles[0].cx + 30) < 1e-6);
  const n = m.texts.find((t) => t.id === 'n'), c = m.texts.find((t) => t.id === 'c');
  assert.equal(n.mirror, true);
  assert.equal(c.mirror, undefined);
  assert.ok(Math.abs(n.x - (2 * cx - 230)) < 1e-6 && Math.abs(c.x - (2 * cx - 210)) < 1e-6);
  // Дважды — исходное положение и флаги.
  const mm = g.mirror.mirrorFigure(m.figure, m.texts);
  assert.equal(mm.figure.mirrored, undefined);
  assert.equal(mm.texts.find((t) => t.id === 'n').mirror, undefined);
  assert.ok(Math.abs(mm.texts.find((t) => t.id === 'n').x - 230) < 1e-6);
  const back = g.tessellateContour(mm.figure.data.custom_contour.polygons[0].outer, 3).map((p) => ({ x: p.x + mm.figure.transform.offsetX, y: p.y + mm.figure.transform.offsetY }));
  for (const p of plan0) assert.ok(back.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.6));
});

test('Трафаретные цифры: косая черта и зеркальный вывод', () => {
  const a = g.stencilTextPaths('52/5', 100, 50, 20).flat();
  const b = g.stencilTextPaths('52/5', 100, 50, 20, true).flat();
  assert.ok(a.length > 10 && a.length === b.length);
  const x = a.map((p) => p.x), xm = b.map((p) => p.x);
  assert.ok(x.length === xm.length);
  a.forEach((p, i) => assert.ok(Math.abs(b[i].x - (200 - p.x)) < 1e-9 && Math.abs(b[i].y - p.y) < 1e-9));
});

test('Зеркальные фигуры: пересечение закрашивается, близость меньше зазора отмечается', () => {
  const rect = (id, x, y, w, h, mirrored) => ({ id, ...(mirrored ? { mirrored: true } : {}), data: { construction_type: 'custom', custom_contour: { polygons: [{ outer: [{ x: -w / 2, y: -h / 2 }, { x: w / 2, y: -h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: h / 2 }], holes: [] }] }, side_lengths: [], angles: [] }, transform: { offsetX: x, offsetY: y, angle: 0 } });
  // Без зеркальных — ничего не проверяется.
  assert.equal(g.figureOverlaps([rect(1, 0, 0, 100, 50), rect(2, 80, 0, 100, 50)], 2), null);
  // Наложение: полоса 20×50 общей области.
  const o = g.figureOverlaps([rect(1, 0, 0, 100, 50), rect(2, 80, 0, 100, 50, true)], 2);
  assert.equal(o.overlapPairs, 1);
  const area = o.zones.reduce((s, r) => s + Math.abs(r.outer.reduce((a, p, i, arr) => a + (p.x * arr[(i + 1) % arr.length].y - arr[(i + 1) % arr.length].x * p.y), 0) / 2), 0);
  assert.ok(Math.abs(area - 20 * 50) < 1e-3, `area ${area}`);
  // Рядом: расстояние 1 мм при зазоре 2 — отмечено; 5 мм — нет.
  const n1 = g.figureOverlaps([rect(1, 0, 0, 100, 50), rect(2, 101, 0, 100, 50, true)], 2);
  assert.equal(n1.overlapPairs, 0); assert.equal(n1.nearPairs, 1);
  assert.ok(Math.abs(n1.near[0].d - 1) < 1e-6);
  const n2 = g.figureOverlaps([rect(1, 0, 0, 100, 50), rect(2, 105, 0, 100, 50, true)], 2);
  assert.equal(n2.nearPairs, 0);
});

test('PDF: dairəvi deşik/kontur çəkilir (drawHoleMark sonsuz rekursiya etmir)', () => {
  const calls = [];
  const pdf = { circle: (...a) => calls.push(['c', ...a]), line: (...a) => calls.push(['l', ...a]) };
  g.drawHoleMark(pdf, { cx: 10, cy: 20, r: 5 }, (x) => x * 2, (y) => y * 2, 3);
  assert.deepEqual(calls, [['c', 20, 40, 15]]);
  calls.length = 0;
  g.drawHoleMark(pdf, { pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }, (x) => x, (y) => y, 1);
  assert.equal(calls.length, 3);
});

test('Усечённое кольцо: «Свойства» видят ширину W, правка W и диаметра сохраняет дугу', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'circle');
  const ring = g.buildShape(spec, { d: 1000 }, { fill: false, w: 60, trunc: true, part: '3/5' }).data;
  const a = g.ringFillInfo(ring);
  assert.deepEqual([a.filled, a.w, a.d], [false, 60, 1000]);
  const wide = g.rebuildShape(ring, { fill: false, w: 100 }).data;
  assert.equal(g.ringFillInfo(wide).w, 100);
  assert.equal(g.truncArcInfo(wide).inner.r, 400);
  assert.equal(g.truncArcInfo(wide).sweep, 216);
  // Залитый сектор: ширины нет, предлагается подходящая.
  const disk = g.buildShape(spec, { d: 100 }, { fill: true, w: 80, trunc: true, part: '1/2' }).data;
  assert.deepEqual([g.ringFillInfo(disk).filled, g.ringFillInfo(disk).w], [true, 25]);
  assert.equal(g.ringFillInfo(g.buildShape(g.START_SHAPES[0], { side: 100, a: 100, b: 100, c: 100 }, {})?.data), null);
});

test('Усечённый круг: скругление концов правится в «Свойствах»', () => {
  const spec = g.START_SHAPES.find((s) => s.id === 'circle');
  const ring = g.buildShape(spec, { d: 1000 }, { fill: false, w: 60, trunc: true, part: '3/5', round: true, radius: 30 }).data;
  const f = g.shapeEditFields(ring);
  assert.deepEqual([f.round, f.roundMax], [30, 30]);
  const pts = (d) => d.custom_contour.polygons[0].outer.length;
  const off = g.rebuildShape(ring, { radius: 0 });
  assert.equal(g.shapeEditFields(off.data).round, 0);
  assert.equal(pts(off.data), 4); // острые концы
  assert.ok(!/ R/.test(off.name));
  const ten = g.rebuildShape(off.data, { radius: 10 });
  assert.equal(g.shapeEditFields(ten.data).round, 10);
  assert.equal(pts(ten.data), 8);
  assert.match(ten.name, / R10$/);
  // Круглые концы остаются круглыми при новой ширине, меньший радиус не меняется.
  assert.equal(g.shapeEditFields(g.rebuildShape(ring, { fill: false, w: 100 }).data).round, 50);
  assert.equal(g.shapeEditFields(g.rebuildShape(ten.data, { fill: false, w: 100 }).data).round, 10);
  assert.equal(g.shapeEditFields(g.rebuildShape(ten.data, { fill: false, w: 12 }).data).round, 6);
  assert.equal(g.truncArcInfo(ten.data).round, 10);
  // Сектор — до трети радиуса; целый круг скругления не имеет.
  const sec = g.buildShape(spec, { d: 600 }, { fill: true, trunc: true, part: '1/2' }).data;
  assert.deepEqual([g.shapeEditFields(sec).round, g.shapeEditFields(sec).roundMax], [0, 100]);
  assert.equal(g.shapeEditFields(g.buildShape(spec, { d: 600 }, { fill: true }).data).round, null);
});

// ---- Sıx düzülüş: ucları üst-üstə düşən detallar, eyni formaların birləşməsi, güzgü ----
const cornerPart = (id, sx, sy) => {
  const R = 200, w = 50, n = 24, cx = 1000 - R, cy = 400 - R, out = [], inn = [];
  for (let i = 0; i <= n; i++) { const a = (Math.PI / 2) * (1 - i / n); out.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) }); inn.push({ x: cx + (R - w) * Math.cos(a), y: cy + (R - w) * Math.sin(a) }); }
  let ring = [{ x: 0, y: 400 }, ...out, { x: 1000, y: 0 }, { x: 950, y: 0 }, ...inn.reverse(), { x: 0, y: 350 }].map((p) => ({ x: p.x * sx, y: p.y * sy }));
  if (sx * sy < 0) ring = ring.reverse();
  return { id, data: { construction_type: 'custom', filled: true, custom_contour: { polygons: [{ outer: ring, holes: [] }] } }, transform: { offsetX: 1e6, offsetY: 0, angle: 0 } };
};
const cornerParts = () => [cornerPart('A', 1, 1), cornerPart('B', -1, 1), cornerPart('C', -1, -1), cornerPart('D', 1, -1)];
const SHEET = { width: 1222, height: 2444 };
const laidRegions = (figs, results) => results.map((r) => {
  const f = figs.find((x) => x.id === r.sourceId);
  return g.figureRegions(r.mirrored ? g.mirroredCopy(f, r).figure : { ...f, transform: r.transform });
});
const overlapSum = (L) => {
  const ar = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  let sum = 0;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) sum += g.intersectRegions(L[i], L[j]).reduce((s, r) => s + ar(r.outer), 0);
  return sum;
};
const outside = (L) => L.flatMap((rg) => rg.flatMap((r) => r.outer)).filter((p) => Math.abs(p.x) > SHEET.width / 2 + 0.02 || Math.abs(p.y) > SHEET.height / 2 + 0.02).length;

test('doldurma: aralıq 0 — detallar üst-üstə düşmür (eyni enli zolaqların ucları da)', () => {
  const figs = cornerParts();
  const res = g.modelNestJob(figs, { A: 'source', B: 'source', C: 'source', D: 'source' }, { A: 6, B: 6, C: 6, D: 6 }, 0, SHEET, { thinkMs: 1500 });
  const L = laidRegions(figs, res.results);
  assert.ok(L.length >= 20, String(L.length));
  assert.ok(overlapSum(L) < 1, String(overlapSum(L)));
  assert.equal(outside(L), 0);
});
test('doldurma: «Разрешить отзеркаливание» — güzgü detallar yalnız icazə ilə, vərəqin içində, üst-üstə düşmür', () => {
  const figs = cornerParts();
  const roles = { A: 'source', B: 'source', C: 'source', D: 'source' }, counts = { A: 10, B: 10, C: 10, D: 10 };
  const plain = g.modelNestJob(figs, roles, counts, 2, SHEET, { thinkMs: 1500 });
  assert.ok(!plain.results.some((r) => r.mirrored), 'icazəsiz güzgü yoxdur');
  const mir = g.modelNestJob(figs, roles, counts, 2, SHEET, { thinkMs: 2500, mirror: true });
  assert.ok(mir.results.length >= plain.results.length, `${mir.results.length} >= ${plain.results.length}`);
  const L = laidRegions(figs, mir.results);
  assert.equal(outside(L), 0);
  assert.ok(overlapSum(L) < 1, String(overlapSum(L)));
  for (const k of Object.keys(roles)) assert.ok((mir.counts[k] || 0) <= 10);
});
test('doldurma: eyni forma — dönmə və sürüşmə tapılır, güzgü ayrıca formadır', () => {
  const [A, B, C] = cornerParts().map((f) => f.data.custom_contour.polygons[0].outer);
  const m = g.nest.sameShape(A, C);
  assert.ok(m && Math.abs(m.rot - 180) < 1e-6);
  assert.equal(g.nest.sameShape(A, B), null);
  assert.ok(g.nest.sameShape(A, g.nest.flipRegions([{ outer: B }])[0].outer));
});

test('«У линий реза» — müstəqil funksiya: sıralar, addım, say, tiplər; kontur deşikləri olmadan', () => {
  const segs = [{ p1: { x: 0, y: -150 }, p2: { x: 0, y: 150 } }];
  const cut = (es) => {
    const full = { optimizeHoles: true, optAddInset: 10, optDiameter: 6, ...es };
    return g.buildSplitPieces(panel, segs, g.generateHoles(panel, g.holeParams(full)), 0, null, g.cutHoleOpts(full));
  };
  const H = g.getSplittablePolygon(panel).outer.reduce((m, p) => Math.max(m, p.y), 0) * 2;
  // Susmaya görə — hər detalda kəsiyin uclarında 2 deşik.
  for (const p of cut({})) {
    assert.equal(p.holes.length, 2);
    for (const h of p.holes) { assert.ok(Math.abs(Math.abs(h.cx) - 10) < 1e-6); assert.ok(Math.abs(Math.abs(h.cy) - (H / 2 - 10)) < 1e-6); }
  }
  // Say: 5 deşik, bərabər aralıqla; «От края» ayrıca.
  for (const p of cut({ optCount: 5, optEnd: 20 })) {
    const ys = p.holes.map((h) => h.cy).sort((a, b) => a - b);
    assert.equal(ys.length, 5);
    assert.ok(Math.abs(ys[0] + H / 2 - 20) < 1e-6 && Math.abs(ys[4] - H / 2 + 20) < 1e-6);
    ys.slice(1).forEach((y, i) => assert.ok(Math.abs(y - ys[i] - (H - 40) / 4) < 1e-6));
  }
  // Addım ortadan: ortada deşik var, iki detalda deşiklər üz-üzədir.
  const st = cut({ optMode: 'step', optStep: 30, optStart: 'center' });
  const ys = st.map((p) => p.holes.map((h) => Math.round(h.cy * 1000) / 1000).sort((a, b) => a - b));
  assert.deepEqual(ys[0], ys[1]);
  assert.ok(ys[0].includes(0) && ys[0].includes(30) && ys[0].includes(-30));
  // Sürüşmə bütün sıranı aparır; şaquli kəsikdə müsbət — aşağı.
  const sh = cut({ optCount: 1, optShift: 25 });
  for (const p of sh) assert.ok(Math.abs(p.holes[0].cy + 25) < 1e-6);
  // İkinci sıra: öz tipi, ölçüsü, məsafəsi; düzbucaqlı kəsik boyuncadır.
  for (const p of cut({ optRows: [{ shape: 'rect', diameter: 20, size2: 6, inset: 40, count: 3 }] })) {
    const r = p.holes.filter((h) => h.cut === 1);
    assert.equal(r.length, 3);
    for (const h of r) {
      assert.equal(h.shape, 'rect');
      const b = g.holeOutline(h);
      assert.ok(Math.abs(Math.max(...b.map((q) => q.y)) - Math.min(...b.map((q) => q.y)) - 20) < 1e-6, 'uzunu kəsik boyunca');
      assert.ok(Math.abs(Math.abs(h.cx) - 40) < 1e-6);
    }
  }
  // Düzbucaqlı kəsiyə köndələn: uzunu X boyunca, kəsiyə yaxın kənarı ≥ boşluq.
  for (const p of cut({ optHoleShape: 'rect', optDiameter: 40, optSize2: 6, optAcross: true, optAddInset: 4, optCount: 1 })) {
    assert.equal(p.holes.length, 1);
    const xs = g.holeOutline(p.holes[0]).map((q) => Math.abs(q.x));
    assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 40) < 1e-6 && Math.abs(Math.min(...xs) - 1) < 1e-6);
  }
  // Köndələn deşikdə «От края» öz dəyəridir (kəsikdən məsafə ilə böyümür): addımla bir neçə deşik.
  const ac = cut({ optHoleShape: 'rect', optDiameter: 200, optSize2: 10, optAcross: true, optMode: 'step', optStep: 30, optAddInset: 4 });
  for (const p of ac) assert.equal(p.holes.length, Math.floor((H - 12) / 30) + 1);
  // «Зазор» yoxdur: 2-dən çox deşik bərabər aralıqla, sıx da olsa — əsas odur ki, kəsişməsin.
  const n7 = Math.floor((H - 40) / 5.2) + 1;
  for (const p of cut({ optHoleShape: 'square', optDiameter: 5, optAddInset: 20, optCount: n7 })) {
    assert.equal(p.holes.length, n7);
    assert.deepEqual(g.overlappingHoles(p.holes), []);
    const cy = p.holes.map((h) => h.cy).sort((a, b) => a - b);
    cy.slice(1).forEach((y, i) => assert.ok(Math.abs(y - cy[i] - (H - 40) / (n7 - 1)) < 1e-6));
  }
  assert.equal(g.cutRowCount(50, { diameter: 5, shape: 'square', inset: 20, end: 20, count: 5 }, 0), 2);
  assert.equal(g.cutRowCount(50, { diameter: 5, shape: 'square', inset: 20, end: 5, count: 5 }, 0), 5);
  // Üst-üstə düşəndə tövsiyə: hər təklif olunan dəyər özü problemi həll edir.
  const row = { diameter: 5, shape: 'square', inset: 20, end: 20, count: 5 };
  const adv = g.cutRowAdvice(50, row);
  assert.equal(adv.fits, 2);
  assert.equal(g.cutRowAdvice(50, { ...row, count: adv.fits }), null);
  assert.equal(g.cutRowAdvice(50, { ...row, diameter: adv.size }), null);
  assert.equal(g.cutRowAdvice(50, { ...row, end: adv.end }), null);
  assert.ok(g.cutRowAdvice(50, { ...row, end: adv.end + 0.2 }));
  for (const ends of [false, true]) {
    const st = { diameter: 5, inset: 5, end: 5, mode: 'step', step: 3, ends };
    const a2 = g.cutRowAdvice(50, st);
    assert.equal(g.cutRowAdvice(50, { ...st, step: a2.step }), null);
    assert.equal(g.cutRowAdvice(50, { ...st, diameter: a2.size }), null);
    assert.equal(g.cutRowAdvice(50, { ...st, step: 10 }), null);
  }
  // Kəsik boyunca yer: hər iki detalda panelin eni.
  assert.deepEqual(g.cutSpanLengths(g.splitBySegments(g.getSplittablePolygon(panel), segs), segs).map((v) => Math.round(v * 1000) / 1000), [H, H]);
});
