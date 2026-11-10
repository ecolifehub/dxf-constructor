// Sınaq saytının brauzerlə yoxlanması (Playwright). CLAUDE.md-dəki qayda 3 üçün.
// İşə salma:
//   node scripts/sinaq-yoxlama.cjs            — UI: giriş, boş kart, layihə saxla/yüklə, rəsm qorunur, geri al
//   node scripts/sinaq-yoxlama.cjs ai         — real AI ilə 12 tapşırıq (hər birini tətbiq edir)
//   node scripts/sinaq-yoxlama.cjs ai "mətn1" "mətn2"   — öz tapşırıqlarınız
// Ünvan/hesab: DXF_URL (susmaya görə sınaq saytı), DXF_USER, DXF_PASS — sınaq hesabı.
// Parol repoda saxlanmır. GitHub Actions hər PR-da DXF_CI_USERS-ə təsadüfi parol yazıb bu skripti özü işlədir;
// əl ilə işlətmək üçün sınaq hesabının parolu DXF_PASS kimi verilir. Xəta olanda çıxış kodu 1-dir.
// Ekran görüntüləri: DXF_SHOTS qovluğuna (susmaya görə ./sinaq-shots, git-ə düşmür).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.DXF_URL || 'https://ecolife-dxf-test.ecolife-lighting.workers.dev';
const USER = process.env.DXF_USER || 'sinaq';
const PASS = process.env.DXF_PASS;
if (!PASS) {
  console.error('DXF_PASS verilməyib. Adətən yoxlamanı GitHub Actions özü edir (PR-ın "Sınaq saytının yoxlanması" addımı).');
  process.exit(2);
}
const SHOTS = process.env.DXF_SHOTS || path.join(process.cwd(), 'sinaq-shots');
fs.mkdirSync(SHOTS, { recursive: true });

const AI_TASKS = [
  '3 dənə 600 mm diametrli dairə yarat, hamısı bir-biri ilə kəsişsin',
  'indi onları birləşdir, daxili xətlər qalmasın',
  'yeni layihə: 1000x500 mm düzbucaqlı yarat',
  'bu fiqurun ortasında diametri 200 mm olan dəlik aç',
  'kənarı boyunca hər 100 mm-dən 5 mm diametrli deşiklər əlavə et',
  'fiquru şaquli olaraq 3 bərabər hissəyə böl',
  'bir dairə çək',
  'PLT faylı nədir və nə vaxt lazımdır?',
  'yeni layihə: 2 ədəd 400x400 kvadrat yan-yana, aralarında 20 mm boşluq',
  'ikinci kvadratı qırmızı et və 45 dərəcə döndər',
  'ulduz şablonunu yüklə',
  'DXF ixrac et',
];

async function open() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const log = { errors: [], dialogs: [] };
  page.on('pageerror', (e) => log.errors.push(e.message));
  page.on('dialog', (d) => { log.dialogs.push(d.message()); d.dismiss(); });
  await page.goto(`${URL}/dxf/login`);
  await page.fill('input[name=username]', USER);
  await page.fill('input[name=password]', PASS);
  await page.click('button[type=submit]');
  await page.waitForSelector('header', { timeout: 60000 });
  await page.waitForTimeout(1500);
  return { browser, page, log };
}

const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

async function view(page, re) {
  await page.locator('header button[aria-haspopup=menu]').first().click();
  await page.getByRole('menuitem', { name: re }).click();
  await page.waitForTimeout(700);
}

async function ui() {
  const { browser, page, log } = await open();
  const main = page.locator('main').nth(1);
  const left = page.locator('aside').first();
  const right = page.locator('aside').nth(1);
  const count = () => left.locator('h3 + span').first().innerText();
  const check = (name, ok, extra = '') => {
    console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`);
    if (!ok) process.exitCode = 1; // CI-da yoxlama qırmızı olsun.
  };

  await shot(page, 'ui-1-bos');
  check('ilk açılış kartı', await page.getByText(/Haradan başlamaq|С чего начать/).count() === 1);
  await main.getByRole('button').filter({ hasText: /500×500/ }).click();
  await page.waitForTimeout(500);
  await left.getByRole('button').filter({ hasText: /Fiqur|Фигура/ }).last().click();
  await page.waitForTimeout(400);
  await right.getByRole('button').filter({ hasText: /Disk Ø600|Диск Ø600/ }).first().click();
  await page.waitForTimeout(600);
  await shot(page, 'ui-2-iki-fiqur');

  const name = `Yoxlama ${Date.now()}`;
  await page.locator('header').getByRole('button').filter({ hasText: /Saxla|Сохранить/ }).click();
  await page.waitForTimeout(500);
  await page.locator('[role=alertdialog] input').fill(name);
  await page.locator('[role=alertdialog]').getByRole('button').last().click();
  await page.waitForTimeout(1200);
  await page.locator('header').getByRole('button').filter({ hasText: /Yeni|Новый/ }).click();
  await page.waitForTimeout(400);
  await right.locator('span.font-medium', { hasText: name }).first().click();
  await page.waitForTimeout(800);
  check('layihə saxlanır və yüklənir', await left.locator('text=/^[0-9]$/').count() === 2);

  await view(page, /Rəsm|Рисование/);
  const n0 = Number(await count());
  await main.locator('button[title*="Dairə" i], button[title*="окружност" i]').first().click();
  await view(page, /3D/);
  await view(page, /Rəsm|Рисование/);
  check('rəsm başqa görünüşdən qayıdanda qalır', Number(await count()) === n0 + 1);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  check('Ctrl+Z geri alır', Number(await count()) === n0);
  await page.keyboard.press('Control+Shift+z');
  await page.waitForTimeout(300);
  check('Ctrl+Shift+Z irəli alır', Number(await count()) === n0 + 1);
  await shot(page, 'ui-3-resm');

  // Sınaq layihəsini sil: ortaq bazada zibil qalmasın.
  await view(page, /3D/);
  await page.evaluate(async (n) => {
    const list = await (await fetch('/dxf/api/entities/Datasheet')).json().catch(() => []);
    for (const t of Array.isArray(list) ? list : []) if (t.model === n) await fetch(`/dxf/api/entities/Datasheet/${t.id}`, { method: 'DELETE' });
  }, name);
  check('brauzer xətaları yoxdur', !log.errors.length, log.errors.join(' | '));
  await browser.close();
}

async function ai(tasks) {
  const { browser, page, log } = await open();
  const status = await page.evaluate(async () => (await fetch('/dxf/api/ai/status')).json());
  console.log('AI status:', JSON.stringify(status));
  const sec = () => page.locator('section[aria-label]').last();
  await page.getByRole('button', { name: /AI/ }).first().click();
  await page.waitForTimeout(500);
  let i = 0;
  let ok = 0;
  for (const text of tasks) {
    i++;
    if (i > 1) await page.waitForTimeout(3000);
    const applyBefore = await sec().locator('button').filter({ hasText: /Tətbiq|Применить/ }).count();
    await page.fill('textarea', text);
    await page.keyboard.press('Enter');
    const t0 = Date.now();
    let after = '';
    while (Date.now() - t0 < 120000) {
      await page.waitForTimeout(1500);
      after = await sec().innerText();
      if (after.split(text).pop().trim().length > 3 && !(await page.locator('textarea').isDisabled())) break;
    }
    const tail = after.split(text).pop().trim().replace(/\n+/g, ' ⏎ ');
    const apply = sec().locator('button').filter({ hasText: /Tətbiq|Применить/ });
    let result = 'action yoxdur (sual və ya seçim)';
    if (await apply.count() > applyBefore) {
      await apply.last().click();
      await page.waitForTimeout(1200);
      const t2 = (await sec().innerText()).split(text).pop();
      result = /Alınmadı|alınmadı|Не удалось|Ошибка/.test(t2) ? `TƏTBİQ XƏTASI: ${t2.slice(-200).replace(/\n/g, ' ')}` : 'tətbiq olundu';
    }
    if (!/XƏTA|xəta|Ошибка|ошибка/.test(result + tail)) ok++;
    console.log(`\n#${i} [${Math.round((Date.now() - t0) / 1000)}s] "${text}"\n   → ${tail.slice(0, 500)}\n   → ${result}`);
    await shot(page, `ai-${i}`);
  }
  console.log(`\nNəticə: ${ok}/${tasks.length} xətasız. Brauzer xətaları: ${log.errors.length}`);
  if (ok < tasks.length || log.errors.length) process.exitCode = 1;
  await browser.close();
}

const [mode, ...rest] = process.argv.slice(2);
(mode === 'ai' ? ai(rest.length ? rest : AI_TASKS) : ui()).catch((e) => {
  console.error(e);
  process.exit(1);
});
