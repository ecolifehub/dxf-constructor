// Метка тестового сайта: номер PR и цвет (как квадратик сессии). На живом сайте метки нет.
// Номер задаёт workflow через VITE_TEST_LABEL ("#20"); цвет зависит от номера.
const PALETTE = ["#dc2626", "#16a34a", "#2563eb", "#9333ea", "#0d9488", "#ea580c"];

export function deployLabel(raw = import.meta.env.VITE_TEST_LABEL) {
  const text = String(raw || "").trim();
  if (!text) return null;
  const n = Number((text.match(/\d+/) || [])[0]);
  return { text, color: Number.isFinite(n) ? PALETTE[n % PALETTE.length] : "#2563eb" };
}
