// Цветные флажки вкладок листа (выбор пользователя), как цвет ярлыка в Excel.
import { tr } from "@/lib/i18n";

export const SHEET_COLORS = [
  { id: "red", hex: "#ef4444", label: "Красный" },
  { id: "orange", hex: "#f97316", label: "Оранжевый" },
  { id: "yellow", hex: "#eab308", label: "Жёлтый" },
  { id: "green", hex: "#22c55e", label: "Зелёный" },
  { id: "teal", hex: "#14b8a6", label: "Бирюзовый" },
  { id: "blue", hex: "#3b82f6", label: "Синий" },
  { id: "purple", hex: "#a855f7", label: "Фиолетовый" },
  { id: "pink", hex: "#ec4899", label: "Розовый" },
  { id: "gray", hex: "#71717a", label: "Серый" },
];

export const sheetColor = (id) => SHEET_COLORS.find((c) => c.id === id) || null;
export const validSheetColor = (id) => (sheetColor(id) ? id : null);
export const sheetColorLabel = (id) => tr(sheetColor(id)?.label || "Без цвета");
