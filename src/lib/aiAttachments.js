// Вложения AI-помощника: рисунок (фото, скан, скриншот), PDF и CAD (DXF, DWG, PLT).
// Рисунок и страницы PDF уменьшаются в браузере и уходят модели как JPEG.
// CAD читается здесь же, без модели: контуры становятся действиями draw_add.
import { importCadFile } from "@/lib/importDwg";
import { importPlt } from "@/lib/importPlt";
import { tr } from "@/lib/i18n";

const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.85;
const MAX_PDF_PAGES = 2;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_CAD_BYTES = 10 * 1024 * 1024;

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp)$/i;
const PDF_EXT = /\.pdf$/i;
const DXF_EXT = /\.(dxf|dwg)$/i;
const PLT_EXT = /\.(plt|hpgl|hpg)$/i;

export const ACCEPT = {
  image: "image/*",
  pdf: "application/pdf,.pdf",
  cad: ".dxf,.dwg,.plt,.hpgl,.hpg",
};

export function attachmentKind(file) {
  if (!file) return null;
  // Сначала расширение CAD: браузеры отдают .dxf как image/vnd.dxf.
  if (DXF_EXT.test(file.name || "") || PLT_EXT.test(file.name || "")) return "cad";
  if ((file.type || "").startsWith("image/") || IMAGE_EXT.test(file.name || "")) return "image";
  if (file.type === "application/pdf" || PDF_EXT.test(file.name || "")) return "pdf";
  if (DXF_EXT.test(file.name || "") || PLT_EXT.test(file.name || "")) return "cad";
  return null;
}

// Холст → JPEG base64 (без префикса data:). Прозрачный фон становится белым.
function canvasJpeg(canvas) {
  const url = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  return { media: "image/jpeg", data: url.slice(url.indexOf(",") + 1), preview: url };
}

function fitCanvas(width, height) {
  const k = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * k));
  canvas.height = Math.max(1, Math.round(height * k));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

async function imageToJpeg(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const { canvas, ctx } = fitCanvas(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvasJpeg(canvas);
  } finally {
    bitmap.close?.();
  }
}

async function pdfToJpegs(file) {
  const pdfjs = await import("pdfjs-dist");
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  try {
    const pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PDF_PAGES); i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: MAX_SIDE / Math.max(base.width, base.height) });
      const { canvas, ctx } = fitCanvas(viewport.width, viewport.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push(canvasJpeg(canvas));
    }
    return { pages, total: doc.numPages };
  } finally {
    doc.destroy();
  }
}

const round = (v) => Math.round(v * 100) / 100;
const ringPoints = (ring) => ring.map((p) => (p.bulge ? { x: round(p.x), y: round(p.y), bulge: p.bulge } : { x: round(p.x), y: round(p.y) }));

// Контуры CAD-файла → действия draw_add (замкнутые контуры по центру листа).
export function cadToActions(result) {
  const actions = [];
  // Незамкнутый чертёж (импорт «в Рисование») — линии как есть.
  for (const p of result.drawPaths || []) {
    if (p.points?.length >= 2) actions.push({ type: "draw_add", shape: "polyline", points: ringPoints(p.points), closed: !!p.closed });
  }
  for (const polygon of result.custom_contour?.polygons || []) {
    for (const ring of [polygon.outer, ...(polygon.holes || [])]) {
      if (ring && ring.length >= 2) actions.push({ type: "draw_add", shape: "polyline", points: ringPoints(ring), closed: true });
    }
  }
  return actions;
}

// Файл → вложение: { kind, name, images: [{media, data, preview}], note } или
// { kind: "cad", name, actions, width, height }.
export async function readAttachment(file) {
  const kind = attachmentKind(file);
  if (!kind) throw new Error(tr("Поддерживаются рисунки (PNG, JPG), PDF и CAD (DXF, DWG, PLT)."));
  const name = file.name || (kind === "image" ? tr("Изображение") : "file");
  if (file.size > (kind === "cad" ? MAX_CAD_BYTES : MAX_FILE_BYTES)) throw new Error(tr("Файл слишком большой."));
  if (kind === "image") return { kind, name, images: [await imageToJpeg(file)] };
  if (kind === "pdf") {
    const { pages, total } = await pdfToJpegs(file);
    if (!pages.length) throw new Error(tr("В PDF нет страниц."));
    return { kind, name, images: pages, note: total > pages.length ? tr("Отправлены первые {0} стр. из {1}.", pages.length, total) : "" };
  }
  const result = PLT_EXT.test(name) ? importPlt(await file.text(), "all") : await importCadFile(file);
  const actions = cadToActions(result);
  if (!actions.length) throw new Error(tr("В файле не найдено замкнутых контуров."));
  return { kind, name, actions, width: round(result.width), height: round(result.height) };
}
