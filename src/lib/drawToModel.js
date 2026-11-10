// «Применить к модели»: рисунок переносится обратно в макеты 3D-модели и «Все DXF».
// Каждый замкнутый контур (со вложенными отверстиями) становится отдельной фигурой
// «Произвольный контур»; открытые линии в модель не попадают.
import { objectPolyline } from "./drawObjects";
import { pointInPolygon } from "./dxfSplit";

function polygonArea(pts = []) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

// Замкнутые контуры → области: внешний контур и его отверстия (чётная глубина
// вложенности — внешний, нечётная — отверстие). Координаты — как в рисунке.
export function drawRegions(objects = []) {
  const rings = objects
    .filter((o) => !o.hidden && o.closed && (o.points || []).length >= 2)
    .map((o) => ({ pts: objectPolyline(o), color: o.color || null }))
    .filter((r) => r.pts.length >= 3)
    .map((r) => ({ ...r, area: polygonArea(r.pts) }))
    .sort((a, b) => b.area - a.area);
  const depth = rings.map(() => 0);
  const parent = rings.map(() => -1);
  for (let i = 0; i < rings.length; i++) {
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(rings[i].pts[0], rings[j].pts)) {
        parent[i] = j;
        depth[i] = depth[j] + 1;
        break;
      }
    }
  }
  const regions = [];
  const regionOf = rings.map(() => -1);
  rings.forEach((r, i) => {
    if (depth[i] % 2 === 0) {
      regionOf[i] = regions.length;
      regions.push({ outer: r.pts, holes: [], color: r.color });
    } else if (parent[i] >= 0 && regionOf[parent[i]] >= 0) {
      regions[regionOf[parent[i]]].holes.push(r.pts);
    }
  });
  return regions;
}

const round = (v) => Math.round(v * 100) / 100;

// Рисунок → фигуры модели. Настройки профиля (W, H, L, цвет и т.д.) берутся
// у base (первая фигура модели). Каждая фигура хранит контур вокруг своего
// центра, а положение — в transform, поэтому в рисунке она встаёт на то же место.
export function drawingToFigures(objects = [], { baseData = {}, baseColor = null, makeFigure }) {
  const regions = drawRegions(objects);
  const skipped = objects.filter((o) => !o.hidden && !o.closed && (o.points || []).length >= 2).length;
  const figures = regions.map((r) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of r.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = round((minX + maxX) / 2), cy = round((minY + maxY) / 2);
    const shift = (pts) => pts.map((p) => ({ x: round(p.x - cx), y: round(p.y - cy) }));
    const figure = makeFigure({
      ...baseData,
      construction_type: "custom",
      custom_contour: { polygons: [{ outer: shift(r.outer), holes: r.holes.map(shift) }] },
      side_lengths: [],
      angles: [],
      filled: true,
    });
    return { ...figure, color: r.color || baseColor, transform: { offsetX: cx, offsetY: cy, angle: 0 } };
  });
  return { figures, skipped };
}
