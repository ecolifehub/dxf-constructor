// Примечания листа: текстовые поля поверх чертежа, в них можно вставить таблицу.
// note = { id, html, right, bottom, w, h, cw, ch } — положение от правого нижнего
// угла области чертежа в пикселях; cw, ch — размер области при последней правке
// (по ним поле переносится в PDF). html — очищенный: только разрешённые теги.

export const NOTE_MIN_W = 160;
export const NOTE_MIN_H = 70;
export const NOTE_HTML_LIMIT = 100 * 1024;
// Размер шрифта примечания, px на экране (в PDF — пропорционально, 12 px ≈ 7 pt).
export const NOTE_FONT_DEFAULT = 12;
export const NOTE_FONT_MIN = 8;
export const NOTE_FONT_MAX = 48;
export const clampNoteFont = (v) => Math.min(NOTE_FONT_MAX, Math.max(NOTE_FONT_MIN, Math.round(Number(v) || NOTE_FONT_DEFAULT)));

const ALLOWED = new Set(["P", "DIV", "BR", "B", "STRONG", "I", "EM", "U", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "UL", "OL", "LI"]);
const BLOCK = new Set(["P", "DIV", "LI", "TR"]);

let noteSeq = 0;
export const makeNoteId = () => `n${Date.now().toString(36)}_${++noteSeq}`;

export function validNotes(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((n) => n && typeof n.id === "string" && typeof n.html === "string" && n.html.length <= NOTE_HTML_LIMIT)
    .map((n) => ({
      id: n.id,
      html: n.html,
      right: Math.max(0, Number(n.right) || 0),
      bottom: Math.max(0, Number(n.bottom) || 0),
      w: Math.max(NOTE_MIN_W, Number(n.w) || 280),
      h: Math.max(NOTE_MIN_H, Number(n.h) || 140),
      cw: Number(n.cw) > 0 ? Number(n.cw) : 0,
      ch: Number(n.ch) > 0 ? Number(n.ch) : 0,
      fontSize: clampNoteFont(n.fontSize),
    }));
}

const escapeHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Текст, скопированный из Excel / Google Sheets (табуляции и строки) → таблица.
export function tsvToTable(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  if (lines.length < 1 || !lines.some((l) => l.includes("\t"))) return null;
  const rows = lines.map((l) => l.split("\t"));
  const cols = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => Array.from({ length: cols }, (_, i) => (r[i] ?? "").trim()));
}

export function tableHtml(rows) {
  return `<table><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c) || "<br>"}</td>`).join("")}</tr>`).join("")}</tbody></table><p><br></p>`;
}

export const emptyTableHtml = (rows = 3, cols = 3) => tableHtml(Array.from({ length: rows }, () => Array(cols).fill("")));

// Размеры таблицы, которые сохраняются: ширина таблицы и ячеек, высота строк
// (только числа в px — их задаёт перетаскивание границ).
const px = (v, lo, hi) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? Math.round(Math.min(hi, Math.max(lo, n))) : 0;
};
function sizeStyle(el) {
  const st = el.style || {};
  const parts = [];
  if (el.tagName === "TABLE" || el.tagName === "TD" || el.tagName === "TH") {
    const w = px(st.width, 16, 4000);
    if (w) parts.push(`width:${w}px`);
  }
  if (el.tagName === "TR") {
    const h = px(st.height, 12, 2000);
    if (h) parts.push(`height:${h}px`);
  }
  return parts.length ? ` style="${parts.join(";")}"` : "";
}

// Очистка HTML (браузер): только разрешённые теги, без атрибутов, стилей и скриптов
// (кроме размеров таблицы).
export function sanitizeNoteHtml(html) {
  if (typeof DOMParser === "undefined") return escapeHtml(String(html || ""));
  const doc = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
  const walk = (node) => {
    let out = "";
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) { out += escapeHtml(ch.nodeValue); continue; }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "HEAD" || tag === "TITLE" || tag === "META") continue;
      const inner = walk(ch);
      if (tag === "BR") out += "<br>";
      else if (ALLOWED.has(tag)) out += `<${tag.toLowerCase()}${sizeStyle(ch)}>${inner}</${tag.toLowerCase()}>`;
      else out += inner;
    }
    return out;
  };
  return walk(doc.body).slice(0, NOTE_HTML_LIMIT);
}

const decode = (s) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

// Очищенный HTML → блоки для PDF и Excel: { type: "text", text } и { type: "table", rows }.
// Работает без DOM (разбор только своих, очищенных тегов).
export function noteBlocks(html) {
  const blocks = [];
  let text = "";
  let table = null, row = null, cell = null;
  const flushText = () => {
    const t = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (t) blocks.push({ type: "text", text: t });
    text = "";
  };
  const re = /<(\/?)([a-z0-9]+)(?:\s[^>]*)?>|([^<]+)/gi;
  let m;
  while ((m = re.exec(String(html || "")))) {
    if (m[3] != null) {
      const s = decode(m[3]);
      if (cell != null) cell += s;
      else if (!table) text += s;
      continue;
    }
    const close = m[1] === "/";
    const tag = m[2].toUpperCase();
    if (tag === "TABLE") {
      if (!close) { flushText(); table = []; } else if (table) {
        if (table.length) {
          const cols = Math.max(...table.map((r) => r.length));
          blocks.push({ type: "table", rows: table.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? "")) });
        }
        table = null; row = null; cell = null;
      }
    } else if (table && tag === "TR") {
      if (!close) row = [];
      else if (row) { table.push(row); row = null; }
    } else if (table && (tag === "TD" || tag === "TH")) {
      if (!close) cell = "";
      else if (cell != null) { (row || (row = [])).push(cell.replace(/\s+/g, " ").trim()); cell = null; }
    } else if (tag === "BR") {
      if (cell != null) cell += " ";
      else if (!table) text += "\n";
    } else if (BLOCK.has(tag) && close && !table) {
      text += "\n";
    } else if (tag === "LI" && !close && !table) {
      text += "• ";
    }
  }
  flushText();
  return blocks;
}

export const noteIsEmpty = (note) => !noteBlocks(note?.html).length;
