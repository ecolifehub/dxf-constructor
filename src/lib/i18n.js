// Языки интерфейса: исходные строки написаны по-русски, словарь в i18nAz.js. По умолчанию — азербайджанский.
// tr() читает язык при каждом вызове, но строки на уровне модулей считаются при загрузке,
// поэтому смена языка перезагружает страницу.
import { AZ } from "@/lib/i18nAz";

const STORAGE_KEY = "dxf_language";
export const LANGUAGES = [
  { value: "ru", label: "Русский" },
  { value: "az", label: "Azərbaycan" },
];

// Страница входа и приложение делят язык через cookie dxf_lang (её пишет и сервер).
const COOKIE = "dxf_lang";
const known = (value) => LANGUAGES.some((l) => l.value === value);

function readCookie() {
  try {
    const item = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
    return item ? item.slice(COOKIE.length + 1) : null;
  } catch {
    return null;
  }
}

// Сначала cookie: её пишут и кнопки AZ/RU на странице входа, и приложение.
function readLanguage() {
  const cookie = typeof document !== "undefined" ? readCookie() : null;
  if (known(cookie)) return cookie;
  try {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    if (known(saved)) return saved;
  } catch {
    // localStorage может быть недоступен.
  }
  return "az";
}

let language = readLanguage();

export const getLanguage = () => language;

export function setLanguage(value) {
  if (!known(value)) return;
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Останется cookie.
  }
  document.cookie = `${COOKIE}=${value}; path=/dxf; max-age=31536000; samesite=lax`;
  window.location.reload();
}

// Язык без перезагрузки — для фонового потока (Web Worker), где нет cookie.
export function setWorkerLanguage(value) {
  if (known(value)) language = value;
}

// tr("Отправлено на {0} из {1}", sent, total)
export function tr(text, ...values) {
  const source = language === "az" ? AZ[text] ?? text : text;
  return values.length ? source.replace(/\{(\d+)\}/g, (match, i) => (values[i] !== undefined ? values[i] : match)) : source;
}
