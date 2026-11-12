// Готовые шаблоны: всегда доступны, только для чтения. Сохранение создаёт копию пользователя.

const regular = (faces, side) => ({
  construction_type: "polygon",
  faces,
  equilateral: true,
  side_lengths: Array(faces).fill(side),
  angles: Array(faces).fill(((faces - 2) * 180) / faces),
});

const rectangle = (length, width) => ({
  construction_type: "polygon",
  faces: 4,
  equilateral: false,
  side_lengths: [length, width, length, width],
  angles: [90, 90, 90, 90],
});

const contour = (outer, holes = []) => ({
  construction_type: "custom",
  custom_contour: { polygons: [{ outer, holes }] },
  side_lengths: [],
  angles: [],
});

function star(points, outerRadius, innerRadius) {
  const outer = [];
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 ? innerRadius : outerRadius;
    const angle = Math.PI / 2 + (i * Math.PI) / points;
    outer.push({ x: Math.round(radius * Math.cos(angle) * 100) / 100, y: Math.round(radius * Math.sin(angle) * 100) / 100 });
  }
  return outer;
}

const circleHole = (cx, cy, r) => [{ x: cx - r, y: cy, bulge: 1 }, { x: cx + r, y: cy, bulge: 1 }];

export const BUILTIN_TEMPLATES = [
  { id: "rect", label: "Прямоугольник 1000×200", data: { ...rectangle(1000, 200), filled: true } },
  { id: "square", label: "Квадрат 500×500", data: { ...rectangle(500, 500), filled: true } },
  { id: "rounded", label: "Скруглённый прямоугольник 800×400", data: { ...rectangle(800, 400), filled: true, rounded_corners: true, corner_radius_mm: 50 } },
  { id: "frame", label: "Рамка 1000×600", data: { ...rectangle(1000, 600), filled: false, width_mm: 40 } },
  { id: "disc", label: "Диск Ø600", data: { construction_type: "circle", ring_radius_mm: 300, width_mm: 0, side_lengths: [], angles: [] } },
  { id: "ring", label: "Кольцо Ø1000", data: { construction_type: "circle", ring_radius_mm: 500, width_mm: 50, side_lengths: [], angles: [] } },
  { id: "triangle", label: "Треугольник 600", data: { ...regular(3, 600), filled: true } },
  { id: "hexagon", label: "Шестиугольник 400", data: { ...regular(6, 400), filled: true } },
  { id: "octagon", label: "Восьмиугольник 300", data: { ...regular(8, 300), filled: true } },
  { id: "ellipse", label: "Эллипс 1000×600", data: { construction_type: "ellipse", ellipse_rx_mm: 500, ellipse_ry_mm: 300, filled: true, side_lengths: [], angles: [] } },
  { id: "ovoid", label: "Яйцо 600×900", data: { construction_type: "ovoid", egg_width_mm: 600, egg_height_mm: 900, egg_sharpness_k: 0.25, filled: true, side_lengths: [], angles: [] } },
  { id: "l-profile", label: "L-профиль 600×600", data: { ...contour([{ x: -300, y: -300 }, { x: 300, y: -300 }, { x: 300, y: -180 }, { x: -180, y: -180 }, { x: -180, y: 300 }, { x: -300, y: 300 }]), filled: true } },
  { id: "t-profile", label: "T-профиль 600×600", data: { ...contour([{ x: -300, y: 180 }, { x: -60, y: 180 }, { x: -60, y: -300 }, { x: 60, y: -300 }, { x: 60, y: 180 }, { x: 300, y: 180 }, { x: 300, y: 300 }, { x: -300, y: 300 }]), filled: true } },
  { id: "u-profile", label: "U-профиль 600×400", data: { ...contour([{ x: -300, y: -200 }, { x: 300, y: -200 }, { x: 300, y: 200 }, { x: 180, y: 200 }, { x: 180, y: -80 }, { x: -180, y: -80 }, { x: -180, y: 200 }, { x: -300, y: 200 }]), filled: true } },
  { id: "star", label: "Звезда Ø800", data: { ...contour(star(5, 400, 160)), filled: true } },
  { id: "mount-plate", label: "Монтажная пластина 400×200", data: { ...contour(
    [{ x: -200, y: -100 }, { x: 200, y: -100 }, { x: 200, y: 100 }, { x: -200, y: 100 }],
    [circleHole(-170, -70, 6), circleHole(170, -70, 6), circleHole(170, 70, 6), circleHole(-170, 70, 6)],
  ), filled: true } },
  { id: "zigzag", label: "Зигзаг", data: { construction_type: "zigzag", side_lengths: [400, 400, 400, 400], angles: [120, 240, 120], width_mm: 50 } },
  { id: "snake", label: "Змейка", data: { construction_type: "snake", side_lengths: [200, 200, 200], angles: [180, -180, 180], width_mm: 50 } },
];
