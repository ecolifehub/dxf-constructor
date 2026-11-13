// Книга файлом: перенос между сайтами (тестовый → основной), резервная копия,
// передача коллеге. Внутри — те же проекты листов, что хранятся в «Книгах».
import { tr } from "@/lib/i18n";

export const BOOK_FILE_FORMAT = "dxf-constructor/book";
export const BOOK_FILE_EXT = ".dxfbook.json";
export const BOOK_FILE_LIMIT = 30 * 1024 * 1024;

export function bookToFile(name, pages) {
  return JSON.stringify({
    format: BOOK_FILE_FORMAT,
    version: 1,
    name: String(name || ""),
    exportedAt: new Date().toISOString(),
    sheets: (pages || []).map((p) => ({ name: String(p.name || ""), ...(p.color ? { color: p.color } : {}), project: p.project })),
  });
}

export const isBookFileName = (name) => /\.(dxfbook(\.json)?|json)$/i.test(String(name || ""));

// → { name, sheets: [{ name, project }] }; ошибка — понятным текстом.
export function parseBookFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(tr("Это не файл книги: файл повреждён или другого формата."));
  }
  if (!data || data.format !== BOOK_FILE_FORMAT) throw new Error(tr("Это не файл книги DXF Конструктора."));
  if (!(Number(data.version) >= 1)) throw new Error(tr("Неизвестная версия файла книги."));
  if (Number(data.version) > 1) throw new Error(tr("Файл книги из более новой версии программы. Обновите страницу (Ctrl+F5)."));
  const sheets = (Array.isArray(data.sheets) ? data.sheets : [])
    .filter((s) => s && s.project && typeof s.project === "object")
    .map((s, i) => ({ name: String(s.name || "").trim() || tr("Лист {0}", i + 1), ...(typeof s.color === "string" ? { color: s.color } : {}), project: s.project }));
  if (!sheets.length) throw new Error(tr("В файле книги нет листов."));
  return { name: String(data.name || "").trim() || tr("Книга"), sheets };
}

export function downloadText(text, filename, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
