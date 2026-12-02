// «Залить» / рамка W для фигуры (панель «Свойства»).
// — многоугольники, эллипс, яйцо: data.filled + width_mm;
// — круг/кольцо: width_mm (0 — диск);
// — произвольный контур: рамка — внутренний вырез на расстоянии W от края
//   (дуги остаются дугами), «Залить» — вырезы убираются;
// — лента (зигзаг, змейка) — всегда рамка, переключения нет.
import { offsetObjectPoints } from "./drawObjects";

const PARAM_FILL = ["polygon", "triangle", "square", "ellipse", "ovoid"];

export function figureFillState(data) {
  const t = data?.construction_type || "linear";
  const w = Number(data?.width_mm) || 0;
  if (t === "circle" || t === "ring") return { supported: true, filled: !(w > 0), w: w > 0 ? w : 50 };
  // Как в getContours: рамка — когда не залито и есть ширина.
  if (PARAM_FILL.includes(t)) return { supported: true, filled: !!data.filled || !(w > 0), w: w > 0 ? w : 50 };
  if (t === "custom") {
    const polys = data.custom_contour?.polygons || [];
    return { supported: polys.length > 0, filled: polys.every((p) => !(p.holes || []).length), w: Number(data.frame_width_mm) || 50 };
  }
  return { supported: false, filled: false, w };
}

// → новые данные фигуры или { error } (рамка шире фигуры и т.п.).
export function setFigureFill(data, filled, w) {
  const t = data?.construction_type || "linear";
  const width = Math.max(0.5, Number(w) || 0);
  if (t === "circle" || t === "ring") return { data: { ...data, width_mm: filled ? 0 : width } };
  if (PARAM_FILL.includes(t)) return { data: { ...data, filled: !!filled, width_mm: filled ? (Number(data.width_mm) || 0) : width } };
  if (t === "custom") {
    const polys = data.custom_contour?.polygons || [];
    if (filled) return { data: { ...data, custom_contour: { ...data.custom_contour, polygons: polys.map((p) => ({ ...p, holes: [] })) } } };
    const out = [];
    for (const p of polys) {
      const inner = offsetObjectPoints({ points: p.outer, closed: true }, -width);
      if (!inner || inner.length < 2) return { error: "too_wide" };
      out.push({ ...p, holes: [inner] });
    }
    return { data: { ...data, frame_width_mm: width, custom_contour: { ...data.custom_contour, polygons: out } } };
  }
  return { error: "unsupported" };
}
