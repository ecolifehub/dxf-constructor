// Короткие видео для подсказок инструментов рисования (public/hints/*.webm).
// Скрипт работает инструментом в запущенном сайте (npm run dev), рисует поверх
// курсор, затем ffmpeg обрезает ролик до холста и сжимает.
//
//   DXF_USER=demo DXF_PASS=... node scripts/hint-videos.cjs [rect circle ...]
//
// Нужны Playwright (есть в среде) и ffmpeg. Логин и пароль в репозитории не хранятся.
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BASE = process.env.DXF_URL || "http://localhost:5173/dxf/";
const USER = process.env.DXF_USER;
const PASS = process.env.DXF_PASS;
const OUT = path.join(__dirname, "..", "public", "hints");
// Область холста в кадре 1440×900, 1:1 без уменьшения (тонкие линии остаются
// видны); показывается в два раза меньше — чётко на любых экранах.
const CROP = { x: 545, y: 240, w: 480, h: 368 };

if (!USER || !PASS) {
  console.error("Задайте DXF_USER и DXF_PASS.");
  process.exit(1);
}

// Курсор и «щелчок» видны в записи: в headless-браузере системного курсора нет.
const CURSOR = () => {
  const make = () => {
    const c = document.createElement("div");
    c.id = "__cursor";
    c.style.cssText = "position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transform:translate(-2px,-2px)";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 2 20 12 12 13.5 8.5 21Z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    const ring = document.createElement("div");
    ring.style.cssText = "position:fixed;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:3px solid #2563eb;z-index:2147483646;pointer-events:none;opacity:0;transition:opacity .25s";
    document.body.append(c, ring);
    document.addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; ring.style.left = e.clientX + "px"; ring.style.top = e.clientY + "px"; }, true);
    document.addEventListener("mousedown", () => { ring.style.opacity = "1"; }, true);
    document.addEventListener("mouseup", () => { ring.style.opacity = "0"; }, true);
  };
  if (document.body) make(); else document.addEventListener("DOMContentLoaded", make);
  try { localStorage.setItem("dxf.toolHints", "false"); } catch { /* без подсказок в кадре */ }
};

const wait = (page, ms) => page.waitForTimeout(ms);
// Выбор инструмента; затем мышь уходит с панели, чтобы её подсказка не попала в кадр.
async function tool(page, title) {
  // Фигуры спрятаны в группу «Фигуры» — раскрываем её при необходимости.
  if (!(await page.locator(`main button[title^="${title}"]`).first().isVisible().catch(() => false))) {
    await page.locator('main button[aria-label="Фигуры"]').first().click();
  }
  await page.locator(`main button[title^="${title}"]`).first().click();
  await page.mouse.move(1100, 720);
}
async function drag(page, a, b, steps = 30) {
  await page.mouse.move(a[0], a[1], { steps: 8 });
  await wait(page, 250);
  await page.mouse.down();
  await page.mouse.move(b[0], b[1], { steps });
  await wait(page, 250);
  await page.mouse.up();
}
async function type(page, text) {
  await page.keyboard.type(text, { delay: 140 });
  await wait(page, 300);
  await page.keyboard.press("Enter");
  await wait(page, 350);
}
// Подготовка без записи в кадр: прямоугольник (580,300)–(720,400), размеры оставить.
async function prepRect(page) {
  await tool(page, "Прямоугольник");
  await drag(page, [580, 300], [720, 400], 5);
  await page.keyboard.press("Escape");
}
const click = async (p, x, y) => { await p.mouse.move(x, y, { steps: 14 }); await wait(p, 220); await p.mouse.down(); await p.mouse.up(); await wait(p, 450); };

const SCENES = {
  rect: { run: async (p) => { await tool(p, "Прямоугольник"); await wait(p, 300); await drag(p, [580, 300], [700, 390]); await type(p, "600"); await type(p, "300"); await wait(p, 700); } },
  circle: { run: async (p) => { await tool(p, "Окружность"); await wait(p, 300); await drag(p, [600, 300], [700, 400]); await type(p, "400"); await wait(p, 700); } },
  ellipse: { run: async (p) => { await tool(p, "Эллипс"); await wait(p, 300); await drag(p, [580, 320], [740, 400]); await type(p, "700"); await type(p, "300"); await wait(p, 700); } },
  polygon: { run: async (p) => { await tool(p, "Многоугольник"); await wait(p, 300); await drag(p, [600, 300], [720, 420]); await wait(p, 300); await p.keyboard.press("Enter"); await wait(p, 200); await p.keyboard.press("Enter"); await wait(p, 700); } },
  arc: { run: async (p) => {
    await tool(p, "Дуга"); await wait(p, 300);
    await click(p, 580, 470);
    await click(p, 670, 390);
    await p.mouse.move(760, 470, { steps: 25 }); await wait(p, 300);
    await p.mouse.down(); await p.mouse.up(); await wait(p, 400);
    await type(p, "600"); await type(p, "400"); await wait(p, 700);
  } },
  fillet: { prep: prepRect, run: async (p) => {
    await tool(p, "Скругление");
    await p.locator('main label[title^="Радиус скругления"] input').fill("80");
    await p.mouse.move(1100, 720); await wait(p, 500);
    for (const [x, y] of [[580, 300], [720, 300], [720, 400], [580, 400]]) await click(p, x, y);
    await wait(p, 600);
  } },
  select: { prep: prepRect, run: async (p) => {
    await tool(p, "Выделить: "); await wait(p, 300);
    await click(p, 650, 400);
    await drag(p, [650, 400], [690, 440]); await wait(p, 400);
    await drag(p, [690, 314], [770, 360]); await wait(p, 500);
    await p.keyboard.press("Escape"); await wait(p, 300);
    await drag(p, [560, 260], [900, 580], 25); await wait(p, 800);
  } },
  vertex: { prep: prepRect, run: async (p) => {
    await tool(p, "Вершины: "); await wait(p, 300);
    await click(p, 580, 350);
    await drag(p, [650, 300], [650, 245]); await wait(p, 1000);
    await drag(p, [720, 400], [760, 440]); await wait(p, 1000);
  } },
  edge: { prep: prepRect, run: async (p) => {
    await tool(p, "Выделить: ");
    await click(p, 650, 400);
    await tool(p, "Смещение"); await wait(p, 300);
    await drag(p, [650, 400], [650, 450]); await wait(p, 900);
  } },
  cut: { prep: async (p) => {
    await tool(p, "Окружность");
    await drag(p, [580, 300], [700, 420], 5); await p.keyboard.press("Escape");
    await drag(p, [650, 300], [770, 420], 5); await p.keyboard.press("Escape");
  }, run: async (p) => {
    await tool(p, "Обрезать"); await wait(p, 300);
    await click(p, 651, 360);
    await click(p, 699, 360);
    await wait(p, 600);
  } },
  measure: { prep: prepRect, run: async (p) => {
    await tool(p, "Измерить"); await wait(p, 300);
    await click(p, 580, 300);
    await p.mouse.move(720, 400, { steps: 30 }); await wait(p, 200); await p.mouse.down(); await p.mouse.up(); await wait(p, 900);
  } },
};

async function record(browser, name, scene) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hint-"));
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir, size: { width: 1440, height: 900 } } });
  await context.addInitScript(CURSOR);
  const page = await context.newPage();
  const born = Date.now();
  await page.goto(new URL("login?lang=ru", BASE).href);
  await page.fill("input[name=username]", USER);
  await page.fill("input[name=password]", PASS);
  await page.click("button[type=submit]");
  await page.waitForSelector("header");
  await wait(page, 1200);
  await page.locator("header button[aria-haspopup=menu]").first().click();
  await page.getByRole("menuitem", { name: /Рисование/ }).click();
  await wait(page, 800);
  if (scene.prep) { await scene.prep(page); await wait(page, 500); }
  await page.mouse.move(900, 650);
  await wait(page, 300);
  const t0 = (Date.now() - born) / 1000;
  await scene.run(page);
  const t1 = (Date.now() - born) / 1000;
  const video = page.video();
  await context.close();
  const src = await video.path();
  const out = path.join(OUT, `${name}.webm`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(Math.max(t0 - 0.2, 0)), "-i", src, "-t", String(t1 - t0 + 0.3),
    "-vf", `crop=${CROP.w}:${CROP.h}:${CROP.x}:${CROP.y},fps=15`,
    "-an", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-row-mt", "1", out]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${name}.webm ${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${(t1 - t0).toFixed(1)} s`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
  const browser = await chromium.launch();
  for (const name of names) await record(browser, name, SCENES[name]);
  await browser.close();
})();
