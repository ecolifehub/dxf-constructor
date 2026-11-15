import { normalizeRing, contains, area } from '@/lib/polygonRegion';
import { validateDxfRings } from '@/lib/validateDxfRings';
import { tr } from "@/lib/i18n";

const close = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= 0.01;
export function importPathsToRegions(paths, label = 'DXF') {
  const rings = [], pending = [];
  for (const path of paths) {
    if (path.points.length < 2) continue;
    if (path.closed || close(path.points[0], path.points.at(-1))) rings.push(normalizeRing(path.points));
    else pending.push(path.points);
  }
  while (pending.length) {
    let ring = pending.pop();
    while (!close(ring[0], ring.at(-1))) {
      const matches = [];
      pending.forEach((p, i) => {
        if (close(ring.at(-1), p[0])) matches.push({ i, reverse: false });
        else if (close(ring.at(-1), p.at(-1))) matches.push({ i, reverse: true });
      });
      if (matches.length !== 1) throw Object.assign(new Error(matches.length ? tr("В {0} есть разветвлённые линии. Объедините границы в замкнутые полилинии.", label) : tr("В {0} есть незамкнутые линии. Замкните контуры в CAD перед импортом (допуск стыковки 0,01 мм).", label)), { code: "open" });
      const match = matches[0], next = pending.splice(match.i, 1)[0];
      if (match.reverse) next.reverse();
      ring.push(...next.slice(1));
    }
    ring.pop();
    rings.push(normalizeRing(ring));
  }
  // Вырожденные контуры (нулевая площадь: линия туда-обратно, точка) не мешают
  // импорту — они просто отбрасываются.
  const good = rings.filter((r) => r.length >= 3 && Math.abs(area(r)) >= 1e-6);
  rings.length = 0;
  rings.push(...good);
  if (!rings.length) throw Object.assign(new Error(tr("В {0} не найдены замкнутые контуры для работы с материалом.", label)), { code: "open" });
  try {
    validateDxfRings(rings);
  } catch (err) {
    // Пересекающиеся / касающиеся контуры — тоже в «Рисование», там их можно поправить.
    throw Object.assign(err, { code: "open" });
  }
  const entries = rings.map((ring) => ({ ring, size: Math.abs(area(ring)), parent: null, depth: 0 })).sort((a, b) => b.size - a.size);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    entry.parent = entries.slice(0, i).filter((other) => contains(entry.ring[0], other.ring)).sort((a, b) => a.size - b.size)[0] || null;
    entry.depth = entry.parent ? entry.parent.depth + 1 : 0;
  }
  return entries.filter((e) => e.depth % 2 === 0).map((e) => ({ outer: normalizeRing(e.ring, true), holes: entries.filter((h) => h.parent === e && h.depth % 2 === 1).map((h) => normalizeRing(h.ring, false)) }));
}