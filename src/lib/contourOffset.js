// Смещение (offset) многоугольника: все рёбра сдвигаются параллельно себе,
// новые вершины — пересечение смежных смещённых рёбер.
// Положительное значение — наружу относительно ориентации контура.
export function offsetPolygon(points, delta) {
  const n = points.length;
  if (n < 3 || !delta) return points.map((p) => ({ x: p.x, y: p.y }));

  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  const sign = area >= 0 ? 1 : -1;

  // Смещённые прямые рёбер: точка (px, py) + направление (dx, dy).
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (dy / len) * sign;
    const ny = (-dx / len) * sign;
    lines.push({ px: a.x + nx * delta, py: a.y + ny * delta, dx, dy, nx, ny });
  }

  const out = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const denom = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(denom) < 1e-9) {
      // Смежные рёбра параллельны — смещаем саму вершину по нормали.
      out.push({ x: points[i].x + l2.nx * delta, y: points[i].y + l2.ny * delta });
    } else {
      const t = ((l2.px - l1.px) * l2.dy - (l2.py - l1.py) * l2.dx) / denom;
      out.push({ x: l1.px + l1.dx * t, y: l1.py + l1.dy * t });
    }
  }
  return out;
}