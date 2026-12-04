// Толщина листа детали (data.thickness_mm) — для 3D: деталь выдавливается на
// эту толщину. Последняя введённая толщина запоминается для новых фигур.
const KEY = "dxf.thickness";
export const DEFAULT_THICKNESS = 1;

export function defaultThickness() {
  try {
    const v = Number(globalThis.localStorage?.getItem(KEY));
    return v > 0 ? v : DEFAULT_THICKNESS;
  } catch {
    return DEFAULT_THICKNESS;
  }
}

export function rememberThickness(v) {
  const n = Number(v);
  if (!(n > 0)) return;
  try { globalThis.localStorage?.setItem(KEY, String(n)); } catch { /* нет хранилища */ }
}

// Толщина фигуры: своя или (у старых фигур) — нет (0, прежний вид в 3D).
export const figureThickness = (data) => (Number(data?.thickness_mm) > 0 ? Number(data.thickness_mm) : 0);
