// Размеры рабочей плоскости (листа материала): стандартные + свои, один из них —
// по умолчанию (новые листы и первый запуск). Хранится в этом браузере.

export const PLANE_PRESETS = [
  { width: 1222, height: 2444 },
  { width: 1250, height: 2500 },
  { width: 1000, height: 2000 },
  { width: 1500, height: 3000 },
  { width: 2050, height: 3050 },
  { width: 1500, height: 4000 },
];
export const FALLBACK_PLANE = PLANE_PRESETS[0];
export const PLANE_DEFAULT_KEY = "dxf.defaultWorkPlane";
export const PLANE_CUSTOM_KEY = "dxf.workPlaneSizes";

export const validPlane = (p) => !!p && Number(p.width) > 0 && Number(p.height) > 0 && Number(p.width) <= 100000 && Number(p.height) <= 100000;
export const samePlane = (a, b) => !!a && !!b && Number(a.width) === Number(b.width) && Number(a.height) === Number(b.height);
export const planeKey = (p) => `${Number(p.width)}x${Number(p.height)}`;

export function readDefaultPlane() {
  try {
    const p = JSON.parse(localStorage.getItem(PLANE_DEFAULT_KEY) || "null");
    if (validPlane(p)) return { width: Number(p.width), height: Number(p.height) };
  } catch {
    // нет localStorage — стандартный размер
  }
  return { ...FALLBACK_PLANE };
}

// Список для выбора: стандартные, затем свои (без повторов).
export function planeList(custom = []) {
  const out = PLANE_PRESETS.map((p) => ({ ...p, preset: true }));
  for (const p of custom || []) if (validPlane(p) && !out.some((x) => samePlane(x, p))) out.push({ width: Number(p.width), height: Number(p.height), preset: false });
  return out;
}
