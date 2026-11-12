// Картинка-подложка листа: { src, name, x, y, w, h, opacity, hidden, locked, calibrated }.
// x, y — центр в миллиметрах плана (0,0 — центр рабочей плоскости, Y вверх),
// w, h — размер в мм. Картинка всегда лежит под рисунком и моделью.

const round = (v) => Math.round(v * 100) / 100;

// Новая подложка вписывается в 90 % рабочей плоскости, по центру.
export function fitBackground(pxW, pxH, plane = {}) {
  const pw = Math.max(Number(plane.width) || 1000, 1);
  const ph = Math.max(Number(plane.height) || 1000, 1);
  const iw = Math.max(Number(pxW) || 1, 1);
  const ih = Math.max(Number(pxH) || 1, 1);
  const k = Math.min((pw * 0.9) / iw, (ph * 0.9) / ih);
  return { x: 0, y: 0, w: round(iw * k), h: round(ih * k) };
}

export function bgContains(bg, p) {
  if (!bg || !p) return false;
  return Math.abs(p.x - bg.x) <= bg.w / 2 && Math.abs(p.y - bg.y) <= bg.h / 2;
}

// Углы: sx, sy — в какую сторону от центра (−1 / 1).
export function bgCorners(bg) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({
    x: bg.x + (sx * bg.w) / 2, y: bg.y + (sy * bg.h) / 2, sx, sy,
  }));
}

export function bgCornerAt(bg, p, tol) {
  if (!bg || !p) return null;
  let best = null, bd = Infinity;
  for (const c of bgCorners(bg)) {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= tol && d < bd) { best = c; bd = d; }
  }
  return best;
}

// Тянем угол (sx, sy): противоположный угол стоит, пропорции сохраняются.
export function bgResize(bg, corner, p, minSize = 5) {
  const aspect = bg.w / bg.h || 1;
  const ax = bg.x - (corner.sx * bg.w) / 2;
  const ay = bg.y - (corner.sy * bg.h) / 2;
  const dx = (p.x - ax) * corner.sx;
  const dy = (p.y - ay) * corner.sy;
  const w = Math.max(minSize, dx, dy * aspect);
  const h = w / aspect;
  return { ...bg, w: round(w), h: round(h), x: round(ax + (corner.sx * w) / 2), y: round(ay + (corner.sy * h) / 2) };
}

// Масштаб по двум точкам: расстояние a–b на картинке становится real мм,
// точка a остаётся на месте.
export function bgCalibrate(bg, a, b, real) {
  const measured = Math.hypot(b.x - a.x, b.y - a.y);
  const k = Number(real) / measured;
  if (!(measured > 0) || !(k > 0) || !Number.isFinite(k)) return null;
  return {
    ...bg,
    w: round(bg.w * k), h: round(bg.h * k),
    x: round(a.x + (bg.x - a.x) * k), y: round(a.y + (bg.y - a.y) * k),
    calibrated: true,
  };
}

export function bgScale(bg, w) {
  const k = Number(w) / bg.w;
  if (!(k > 0) || !Number.isFinite(k)) return bg;
  return { ...bg, w: round(bg.w * k), h: round(bg.h * k) };
}

// Где лежит картинка — для AI: края в мм рисунка (Y вверх).
export function bgAiInfo(bg) {
  return {
    left: round(bg.x - bg.w / 2), right: round(bg.x + bg.w / 2),
    top: round(bg.y + bg.h / 2), bottom: round(bg.y - bg.h / 2),
    width: round(bg.w), height: round(bg.h),
    calibrated: bg.calibrated === true,
  };
}

// ---- Несколько картинок на листе: [{ id, src, name, x, y, w, h, ... }] ----

let bgSeq = 0;
export const makeBgId = () => `bg${Date.now().toString(36)}_${++bgSeq}`;

// Картинка из сохранённого проекта (или null).
export function validBg(b) {
  return b && typeof b.src === "string" && b.src.startsWith("data:image/") && b.w > 0 && b.h > 0
    ? { opacity: 0.6, hidden: false, locked: false, calibrated: false, ...b, id: typeof b.id === "string" && b.id ? b.id : makeBgId(), x: Number(b.x) || 0, y: Number(b.y) || 0 }
    : null;
}

// Список картинок; старые проекты хранили одну картинку (bgImage).
export function validBgList(list, single) {
  const src = Array.isArray(list) ? list : (single ? [single] : []);
  const seen = new Set();
  return src.map(validBg).filter((b) => b && !seen.has(b.id) && seen.add(b.id));
}

// В шаблон / книгу уходят картинки по порядку, пока их общий размер в лимите.
export function bgsForSave(list, limit) {
  let total = 0;
  const out = [];
  for (const b of list || []) {
    const n = b.src.length;
    if (total + n > limit) continue;
    total += n;
    out.push(b);
  }
  return out;
}

// Верхняя видимая картинка под точкой (последняя в списке лежит сверху).
export function bgAt(list, p) {
  for (let i = (list || []).length - 1; i >= 0; i--) {
    const b = list[i];
    if (b && !b.hidden && bgContains(b, p)) return b;
  }
  return null;
}

export const bgBox = (b) => ({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minY: b.y - b.h / 2, maxY: b.y + b.h / 2 });
