// Картинка-подложка из файла: загружается без изменений, только при большом
// размере уменьшается (чтобы помещалась в книгу / шаблон). Прозрачность PNG
// сохраняется: картинка с прозрачностью сжимается в WebP (или PNG), без неё — в JPEG.
import { tr } from "@/lib/i18n";

export const PICTURE_TARGET_BYTES = 300 * 1024;
const MAX_SIDE = 3000;
const MIN_SIDE = 600;

const readDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error || new Error(tr("Не удалось прочитать файл.")));
  r.readAsDataURL(blob);
});

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(tr("Не удалось прочитать файл.")));
  img.src = src;
});

// Размер data URL в байтах (base64).
export const dataUrlBytes = (url) => Math.round((String(url).length - String(url).indexOf(",") - 1) * 3 / 4);

function hasAlpha(ctx, w, h) {
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 40000)));
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] < 250) return true;
  }
  return false;
}

// → { src, pxW, pxH, optimized }
export async function pictureFromFile(file) {
  const original = await readDataUrl(file);
  const img = await loadImage(original);
  const pxW = img.naturalWidth, pxH = img.naturalHeight;
  if (!(pxW > 0 && pxH > 0)) throw new Error(tr("Не удалось прочитать файл."));
  const keepAsIs = /^data:image\/(png|jpeg|webp|gif)/.test(original) && dataUrlBytes(original) <= PICTURE_TARGET_BYTES && Math.max(pxW, pxH) <= MAX_SIDE;
  if (keepAsIs) return { src: original, pxW, pxH, optimized: false };

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  let side = Math.min(MAX_SIDE, Math.max(pxW, pxH));
  let alpha = null;
  let best = null;
  for (let pass = 0; pass < 8; pass++) {
    const k = side / Math.max(pxW, pxH);
    canvas.width = Math.max(1, Math.round(pxW * k));
    canvas.height = Math.max(1, Math.round(pxH * k));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (alpha === null) alpha = hasAlpha(ctx, canvas.width, canvas.height);
    // С прозрачностью — WebP (браузер без WebP отдаст PNG), без неё — JPEG.
    let url = alpha ? canvas.toDataURL("image/webp", 0.9) : canvas.toDataURL("image/jpeg", 0.88);
    if (alpha && !url.startsWith("data:image/webp")) url = canvas.toDataURL("image/png");
    if (!best || dataUrlBytes(url) < dataUrlBytes(best)) best = url;
    if (dataUrlBytes(url) <= PICTURE_TARGET_BYTES || side <= MIN_SIDE) { best = url; break; }
    side = Math.max(MIN_SIDE, Math.round(side * 0.8));
  }
  // Подложка ложится по пропорциям исходника — размер в пикселях оригинальный.
  return { src: best, pxW, pxH, optimized: true };
}
