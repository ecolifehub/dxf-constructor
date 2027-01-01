// Какой это сайт: основной, тестовый (с номером PR) или локальный.
// На тестовом и локальном значок вкладки получает цветную плашку с номером,
// название вкладки — приставку, чтобы не перепутать с основным сайтом.
// Номер PR и ветку передаёт сборка в Cloudflare (VITE_SITE_*, server/ciStage.mjs).
import { appUrl } from "@/lib/appUrl";

const env = import.meta.env || {};
const host = typeof location !== "undefined" ? location.hostname : "";

function detect() {
  if (env.VITE_SITE_STAGE === "test" || /\.workers\.dev$/.test(host)) {
    const pr = String(env.VITE_SITE_PR || "").replace(/\D/g, "");
    return { stage: "test", pr, branch: String(env.VITE_SITE_BRANCH || ""), label: pr ? `#${pr}` : "T" };
  }
  if (host === "localhost" || host === "127.0.0.1" || /^192\.168\./.test(host)) {
    return { stage: "local", pr: "", branch: "", label: "DEV" };
  }
  return { stage: "live", pr: "", branch: "", label: "" };
}

export const SITE = detect();

// Свой цвет у каждого теста (по номеру PR), локальный — фиолетовый.
// Цвета совпадают с квадратиками-эмодзи, которые ставятся в название сессии
// Claude («🟨 #19 · …»), чтобы тест на сайте и сессию было легко сопоставить.
export const STAGE_COLORS = [
  ["🟥", "#dc2626"], ["🟧", "#ea580c"], ["🟨", "#ca8a04"], ["🟩", "#16a34a"],
  ["🟦", "#2563eb"], ["🟪", "#9333ea"], ["🟫", "#92400e"], ["⬛", "#27272a"],
];
export const stageColor = (pr) => STAGE_COLORS[(Number(pr) || 0) % STAGE_COLORS.length];
export const SITE_COLOR = SITE.stage === "local" ? "#7c3aed" : stageColor(SITE.pr)[1];

export function siteTitlePrefix() {
  if (SITE.stage === "test") return `${SITE.label} TEST · `;
  if (SITE.stage === "local") return "DEV · ";
  return "";
}

// Значок вкладки: исходный логотип + цветная плашка с номером внизу.
export function applySiteFavicon() {
  if (SITE.stage === "live" || typeof document === "undefined") return;
  const img = new Image();
  img.onload = () => {
    const size = 64;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, size, size);
    const h = 30;
    g.fillStyle = SITE_COLOR;
    g.beginPath();
    g.roundRect ? g.roundRect(0, size - h, size, h, 6) : g.rect(0, size - h, size, h);
    g.fill();
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    let font = 26;
    do { g.font = `bold ${font}px system-ui, sans-serif`; font -= 1; } while (g.measureText(SITE.label).width > size - 4 && font > 10);
    g.fillText(SITE.label, size / 2, size - h / 2 + 1);
    let link = document.querySelector('link[rel="icon"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.type = "image/png";
    link.href = c.toDataURL("image/png");
  };
  img.src = appUrl("/dxf-favicon.png?v=2");
}
