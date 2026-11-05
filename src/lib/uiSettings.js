// Настройки вида: хранятся в браузере и применяются атрибутами на <html>, стили — в index.css.
const STORAGE_KEY = "dxf_ui_settings";
const DEFAULTS = { density: "compact", cards: true };

export function readUiSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return {
      density: saved.density === "normal" ? "normal" : DEFAULTS.density,
      cards: typeof saved.cards === "boolean" ? saved.cards : DEFAULTS.cards,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function applyUiSettings(settings) {
  document.documentElement.dataset.density = settings.density;
  document.documentElement.dataset.cards = settings.cards ? "on" : "off";
}

export function saveUiSettings(settings) {
  applyUiSettings(settings);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Вид уже применён, настройка просто не сохранится до следующего входа.
  }
}
