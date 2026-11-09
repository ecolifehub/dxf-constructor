// Языки интерфейса: исходные строки написаны по-русски, словарь в i18nAz.js. По умолчанию — азербайджанский.
// tr() читает язык при каждом вызове, но строки на уровне модулей считаются при загрузке,
// поэтому смена языка перезагружает страницу.
import { AZ } from "@/lib/i18nAz";

const STORAGE_KEY = "dxf_language";
export const LANGUAGES = [
  { value: "ru", label: "Русский" },
  { value: "az", label: "Azərbaycan" },
];

function readLanguage() {
  try {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    return LANGUAGES.some((l) => l.value === saved) ? saved : "az";
  } catch {
    return "az";
  }
}

const language = readLanguage();

export const getLanguage = () => language;

export function setLanguage(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    return;
  }
  window.location.reload();
}

// tr("Отправлено на {0} из {1}", sent, total)
export function tr(text, ...values) {
  const source = language === "az" ? AZ[text] ?? text : text;
  return values.length ? source.replace(/\{(\d+)\}/g, (match, i) => (values[i] !== undefined ? values[i] : match)) : source;
}
