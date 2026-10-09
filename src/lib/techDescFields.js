// Описание полей для тех. описания позиций заказа и пресеты по умолчанию
export const FIELD_OPTIONS = [
  { key: "dimensions", label: "Габариты, мм", get: (i) => `${i.width_mm || 0}×${i.height_mm || 0}×${i.length_mm || 0} мм` },
  { key: "power_w", label: "Мощность, Вт", get: (i) => i.power_w ? `${i.power_w} Вт` : null },
  { key: "total_power", label: "Мощность итого, Вт", get: (i, qty) => i.power_w ? `${(i.power_w * qty).toFixed(0)} Вт` : null },
  { key: "flux", label: "Поток, лм", get: (i) => i.luminous_flux_lm ? `${i.luminous_flux_lm} лм` : null },
  { key: "total_flux", label: "Поток итого, лм", get: (i, qty) => i.luminous_flux_lm ? `${(i.luminous_flux_lm * qty).toFixed(0)} лм` : null },
  { key: "color_temp_k", label: "Цв. температура, К", get: (i) => i.color_temp_k ? `${i.color_temp_k} К` : null },
  { key: "cri", label: "CRI / Ra", get: (i) => i.cri || null },
  { key: "beam_angle", label: "Угол, °", get: (i) => i.beam_angle ? `${i.beam_angle}°` : null },
  { key: "ip_rating", label: "Класс IP", get: (i) => i.ip_rating },
  { key: "voltage", label: "Напряжение", get: (i) => i.voltage },
  { key: "material", label: "Корпус", get: (i) => i.material },
  { key: "body_color", label: "Цвет корпуса", get: (i) => i.body_color },
  { key: "diffuser", label: "Рассеиватель", get: (i) => i.diffuser },
  { key: "driver", label: "Драйвер", get: (i) => [i.driver_brand, i.driver_model].filter(Boolean).join(" — ") || null },
  { key: "led", label: "Светодиод", get: (i) => [i.led_brand, i.led_model].filter(Boolean).join(" — ") || null },
  { key: "warranty", label: "Гарантия, лет", get: (i) => i.warranty_years ? `${i.warranty_years} лет` : null },
  { key: "article", label: "Артикул", get: (i) => i.article },
];

export const DEFAULT_PRESET_KEY = "tech_desc_default_fields";

export function getDefaultFields() {
  try {
    const raw = localStorage.getItem(DEFAULT_PRESET_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return ["dimensions", "power_w", "total_power"];
}

export function setDefaultFields(keys) {
  try {
    localStorage.setItem(DEFAULT_PRESET_KEY, JSON.stringify(keys));
  } catch {}
}

export function buildTechDescFromFields(item, qty, fieldKeys) {
  const lines = (fieldKeys || [])
    .map((key) => {
      const opt = FIELD_OPTIONS.find((o) => o.key === key);
      if (!opt) return null;
      const val = opt.get(item, qty);
      return val || null;
    })
    .filter(Boolean);
  return lines.join("\n");
}

export function buildDefaultTechDesc(item, qty) {
  return buildTechDescFromFields(item, qty, ["dimensions", "power_w", "total_power"]);
}

// Определяет, какие поля присутствуют в текущем значении tech_desc,
// сопоставляя строки значения с генерируемыми значениями полей.
export function detectFieldsFromValue(item, qty, value) {
  if (!value) return [];
  const lines = String(value).split("\n").map((l) => l.trim()).filter(Boolean);
  return FIELD_OPTIONS.map((opt) => {
    const val = opt.get(item, qty);
    if (val && lines.includes(String(val).trim())) return opt.key;
    return null;
  }).filter(Boolean);
}