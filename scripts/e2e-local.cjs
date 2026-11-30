// Browser check against a running Worker (local `npm run dev` or the test site with TEST_LOGIN_KEY).
// Usage: APP_URL=http://127.0.0.1:8787 TEST_KEY=dev ADMIN_EMAIL=admin@example.com node scripts/e2e-local.cjs
// Screenshots go to $SHOTS (default /tmp/og-shots). Changes the game settings (word "OD"): do not run against a live site.
const {chromium} = require("playwright");
const fs = require("fs");

const URL0 = (process.env.APP_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const KEY = process.env.TEST_KEY || "dev";
const ADMIN = process.env.ADMIN_EMAIL || "admin@example.com";
const PLAYER = process.env.PLAYER_EMAIL || "player" + Date.now() + "@example.com";
const SHOTS = process.env.SHOTS || "/tmp/og-shots";
fs.mkdirSync(SHOTS, {recursive: true});
const log = (...a) => console.log("•", ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, msg) => { console.log(ok ? "  ok  " : "  FAIL", msg); if(!ok) fails.push(msg); };

async function login(ctx, email, name){
  const r = await ctx.request.post(URL0 + "/oyun/api/auth/test", {data: {key: KEY, email, name}});
  if(!r.ok()) throw new Error("test login failed: " + r.status());
}
// note: requests are made with fetch() inside the page, because the Secure cookie is not sent by
// Playwright's APIRequestContext over plain http://127.0.0.1
async function noHScroll(page){ return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); }
async function flipAll(page, max){
  for(let k = 0; k < max; k++){
    const closed = page.locator("#cards .card:not(.open)");
    if(!(await closed.count())) break;
    if(await page.locator("#board.over").count()) break;
    await closed.first().click();
    await sleep(3600);
    if(await page.locator("#modal:not([hidden]), #quiz:not([hidden]), #result:not([hidden])").count()) break;
  }
}
async function saveSettings(page, {words, tries, quiz}){
  if(await page.locator("#host[hidden]").count()) await page.click("#toggleHost");
  await page.waitForSelector("#hWords");
  await page.fill("#hWords", words);
  await page.fill("#hTries", String(tries));
  await page.selectOption("#hQuiz", quiz ? "quiz" : "none");
  await page.click("#hSave");
  await page.waitForFunction(() => document.querySelector("#hDirty")?.textContent === "", null, {timeout: 10000});
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  // expected 401/403 responses (login screen, forbidden check) are not page errors
  const watch = page => { page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if(m.type() === "error" && !/status of (401|403)|GSI_LOGGER.*origin is not allowed/.test(m.text())) errors.push(m.text()); }); };

  /* --- login screen --- */
  const anon = await browser.newContext({viewport: {width: 390, height: 844}});
  const ap = await anon.newPage(); watch(ap);
  await ap.goto(URL0 + "/oyun/");
  await ap.waitForSelector("#login:not([hidden])");
  check(await ap.locator("#app").isHidden(), "not logged in: only the login screen");
  const cfg = await ap.evaluate(u => fetch(u).then(r => r.json()), URL0 + "/oyun/api/config");
  await sleep(1500);
  if(cfg.googleClientId){
    const gis = await ap.locator("#gbtn iframe, #gbtn div[role=button]").count();
    log("GOOGLE_CLIENT_ID is set; Google button rendered: " + (gis > 0) + " (needs accounts.google.com to be reachable)");
    check(!(await ap.textContent("#loginMsg")).includes("qurulmayıb"), "no 'not configured' message when GOOGLE_CLIENT_ID is set");
  } else check((await ap.textContent("#loginMsg")).includes("Google girişi hələ qurulmayıb"), "message when GOOGLE_CLIENT_ID is empty");
  check((await ap.request.get(URL0 + "/oyun/api/me")).status() === 401, "API is 401 without login");
  await ap.screenshot({path: SHOTS + "/01-login-phone.png", fullPage: true});
  await anon.close();

  /* --- admin: settings, win --- */
  const actx = await browser.newContext({viewport: {width: 1280, height: 900}});
  await login(actx, ADMIN, "Admin Test");
  const a = await actx.newPage(); watch(a);
  await a.goto(URL0 + "/oyun/");
  await a.waitForSelector("#app:not([hidden])");
  check(await a.locator("#toggleHost").isVisible(), "admin sees the host panel button");
  check(await a.locator("#tabAdmin").isVisible(), "admin sees the admin tab");
  await saveSettings(a, {words: "OD", tries: 4, quiz: false});
  await a.screenshot({path: SHOTS + "/02-admin-host-panel.png", fullPage: true});
  await a.click("#toggleHost");
  log("admin plays a game that cannot be lost (2 letters, 4 moves, 4 cards)");
  if(await a.locator("#startBtn").isVisible()) await a.click("#startBtn");
  else await a.click("#retryBtn");
  await a.waitForSelector("#cards .card");
  check(await a.locator("#cards .card").count() === 4, "4 cards for a 2-letter word");
  await flipAll(a, 4);
  await a.waitForSelector("#modal:not([hidden])", {timeout: 8000});
  check((await a.textContent("#mWord")).includes("OD"), "win modal shows the word");
  await sleep(1200);
  await a.screenshot({path: SHOTS + "/03-admin-win-desktop.png"});
  check((await a.textContent("#mCode")).includes("WIN-"), "prize code shown");
  await a.click("#mClose");
  check(await a.locator("#limitBar").textContent().then(t => t.includes("Admin: limit yoxdur")), "admin has no limits");

  /* --- player on a phone: win, limit message --- */
  const pctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  await login(pctx, PLAYER, "Oyunçu Test");
  const p = await pctx.newPage(); watch(p);
  await p.goto(URL0 + "/oyun/");
  await p.waitForSelector("#app:not([hidden])");
  check(await p.locator("#toggleHost").isHidden(), "player has no host panel");
  check(await p.locator("#tabAdmin").isHidden(), "player has no admin tab");
  check((await p.textContent("#limitBar")).includes("Bu gün 3/3 oyun qalıb"), "limit text before the first game");
  check(await p.evaluate(u => fetch(u).then(r => r.status), URL0 + "/oyun/api/admin/settings") === 403, "admin API is 403 for a player");
  await p.screenshot({path: SHOTS + "/04-player-start-phone.png", fullPage: true});
  await p.click("#startBtn");
  await p.waitForSelector("#cards .card");
  check(await noHScroll(p), "phone 390px: no horizontal scroll (board)");
  await p.screenshot({path: SHOTS + "/05-player-board-phone.png", fullPage: true});
  const meRes = await p.evaluate(u => fetch(u).then(async r => [r.status, await r.text()]), URL0 + "/oyun/api/me");
  const meText = meRes[1];
  check(meRes[0] === 200, "/me is 200 in the browser");
  check(!meText.includes("\"OD\"") && !meText.includes("layout"), "word not in /me during the game");
  await flipAll(p, 4);
  await p.waitForSelector("#modal:not([hidden])", {timeout: 8000});
  await sleep(800);
  await p.screenshot({path: SHOTS + "/06-player-win-phone.png"});
  await p.click("#mClose");
  await sleep(500);
  const lim = await p.textContent("#limitBar");
  check(lim.includes("Bu gün 2/3 oyun qalıb") && /Növbəti oyun: (4 saat 59|5 saat)/.test(lim), "limit after a game: 2/3 left, next in ~5 h (" + lim + ")");
  check(await p.locator("#retryBtn").isDisabled(), "retry button disabled with a countdown");
  await p.screenshot({path: SHOTS + "/07-player-limit-phone.png", fullPage: true});

  /* --- admin: reset the player's limits, set 1 move → player loses --- */
  await a.goto(URL0 + "/oyun/#admin");
  await a.waitForSelector("#admWallets .wrow");
  const row = a.locator("#admWallets .wrow", {hasText: PLAYER});
  await row.locator("[data-reset]").click();
  await sleep(500);
  await a.goto(URL0 + "/oyun/#game");
  await saveSettings(a, {words: "OD", tries: 1, quiz: false});
  await p.reload(); await p.waitForSelector("#app:not([hidden])");
  await p.click("#retryBtn, #startBtn >> visible=true");
  await p.waitForSelector("#cards .card:not(.open)");
  await p.locator("#cards .card").first().click();
  await p.waitForSelector("#result.lose:not([hidden])", {timeout: 8000});
  await sleep(1500);
  check((await p.locator("#slots .slot.shown, #slots .slot.filled").count()) === 2, "loss: word revealed in the slots");
  check((await p.locator("#cards .card.open").count()) === 4, "loss: all cards revealed");
  await p.screenshot({path: SHOTS + "/08-player-lose-phone.png", fullPage: true});

  /* --- quiz on (admin) --- */
  await saveSettings(a, {words: "OD", tries: 1, quiz: true});
  await a.click("#toggleHost");
  await a.click("#retryBtn, #startBtn >> visible=true");
  await a.waitForSelector("#cards .card:not(.open)");
  // keep opening cards until the quiz (or the end) appears: a joker can give extra moves
  for(let k = 0; k < 4 && !(await a.locator("#quiz:not([hidden]), #modal:not([hidden]), #result:not([hidden])").count()); k++){
    await a.locator("#cards .card:not(.open)").first().click();
    await sleep(3600);
  }
  const quizOrEnd = await a.locator("#quiz:not([hidden]), #modal:not([hidden])").count();
  if(await a.locator("#quiz:not([hidden])").count()){
    check((await a.locator("#qOpts button").count()) === 3, "quiz: 3 options");
    await a.screenshot({path: SHOTS + "/09-admin-quiz-desktop.png"});
    await a.locator("#qOpts button").first().click();
    await a.waitForSelector("#qOpts button.right", {timeout: 5000});
    check(true, "quiz: the right answer is marked after answering");
    await sleep(1600);
    if(await a.locator("#quiz:not([hidden])").count()){
      log("right answer → choice; take +1 move and play it");
      await a.screenshot({path: SHOTS + "/09b-admin-quiz-choice.png"});
      await a.locator("#qOpts button").first().click();
      await a.waitForSelector("#quiz[hidden]");
      check((await a.textContent("#left")) === "1", "+1 move after the quiz");
      await a.locator("#cards .card:not(.open)").first().click();
      await sleep(3600);
    }
    check(await a.locator("#result:not([hidden])").count() === 1, "quiz game ended");
    await a.locator("#modal:not([hidden]) #mClose").click({timeout: 1000}).catch(() => {});
  } else check(quizOrEnd > 0, "game ended without the quiz (won through jokers)");

  /* --- shop: admin adds a promo and gives points, player redeems --- */
  await a.goto(URL0 + "/oyun/#admin");
  await a.waitForSelector("#addPromo");
  await a.click("#addPromo");
  await a.waitForSelector("#admShop .arow");
  const prow = a.locator("#admWallets .wrow", {hasText: PLAYER});
  await prow.locator(".adj input").fill("50");
  await prow.locator("[data-adj]").click();
  await sleep(800);
  await a.screenshot({path: SHOTS + "/10-admin-tab-desktop.png", fullPage: true});
  await p.goto(URL0 + "/oyun/#shop");
  await p.waitForSelector("#shopGrid .item");
  await p.locator("#shopGrid .item button:not([disabled])").first().click();
  await p.click("#cfYes");
  await p.waitForFunction(() => location.hash === "#cabinet");
  await p.waitForSelector("#myCodes .coderow");
  const codes = await p.locator("#myCodes .code").allTextContents();
  check(codes.some(c => /^ECO5-/.test(c)), "redeemed promo code in the cabinet: " + codes.join(", "));
  check(await noHScroll(p), "phone 390px: no horizontal scroll (cabinet)");
  await p.screenshot({path: SHOTS + "/11-player-cabinet-phone.png", fullPage: true});
  await p.goto(URL0 + "/oyun/#shop"); await p.waitForSelector("#shopGrid .item");
  check(await noHScroll(p), "phone 390px: no horizontal scroll (shop)");

  /* --- language switch --- */
  await p.goto(URL0 + "/oyun/#game"); await p.waitForSelector("#app:not([hidden])");
  await p.click("#app [data-lang=ru]");
  check((await p.textContent("#app h1")) === "Найди слово", "RU language");
  await p.screenshot({path: SHOTS + "/12-player-ru-phone.png", fullPage: true});
  await p.click("#app [data-lang=az]");

  check(!errors.length, "no page errors: " + errors.join(" | "));
  await browser.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : "\nall browser checks passed");
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
