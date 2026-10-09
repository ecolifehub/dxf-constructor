import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import { computeTotals } from "@/lib/orderStore";
import { buildDefaultTechDesc } from "@/lib/techDescFields";
import { ot } from "@/lib/orderI18n";

const DATE_LOCALE = { ru: "ru-RU", en: "en-GB", az: "az-AZ", tr: "tr-TR" };

const FONT_REGULAR_URL =
  "https://cdn.jsdelivr.net/npm/@expo-google-fonts/roboto/Roboto_400Regular.ttf";
const FONT_BOLD_URL =
  "https://cdn.jsdelivr.net/npm/@expo-google-fonts/roboto/Roboto_700Bold.ttf";

let fontCache = null;

function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadFonts() {
  if (fontCache) return fontCache;
  try {
    const [regRes, boldRes] = await Promise.all([
      fetch(FONT_REGULAR_URL),
      fetch(FONT_BOLD_URL),
    ]);
    const regular = arrayBufferToBase64(await regRes.arrayBuffer());
    let bold = regular;
    if (boldRes.ok) {
      try {
        bold = arrayBufferToBase64(await boldRes.arrayBuffer());
      } catch {}
    }
    fontCache = { regular, bold };
  } catch (e) {
    console.error("Не удалось загрузить шрифт для PDF:", e);
    fontCache = { regular: null, bold: null };
  }
  return fontCache;
}

async function ensureFont(doc) {
  const { regular, bold } = await loadFonts();
  if (regular) {
    doc.addFileToVFS("Roboto-Regular.ttf", regular);
    doc.addFont("Roboto-Regular.ttf", "Roboto", "normal");
  }
  if (bold) {
    doc.addFileToVFS("Roboto-Bold.ttf", bold);
    doc.addFont("Roboto-Bold.ttf", "Roboto", "bold");
  }
}

const LOGO_URL =
  "https://media.base44.com/images/public/6a5cd23a1e56f9275599e261/00bc89e7f_ecolife_logo_main.png";
const BG_LOGO_URL =
  "https://media.base44.com/images/public/6a5cd23a1e56f9275599e261/d5e0cdb0f_ecolife_logo_element.png";

const imageCache = {};

async function loadImage(url) {
  if (imageCache[url]) return imageCache[url];
  try {
    const res = await fetch(url);
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    const entry = { data: btoa(binary), format: "PNG", w: 0, h: 0 };
    try {
      const dims = await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => resolve({ w: 0, h: 0 });
        img.src = url;
      });
      entry.w = dims.w;
      entry.h = dims.h;
    } catch {}
    imageCache[url] = entry;
  } catch (e) {
    console.error("Не удалось загрузить изображение для PDF:", e);
    imageCache[url] = null;
  }
  return imageCache[url];
}

function drawBackground(doc, logo, pageW, pageH, opacityPct) {
  if (!logo) return;
  const opacity = Math.max(0, Math.min(100, Number(opacityPct) || 15)) / 100;
  if (opacity <= 0) return;
  // водяной знак — логотип по центру страницы
  const maxW = pageW * 0.7;
  const maxH = pageH * 0.5;
  let w = maxW;
  let h = logo.h && logo.w ? (w * logo.h) / logo.w : w;
  if (h > maxH) {
    h = maxH;
    w = logo.w && logo.h ? (h * logo.w) / logo.h : h;
  }
  const x = (pageW - w) / 2;
  const y = (pageH - h) / 2;
  try {
    doc.setGState(new doc.GState({ opacity }));
    doc.addImage(logo.data, logo.format, x, y, w, h);
    doc.setGState(new doc.GState({ opacity: 1 }));
  } catch (e) {
    console.error("Не удалось нарисовать фон:", e);
  }
}

function drawHeader(doc, order, logo, fontName, pageW, margin, L) {
  const topY = 10;
  const logoH = 14;
  const logoW = logo && logo.w && logo.h ? (logoH * logo.w) / logo.h : logoH;
  // логотип слева
  if (logo) {
    try {
      doc.addImage(logo.data, logo.format, margin, topY, logoW, logoH);
    } catch {}
  }
  // название компании + сервисный телефон (слева, рядом с логотипом)
  const textX = margin + logoW + 4;
  doc.setFont(fontName, "bold");
  doc.setFontSize(13);
  doc.text(order.company_name || "GRANDTEK MMC", textX, topY + 5);
  doc.setFont(fontName, "normal");
  doc.setFontSize(8);
  doc.text(`${L.servicePhone}: ${order.service_phone || "+99410 2624848"}`, textX, topY + 10);
  if (order.manager_name) {
    const mgrLine = order.manager_phone
      ? `${L.manager}: ${order.manager_name} · ${order.manager_phone}`
      : `${L.manager}: ${order.manager_name}`;
    doc.text(mgrLine, textX, topY + 14.5);
  } else if (order.manager_phone) {
    doc.text(`${L.managerPhone}: ${order.manager_phone}`, textX, topY + 14.5);
  }

  // справа — номер заказа и дата
  const rightX = pageW - margin;
  doc.setFont(fontName, "bold");
  doc.setFontSize(12);
  doc.text(`${L.orderNo} ${order.number}`, rightX, topY + 5, { align: "right" });
  doc.setFont(fontName, "normal");
  doc.setFontSize(8);
  const locale = DATE_LOCALE[L._lang] || "ru-RU";
  const dateStr = order.order_date
    ? new Date(order.order_date).toLocaleDateString(locale)
    : new Date(order.created_date || Date.now()).toLocaleDateString(locale);
  doc.text(`${L.date}: ${dateStr}`, rightX, topY + 10, { align: "right" });

  // линия под шапкой
  doc.setDrawColor(210, 210, 210);
  doc.line(margin, topY + 22, pageW - margin, topY + 22);

  return topY + 26; // Y, с которого начинается контент
}

function drawFooter(doc, order, fontName, pageW, pageH, margin, pageNum, totalPages, L) {
  const footY = pageH - 12;
  doc.setDrawColor(210, 210, 210);
  doc.line(margin, footY - 4, pageW - margin, footY - 4);
  doc.setFont(fontName, "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 120);
  doc.text(
    `${order.company_name || "GRANDTEK MMC"} · ${order.service_phone || "+99410 2624848"}`,
    margin,
    footY
  );
  doc.text(
    `${L.page} ${pageNum} ${L.of} ${totalPages}`,
    pageW - margin,
    footY,
    { align: "right" }
  );
  doc.setTextColor(0, 0, 0);
}

export async function exportOrderToPdf(order, opts = {}) {
  const { contour = {}, model = {}, orientation = "portrait", lang = "ru" } = opts;
  const L = { ...ot[lang], _lang: lang };
  const isLandscape = orientation === "landscape";
  const totals = computeTotals(order);
  const doc = new jsPDF({ orientation, unit: "mm", format: "a4" });
  await ensureFont(doc);
  const logo = await loadImage(LOGO_URL);
  const bgLogo = await loadImage(BG_LOGO_URL);
  const fontName = fontCache?.regular ? "Roboto" : "helvetica";
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;

  const items = order.items || [];
  let cols, colW;
  if (isLandscape) {
    cols = [L.colName, L.colTech, L.colImages, L.colQty, L.colPrice, L.colSum];
    colW = [42, 88, 72, 18, 22, 27];
  } else {
    cols = [L.colName, L.colTech, L.colQty, L.colPrice, L.colSum];
    colW = [42, 70, 16, 20, 24];
  }
  const startX = margin;
  const contentTop = 38;
  const contentBottom = pageH - 20;
  const baseRowH = 5;
  const techLineH = 3.2;
  const techFontSize = 7;
  const techColW = colW[1] - 2;

  const imgH = 22;
  const imgW = 33;
  const imgGap = 3;

  // Предрасчёт tech_desc строк и высоты для каждой позиции
  const itemLayout = items.map((item) => {
    const showTech = !item.description_disabled;
    const techText = showTech
      ? (item.tech_desc || buildDefaultTechDesc(item, item.quantity))
      : "";
    const techLines = techText
      ? doc.splitTextToSize(techText, techColW)
      : [];
    const hasImgs = !!(contour[item.id] || model[item.id]);
    const techH = Math.max(baseRowH, techLines.length * techLineH);
    const itemH = isLandscape
      ? Math.max(techH, hasImgs ? imgH : 0)
      : techH + (hasImgs ? imgH + imgGap : 0);
    return { techLines, hasImgs, techH, itemH };
  });

  // сначала посчитаем сколько страниц нужно
  let y = contentTop;
  let pages = 1;
  itemLayout.forEach((layout) => {
    if (y + layout.itemH > contentBottom) {
      pages++;
      y = contentTop;
    }
    y += layout.itemH;
  });

  let pageNum = 1;
  y = contentTop;

  const startPage = () => {
    drawBackground(doc, bgLogo, pageW, pageH, order.watermark_opacity);
    drawHeader(doc, order, logo, fontName, pageW, margin, L);
  };

  startPage();

  // описание заказа
  if (order.description) {
    const lines = doc.splitTextToSize(order.description, pageW - margin * 2);
    doc.setFont(fontName, "normal");
    doc.setFontSize(8);
    doc.setTextColor(90, 90, 90);
    doc.text(lines, margin, y);
    y += lines.length * 4 + 2;
    doc.setTextColor(0, 0, 0);
  }

  // заголовок таблицы
  doc.setFillColor(240, 240, 240);
  doc.rect(margin, y - 4, pageW - margin * 2, 6, "F");
  doc.setFontSize(8);
  doc.setFont(fontName, "bold");
  let x = startX;
  cols.forEach((c, i) => {
    if (i >= cols.length - 3) {
      doc.text(c, x + colW[i], y, { align: "right" });
    } else {
      doc.text(c, x, y, { align: "left" });
    }
    x += colW[i];
  });
  y += 6;

  doc.setFont(fontName, "normal");
  items.forEach((item, idx) => {
    const { techLines, hasImgs, techH, itemH } = itemLayout[idx];
    if (y + itemH > contentBottom) {
      drawFooter(doc, order, fontName, pageW, pageH, margin, pageNum, pages, L);
      doc.addPage();
      pageNum++;
      y = contentTop;
      startPage();
    }
    const sum = (item.price || 0) * (item.quantity || 0);

    // Наименование (модель + артикул)
    doc.setFont(fontName, "bold");
    doc.setFontSize(8);
    doc.text((item.model || item.name || "—").slice(0, 30), startX, y);
    doc.setFont(fontName, "normal");
    doc.setFontSize(7);
    doc.setTextColor(120, 120, 120);
    doc.text((item.article || "—").slice(0, 24), startX, y + 3.5);
    doc.setTextColor(0, 0, 0);

    // Тех. описание
    doc.setFont(fontName, "normal");
    doc.setFontSize(techFontSize);
    techLines.forEach((line, i) => {
      doc.text(line, startX + colW[0], y + i * techLineH);
    });

    // Изображения (landscape — в отдельной колонке на той же строке)
    if (isLandscape && hasImgs) {
      let ix = startX + colW[0] + colW[1];
      if (contour[item.id]) {
        try { doc.addImage(contour[item.id], "PNG", ix, y, imgW, imgH); } catch {}
        ix += imgW + imgGap;
      }
      if (model[item.id]) {
        try { doc.addImage(model[item.id], "PNG", ix, y, imgW, imgH); } catch {}
      }
    }

    // Кол-во, Цена, Сумма (right-aligned)
    doc.setFontSize(8);
    const qtyIdx = isLandscape ? 3 : 2;
    const priceIdx = isLandscape ? 4 : 3;
    const sumIdx = isLandscape ? 5 : 4;
    let rx = startX;
    for (let ci = 0; ci < qtyIdx; ci++) rx += colW[ci];
    doc.text(String(item.quantity || 0), rx + colW[qtyIdx], y, { align: "right" });
    rx += colW[qtyIdx];
    doc.text((item.price || 0).toFixed(2), rx + colW[priceIdx], y, { align: "right" });
    rx += colW[priceIdx];
    doc.text(sum.toFixed(2), rx + colW[sumIdx], y, { align: "right" });

    if (isLandscape) {
      y += itemH;
    } else {
      y += techH;
      if (hasImgs) {
        let ix = startX;
        if (contour[item.id]) {
          try { doc.addImage(contour[item.id], "PNG", ix, y, imgW, imgH); } catch {}
          ix += imgW + imgGap;
        }
        if (model[item.id]) {
          try { doc.addImage(model[item.id], "PNG", ix, y, imgW, imgH); } catch {}
        }
        y += imgH + imgGap;
      }
    }
  });

  // итоги
  y += 2;
  if (y + 10 > contentBottom) {
    drawFooter(doc, order, fontName, pageW, pageH, margin, pageNum, pages, L);
    doc.addPage();
    pageNum++;
    y = contentTop;
    startPage();
  }
  doc.setDrawColor(200, 200, 200);
  doc.line(margin, y, pageW - margin, y);
  y += 5;
  doc.setFont(fontName, "bold");
  doc.text(`${L.total}:`, margin, y);
  const totalsLine = `${L.items}: ${totals.totalItems} ${L.pcs}  |  ${L.totalPower}: ${totals.totalPower} Вт  |  ${L.totalFlux}: ${totals.totalFlux} лм  |  ${L.sumLabel}: ${totals.totalSum.toFixed(2)}`;
  const tLines = doc.splitTextToSize(totalsLine, pageW - margin * 2);
  doc.text(tLines, margin, y + 5);

  // НДС
  y += tLines.length * 4 + 2;
  doc.setFont(fontName, "normal");
  doc.setFontSize(8);
  if (totals.hasVat) {
    doc.text(`${L.vat} ${totals.vatRate}%: ${totals.vatAmount.toFixed(2)}`, pageW - margin, y, { align: "right" });
    y += 4;
    doc.setFont(fontName, "bold");
    doc.text(`${L.totalWithVat}: ${totals.totalWithVat.toFixed(2)}`, pageW - margin, y, { align: "right" });
  } else {
    doc.setTextColor(120, 120, 120);
    doc.text(L.sumWithoutVatNote, pageW - margin, y, { align: "right" });
    doc.setTextColor(0, 0, 0);
  }

  drawFooter(doc, order, fontName, pageW, pageH, margin, pageNum, pages, L);
  doc.save(`Order_${order.number}.pdf`);
}

export function exportOrderToXlsx(order, lang = "ru") {
  const L = ot[lang];
  const totals = computeTotals(order);
  const rows = (order.items || []).map((item) => ({
    [L.colName]: item.model || item.name || "—",
    "Артикул": item.article || "—",
    "Размер, мм": `${item.width_mm}×${item.height_mm}×${item.length_mm}`,
    "Мощность, Вт": item.power_w || 0,
    [L.colQty]: item.quantity || 0,
    [L.colPrice]: item.price || 0,
    [L.colSum]: (item.price || 0) * (item.quantity || 0),
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [{ wch: 28 }, { wch: 22 }, { wch: 16 }, { wch: 12 }, { wch: 8 }, { wch: 10 }, { wch: 12 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, L.sheetOrder);

  // Summary sheet
  const summary = [
    { Параметр: L.xlOrderNo, Значение: order.number },
    { Параметр: L.xlDate, Значение: new Date(order.created_date || order.createdAt).toLocaleString() },
    { Параметр: L.xlDescription, Значение: order.description || "" },
    { Параметр: L.xlItems, Значение: totals.totalItems },
    { Параметр: L.xlTotalPower, Значение: totals.totalPower },
    { Параметр: L.xlTotalFlux, Значение: totals.totalFlux },
    { Параметр: L.xlTotalSum, Значение: totals.totalSum },
    { Параметр: L.xlVatRate, Значение: totals.hasVat ? totals.vatRate : 0 },
    { Параметр: L.xlVatAmount, Значение: totals.hasVat ? totals.vatAmount.toFixed(2) : L.noVat },
    { Параметр: L.xlTotalWithVat, Значение: totals.hasVat ? totals.totalWithVat.toFixed(2) : totals.totalSum },
  ];
  const ws2 = XLSX.utils.json_to_sheet(summary);
  ws2["!cols"] = [{ wch: 24 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, ws2, L.sheetSummary);

  XLSX.writeFile(wb, `Order_${order.number}.xlsx`);
}