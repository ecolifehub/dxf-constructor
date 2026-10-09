// Реестр типов светильников и определение полей для даташита
// Каждый тип определяет: доступные поля, поля по умолчанию, наличие 3D/DXF

export const LUMINAIRE_TYPES = [
  {
    value: "linear",
    label: { ru: "LINEAR", en: "LINEAR", az: "LINEAR", tr: "LINEAR" },
    has3D: true,
    hasDXF: true,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "driver", "led", "chipType", "body", "warranty"],
  },
  {
    value: "downlight",
    label: { ru: "DOWNLIGHT", en: "DOWNLIGHT", az: "DOWNLIGHT", tr: "DOWNLIGHT" },
    has3D: false,
    hasDXF: false,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "diameter", "depth", "cutoutDiameter", "driver", "led", "chipType", "body", "warranty"],
  },
  {
    value: "lamp",
    label: { ru: "LAMP", en: "LAMP", az: "LAMP", tr: "LAMP" },
    has3D: false,
    hasDXF: false,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "diameter", "depth", "baseType", "driver", "led", "chipType", "warranty"],
  },
  {
    value: "floodlight",
    label: { ru: "FLOODLIGHT", en: "FLOODLIGHT", az: "FLOODLIGHT", tr: "FLOODLIGHT" },
    has3D: false,
    hasDXF: false,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "dimensions", "driver", "led", "chipType", "body", "warranty", "lifetime"],
  },
  {
    value: "garden",
    label: { ru: "GARDEN", en: "GARDEN", az: "GARDEN", tr: "GARDEN" },
    has3D: false,
    hasDXF: false,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "chipType", "height", "body", "warranty", "lifetime"],
  },
  {
    value: "tracklight",
    label: { ru: "TRACKLIGHT", en: "TRACKLIGHT", az: "TRACKLIGHT", tr: "TRACKLIGHT" },
    has3D: false,
    hasDXF: false,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "diameter", "depth", "driver", "led", "chipType", "body", "warranty"],
  },
  {
    value: "magnetic",
    label: { ru: "MAGNETIC", en: "MAGNETIC", az: "MAGNETIC", tr: "MAGNETIC" },
    has3D: false,
    hasDXF: false,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "dimensions", "driver", "led", "chipType", "body", "warranty"],
  },
  {
    value: "panel",
    label: { ru: "PANEL", en: "PANEL", az: "PANEL", tr: "PANEL" },
    has3D: false,
    hasDXF: false,
    defaultFields: ["power", "fluxTotal", "efficacy", "colorTemp", "cri", "beamAngle", "ugr", "ipRating", "voltage", "dimensions", "driver", "led", "chipType", "body", "diffuser", "warranty"],
  },
];

// Все доступные поля для даташита
// render: (d, ctx) => string | null
// ctx = { flux, lang, U, loc, lv, formatWarranty }
export const FIELD_DEFS = {
  power: {
    label: { ru: "Мощность", en: "Power", az: "Güc", tr: "Güç" },
    render: (d, { flux, U }) => flux.power ? `${flux.power} ${U.w}` : null,
  },
  fluxTotal: {
    label: { ru: "Поток (изделие)", en: "Luminous flux", az: "İşıq axını", tr: "Işık akısı" },
    render: (d, { flux, loc, U }) => flux.total ? `${flux.total.toLocaleString(loc)} ${U.lm}` : null,
  },
  efficacy: {
    label: { ru: "Световая отдача", en: "Efficacy", az: "İşıq verimi", tr: "Işık verimi" },
    render: (d, { flux, U }) => flux.efficacy ? `${flux.efficacy} ${U.lmW}` : null,
  },
  colorTemp: {
    label: { ru: "Цвет. температура", en: "Color temp.", az: "Rəng temp.", tr: "Renk sıc." },
    render: (d, { U }) => d.color_temp_k ? `${d.color_temp_k} ${U.k}` : null,
  },
  cri: {
    label: { ru: "CRI / Ra", en: "CRI / Ra", az: "CRI / Ra", tr: "CRI / Ra" },
    render: (d) => d.cri || null,
  },
  beamAngle: {
    label: { ru: "Угол свечения", en: "Beam angle", az: "İşıq bucağı", tr: "Işık açısı" },
    render: (d) => d.beam_angle ? `${d.beam_angle}°` : null,
  },
  ugr: {
    label: { ru: "UGR", en: "UGR", az: "UGR", tr: "UGR" },
    render: (d) => d.ugr || null,
  },
  ipRating: {
    label: { ru: "Класс защиты", en: "IP rating", az: "IP dərəcəsi", tr: "IP sınıfı" },
    render: (d) => d.ip_rating || null,
  },
  voltage: {
    label: { ru: "Напряжение", en: "Voltage", az: "Gərginlik", tr: "Gerilim" },
    render: (d) => d.voltage || null,
  },
  driver: {
    label: { ru: "Драйвер", en: "Driver", az: "Sürücü", tr: "Sürücü" },
    render: (d) => [d.driver_brand, d.driver_model].filter(Boolean).join("\n") || null,
  },
  led: {
    label: { ru: "Светодиод", en: "LED", az: "LED", tr: "LED" },
    render: (d) => [d.led_brand, d.led_model].filter(Boolean).join("\n") || null,
  },
  chipType: {
    label: { ru: "Тип чипа", en: "Chip type", az: "Çip növü", tr: "Çip tipi" },
    render: (d) => d.chip_type || null,
  },
  body: {
    label: { ru: "Корпус", en: "Body", az: "Korpus", tr: "Gövde" },
    render: (d, { lang, lv }) => lv(d.material, lang) || null,
  },
  warranty: {
    label: { ru: "Гарантия", en: "Warranty", az: "Zəmanət", tr: "Garanti" },
    render: (d, { lang, formatWarranty }) => d.warranty_years ? formatWarranty(d.warranty_years, lang) : null,
  },
  diffuser: {
    label: { ru: "Рассеиватель", en: "Diffuser", az: "Diffuzor", tr: "Difüzör" },
    render: (d, { lang, lv }) => lv(d.diffuser, lang) || null,
  },
  emergency: {
    label: { ru: "Аварийный блок", en: "Emergency", az: "Fövqəladə blok", tr: "Acil blok" },
    render: (d) => [d.emergency_brand, d.emergency_model].filter(Boolean).join(" — ") || null,
  },
  smartSystem: {
    label: { ru: "Смарт-система", en: "Smart system", az: "Smart sistem", tr: "Smart sistem" },
    render: (d) => (d.smart_system && d.smart_system !== "none") ? d.smart_system : null,
  },
  lifetime: {
    label: { ru: "Срок службы", en: "Lifetime", az: "Xidmət müddəti", tr: "Ömür" },
    render: (d, { U }) => d.lifetime_h ? `${d.lifetime_h} ${U.h}` : null,
  },
  weight: {
    label: { ru: "Масса", en: "Weight", az: "Kütlə", tr: "Ağırlık" },
    render: (d, { U }) => d.weight_kg ? `${d.weight_kg} ${U.kg}` : null,
  },
  // Специфичные поля
  dimensions: {
    label: { ru: "Габариты", en: "Dimensions", az: "Ölçülər", tr: "Ölçüler" },
    render: (d, { U }) => {
      const w = d.width_mm, h = d.height_mm, l = d.length_mm;
      if (!w && !h && !l) return null;
      return `${l || 0} × ${w || 0} × ${h || 0} ${U.mm}`;
    },
  },
  diameter: {
    label: (d, lang) => {
      if (d && d.downlight_shape === "square") {
        const sq = { ru: "Габариты", en: "Dimensions", az: "Ölçülər", tr: "Ölçüler" };
        return sq[lang] || sq.ru;
      }
      const r = { ru: "Диаметр", en: "Diameter", az: "Diametr", tr: "Çap" };
      return r[lang] || r.ru;
    },
    render: (d, { U }) => {
      if (d.downlight_shape === "square") {
        const l = d.length_mm, w = d.width_mm;
        if (!l && !w) return null;
        return `${l || 0} × ${w || 0} ${U.mm}`;
      }
      return d.diameter_mm ? `${d.diameter_mm} ${U.mm}` : null;
    },
  },
  depth: {
    label: { ru: "Глубина", en: "Depth", az: "Dərinlik", tr: "Derinlik" },
    render: (d, { U }) => d.depth_mm ? `${d.depth_mm} ${U.mm}` : null,
  },
  cutoutDiameter: {
    label: (d, lang) => {
      if (d && d.downlight_shape === "square") {
        const sq = { ru: "Отверстие", en: "Cutout", az: "Kəsim", tr: "Kesim" };
        return sq[lang] || sq.ru;
      }
      const r = { ru: "Диам. отверстия", en: "Cutout Ø", az: "Kəsim Ø", tr: "Kesim Ø" };
      return r[lang] || r.ru;
    },
    render: (d, { U }) => d.cutout_diameter_mm ? `${d.cutout_diameter_mm} ${U.mm}` : null,
  },
  height: {
    label: { ru: "Высота", en: "Height", az: "Hündürlük", tr: "Yükseklik" },
    render: (d, { U }) => d.height_mm ? `${d.height_mm} ${U.mm}` : null,
  },
  baseType: {
    label: { ru: "Цоколь", en: "Base", az: "Soket", tr: "Soket" },
    render: (d) => d.base_type || null,
  },
};

// Все ключи полей, доступные для выбора
export const ALL_FIELD_KEYS = Object.keys(FIELD_DEFS);

export function getTypeDef(typeValue) {
  return LUMINAIRE_TYPES.find((t) => t.value === typeValue) || LUMINAIRE_TYPES[0];
}

export function getFieldLabel(key, lang, data) {
  const def = FIELD_DEFS[key];
  if (!def) return key;
  if (typeof def.label === "function") return def.label(data || {}, lang);
  return def.label[lang] || def.label.ru;
}

export function renderField(key, d, ctx) {
  const def = FIELD_DEFS[key];
  if (!def) return null;
  try {
    return def.render(d, ctx);
  } catch {
    return null;
  }
}

// Возвращает видимые поля с учётом field_config или defaultFields для типа
export function getVisibleFields(data, typeDef) {
  const config = data.field_config;
  if (config && Array.isArray(config.visible) && config.visible.length > 0) {
    return config.visible;
  }
  return typeDef.defaultFields;
}

// Возвращает поля, доступные для добавления (не в visible)
export function getAvailableToAdd(typeDef, visibleFields) {
  const all = typeDef.defaultFields.concat(
    ALL_FIELD_KEYS.filter((k) => !typeDef.defaultFields.includes(k))
  );
  return all.filter((k) => !visibleFields.includes(k));
}