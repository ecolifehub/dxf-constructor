export const CONSTRUCTION_CONFIG = {
  linear: { sides: 1, angles: 0, closed: false, defaultAngles: [] },
  double_sided: { sides: 2, angles: 1, closed: false, defaultAngles: [90] },
  triangle: { sides: 3, angles: 3, closed: true, defaultAngles: [60, 60, 60] },
  square: { sides: 4, angles: 4, closed: true, defaultAngles: [90, 90, 90, 90] },
  ring: { sides: 0, angles: 0, closed: true, radius: true, defaultAngles: [] },
  zigzag: { sides: 2, angles: 1, closed: false, defaultAngles: [120], variable: true },
  snake: { sides: 1, angles: 1, closed: false, defaultAngles: [90], variable: true },
  polygon: { sides: 0, angles: 0, closed: true, polygon: true, defaultAngles: [] },
  circle: { sides: 0, angles: 0, closed: true, radius: true, defaultAngles: [] },
  ellipse: { sides: 0, angles: 0, closed: true, radius: true, defaultAngles: [] },
  ovoid: { sides: 0, angles: 0, closed: true, radius: true, defaultAngles: [] },
};

export function regularPolygon(n, side = 400) {
  const count = Math.max(3, Math.min(10, Number(n) || 6));
  const side_lengths = Array(count).fill(side);
  const angles = Array(count).fill(180 - 360 / count);
  return { side_lengths, angles };
}

export function initConstruction(type, length_mm = 1200, faces = 6) {
  const cfg = CONSTRUCTION_CONFIG[type] || CONSTRUCTION_CONFIG.linear;
  let side_lengths = cfg.sides > 0 ? Array(cfg.sides).fill(length_mm) : [];
  let angles = [...cfg.defaultAngles];
  let ring_radius_mm = 0;
  if (type === "ring" || type === "circle") ring_radius_mm = 500;
  if (type === "snake") {
    side_lengths = [500];
    angles = [90];
  }
  if (type === "polygon") {
    const poly = regularPolygon(faces, 400);
    side_lengths = poly.side_lengths;
    angles = poly.angles;
  }
  let ellipse_rx_mm = 0, ellipse_ry_mm = 0;
  if (type === "ellipse") {
    ellipse_rx_mm = 500;
    ellipse_ry_mm = 300;
  }
  let egg_width_mm = 0, egg_height_mm = 0, egg_sharpness_k = 0;
  if (type === "ovoid") {
    egg_width_mm = 240;
    egg_height_mm = 320;
    egg_sharpness_k = 0.2;
  }
  return { side_lengths, angles, ring_radius_mm, ellipse_rx_mm, ellipse_ry_mm, egg_width_mm, egg_height_mm, egg_sharpness_k, equilateral: true };
}

// stepRad — шаг дуги (экспорт берёт мельче и превращает точки в настоящие дуги).
export function buildSnakePath(radii, arcAngles, stepRad = 0.1) {
  const pts = [{ x: 0, y: 0 }];
  const segBounds = [];
  let x = 0, y = 0, dir = 0;
  for (let i = 0; i < radii.length; i++) {
    const R = Number(radii[i]) || 0;
    const theta = (Number(arcAngles[i]) || 0) * Math.PI / 180;
    if (R <= 0 || Math.abs(theta) < 1e-6) continue;
    const startIdx = pts.length - 1;
    const turnLeft = theta > 0;
    const perpDir = turnLeft ? dir + Math.PI / 2 : dir - Math.PI / 2;
    const cx = x + R * Math.cos(perpDir);
    const cy = y + R * Math.sin(perpDir);
    const startAng = Math.atan2(y - cy, x - cx);
    const endAng = startAng + theta;
    const steps = Math.max(Math.ceil(Math.abs(theta) / stepRad), 4);
    for (let s = 1; s <= steps; s++) {
      const a = startAng + theta * (s / steps);
      pts.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
    }
    x = cx + R * Math.cos(endAng);
    y = cy + R * Math.sin(endAng);
    dir = endAng + (turnLeft ? Math.PI / 2 : -Math.PI / 2);
    segBounds.push({ startIdx, endIdx: pts.length - 1, arcLen: R * Math.abs(theta) });
  }
  return { pts, segBounds };
}

export function computeTruncationAngle(data) {
  if (!data.circle_truncated) return 0;
  const R = Number(data.ring_radius_mm) || 0;
  if (R <= 0) return 0;
  const mode = data.truncation_mode || "angle";
  if (mode === "angle") {
    return (Number(data.truncation_angle) || 0) * Math.PI / 180;
  }
  if (mode === "chord") {
    const chord = Number(data.truncation_chord) || 0;
    if (chord <= 0 || chord > 2 * R) return 0;
    return 2 * Math.asin(chord / (2 * R));
  }
  if (mode === "arc") {
    const arc = Number(data.truncation_arc) || 0;
    if (arc <= 0) return 0;
    return Math.min(arc / R, 2 * Math.PI);
  }
  return 0;
}

// Параметрические A и B овоида по заданным габаритам W, H и заострённости K.
// X = A * cos(t) * (1 - K * sin(t)), Y = B * sin(t).
export function getEggParams(W, H, K) {
  const B = H / 2;
  let A;
  if (Math.abs(K) < 1e-5) {
    A = W / 2;
  } else {
    const s = (1 - Math.sqrt(1 + 8 * K * K)) / (4 * K);
    const c = Math.sqrt(Math.max(0, 1 - s * s));
    const fMax = c * (1 - K * s);
    A = (W / 2) / (fMax || 1);
  }
  return { A, B };
}

// Точки замкнутого контура овоида (Y вверх, как у эллипса).
export function ovoidPolygon(W, H, K, steps = 128) {
  const { A, B } = getEggParams(W, H, K);
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const t = (2 * Math.PI * i) / steps;
    pts.push({ x: A * Math.cos(t) * (1 - K * Math.sin(t)), y: B * Math.sin(t) });
  }
  return pts;
}

export function ovoidPerimeter(W, H, K, steps = 256) {
  const pts = ovoidPolygon(W, H, K, steps);
  let len = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

export function computeLinearMeters(data) {
  const type = data.construction_type || "linear";
  if (type === "ring") {
    const r = Number(data.ring_radius_mm) || 0;
    return (2 * Math.PI * r) / 1000;
  }
  if (type === "circle") {
    const r = Number(data.ring_radius_mm) || 0;
    const w = Number(data.width_mm) || 0;
    const Rmid = Math.max(r - w / 2, 1);
    if (data.circle_truncated) {
      const theta = computeTruncationAngle(data);
      return ((2 * Math.PI - theta) * Rmid) / 1000;
    }
    return (2 * Math.PI * Rmid) / 1000;
  }
  if (type === "ellipse") {
    const rx = Number(data.ellipse_rx_mm) || 0;
    const ry = Number(data.ellipse_ry_mm) || 0;
    return ellipsePerimeter(rx, ry) / 1000;
  }
  if (type === "ovoid") {
    const W = Number(data.egg_width_mm) || 0;
    const H = Number(data.egg_height_mm) || 0;
    const K = Number(data.egg_sharpness_k) || 0;
    if (W <= 0 || H <= 0) return 0;
    return ovoidPerimeter(W, H, K) / 1000;
  }
  if (type === "linear") {
    return (Number(data.length_mm) || 0) / 1000;
  }
  if (type === "snake") {
    const radii = Array.isArray(data.side_lengths) ? data.side_lengths : [];
    const arcAngles = Array.isArray(data.angles) ? data.angles : [];
    let total = 0;
    for (let i = 0; i < radii.length; i++) {
      const R = Number(radii[i]) || 0;
      const theta = (Number(arcAngles[i]) || 0) * Math.PI / 180;
      total += R * Math.abs(theta);
    }
    return total / 1000;
  }
  const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
  const sum = sides.reduce((a, b) => a + (Number(b) || 0), 0);
  return sum / 1000;
}

export function ellipsePolygon(rx, ry, steps = 96) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    pts.push({ x: rx * Math.cos(a), y: ry * Math.sin(a) });
  }
  return pts;
}

export function ellipsePerimeter(rx, ry) {
  return Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
}