// Yeni fiqurun yeri: mövcud fiqurların üstünə yox, yanına (sağa, yer qalmayanda aşağı sətrə).
import { figuresToObjects, objectBounds } from "./drawObjects";

const GAP = 50;

export function figureBounds(figure) {
  let objects = [];
  try {
    objects = figuresToObjects([figure]);
  } catch {
    objects = [];
  }
  if (!objects.length) return null;
  return objects.map(objectBounds).reduce((a, b) => ({
    minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY),
  }));
}

// Boş başlanğıc fiquru (konturu olmayan) yer tutmur.
const occupied = (figures) => figures.map(figureBounds).filter(Boolean);

// figure — əlavə olunacaq fiqur (transform sıfır sayılır). {offsetX, offsetY} qaytarır.
export function placeBeside(figures = [], figure, workPlane = { width: 1222, height: 2444 }) {
  return placeBox(occupied(figures), figureBounds({ ...figure, transform: { offsetX: 0, offsetY: 0, angle: 0 } }), workPlane);
}

// Ümumi hissə: taken — tutulmuş qutular, own — yeni obyektin qutusu (sürüşməsiz).
// Rəsmdə də işlədilir (hazır şablon vərəqə qoyulanda).
export function placeBox(taken = [], own, workPlane = { width: 1222, height: 2444 }) {
  if (!taken.length || !own) return { offsetX: 0, offsetY: 0 };
  const w = own.maxX - own.minX, h = own.maxY - own.minY;
  const halfW = (Number(workPlane.width) || 1222) / 2, halfH = (Number(workPlane.height) || 2444) / 2;
  const hits = (x, y) => taken.some((b) => x + own.minX < b.maxX + GAP && x + own.maxX > b.minX - GAP && y + own.minY < b.maxY + GAP && y + own.maxY > b.minY - GAP);
  const inside = (x, y) => x + own.minX >= -halfW && x + own.maxX <= halfW && y + own.minY >= -halfH && y + own.maxY <= halfH;
  // Əvvəl mövcud fiqurların bilavasitə yanı (sağ, aşağı, sol, yuxarı), mərkəzə yaxın olan seçilir.
  const candidates = taken.flatMap((b) => {
    const cx = (b.minX + b.maxX) / 2 - (own.minX + own.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2 - (own.minY + own.maxY) / 2;
    return [
      [b.maxX + GAP - own.minX, cy], [cx, b.minY - GAP - own.maxY],
      [b.minX - GAP - own.maxX, cy], [cx, b.maxY + GAP - own.minY],
    ];
  }).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [x, y] of candidates) if (inside(x, y) && !hits(x, y)) return { offsetX: Math.round(x), offsetY: Math.round(y) };
  // Sonra lövhənin qalan boş yerləri.
  const step = Math.max(10, Math.min(w, h) / 4);
  for (let y = halfH - own.maxY; y >= -halfH - own.minY; y -= step) {
    for (let x = -halfW - own.minX; x <= halfW - own.maxX; x += step) {
      if (!hits(x, y)) return { offsetX: Math.round(x), offsetY: Math.round(y) };
    }
  }
  // Lövhədə yer yoxdur: mövcud fiqurların sağına.
  const right = Math.max(...taken.map((b) => b.maxX));
  return { offsetX: Math.round(right + GAP - own.minX), offsetY: 0 };
}
