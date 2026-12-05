// Sınaq saytının brauzerlə yoxlanması (Playwright). CLAUDE.md-dəki qayda 3 üçün.
// İşə salma:
//   node scripts/sinaq-yoxlama.cjs            — UI: giriş, boş kart, layihə saxla/yüklə, rəsm qorunur, geri al
//   node scripts/sinaq-yoxlama.cjs ai         — real AI ilə 12 tapşırıq (hər birini tətbiq edir)
//   node scripts/sinaq-yoxlama.cjs ai "mətn1" "mətn2"   — öz tapşırıqlarınız
// Ünvan/hesab: DXF_URL (susmaya görə sınaq saytı), DXF_USER, DXF_PASS — sınaq hesabı.
// Parol repoda saxlanmır: istifadəçidən soruşulur və yalnız mühit dəyişəni kimi verilir.
// Ekran görüntüləri: DXF_SHOTS qovluğuna (susmaya görə ./sinaq-shots, git-ə düşmür).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.DXF_URL || 'https://ecolife-dxf-test.ecolife-lighting.workers.dev';
const USER = process.env.DXF_USER || 'sinaq';
const PASS = process.env.DXF_PASS;
if (!PASS) {
  console.error('DXF_PASS verilməyib: sınaq hesabının parolunu istifadəçidən soruşun (repoda saxlanmır).');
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
  // Rəsmdən çıxanda «modelə tətbiq edilsin?» — model dəyişmir.
  const keep = page.getByRole('button', { name: /Modeli dəyişmə|Не менять модель/ });
  if (await keep.count()) {
    await keep.first().click();
    await page.waitForTimeout(500);
  }
}

async function ui() {
  const { browser, page, log } = await open();
  const main = page.locator('main').nth(1);
  const left = page.locator('aside').first();
  const right = page.locator('aside').nth(1);
  const count = () => left.locator('h3 + span').first().innerText();
  const check = (name, ok, extra = '') => console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`);

  await shot(page, 'ui-1-bos');
  check('ilk açılış kartı', await page.getByText(/Haradan başlamaq|С чего начать/).count() === 1);
  // Hazır şablonlar (DXF) vərəqə əlavə olunur: iki klik — iki fiqur.
  await right.getByRole('button').filter({ hasText: /500×500/ }).first().click();
  await page.waitForTimeout(500);
  await right.getByRole('button').filter({ hasText: /Disk Ø600|Диск Ø600/ }).first().click();
  await page.waitForTimeout(600);
  await shot(page, 'ui-2-iki-fiqur');

  const name = `Yoxlama ${Date.now()}`;
  await page.locator('header').getByRole('button').filter({ hasText: /Saxla|Сохранить/ }).click();
  await page.waitForTimeout(500);
  await page.locator('[role=alertdialog] input').fill(name);
  await page.locator('[role=alertdialog]').getByRole('button').last().click();
  await page.waitForTimeout(1200);
  // «Saxla» cari kitabı saxlayır; yeni kitab açılır, saxlanan kitab siyahıdan qayıdır.
  await page.getByRole('button', { name: /Yeni kitab|Новая книга/ }).click();
  await page.waitForTimeout(400);
  await right.locator('span.font-medium', { hasText: name }).first().click();
  await page.waitForTimeout(800);
  check('layihə saxlanır və yüklənir', await left.locator('text=/^[0-9]$/').count() === 2);

  await view(page, /Rəsm|Рисование/);
  const n0 = Number(await count());
  // Dairə aləti dartmaqla çəkir: mərkəzdən kənara.
  await main.getByRole('button', { name: /^(Fiqurlar|Фигуры)$/ }).first().click();
  await main.getByRole('button', { name: /^(Dairə|Окружность)$/ }).first().click();
  const box = await main.locator('canvas').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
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
  // Şəkil altlıq kimi idxal olunur: panel görünür, gizlətmək işləyir.
  const pic = path.join(SHOTS, 'altliq.png');
  fs.writeFileSync(pic, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAEElEQVR4nGP4z8AARwzIHABvqgf5gNwAKAAAAABJRU5ErkJggg==', 'base64'));
  await page.locator('header').getByRole('button', { name: /^(İdxal|Импорт)$/ }).click();
  await page.setInputFiles('#import-file', pic);
  await page.getByRole('button', { name: /Şəkli əlavə et|Добавить картинку/ }).click();
  await page.waitForTimeout(800);
  const width = Number(await page.getByLabel(/^(En, mm|Ширина, мм)$/).last().inputValue());
  await page.getByRole('button', { name: /Şəkli gizlət|Скрыть картинку/ }).click();
  const shown = page.getByRole('button', { name: /Şəkli göstər|Показать картинку/ });
  check('şəkil altlıq kimi idxal olunur', width > 0 && await shown.count() === 1, `en ${width} mm`);
  await shot(page, 'ui-4-altliq');

  // Vərəqə qeyd əlavə olunur, Excel-dən cədvəl yapışdırılır.
  await main.getByRole('button', { name: /^(Qeyd|Примечание)$/ }).click();
  const note = page.getByRole('textbox', { name: /Qeydin mətni|Текст примечания/ }).last();
  await page.keyboard.type('Yoxlama qeydi');
  await note.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'Hissə\tSay\nA\t4\n');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  check('qeyd əlavə olunur, cədvəl yapışdırılır', await note.locator('td').count() === 4);
  await shot(page, 'ui-5-qeyd');

  // DXF (bir obyekt) «Şablonlara saxla» ilə hazır şablonlara düşür; sonra silinir.
  const tplName = `Yoxlama şablonu ${Date.now()}`;
  const dxfFile = path.join(SHOTS, 'sablon.dxf');
  fs.writeFileSync(dxfFile, ['0', 'SECTION', '2', 'ENTITIES', '0', 'LWPOLYLINE', '8', '0', '90', '4', '70', '1',
    '10', '0', '20', '0', '10', '300', '20', '0', '10', '300', '20', '150', '10', '0', '20', '150', '0', 'ENDSEC', '0', 'EOF', ''].join('\n'));
  await page.locator('header').getByRole('button', { name: /^(İdxal|Импорт)$/ }).click();
  await page.setInputFiles('#import-file', dxfFile);
  await page.getByRole('dialog').getByRole('button', { name: /Faylı oxu|Прочитать файл/ }).click();
  await page.getByRole('button', { name: /Şablonlara saxla|Сохранить в шаблоны/ }).click();
  await page.locator('[role=alertdialog] input').fill(tplName);
  await page.locator('[role=alertdialog]').getByRole('button').last().click();
  await page.waitForTimeout(1500);
  check('DXF hazır şablonlara saxlanır', await right.getByText(tplName).count() === 1);
  await page.evaluate(async (n) => {
    const list = await (await fetch('/dxf/api/entities/DxfTemplate')).json().catch(() => []);
    for (const t of Array.isArray(list) ? list : []) if (t.name === n) await fetch(`/dxf/api/entities/DxfTemplate/${t.id}`, { method: 'DELETE' });
  }, tplName);

  // Kitab PDF və Excel kimi ixrac olunur: «İxrac» menyusu → «Bütün kitab».
  const files = [];
  page.on('download', (d) => files.push(d));
  await right.getByRole('button', { name: /^(İxrac|Экспорт|Yüklə|Скачать)/ }).first().click();
  await page.getByRole('button', { name: /Bütün kitab|Вся книга/ }).click();
  for (const n of ['PDF', 'Excel']) {
    const c = page.getByRole('checkbox', { name: n });
    if (await c.getAttribute('data-state') !== 'checked') await c.click();
  }
  await page.getByRole('button', { name: /^(Yüklə|Скачать)$/ }).click();
  for (let i = 0; i < 30 && files.length < 2; i++) await page.waitForTimeout(500);
  const kinds = [];
  for (const d of files) {
    const head = fs.readFileSync(await d.path()).subarray(0, 4).toString('latin1');
    kinds.push(head.startsWith('%PDF') ? 'pdf' : head.startsWith('PK') ? 'xlsx' : '?');
  }
  check('kitab PDF və Excel kimi ixrac olunur', kinds.includes('pdf') && kinds.includes('xlsx'), kinds.join(', '));

  // Avtomatik saxlama: dəyişiklikdən bir-iki saniyə sonra başlıqda «Saxlanıldı».
  await page.waitForTimeout(4000);
  const autoText = await page.locator('header [aria-live=polite]').innerText().catch(() => '');
  check('avtomatik saxlama işləyir', /Saxlanıldı|Сохранено/.test(autoText), autoText);
  // Bu yoxlamanın kitabları ortaq bazada qalmasın (avtomatik saxlama onları yenidən yarada bilər).
  await page.evaluate(async (prefix) => {
    const list = await (await fetch('/dxf/api/entities/Datasheet')).json().catch(() => []);
    for (const t of Array.isArray(list) ? list : []) if (t.book && String(t.model || '').startsWith(prefix)) await fetch(`/dxf/api/entities/Datasheet/${t.id}`, { method: 'DELETE' });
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
  await browser.close();
}

const [mode, ...rest] = process.argv.slice(2);
(mode === 'ai' ? ai(rest.length ? rest : AI_TASKS) : ui()).catch((e) => {
  console.error(e);
  process.exit(1);
});
