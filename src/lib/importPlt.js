import { importPathsToRegions } from '@/lib/dxfImportRegions';
import { MAX_IMPORT_POINTS, MODEL_POINTS, openDrawResult } from '@/lib/importDxf';
import { tr } from "@/lib/i18n";

// HPGL/PLT: 1 единица = 0,025 мм (40 единиц в миллиметре)
const MM_PER_UNIT = 0.025;
const COMMAND = /([A-Z]{2})([^A-Za-z;]*)/g;

const numbers = (text) => text.split(/[\s,]+/).filter((s) => s.length).map(Number).filter(Number.isFinite);

export function importPlt(text, penFilter = 'all') {
  const source = String(text || '');
  const paths = [];
  let pen = 1, absolute = true, x = 0, y = 0, current = null, recognized = 0;

  const finalize = () => {
    if (current && current.points.length >= 2) paths.push(current);
    current = null;
  };
  const move = (dx, dy) => { x = absolute ? dx : x + dx; y = absolute ? dy : y + dy; };
  const draw = (px, py) => {
    if (!current) current = { points: [{ x, y }], closed: false, pen };
    move(px, py);
    current.points.push({ x, y });
  };
  const eachPair = (nums, fn) => { for (let i = 0; i + 1 < nums.length; i += 2) fn(nums[i], nums[i + 1]); };

  COMMAND.lastIndex = 0;
  let match;
  while ((match = COMMAND.exec(source))) {
    const name = match[1], nums = numbers(match[2]);
    if (name === 'PD') { eachPair(nums, draw); recognized++; continue; }
    if (name === 'PU') { finalize(); eachPair(nums, (a, b) => move(a, b)); recognized++; continue; }
    if (name === 'PA' || name === 'PR') { absolute = name === 'PA'; eachPair(nums, (a, b) => move(a, b)); recognized++; continue; }
    if (name === 'SP') { finalize(); if (nums[0] > 0) pen = nums[0]; recognized++; continue; }
    if (name === 'IN' || name === 'DF' || name === 'PG') { finalize(); recognized++; continue; }
    if (name === 'CI' && nums.length) {
      finalize();
      const r = nums[0];
      if (r > 0) {
        const steps = Math.max(48, Math.min(240, Math.ceil(r * 1.2)));
        const points = [];
        for (let i = 0; i < steps; i++) {
          const a = (2 * Math.PI * i) / steps;
          points.push({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
        }
        paths.push({ points, closed: true, pen });
      }
      recognized++;
    }
  }
  finalize();

  if (!recognized || !paths.length) throw new Error(tr("Это не похоже на файл PLT (HPGL): не найдены линии PU/PD."));
  const availablePens = [...new Set(paths.map((p) => p.pen))].sort((a, b) => a - b);
  const wanted = penFilter === 'all' ? null : Number(penFilter);
  const kept = wanted == null ? paths : paths.filter((p) => p.pen === wanted);
  if (!kept.length) throw new Error(tr("Перо {0} в файле не найдено. Перья: {1}.", penFilter, availablePens.join(', ')));

  let totalPoints = 0;
  const scaled = kept.map((path) => {
    totalPoints += path.points.length;
    if (totalPoints > MAX_IMPORT_POINTS) throw new Error(tr("Чертёж содержит более {0} точек. Импортируйте его частями.", MAX_IMPORT_POINTS));
    return { closed: path.closed, points: path.points.map((p) => ({ x: p.x * MM_PER_UNIT, y: p.y * MM_PER_UNIT })) };
  });

  const extra = { pens: availablePens, pen: penFilter === 'all' ? null : wanted };
  const toDraw = (reason) => openDrawResult(scaled, { points: totalPoints, scale: MM_PER_UNIT, reason, extra });
  if (totalPoints > MODEL_POINTS) return toDraw(tr("В чертеже больше {0} точек — он откроется в «Рисовании», где «Замкнуть и сгладить» уберёт лишние точки.", MODEL_POINTS));
  let polygons;
  try {
    polygons = importPathsToRegions(scaled, 'PLT');
  } catch (err) {
    // Незамкнутые, пересекающиеся линии — в «Рисование» как есть.
    if (err.code !== 'open') throw err;
    return toDraw(err.message);
  }
  const all = polygons.flatMap((p) => p.outer);
  if (!all.length) throw new Error(tr("Не найдены области материала для импорта."));
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const center = (ring) => ring.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  return {
    custom_contour: { polygons: polygons.map((p) => ({ outer: center(p.outer), holes: p.holes.map(center) })) },
    width: maxX - minX,
    height: maxY - minY,
    points: totalPoints,
    scale: MM_PER_UNIT,
    assumedUnits: false,
    skipped: '',
    pens: availablePens,
    pen: penFilter === 'all' ? null : wanted,
  };
}