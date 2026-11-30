// "Sözü tap" / "Найди слово" — browser part. The game itself runs on the server (/oyun/api/...):
// the page only knows the word length, the cards it has opened and what the server tells it.
import {SITE_QUESTIONS, EXTRA_QUESTIONS, DEFAULT_TOPICS, defaultQuestions, cleanWord, WORD_RE, JOKER_TYPES} from "./shared.js";

const BASE = "/oyun", API = BASE + "/api/";
const $ = id => document.getElementById(id);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
function esc(s){ return String(s ?? "").replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch])); }
function shuffle(a){ for(let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const safeImg = src => typeof src === "string" && (src.startsWith(BASE + "/api/media/") || /^data:image\/(jpeg|png|webp|gif);base64,/.test(src)) ? src : "";

let ME = null;      // /api/me
let G = null;       // public game state (from the server)
let busy = false;

/* ---------- API ---------- */
async function api(path, {method = "GET", body} = {}){
  let r;
  try {
    r = await fetch(API + path, {method, credentials: "same-origin", headers: body !== undefined ? {"content-type": "application/json"} : {},
      body: body !== undefined ? JSON.stringify(body) : undefined});
  } catch(e){ toast(tr("netErr")); return {ok: false, status: 0, data: {}}; }
  let data = {}; try { data = await r.json(); } catch(e) {}
  if(r.status === 401 && path !== "me" && !path.startsWith("auth/")){ showLogin(); }
  return {ok: r.ok, status: r.status, data};
}

/* ---------- language ---------- */
const fmtDur = ms => { const m = Math.max(1, Math.ceil(ms / 60000)), h = Math.floor(m / 60), mm = m % 60;
  return [h ? `${h} ${tr("h")}` : "", mm || !h ? `${mm} ${tr("m")}` : ""].filter(Boolean).join(" "); };
const I18N = {
  ru: {
    title: "Найди слово", host: "Панель ведущего", logout: "Выйти",
    revealTxt: "Открывается ещё одна буква!", tAdmin: "Управление", tGame: "Игра", tCab: "Кабинет", tShop: "Магазин подарков", balance: "Мои баллы", ptsGame: "Баллы",
    rules: "Каждая следующая найденная буква даёт на 1 балл больше: 1-я — 1, 2-я — 2, 3-я — 3 (за три буквы 6 баллов). Баллы копятся от игры к игре. Обменяйте их в магазине на подарок или промокод на скидку.",
    myCodes: "Мои подарки и промокоды", history: "История игр",
    shopSub: "Подарки и спецпредложения ECOLIFE. Промокод на скидку используйте при заказе на сайте ecolife.az.",
    earnedSpent: (e, sp) => `Заработано ${e} · потрачено ${sp}`, noCodes: "Пока нет. Обменяйте баллы в магазине.", noGames: "Сыграйте первую игру — баллы появятся здесь.",
    shopEmpty: "Ведущий ещё не добавил подарки.",
    pts: n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "балл" : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? "балла" : "баллов"}`,
    exchange: "Обменять", notEnough: n => `Не хватает ${n}`, gameRow: (f, n, w) => `${w ? "Победа" : "Игра"}: найдено ${f} из ${n}`,
    confirmQ: (t, p) => `Обменять ${p} на «${t}»?`, confirmSub: "Баллы спишутся сразу.", yes: "Обменять", no: "Отмена",
    gotGift: "Подарок ваш! Покажите код менеджеру ECOLIFE.", gotPromo: "Промокод ваш! Введите его при заказе на ecolife.az.",
    issued: "выдан", fresh: "активен", promo: "Промокод", gift: "Подарок", plusPts: n => `+${n} в кабинет`, product: "Товар на сайте ↗",
    sub: "Под карточками спрятаны буквы слова — по одной карточке на букву, остальные карточки пустые. Открой все буквы, пока не кончились ходы.",
    loginRules: (d, h) => `Войдите через Google, чтобы играть. До ${d} игр в день, между играми — ${h} ч. Каждая найденная буква приносит баллы, баллы меняются на подарки.`,
    noGoogle: "Вход через Google ещё не настроен. Попробуйте позже.", loginErr: "Не удалось войти. Попробуйте ещё раз.",
    left: "Ходов осталось", found: "Найдено букв", giftHead: "Приз за отгаданное слово", joker: "★ Джокер!",
    congrats: "Поздравляем победителя", great: "Отлично!", sound: "🔊 Звук", mute: "🔇 Без звука",
    play: "Карточки — нажми, чтобы открыть", revealed: "Зелёным обведены карточки с недостающими буквами",
    empty: "пусто", playerDefault: "Игрок", forJoker: "★ За джокер", mainPrize: "Главный приз", noPrize: "Приз ещё не указан",
    youWon: "Ты выиграл: ", move: n => n === 1 ? "ход" : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? "хода" : "ходов",
    winH: (w, word) => `${w}: слово ${word} найдено!`, prize: "Приз", used: n => `Использовано ходов: ${n}`, again: "Сыграть ещё", retry: "Попробовать снова",
    winLine: (word, n) => `Слово «${word}» отгадано за ${n} ${I18N.ru.move(n)}`,
    sorry: "Очень жаль!", loseLine: (word, f, n) => `Было загадано слово «${word}». Найдено букв: ${f} из ${n}.`,
    qHead: "Ходы закончились — второй шанс", qLink: "Ответ есть на сайте ecolife.az ↗ (вернись в эту вкладку)",
    qHintMove: "Верный ответ — ещё 1 ход", qHintChoice: "Верный ответ — ещё 1 ход или новая игра",
    qChoiceH: "Верно! Что выбираешь?", qTake: n => `Взять +${n} ${I18N.ru.move(n)}`, qNew: "Начать заново",
    qGot: n => `Верно! +${n} ${I18N.ru.move(n)}`, qRestart: "Игра начинается заново",
    cheer: ms => ms ? `Не отчаивайтесь! Повторить попытку можно через ${fmtDur(ms)}.` : "Не отчаивайтесь! Попробуйте ещё раз.",
    retryIn: d => `Повторить через ${d}`, h: "ч", m: "мин",
    start: "Начать игру", startText: "Готов? Открывай карточки и найди слово!",
    limLeft: (l, m) => `Сегодня осталось игр: ${l}/${m}`, limNext: d => `Следующая игра через ${d}`, limDaily: "Игры на сегодня закончились",
    limReady: "Можно играть", limAdmin: "Админ: без ограничений", playing: "Игра идёт — продолжай!",
    prizeCode: c => `Код приза: ${c} — он сохранён в кабинете. Покажите его менеджеру ECOLIFE.`,
    netErr: "Нет связи с сервером", err: "Ошибка, попробуйте ещё раз", conflict: "Игра изменилась в другой вкладке — обновляем",
    card: "Карточка", letter: "Буква", emptyCard: "Пусто"
  },
  az: {
    title: "Sözü tap", host: "Aparıcı paneli", logout: "Çıxış",
    revealTxt: "Daha bir hərf açılır!", tAdmin: "İdarəetmə", tGame: "Oyun", tCab: "Kabinet", tShop: "Hədiyyə mağazası", balance: "Ballarım", ptsGame: "Ballar",
    rules: "Hər növbəti tapılan hərf 1 bal çox verir: 1-ci — 1, 2-ci — 2, 3-cü — 3 (üç hərfə 6 bal). Ballar oyundan oyuna toplanır. Onları mağazada hədiyyəyə və ya endirim promokoduna dəyişin.",
    myCodes: "Hədiyyələrim və promokodlarım", history: "Oyun tarixçəsi",
    shopSub: "ECOLIFE hədiyyələri və xüsusi təkliflər. Endirim promokodunu ecolife.az saytında sifariş zamanı istifadə edin.",
    earnedSpent: (e, sp) => `Qazanılıb ${e} · xərclənib ${sp}`, noCodes: "Hələ yoxdur. Balları mağazada dəyişin.", noGames: "İlk oyunu oynayın — ballar burada görünəcək.",
    shopEmpty: "Aparıcı hələ hədiyyə əlavə etməyib.",
    pts: n => `${n} bal`,
    exchange: "Dəyiş", notEnough: n => `${n} çatmır`, gameRow: (f, n, w) => `${w ? "Qələbə" : "Oyun"}: ${n} hərfdən ${f} tapıldı`,
    confirmQ: (t, p) => `${p} «${t}» ilə dəyişilsin?`, confirmSub: "Ballar dərhal silinəcək.", yes: "Dəyiş", no: "Ləğv et",
    gotGift: "Hədiyyə sizindir! Kodu ECOLIFE menecerinə göstərin.", gotPromo: "Promokod sizindir! ecolife.az-da sifariş zamanı daxil edin.",
    issued: "verilib", fresh: "aktiv", promo: "Promokod", gift: "Hədiyyə", plusPts: n => `+${n} kabinetə`, product: "Saytda məhsul ↗",
    sub: "Kartların altında sözün hərfləri gizlənib — hər hərfə bir kart, qalan kartlar boşdur. Gedişlər bitənə qədər bütün hərfləri aç.",
    loginRules: (d, h) => `Oynamaq üçün Google hesabı ilə daxil olun. Gündə ${d} oyunadək, oyunlar arasında ${h} saat. Hər tapılan hərf bal gətirir, balları hədiyyələrə dəyişmək olar.`,
    noGoogle: "Google girişi hələ qurulmayıb. Bir az sonra yenidən yoxlayın.", loginErr: "Giriş alınmadı. Yenidən cəhd edin.",
    left: "Qalan gediş", found: "Tapılan hərf", giftHead: "Sözü tapana hədiyyə", joker: "★ Joker!",
    congrats: "Qalibi təbrik edirik", great: "Əla!", sound: "🔊 Səs", mute: "🔇 Səssiz",
    play: "Kartlar — açmaq üçün toxun", revealed: "Çatışmayan hərflər yaşıl çərçivədədir",
    empty: "boş", playerDefault: "Oyunçu", forJoker: "★ Joker üçün", mainPrize: "Əsas hədiyyə", noPrize: "Hədiyyə hələ göstərilməyib",
    youWon: "Qazandın: ", move: () => "gediş",
    winH: (w, word) => `${w}: ${word} sözü tapıldı!`, prize: "Hədiyyə", used: n => `İstifadə olunan gediş: ${n}`, again: "Yenə oyna", retry: "Yenidən cəhd et",
    winLine: (word, n) => `«${word}» sözü ${n} gedişdə tapıldı`,
    sorry: "Çox təəssüf!", loseLine: (word, f, n) => `Gizlədilən söz: «${word}». Tapılan hərf: ${f} / ${n}.`,
    qHead: "Gedişlər bitdi — ikinci şans", qLink: "Cavab ecolife.az saytındadır ↗ (sonra bu vərəqəyə qayıt)",
    qHintMove: "Düzgün cavab — daha 1 gediş", qHintChoice: "Düzgün cavab — daha 1 gediş və ya yeni oyun",
    qChoiceH: "Düzdür! Nə seçirsən?", qTake: n => `+${n} gediş götür`, qNew: "Yenidən başla",
    qGot: n => `Düzdür! +${n} gediş`, qRestart: "Oyun yenidən başlayır",
    cheer: ms => ms ? `Ruhdan düşməyin! ${fmtDur(ms)} sonra yenidən cəhd edə bilərsiniz.` : "Ruhdan düşməyin! Yenidən cəhd edin.",
    retryIn: d => `${d} sonra təkrar`, h: "saat", m: "dəq",
    start: "Oyuna başla", startText: "Hazırsan? Kartları aç və sözü tap!",
    limLeft: (l, m) => `Bu gün ${l}/${m} oyun qalıb`, limNext: d => `Növbəti oyun: ${d} sonra`, limDaily: "Bugünkü oyunlar bitdi",
    limReady: "Oynaya bilərsən", limAdmin: "Admin: limit yoxdur", playing: "Oyun davam edir — davam et!",
    prizeCode: c => `Hədiyyə kodu: ${c} — kabinetdə saxlanılıb. Kodu ECOLIFE menecerinə göstərin.`,
    netErr: "Serverlə əlaqə yoxdur", err: "Xəta baş verdi, yenidən cəhd edin", conflict: "Oyun başqa vərəqədə dəyişib — yenilənir",
    card: "Kart", letter: "Hərf", emptyCard: "Boş"
  }
};
let lang = "az";
try { lang = localStorage.getItem("og.lang") === "ru" ? "ru" : "az"; } catch(e) {}
const tr = (k, ...a) => { const v = I18N[lang][k]; return typeof v === "function" ? v(...a) : v; };
const L = (az, ru) => lang === "az" ? az : ru; // admin texts
const bi = o => (lang === "az" ? o?.az : o?.ru) || o?.ru || o?.az || "";
let CONFIG = {maxPerDay: 3, gapHours: 5, googleClientId: ""};

function applyLang(){
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => { const k = el.dataset.i18n; el.textContent = k === "loginRules" ? tr(k, CONFIG.maxPerDay, CONFIG.gapHours) : tr(k); });
  document.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", b.dataset.lang === lang));
  document.title = tr("title") + " · Ecolife";
  $("sound").textContent = soundOn ? tr("sound") : tr("mute");
  applyAdminLang();
  if(!ME) return;
  renderLimits(); showGift();
  if(G){
    $("boardLabel").textContent = G.status === "lost" ? tr("revealed") : tr("play");
    document.querySelectorAll(".emp").forEach(e => e.textContent = tr("empty"));
    if(G.status !== "active") renderResult();
    if(!$("quiz").hidden && G.quiz) G.quiz.stage === "choice" ? showChoice() : showQuestion();
  }
  if(cab) renderCabinet(); if(shop) renderShop();
  if(hostOpen) renderHost();
  if(ME.player.isAdmin && adm) renderAdmin();
}
document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => {
  lang = b.dataset.lang; try { localStorage.setItem("og.lang", lang); } catch(e) {} applyLang();
}));

/* ---------- login ---------- */
function showLogin(){
  ME = null;
  $("app").hidden = true; $("login").hidden = false;
  applyLang();
  if(!CONFIG.googleClientId){ $("loginMsg").textContent = tr("noGoogle"); return; }
  $("loginMsg").textContent = "";
  const init = () => {
    google.accounts.id.initialize({client_id: CONFIG.googleClientId, callback: onGoogle, ux_mode: "popup", auto_select: false});
    google.accounts.id.renderButton($("gbtn"), {theme: "filled_blue", size: "large", shape: "pill", text: "signin_with", locale: lang});
  };
  if(window.google?.accounts?.id) init();
  else {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = init;
    s.onerror = () => { $("loginMsg").textContent = tr("netErr"); };
    document.head.appendChild(s);
  }
}
async function onGoogle(resp){
  const r = await api("auth/google", {method: "POST", body: {credential: resp.credential}});
  if(r.ok) location.reload(); else $("loginMsg").textContent = tr("loginErr");
}
$("logout").addEventListener("click", async () => {
  await api("auth/logout", {method: "POST", body: {}});
  try { window.google?.accounts?.id?.disableAutoSelect(); } catch(e) {}
  location.reload();
});

/* ---------- start ---------- */
async function boot(){
  const c = await api("config"); if(c.ok) CONFIG = c.data;
  applyLang();
  const r = await api("me");
  if(r.status === 401){ showLogin(); return; }
  if(!r.ok){ document.body.insertAdjacentHTML("afterbegin", `<p class="empty-note">${esc(tr("netErr"))}</p>`); return; }
  ME = r.data;
  $("login").hidden = true; $("app").hidden = false;
  const p = ME.player;
  $("meName").textContent = p.name || p.email;
  const ava = $("meAva");
  if(p.picture && /^https:\/\//.test(p.picture)){ const img = document.createElement("img"); img.src = p.picture; img.alt = ""; img.referrerPolicy = "no-referrer"; ava.replaceWith(img); img.id = "meAva"; }
  else ava.textContent = (p.name || p.email || "?").trim().charAt(0).toUpperCase();
  $("tabAdmin").hidden = $("toggleHost").hidden = !p.isAdmin;
  if(ME.game){ G = ME.game; renderBoard(); if(G.quiz) openQuizUI(); }
  else showStart();
  applyLang(); showPts(); route();
}

function showStart(){
  $("startBox").hidden = false;
  if(!G) $("gameArea").hidden = true;
  updateStartBtn();
}
function updateStartBtn(){
  const lim = ME?.limits, b = $("startBtn");
  const wait = lim && !lim.canStart && lim.nextAllowedAt ? lim.nextAllowedAt - Date.now() : 0;
  b.disabled = wait > 0;
  b.textContent = wait > 0 ? tr("retryIn", fmtDur(wait)) : (G ? tr("again") : tr("start"));
  $("startText").textContent = wait > 0 ? (lim.reason === "daily" ? tr("limDaily") : tr("limNext", fmtDur(wait))) : tr("startText");
}
$("startBtn").addEventListener("click", startGame);
async function startGame(){
  if(busy) return; busy = true;
  const r = await api("game/start", {method: "POST", body: {}});
  busy = false;
  if(r.status === 429){ if(r.data.limits) ME.limits = r.data.limits; renderLimits(); updateStartBtn(); toast(tr("limNext", fmtDur((r.data.nextAllowedAt || Date.now()) - Date.now()))); return; }
  if(!r.ok){ toast(tr("err")); return; }
  G = r.data.game; if(r.data.limits) ME.limits = r.data.limits;
  $("startBox").hidden = true; $("modal").hidden = true;
  renderBoard(); renderLimits();
  if(G.quiz) openQuizUI();
}

/* ---------- limits ---------- */
let limT = 0;
function renderLimits(){
  const lim = ME?.limits, bar = $("limitBar");
  if(!lim){ bar.hidden = true; return; }
  bar.hidden = false;
  clearInterval(limT);
  const upd = () => {
    const parts = [];
    if(lim.exempt) parts.push(`<span class="ok">${esc(tr("limAdmin"))}</span>`);
    parts.push(`<span>${esc(tr("limLeft", lim.left, lim.maxPerDay))}</span>`);
    const wait = lim.nextAllowedAt ? lim.nextAllowedAt - Date.now() : 0;
    if(G && G.status === "active") parts.push(`<span class="ok">${esc(tr("playing"))}</span>`);
    else if(wait > 0 && !lim.exempt) parts.push(`<span class="wait">${esc(lim.reason === "daily" ? tr("limDaily") + " · " : "")}${esc(tr("limNext", fmtDur(wait)))}</span>`);
    else parts.push(`<span class="ok">${esc(tr("limReady"))}</span>`);
    bar.innerHTML = parts.join(" · ");
    if(!$("startBox").hidden) updateStartBtn();
    if(G && G.status !== "active" && !$("result").hidden) tickRetry();
    if(lim.nextAllowedAt && wait <= 0 && !lim.canStart){ clearInterval(limT); refreshMe(); }
  };
  upd(); limT = setInterval(upd, 15000);
}
async function refreshMe(){
  const r = await api("me"); if(!r.ok) return;
  ME = r.data; renderLimits(); showPts(); showGift();
}

/* ---------- board ---------- */
function cardFront(c){
  return (c.empty ? `<span class="emp">${esc(tr("empty"))}</span>` : esc(c.ch)) + (c.joker ? `<i class="star">${esc(jBadge(c.joker))}</i>` : "");
}
function renderBoard(){
  $("gameArea").hidden = false; $("startBox").hidden = G.status === "active"; $("result").hidden = true;
  const n = G.length;
  $("slots").style.setProperty("--cols", n);
  $("slots").innerHTML = G.slots.map((ch, i) =>
    `<div class="slot${ch ? " filled" : ""}"><span class="flip"><span class="face shut"><span class="num">${i + 1}</span></span><span class="face letter"><span class="pos">${i + 1}</span><span class="ch">${ch ? esc(ch) : ""}</span></span></span></div>`).join("");
  $("cards").style.setProperty("--cols", n * 2 <= 12 ? n * 2 : n);
  $("cards").innerHTML = G.cards.map((c, i) => {
    const cls = c.open ? ["open", c.hit ? "hit sent" : "miss" + (c.joker ? "" : " out"), c.joker ? "joker" : ""].join(" ") : "";
    return `<button type="button" class="card ${cls}" data-i="${i}" aria-label="${esc(tr("card"))} ${i + 1}"${c.open && !c.hit ? " disabled" : ""}><span class="flip"><span class="face back"><span>?</span></span><span class="face front">${c.open ? cardFront(c) : ""}</span></span></button>`;
  }).join("");
  $("board").classList.toggle("over", G.status !== "active");
  $("board").classList.remove("wait");
  $("boardLabel").textContent = tr("play");
  updateStatus(false);
}
function updateStatus(bump = true){
  showPts();
  $("left").textContent = G.left;
  $("found").textContent = `${G.found} / ${G.length}`;
  $("chipTries").classList.toggle("low", G.left <= 2 && G.status === "active");
  if(bump){ const b = $("left"); b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
}
function showPts(){
  const bal = ME?.points || 0;
  $("ptsNav").textContent = bal; $("balShop").textContent = bal;
  $("ptsGame").textContent = G && G.points ? `${bal} (+${G.points})` : bal;
}

function flyToSlot(card, pos, ch){
  const slot = $("slots").children[pos];
  if(!slot) return;
  card.classList.add("sent");
  const done = () => { slot.querySelector(".ch").textContent = ch; slot.classList.add("filled"); };
  if(reduce){ done(); return; }
  const a = card.getBoundingClientRect(), b = slot.getBoundingClientRect();
  const f = document.createElement("div");
  f.className = "flyer"; f.textContent = ch;
  Object.assign(f.style, {left: a.left + "px", top: a.top + "px", width: a.width + "px", height: a.height + "px"});
  document.body.appendChild(f);
  const dx = b.left - a.left, dy = b.top - a.top, s = b.width / a.width;
  f.animate([
    {transform: "translate(0,0) scale(1)"},
    {transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(${(1 + s) / 2 * 1.15}) rotate(-6deg)`, offset: .55},
    {transform: `translate(${dx}px, ${dy}px) scale(${s})`}
  ], {duration: 650, easing: "cubic-bezier(.45,0,.3,1)"}).onfinish = () => { f.remove(); sfx.open(); done(); };
}

$("cards").addEventListener("pointerdown", e => { const el = e.target.closest(".card:not(.open)"); if(el && G?.status === "active" && !G.quiz && !busy){ sfx.press(); el.classList.add("press"); setTimeout(() => el.classList.remove("press"), 140); }});
$("cards").addEventListener("click", async e => {
  const el = e.target.closest(".card");
  if(!el || !G || G.status !== "active" || G.quiz || busy || el.classList.contains("open")) return;
  busy = true;
  const r = await api("game/flip", {method: "POST", body: {gameId: G.id, index: +el.dataset.i}});
  if(!r.ok){
    busy = false;
    if(r.status === 409){ toast(tr("conflict")); const m = await api("me"); if(m.ok){ ME = m.data; G = ME.game; G ? renderBoard() : showStart(); if(G?.quiz) openQuizUI(); renderLimits(); } }
    else if(r.status !== 401) toast(tr("err"));
    return;
  }
  ME.points = r.data.playerPoints;
  const evs = r.data.events, prev = G;
  G = r.data.game;
  let t = 0, end = 0;
  evs.forEach((ev, k) => {
    const at = k ? t + 1300 : 0; t = at;
    setTimeout(() => playEvent(ev, prev), reduce ? 0 : at);
    end = at + (reduce ? 0 : ev.hit ? 2400 : 750);
  });
  setTimeout(() => { busy = r.data.next !== "play"; }, reduce ? 0 : t + 50);
  setTimeout(() => afterFlip(r.data.next), reduce ? 50 : end + (r.data.next === "quiz" ? 500 : 0));
});

function playEvent(ev){
  const el = $("cards").children[ev.index]; if(!el) return;
  el.querySelector(".front").innerHTML = cardFront(ev);
  el.classList.add("open");
  el.setAttribute("aria-label", (ev.empty ? tr("emptyCard") : `${tr("letter")} ${ev.ch}`) + (ev.joker ? ", joker" : ""));
  if(ev.joker){ el.classList.add("joker"); setTimeout(sfx.joker, ev.hit ? 300 : 0); miniCongrats(ev.joker); }
  updateStatus();
  if(ev.hit){
    el.classList.add("hit"); sfx.hit();
    setTimeout(() => flyToSlot(el, ev.pos, ev.ch), reduce ? 0 : 520);
  } else {
    el.classList.add("miss"); el.disabled = true;
    if(!ev.joker) setTimeout(sfx.miss, 180);
    setTimeout(() => { if(!ev.joker) el.classList.add("out"); }, reduce ? 0 : 700);
  }
}

function afterFlip(next){
  busy = false;
  if(next === "won") finish(true);
  else if(next === "lost") finish(false);
  else if(next === "quiz") openQuizUI();
}

function finish(win){
  $("board").classList.add("over");
  $("chipTries").classList.remove("low");
  if(G.points) toast(tr("plusPts", tr("pts", G.points)));
  if(win){
    [...$("slots").children].forEach((s, i) => { if(!s.classList.contains("filled")){ s.querySelector(".ch").textContent = G.word[i] || ""; s.classList.add("filled"); } });
    $("mName").textContent = ME.player.name || tr("playerDefault");
    renderResult();
    $("modal").hidden = false; $("mClose").focus();
    sfx.win(); salute();
  } else {
    sfx.lose();
    const word = [...G.word];
    [...$("slots").children].forEach((s, i) => {
      if(!s.classList.contains("filled")) setTimeout(() => { s.querySelector(".ch").textContent = word[i]; s.classList.add("shown"); }, reduce ? 0 : 150 * i);
    });
    const cardsEl = [...$("cards").children];
    const need = {}; word.forEach((ch, i) => { if(!G.slots[i]) need[ch] = (need[ch] || 0) + 1; });
    G.layout.forEach((c, i) => {
      const el = cardsEl[i];
      if(!el || el.classList.contains("open")) return;
      const useful = !c.empty && need[c.ch] > 0; if(useful) need[c.ch]--;
      setTimeout(() => {
        el.querySelector(".front").innerHTML = cardFront(c);
        el.classList.add("open", "reveal", useful ? "hit" : c.joker ? "joker" : "dim"); if(c.joker) el.classList.add("joker");
      }, reduce ? 0 : 500 + 90 * i);
    });
    $("boardLabel").textContent = tr("revealed");
    renderResult();
  }
  $("result").hidden = false;
  refreshMe().then(loadCabinet).then(renderResult);
}

function giftsWon(){ return (G.giftsWon || []); }
function renderResult(){
  if(!G || G.status === "active") return;
  const r = $("result"), word = G.word;
  const jg = giftsWon().map(j => jGift(j) + (j.count > 1 ? " × " + j.count : "")).join(", ");
  if(G.status === "won"){
    r.className = "result";
    r.innerHTML = `<h2>${esc(tr("winH", ME.player.name || tr("playerDefault"), word))}</h2>
      <div class="prize">${esc(tr("prize"))}: ${esc(bi(G.prize) || "—")}${jg ? " + " + esc(jg) : ""}</div>
      <p class="hint">${esc(tr("used", G.used))}</p>
      <button class="primary" type="button" data-again id="retryBtn">${esc(tr("again"))}</button>`;
    $("mWord").textContent = tr("winLine", word, G.used);
    const g = [`<div class="giftcard"><small>${esc(tr("mainPrize"))}</small><div class="ph">${picHtml(G.prize?.photo, bi(G.prize))}</div><b>${esc(bi(G.prize) || "—")}</b></div>`];
    giftsWon().forEach(j => g.push(`<span class="plus">+</span><div class="giftcard small"><small>★ ${esc(jName(j))}</small><div class="ph">${picHtml(j.photo, jGift(j))}</div><b>${esc(jGift(j) + (j.count > 1 ? " × " + j.count : ""))}</b></div>`));
    $("mGifts").innerHTML = g.join("");
    const code = (cab?.redemptions || []).find(x => x.type === "prize" && x.word === word && Date.now() - x.at < 600e3)?.code;
    $("mCode").textContent = code ? tr("prizeCode", code) : "";
  } else {
    const lim = ME.limits, wait = lim && !lim.exempt && lim.nextAllowedAt ? lim.nextAllowedAt - Date.now() : 0;
    r.className = "result lose";
    r.innerHTML = `<h2>${esc(tr("sorry"))}</h2>
      <p class="hint">${esc(tr("loseLine", word, G.found, G.length))}</p>
      <p class="cheer">${esc(tr("cheer", wait > 0 ? wait : 0))}</p>
      <button class="primary" type="button" data-again id="retryBtn">${esc(tr("retry"))}</button>`;
  }
  tickRetry();
}
function tickRetry(){
  const b = $("retryBtn"); if(!b) return;
  const lim = ME?.limits, wait = lim && !lim.canStart && lim.nextAllowedAt ? lim.nextAllowedAt - Date.now() : 0;
  b.disabled = wait > 0;
  b.textContent = wait > 0 ? tr("retryIn", fmtDur(wait)) : G?.status === "won" ? tr("again") : tr("retry");
}
$("result").addEventListener("click", e => { if(e.target.closest("[data-again]") && !e.target.disabled) startGame(); });
$("mClose").addEventListener("click", () => { $("modal").hidden = true; });
$("modal").addEventListener("click", e => { if(e.target === $("modal")) $("modal").hidden = true; });
document.addEventListener("keydown", e => { if(e.key === "Escape"){ $("modal").hidden = true; $("confirmBox").hidden = true; } });

/* ---------- quiz (second chance), answers checked on the server ---------- */
let quizLocked = false;
function openQuizUI(){
  $("board").classList.add("over");
  $("quiz").hidden = false; quizLocked = false;
  G.quiz.stage === "choice" ? showChoice() : showQuestion();
}
function showQuestion(){
  const Z = G.quiz, Q = Z[lang] || Z.ru;
  $("qHead").textContent = tr("qHead") + (Z.topic && bi(Z.topic) ? " · " + bi(Z.topic) : "");
  $("qQuestion").textContent = Q.q;
  $("qHint").textContent = Z.restarted ? tr("qHintMove") : tr("qHintChoice");
  $("qLink").href = /^https:\/\//.test(Z.url) ? Z.url : "https://ecolife.az/";
  $("qLink").textContent = tr("qLink"); $("qLink").hidden = false;
  $("qOpts").innerHTML = "";
  Q.options.forEach((text, k) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = text;
    b.addEventListener("click", async () => {
      if(quizLocked) return; quizLocked = true;
      [...$("qOpts").children].forEach(x => x.disabled = true);
      const r = await api("game/quiz", {method: "POST", body: {gameId: G.id, option: k}});
      if(!r.ok){ quizLocked = false; [...$("qOpts").children].forEach(x => x.disabled = false); toast(tr("err")); return; }
      $("qOpts").children[r.data.correctIndex]?.classList.add("right");
      if(!r.data.right) b.classList.add("wrong");
      r.data.right ? sfx.hit() : sfx.miss();
      G = r.data.game;
      setTimeout(() => {
        quizLocked = false;
        if(r.data.next === "choice"){ sfx.joker(); showChoice(); }
        else if(r.data.next === "play"){ $("quiz").hidden = true; $("board").classList.remove("over"); updateStatus(); toast(tr("qGot", 1)); }
        else { $("quiz").hidden = true; finish(false); }
      }, 1300);
    });
    $("qOpts").appendChild(b);
  });
}
function showChoice(){
  $("qHead").textContent = tr("qHead");
  $("qQuestion").textContent = tr("qChoiceH");
  $("qLink").hidden = true; $("qHint").textContent = "";
  $("qOpts").innerHTML = "";
  [[tr("qTake", 1), "move"], [tr("qNew"), "restart"]].forEach(([label, choice]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.className = "primary";
    b.addEventListener("click", async () => {
      if(quizLocked) return; quizLocked = true;
      const r = await api("game/quiz-choice", {method: "POST", body: {gameId: G.id, choice}});
      quizLocked = false;
      if(!r.ok){ toast(tr("err")); return; }
      G = r.data.game; $("quiz").hidden = true;
      if(choice === "move"){ $("board").classList.remove("over"); updateStatus(); toast(tr("qGot", 1)); }
      else { renderBoard(); toast(tr("qRestart")); }
    });
    $("qOpts").appendChild(b);
  });
}

/* ---------- sound (Web Audio, no files) ---------- */
let ac = null, soundOn = true;
try { soundOn = localStorage.getItem("og.sound") !== "off"; } catch(e) {}
function audio(){
  if(!soundOn) return null;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if(ac.state === "suspended") ac.resume(); } catch(e) { return null; }
  return ac;
}
function tone(freq, at, dur, {type = "sine", vol = .18, to = null} = {}){
  const a = audio(); if(!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if(to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .05);
}
function boom(at, vol = .35){
  const a = audio(); if(!a) return;
  const len = a.sampleRate * .6, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for(let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + at;
  s.buffer = buf; f.type = "lowpass"; f.frequency.value = 900 + Math.random() * 900; g.gain.value = vol;
  s.connect(f).connect(g).connect(a.destination); s.start(t);
}
const sfx = {
  press(){ tone(240, 0, .06, {type: "triangle", vol: .12}); },
  hit(){ tone(660, 0, .16, {type: "triangle"}); tone(990, .09, .22, {type: "triangle"}); tone(1320, .18, .3, {vol: .1}); },
  miss(){ tone(180, 0, .38, {type: "sawtooth", vol: .1, to: 80}); tone(140, .02, .4, {type: "square", vol: .05, to: 70}); },
  land(){ tone(1046, 0, .12, {vol: .08}); },
  joker(){ [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * .07, .3, {type: "triangle", vol: .13})); tone(2093, .3, .6, {vol: .06}); },
  open(){ [[392, 0, .12], [523, .12, .12], [659, .24, .12], [784, .36, .55]].forEach(([f, t, d]) => { tone(f, t, d, {type: "sawtooth", vol: .06}); tone(f, t, d, {type: "triangle", vol: .14}); });
    tone(1568, .4, .5, {vol: .05}); },
  win(){ [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .13, .25, {type: "triangle", vol: .2}));
    [784, 1047, 1319].forEach(f => tone(f, .55, .9, {type: "triangle", vol: .13})); },
  lose(){ [392, 370, 349].forEach((f, i) => tone(f, i * .38, .34, {type: "sawtooth", vol: .09}));
    tone(330, 1.14, 1.1, {type: "sawtooth", vol: .09, to: 250}); }
};
$("sound").addEventListener("click", () => {
  soundOn = !soundOn;
  $("sound").textContent = soundOn ? tr("sound") : tr("mute");
  $("sound").setAttribute("aria-pressed", soundOn);
  try { localStorage.setItem("og.sound", soundOn ? "on" : "off"); } catch(e) {}
  if(soundOn) sfx.land();
});
if(!soundOn) $("sound").setAttribute("aria-pressed", "false");

/* ---------- fireworks + confetti ---------- */
function salute(){
  if(reduce) return;
  const cv = $("confetti"), ctx = cv.getContext("2d");
  cv.hidden = false; cv.width = innerWidth; cv.height = innerHeight;
  const W = cv.width, H = cv.height;
  const colors = ["#3fcf8a", "#ffcf3f", "#6f9bff", "#ff7a6c", "#ffffff", "#c38bff"];
  const rockets = [], sparks = [], conf = [];
  for(let i = 0; i < 7; i++) rockets.push({delay: i * 22 + Math.random() * 10, x: W * (.15 + Math.random() * .7), y: H, ty: H * (.12 + Math.random() * .3), c: colors[i % colors.length], vy: -(9 + Math.random() * 3), done: false});
  for(let i = 0; i < 120; i++) conf.push({x: W / 2, y: H * .4, vx: (Math.random() - .5) * 16, vy: -Math.random() * 14 - 4, r: Math.random() * 6 + 4, a: Math.random() * 6, va: (Math.random() - .5) * .3, c: colors[i % colors.length]});
  let t = 0;
  (function step(){
    ctx.clearRect(0, 0, W, H);
    rockets.forEach(r => {
      if(r.done || t < r.delay) return;
      r.y += r.vy; r.vy *= .985;
      ctx.fillStyle = r.c; ctx.beginPath(); ctx.arc(r.x, r.y, 3, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(255,220,150,.5)"; ctx.fillRect(r.x - 1, r.y + 4, 2, 14);
      if(r.y <= r.ty || r.vy > -2){
        r.done = true; boom(0);
        const n = 70;
        for(let k = 0; k < n; k++){ const ang = k / n * Math.PI * 2, sp = 2 + Math.random() * 4.5;
          sparks.push({x: r.x, y: r.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 1, c: Math.random() < .2 ? "#ffffff" : r.c}); }
      }
    });
    for(const s of sparks){
      if(s.life <= 0) continue;
      s.vy += .06; s.vx *= .985; s.vy *= .985; s.x += s.vx; s.y += s.vy; s.life -= .012;
      ctx.globalAlpha = Math.max(s.life, 0); ctx.fillStyle = s.c;
      ctx.beginPath(); ctx.arc(s.x, s.y, 2.4, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if(t > 10) conf.forEach(p => { p.vy += .3; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); });
    if(++t < 330) requestAnimationFrame(step); else { ctx.clearRect(0, 0, W, H); cv.hidden = true; }
  })();
}

/* ---------- jokers & prize display ---------- */
const JICON = {moves: "⏩", points: "⭐", gift: "🎁", reveal: "🔍"};
const jName = j => (lang === "az" ? j.az : j.ru) || j.ru || j.az || "Joker";
const jGift = j => (lang === "az" ? j.giftAz : j.giftRu) || j.giftRu || j.giftAz || jName(j);
function jBadge(j){ return j.type === "moves" ? `★+${j.value}` : j.type === "points" ? `★+${j.value}${lang === "az" ? "b" : "б"}` : j.type === "gift" ? "🎁" : "🔍"; }
function jEffectText(j){
  return j.type === "moves" ? `+${j.value} ${tr("move", j.value)}` : j.type === "points" ? `+${tr("pts", j.value)}`
    : j.type === "gift" ? tr("youWon") + jGift(j) : tr("revealTxt");
}
function picHtml(src, alt){ const s = safeImg(src); return s ? `<img src="${esc(s)}" alt="${esc(alt)}">` : "<span>🎁</span>"; }
let miniT = 0;
function miniCongrats(j){
  $("miniPic").innerHTML = j.type === "gift" ? picHtml(j.photo, jGift(j)) : `<span>${JICON[j.type] || "★"}</span>`;
  $("miniGift").textContent = j.type === "gift" ? jEffectText(j) : jName(j);
  $("miniBonus").textContent = j.type === "gift" ? jName(j) : jEffectText(j);
  $("mini").hidden = false; clearTimeout(miniT); miniT = setTimeout(() => $("mini").hidden = true, 3500);
}
$("mini").addEventListener("click", () => $("mini").hidden = true);
function showGift(){
  const info = ME?.info; if(!info) return;
  $("giftName").textContent = bi(info.prize) || tr("noPrize");
  $("giftPic").innerHTML = picHtml(info.prize?.photo, bi(info.prize));
  const gj = info.gifts || [];
  const jg = gj.map(jGift).join(", ");
  $("jLine").hidden = !jg; $("jLine").textContent = tr("forJoker") + ": " + jg;
  $("giftPlus").hidden = $("jPic").hidden = !gj.length;
  if(gj.length) $("jPic").innerHTML = picHtml(gj[0].photo, jGift(gj[0])) + `<em>★</em>`;
}
let toastT = 0;
function toast(msg){ const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }

/* ---------- cabinet & shop ---------- */
let cab = null, shop = null;
const CAT_ICON = {downlights: "💡", "magnetic-systems": "🧲", "led-profilleri": "📏", panels: "⬜", bulbs: "💡", "led-lent": "〰️",
  "track-lights": "🔦", accessories: "🔧", "pcb-modules": "🔌", drivers: "⚡", outdoor: "🌳", linear: "➖"};
const itemIcon = it => it.type === "promo" ? "🏷️" : it.type === "prize" ? "🏆" : it.type === "jgift" ? "★" : (CAT_ICON[it.cat] || "🎁");
const itemTitle = it => (lang === "az" ? it.az : it.ru) || it.ru || it.az || "—";
function fmtDate(t){ try { return new Date(t).toLocaleString(lang === "az" ? "az-AZ" : "ru-RU", {day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"}); } catch(e) { return ""; } }
async function loadCabinet(){ const r = await api("cabinet"); if(r.ok){ cab = r.data; ME.points = cab.points; renderCabinet(); showPts(); } }
function renderCabinet(){
  const w = cab || {points: ME.points, earned: ME.earned, spent: ME.spent, games: [], redemptions: []};
  $("balBig").textContent = w.points; $("balSub").textContent = tr("earnedSpent", w.earned, w.spent);
  const codes = $("myCodes"); codes.innerHTML = "";
  if(!w.redemptions.length) codes.innerHTML = `<div class="empty-note">${esc(tr("noCodes"))}</div>`;
  w.redemptions.forEach(r => {
    const d = document.createElement("div"); d.className = "coderow";
    d.innerHTML = `<span class="ic">${itemIcon(r)}</span><span class="t"></span><span class="code"></span>
      <span class="tag ${r.status === "issued" ? "done" : ""}">${esc(r.status === "issued" ? tr("issued") : tr("fresh"))}</span><span class="hint">${esc(fmtDate(r.at))}</span>`;
    const kind = r.type === "promo" ? tr("promo") : r.type === "prize" ? tr("mainPrize") : r.type === "jgift" ? tr("forJoker") : tr("gift");
    d.querySelector(".t").textContent = kind + ": " + itemTitle(r) + (r.discount ? " (" + r.discount + ")" : "") + (r.count > 1 ? " × " + r.count : "");
    d.querySelector(".code").textContent = r.code;
    codes.appendChild(d);
  });
  const h = $("history"); h.innerHTML = "";
  if(!w.games.length) h.innerHTML = `<div class="empty-note">${esc(tr("noGames"))}</div>`;
  w.games.forEach(g => {
    const d = document.createElement("div"); d.className = "hrow";
    d.innerHTML = `<span>${g.won ? "🏆" : "🎯"}</span><span></span><span class="hint">${esc(fmtDate(g.at))}</span><span class="p">+${g.pts | 0}</span>`;
    d.children[1].textContent = tr("gameRow", g.found, g.total, g.won);
    h.appendChild(d);
  });
}
async function loadShop(){ const r = await api("shop"); if(r.ok){ shop = r.data.items; ME.points = r.data.points; renderShop(); showPts(); } }
function renderShop(){
  const grid = $("shopGrid"); grid.innerHTML = "";
  const items = shop || [];
  if(!items.length){ grid.innerHTML = `<div class="empty-note">${esc(tr("shopEmpty"))}</div>`; return; }
  const bal = ME.points || 0;
  items.forEach(it => {
    const d = document.createElement("div"); d.className = "item" + (it.type === "promo" ? " promo" : "");
    const short = Math.max(0, it.points - bal);
    d.innerHTML = `<div class="ic">${itemIcon(it)}</div><span class="tag">${esc(it.type === "promo" ? tr("promo") + (it.discount ? " · " + it.discount : "") : tr("gift"))}</span>
      <div class="nm"></div><div class="cost">${esc(tr("pts", it.points))}</div>
      ${it.slug ? `<a href="https://ecolife.az/catalog/${encodeURIComponent(it.slug)}" target="_blank" rel="noopener">${esc(tr("product"))}</a>` : ""}
      <button type="button" class="primary"></button>`;
    d.querySelector(".nm").textContent = itemTitle(it);
    const b = d.querySelector("button");
    b.textContent = short ? tr("notEnough", tr("pts", short)) : tr("exchange");
    b.disabled = short > 0;
    b.addEventListener("click", () => askRedeem(it));
    grid.appendChild(d);
  });
}
let pendingRedeem = null;
function askRedeem(it){
  pendingRedeem = it;
  $("cfIcon").textContent = itemIcon(it);
  $("cfText").textContent = tr("confirmQ", itemTitle(it), tr("pts", it.points));
  $("cfSub").textContent = tr("confirmSub"); $("cfYes").textContent = tr("yes"); $("cfNo").textContent = tr("no");
  $("confirmBox").hidden = false; $("cfYes").focus();
}
$("cfNo").addEventListener("click", () => { $("confirmBox").hidden = true; pendingRedeem = null; });
$("cfYes").addEventListener("click", async () => {
  const it = pendingRedeem; $("confirmBox").hidden = true; pendingRedeem = null; if(!it) return;
  const r = await api("shop/redeem", {method: "POST", body: {itemId: it.id}});
  if(r.ok){ ME.points = r.data.points; sfx.win(); toast(it.type === "promo" ? tr("gotPromo") : tr("gotGift")); showPts(); location.hash = "#cabinet"; loadShop(); }
  else if(r.data.error === "not_enough"){ toast(tr("notEnough", tr("pts", it.points - (ME.points || 0)))); loadShop(); }
  else toast(tr("err"));
});

/* ---------- tabs ---------- */
const VIEWS = ["game", "cabinet", "shop", "admin"];
function route(){
  if(!ME) return;
  let v = (location.hash || "#game").slice(1); if(!VIEWS.includes(v) || (v === "admin" && !ME.player.isAdmin)) v = "game";
  VIEWS.forEach(x => { $("view-" + x).hidden = x !== v; });
  document.querySelectorAll("#tabs a").forEach(a => { if(a.dataset.view === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if(v === "cabinet") loadCabinet();
  if(v === "shop") loadShop();
  if(v === "admin") loadAdmin();
}
addEventListener("hashchange", route);

/* =====================================================================
   Admin: host panel (game settings) — saved on the server
   ===================================================================== */
let S = null, hostOpen = false, dirty = false, CATALOG = null;
let topics = [], questions = [], jokers = [];
const openQ = new Set(), closedT = new Set(); let qFilter = "", qTopic = "";
const JTYPES = {moves: ["+ gediş", "+ ходы"], points: ["+ bal", "+ баллы"], gift: ["Hədiyyə", "Подарок"], reveal: ["Hərf aç", "Открыть букву"]};

$("toggleHost").addEventListener("click", async () => {
  hostOpen = !hostOpen; $("host").hidden = !hostOpen;
  if(hostOpen && !S) await loadSettings();
  if(hostOpen) renderHost();
});
async function loadSettings(){
  const r = await api("admin/settings"); if(!r.ok){ toast(tr("err")); return; }
  S = r.data; topics = S.topics; questions = S.questions; jokers = S.jokers; dirty = false;
  if(!CATALOG){ try { CATALOG = await (await fetch(BASE + "/catalog.json")).json(); } catch(e) { CATALOG = {cats: {}, items: []}; } }
}
function markDirty(){ dirty = true; const d = $("hDirty"); if(d) d.textContent = L("Yadda saxlanmayıb", "Не сохранено"); }

function renderHost(){
  if(!S) return;
  const f = $("host");
  f.innerHTML = `
    <label>${esc(L("Gizli söz(lər)", "Ключевые слова"))}
      <span class="wordfield"><input id="hWords" type="password" autocomplete="off"><button type="button" id="hEye" aria-pressed="false">👁 ${esc(L("Göstər", "Показать"))}</button></span>
      <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:500">${esc(L("Vergüllə bir neçə söz: hər oyunda təsadüfi biri seçilir (2–12 hərf).", "Несколько слов через запятую: в каждой игре выбирается случайное (2–12 букв)."))}</span>
    </label>
    <label>${esc(L("Gediş sayı (T)", "Ходов (T)"))}<input id="hTries" type="number" inputmode="numeric" min="1" max="24"></label>
    <div class="prizebox">
      <b>${esc(L("Əsas hədiyyə", "Главный приз"))}</b>
      <label>${esc(L("Hədiyyə (rus.)", "Приз (рус.)"))}<input id="hPrizeRu" type="text" maxlength="200"></label>
      <label>${esc(L("Hədiyyə (az.)", "Приз (az.)"))}<input id="hPrizeAz" type="text" maxlength="200"></label>
      <label>${esc(L("Hədiyyənin şəkli", "Фото приза"))}<span class="phrow"><span class="pthumb" id="hThumb">🎁</span><input id="hPhoto" type="file" accept="image/*"><button type="button" class="ib" id="hPhotoDel" title="×">🗑</button></span></label>
    </div>
    <div class="jokers">
      <div class="jhead"><b>${esc(L("Jokerlər", "Джокеры"))}</b><span class="hint">${esc(L("Joker — təsadüfi kartda işarədir. «Oyunda neçə» — bu jokerli kartların sayı. Kartı açmaq adi kimi gediş xərcləyir, joker öz mükafatını verir.", "Джокер — метка на случайной карточке. «Раз в игре» — сколько карточек с этим джокером. Открытие карточки тратит ход как обычно, джокер даёт своё поощрение."))}</span></div>
      <div id="jList"></div>
      <button type="button" id="jAdd">+ ${esc(L("Joker əlavə et", "Добавить джокер"))}</button>
    </div>
    <label>${esc(L("İkinci şans — viktorina", "Второй шанс — викторина"))}
      <select id="hQuiz"><option value="quiz">${esc(L("Gedişlər bitəndə viktorina", "Викторина, когда кончились ходы"))}</option><option value="none">${esc(L("İkinci şans yoxdur", "Без второго шанса"))}</option></select>
    </label>
    <p class="hint qrule">${esc(L("Siyahıdan bir təsadüfi sual, üç cavab variantı. Düzgün cavab: oyunçu «+1 gediş» və ya «Yenidən başla» seçir. Təkrar oyunda düzgün cavab yalnız +1 gediş verir.", "Один случайный вопрос из списка, три варианта ответа. Верный ответ: игрок выбирает «+1 ход» или «Начать заново». В повторной игре верный ответ даёт только +1 ход."))}</p>
    <details class="qedit" id="qedit">
      <summary>${esc(L("Viktorina sualları", "Вопросы викторины"))} (<span id="qN">0</span>) — ${esc(L("redaktə et", "редактировать"))}</summary>
      <p class="hint">${esc(L("Hər sual iki dildə: düzgün cavab və «;» ilə 2 səhv cavab. Keçid — cavabın olduğu ecolife.az səhifəsi.", "Каждый вопрос на двух языках: верный ответ и 2 неверных через «;». Ссылка — страница ecolife.az, где есть ответ."))}</p>
      <div class="qlegend"><span><i style="background:var(--hit)"></i>${esc(L("düzgün cavab", "верный ответ"))}</span><span><i style="background:var(--bad)"></i>${esc(L("səhv cavablar", "неверные ответы"))}</span></div>
      <div class="topicbar" id="topicBar"></div>
      <div class="qsearch">
        <input id="qSearch" type="search" placeholder="🔍 ${esc(L("Suallarda, cavablarda axtar", "Поиск по вопросам, ответам, товарам"))}">
        <span class="hint" id="qFound"></span>
        <button type="button" id="qCollapse">${esc(L("Hamısını bağla", "Свернуть все"))}</button>
      </div>
      <div id="qList"></div>
      <div class="qtools">
        <button type="button" id="qAdd">+ ${esc(L("Sual əlavə et", "Добавить вопрос"))}</button>
        <span class="gen"><label for="genN">${esc(L("Yeni", "Новых"))}</label><input id="genN" type="number" inputmode="numeric" value="10" min="1" max="200"><button type="button" class="primary" id="qGen">${esc(L("Saytdan yarat", "Сгенерировать с сайта"))}</button></span>
        <button type="button" id="qDelGen">${esc(L("Yaradılanları sil", "Удалить сгенерированные"))}</button>
        <button type="button" id="qReset">${esc(L("İlkin 16 suala qaytar", "Вернуть исходные 16 вопросов"))}</button>
      </div>
      <p class="hint" id="genInfo"></p>
    </details>
    <label>${esc(L("Gündə oyun sayı", "Игр в день"))}<input id="hMax" type="number" inputmode="numeric" min="1" max="50"></label>
    <label>${esc(L("Oyunlar arası fasilə, saat", "Пауза между играми, часов"))}<input id="hGap" type="number" inputmode="decimal" min="0" max="168" step="0.5"></label>
    <div class="chance" id="chance"></div>
    <div class="hostsave"><button class="primary" type="submit" id="hSave">${esc(L("Yadda saxla", "Сохранить"))}</button><span class="dirty" id="hDirty"></span><p class="err" id="hErr"></p></div>`;
  $("hWords").value = S.words.join(", ");
  $("hTries").value = S.tries;
  $("hPrizeRu").value = S.prize.ru || ""; $("hPrizeAz").value = S.prize.az || "";
  $("hQuiz").value = S.quiz ? "quiz" : "none";
  $("hMax").value = S.maxPerDay; $("hGap").value = S.gapHours;
  if(dirty) markDirty();
  const thumb = () => { const s = safeImg(S.prize.photo); $("hThumb").innerHTML = s ? `<img src="${esc(s)}" alt="">` : "🎁"; };
  thumb();
  $("hEye").addEventListener("click", () => {
    const show = $("hWords").type === "password";
    $("hWords").type = show ? "text" : "password";
    $("hEye").textContent = show ? "🙈 " + L("Gizlət", "Скрыть") : "👁 " + L("Göstər", "Показать");
    $("hEye").setAttribute("aria-pressed", show);
  });
  $("hWords").addEventListener("input", () => { S.words = $("hWords").value.split(/[,;\n]+/).map(cleanWord).filter(Boolean); markDirty(); updateChance(); });
  $("hTries").addEventListener("input", () => { S.tries = parseInt($("hTries").value, 10) || 0; markDirty(); updateChance(); });
  $("hPrizeRu").addEventListener("input", () => { S.prize.ru = $("hPrizeRu").value; markDirty(); });
  $("hPrizeAz").addEventListener("input", () => { S.prize.az = $("hPrizeAz").value; markDirty(); });
  $("hPhoto").addEventListener("change", () => { const fl = $("hPhoto").files[0]; if(fl) loadPhoto(fl, d => { S.prize.photo = d; markDirty(); thumb(); }); });
  $("hPhotoDel").addEventListener("click", () => { S.prize.photo = ""; markDirty(); thumb(); });
  $("hQuiz").addEventListener("change", () => { S.quiz = $("hQuiz").value === "quiz"; markDirty(); });
  $("hMax").addEventListener("input", () => { S.maxPerDay = parseInt($("hMax").value, 10) || 1; markDirty(); });
  $("hGap").addEventListener("input", () => { S.gapHours = parseFloat(String($("hGap").value).replace(",", ".")) || 0; markDirty(); });
  $("jAdd").addEventListener("click", () => { jokers.push({id: "j" + Date.now().toString(36), ru: "Джокер", az: "Joker", count: 1, type: "moves", value: 1}); markDirty(); renderJokers(); updateChance(); });
  $("qGen").addEventListener("click", () => {
    const n = Math.max(1, Math.min(200, parseInt($("genN").value, 10) || 10));
    const add = generateQuestions(n);
    questions.push(...add); markDirty(); renderQEditor();
    toast(add.length ? L("Əlavə olunan sual: ", "Добавлено вопросов: ") + add.length : L("Yeni sual qalmayıb", "Новых вопросов не осталось"));
  });
  $("qDelGen").addEventListener("click", () => { const before = questions.length; questions = S.questions = questions.filter(q => !q.gen); markDirty(); renderQEditor(); toast(L("Silindi: ", "Удалено: ") + (before - questions.length)); });
  $("qAdd").addEventListener("click", () => { const q = {id: "q" + Date.now().toString(36), on: true, topic: qTopic || "products", url: "https://ecolife.az/", ru: {q: "", a: "", w: []}, az: {q: "", a: "", w: []}}; questions.push(q); openQ.add(q); qFilter = ""; $("qSearch").value = ""; markDirty(); renderQEditor(); });
  let qsT = 0;
  $("qSearch").addEventListener("input", () => { clearTimeout(qsT); qsT = setTimeout(() => { qFilter = $("qSearch").value; renderQEditor(); }, 150); });
  $("qCollapse").addEventListener("click", () => { openQ.clear(); renderQEditor(); });
  $("qReset").addEventListener("click", () => { questions = S.questions = defaultQuestions(); markDirty(); renderQEditor(); });
  $("genInfo").textContent = L(`ecolife.az kataloqu: ${CATALOG?.items?.length || 0} məhsul. Məhsul sualları: kateqoriya, güc, rəng temperaturu, IP, gərginlik. Cavab məhsul səhifəsindədir.`,
    `Каталог ecolife.az: ${CATALOG?.items?.length || 0} товаров. Вопросы по товарам: категория, мощность, цветовая температура, IP, напряжение. Ответ на странице товара.`);
  renderJokers(); renderQEditor(); updateChance();
}
$("host").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("hErr"); err.textContent = "";
  const n = S.words.length ? Math.min(...S.words.map(w => [...w].length)) : 0;
  const bad = S.words.find(w => !WORD_RE.test(w));
  if(!S.words.length || bad){ err.textContent = L("Söz: 2–12 hərf, rəqəmsiz və boşluqsuz.", "Слово: от 2 до 12 букв, без цифр и пробелов.") + (bad ? " (" + bad + ")" : ""); return; }
  if(!(S.tries >= 1 && S.tries <= 24)){ err.textContent = L("Gediş sayı 1–24 olmalıdır.", "Ходов должно быть от 1 до 24."); return; }
  if(S.tries > n * 2) err.textContent = L(`Qısa söz üçün gediş ${n * 2}-yə endiriləcək.`, `Для короткого слова ходов будет ${n * 2}.`);
  $("hSave").disabled = true;
  const r = await api("admin/settings", {method: "PUT", body: {...S, topics, questions, jokers}});
  $("hSave").disabled = false;
  if(!r.ok){ err.textContent = L("Saxlanmadı: ", "Не сохранено: ") + (r.data.error || r.status); return; }
  toast(L("Yadda saxlandı", "Сохранено"));
  await loadSettings(); renderHost(); refreshMe();
});

function renderJokers(){
  const box = $("jList"); box.innerHTML = "";
  jokers.forEach((j, i) => {
    const d = document.createElement("div"); d.className = "jrow";
    d.innerHTML = `<span class="jic">${JICON[j.type] || "★"}</span>
      <input data-k="ru" placeholder="Название (рус.)" title="Название (рус.)"><input data-k="az" placeholder="Ad (az.)" title="Ad (az.)">
      <label title="${esc(L("Bir oyunda bu jokerli kartların sayı", "Сколько карточек с этим джокером в одной игре"))}">${esc(L("oyunda neçə", "раз в игре"))}<input data-k="count" type="number" min="0" max="24"></label>
      <select data-k="type">${JOKER_TYPES.map(k => `<option value="${k}">${esc(L(...JTYPES[k]))}</option>`).join("")}</select>
      <label class="jval">${esc(L("neçə", "сколько"))}<input data-k="value" type="number" min="0" max="100"></label>
      <span class="jgift"><input data-k="giftRu" placeholder="Подарок (рус.)"><input data-k="giftAz" placeholder="Hədiyyə (az.)">
        <label class="jph" title="${esc(L("Hədiyyənin şəkli", "Фото подарка"))}">${safeImg(j.photo) ? `<img src="${esc(safeImg(j.photo))}" alt="">` : "📷"}<input type="file" accept="image/*" hidden></label></span>
      <button type="button" class="ib" data-del title="${esc(L("Jokeri sil", "Удалить джокер"))}">🗑</button>`;
    const sync = () => { d.querySelector(".jval").hidden = !(j.type === "moves" || j.type === "points"); d.querySelector(".jgift").hidden = j.type !== "gift"; d.querySelector(".jic").textContent = JICON[j.type] || "★"; };
    d.querySelectorAll("[data-k]").forEach(inp => {
      const k = inp.dataset.k; inp.value = j[k] ?? "";
      inp.addEventListener(k === "type" ? "change" : "input", () => {
        j[k] = k === "count" || k === "value" ? Math.max(0, parseInt(inp.value, 10) || 0) : inp.value.trim();
        if(k === "type" && j.type === "moves" && !j.value) j.value = 1;
        sync(); markDirty(); updateChance();
      });
    });
    d.querySelector(".jph input").addEventListener("change", e => { const fl = e.target.files[0]; if(fl) loadPhoto(fl, ph => { j.photo = ph; markDirty(); renderJokers(); }); });
    d.querySelector("[data-del]").addEventListener("click", () => { jokers.splice(i, 1); markDirty(); renderJokers(); updateChance(); });
    sync(); box.appendChild(d);
  });
  if(!jokers.length) box.innerHTML = `<div class="empty-note">${esc(L("Joker yoxdur — oyun jokersizdir.", "Джокеров нет — игра без джокеров."))}</div>`;
}
function loadPhoto(file, done){
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, 900 / Math.max(img.width, img.height)), cv = document.createElement("canvas");
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    const cx = cv.getContext("2d");
    cx.fillStyle = "#ffffff"; cx.fillRect(0, 0, cv.width, cv.height); // transparent PNG would turn black in JPEG
    cx.drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    const data = cv.toDataURL("image/jpeg", .85);
    if(data.length > 1.5 * 1024 * 1024){ toast(L("Şəkil çox böyükdür", "Фото слишком большое")); return; }
    done(data);
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast(L("Şəkil oxunmadı", "Не удалось прочитать фото")); };
  img.src = url;
}

/* ---------- question editor (topics, search, generator from the catalogue) ---------- */
const topicName = id => { const t = topics.find(t => t.id === id); return t ? bi(t) : ""; };
function updateQN(){ const n = $("qN"); if(n) n.textContent = questions.filter(q => q.on !== false).length + " / " + questions.length; }
function renderTopicBar(){
  const bar = $("topicBar"); bar.innerHTML = "";
  const cnt = id => questions.filter(q => (q.topic || "") === id).length;
  const chip = (id, label, n, t) => {
    const c = document.createElement("span"); c.className = "tchip" + (qTopic === id ? " sel" : "") + (t && t.on === false ? " off" : "");
    c.innerHTML = `<button type="button" class="tsel"></button>`;
    c.querySelector(".tsel").textContent = `${label} (${n})`;
    c.querySelector(".tsel").addEventListener("click", () => { qTopic = qTopic === id ? "" : id; renderQEditor(); });
    if(t){
      const on = document.createElement("label"); on.title = L("Mövzu oyunda iştirak edir", "Тема участвует в игре");
      on.innerHTML = `<input type="checkbox"${t.on !== false ? " checked" : ""}> ${esc(L("oyunda", "в игре"))}`;
      on.querySelector("input").addEventListener("change", e => { t.on = e.target.checked; markDirty(); renderTopicBar(); });
      c.appendChild(on);
      const ed = document.createElement("button"); ed.type = "button"; ed.className = "ib"; ed.textContent = "✏️"; ed.title = L("Mövzunun adını dəyiş", "Переименовать тему");
      ed.addEventListener("click", () => { c.innerHTML = ""; const ru = document.createElement("input"), az = document.createElement("input"), ok = document.createElement("button");
        ru.value = t.ru; az.value = t.az; ru.placeholder = "Тема (рус.)"; az.placeholder = "Mövzu (az.)"; ok.type = "button"; ok.textContent = "OK";
        ok.addEventListener("click", () => { t.ru = ru.value.trim() || t.ru; t.az = az.value.trim() || t.az; markDirty(); renderQEditor(); });
        c.append(ru, az, ok); ru.focus(); });
      c.appendChild(ed);
      if(!n){ const del = document.createElement("button"); del.type = "button"; del.className = "ib"; del.textContent = "✕"; del.title = L("Boş mövzunu sil", "Удалить пустую тему");
        del.addEventListener("click", () => { topics = S.topics = topics.filter(x => x !== t); if(qTopic === t.id) qTopic = ""; markDirty(); renderQEditor(); }); c.appendChild(del); }
    }
    bar.appendChild(c);
  };
  chip("", L("Hamısı", "Все"), questions.length);
  topics.forEach(t => chip(t.id, bi(t), cnt(t.id), t));
  const add = document.createElement("span"); add.className = "tadd";
  add.innerHTML = `<input id="tNewRu" placeholder="Новая тема (рус.)"><input id="tNewAz" placeholder="Yeni mövzu (az.)"><button type="button">+ ${esc(L("Mövzu", "Тема"))}</button>`;
  add.querySelector("button").addEventListener("click", () => {
    const ru = $("tNewRu").value.trim(), az = $("tNewAz").value.trim(); if(!ru && !az){ $("tNewRu").focus(); return; }
    topics.push({id: "t" + Date.now().toString(36), ru: ru || az, az: az || ru, on: true}); markDirty(); renderQEditor();
  });
  bar.appendChild(add);
}
function renderQEditor(){
  renderTopicBar();
  const box = $("qList"); box.innerHTML = "";
  const f = qFilter.trim().toLowerCase();
  let shown = 0;
  const groups = [...topics.map(t => t.id), ""].filter(id => !qTopic || id === qTopic);
  groups.forEach(gid => {
    const inGroup = questions.map((q, i) => [q, i]).filter(([q]) => (topics.some(t => t.id === q.topic) ? q.topic : "") === gid);
    const visible = inGroup.filter(([q]) => !f || [q.ru?.q, q.ru?.a, ...(q.ru?.w || []), q.az?.q, q.az?.a, ...(q.az?.w || []), q.url].join(" ").toLowerCase().includes(f));
    if(!visible.length && (f || !gid)) return;
    const asked = inGroup.reduce((a, [q]) => a + (q.asked || 0), 0), right = inGroup.reduce((a, [q]) => a + (q.right || 0), 0);
    const gh = document.createElement("button"); gh.type = "button"; gh.className = "ghead";
    const closed = closedT.has(gid) && !f;
    gh.innerHTML = `<span>${closed ? "▸" : "▾"}</span><b></b><span class="hint">${visible.length} ${esc(L("sual", "вопр."))}${asked ? ` · ${esc(L("düz", "угадано"))} ${Math.round(right / asked * 100)}%` : ""}</span>`;
    gh.querySelector("b").textContent = gid ? (topicName(gid) || gid) : L("Mövzusuz", "Без темы");
    gh.addEventListener("click", () => { closedT.has(gid) ? closedT.delete(gid) : closedT.add(gid); renderQEditor(); });
    box.appendChild(gh);
    if(closed) return;
    visible.forEach(([q, i]) => {
      shown++;
      const open = openQ.has(q);
      const d = document.createElement("div"); d.className = "qitem" + (open ? " open" : "") + (q.on === false ? " off" : "");
      const pct = q.asked ? Math.round((q.right || 0) / q.asked * 100) : 0;
      const st = q.asked ? `${q.right || 0}/${q.asked} · ${pct}%` : "—";
      const cls = !q.asked ? "" : pct >= 50 ? "good" : "bad";
      d.innerHTML = `<div class="qline">
          <span class="qn">${i + 1}</span>
          <span class="qt"></span>
          ${q.gen ? `<span class="qsrc">${esc(L("məhsul", "товар"))}</span>` : ""}
          <span class="qstat ${cls}">${esc(st)}</span>
          <label class="qon" title="${esc(L("Oyunda", "В игре"))}"><input type="checkbox" data-k="on"></label>
          <button type="button" class="ib" data-edit aria-expanded="${open}">${open ? "▴" : "✏️"}</button>
          <button type="button" class="ib" data-del title="${esc(L("Sualı sil", "Удалить вопрос"))}">🗑</button>
        </div>
        ${open ? `<div class="qbody">
          <div class="qcols">
            <div class="qcol"><b>Русский</b><input data-k="ru.q" placeholder="Вопрос"><input data-k="ru.a" placeholder="Верный ответ"><input data-k="ru.w" placeholder="2 неверных ответа через ;"></div>
            <div class="qcol"><b>Azərbaycanca</b><input data-k="az.q" placeholder="Sual"><input data-k="az.a" placeholder="Düzgün cavab"><input data-k="az.w" placeholder="2 səhv cavab ; ilə"></div>
          </div>
          <div class="qmeta"><label>${esc(L("Mövzu", "Тема"))} <select data-topic>${topics.map(t => `<option value="${esc(t.id)}"${t.id === q.topic ? " selected" : ""}>${esc(bi(t))}</option>`).join("")}<option value=""${!topics.some(t => t.id === q.topic) ? " selected" : ""}>${esc(L("Mövzusuz", "Без темы"))}</option></select></label>
          <input data-k="url" placeholder="${esc(L("Cavabın olduğu ecolife.az keçidi", "Ссылка на ecolife.az, где есть ответ"))}"></div>
        </div>` : ""}`;
      d.querySelector(".qt").textContent = (lang === "az" ? q.az?.q || q.ru?.q : q.ru?.q || q.az?.q) || L("(yeni sual — ✏️ basın)", "(новый вопрос — нажмите ✏️)");
      d.querySelectorAll("[data-k]").forEach(inp => {
        const k = inp.dataset.k, [l, fld] = k.split(".");
        if(k === "on") inp.checked = q.on !== false;
        else if(!fld) inp.value = q[l] || "";
        else inp.value = fld === "w" ? (q[l]?.w || []).join("; ") : (q[l]?.[fld] || "");
        inp.addEventListener(k === "on" ? "change" : "input", () => {
          if(k === "on"){ q.on = inp.checked; d.classList.toggle("off", !inp.checked); }
          else if(!fld) q[l] = inp.value.trim();
          else {
            q[l] = q[l] || {q: "", a: "", w: []};
            q[l][fld] = fld === "w" ? inp.value.split(";").map(x => x.trim()).filter(Boolean) : inp.value.trim();
          }
          markDirty(); updateQN();
        });
      });
      d.querySelector("[data-topic]")?.addEventListener("change", e => { q.topic = e.target.value; markDirty(); renderQEditor(); });
      d.querySelector("[data-edit]").addEventListener("click", () => { open ? openQ.delete(q) : openQ.add(q); renderQEditor(); });
      d.querySelector(".qt").addEventListener("click", () => { open ? openQ.delete(q) : openQ.add(q); renderQEditor(); });
      d.querySelector("[data-del]").addEventListener("click", () => { openQ.delete(q); questions.splice(i, 1); markDirty(); renderQEditor(); });
      box.appendChild(d);
    });
  });
  if(!shown) box.innerHTML = `<div class="empty-note">${esc(f ? L("Heç nə tapılmadı", "Ничего не найдено") : L("Sual yoxdur — əlavə edin və ya yaradın", "Вопросов нет — добавьте или сгенерируйте"))}</div>`;
  $("qFound").textContent = f ? L("Tapıldı: ", "Найдено: ") + shown : "";
  updateQN();
}
const GEN = [
  {f: "k", ru: x => `К какой категории относится ${x.n}?`, az: x => `${x.n} hansı kateqoriyaya aiddir?`, val: (x, l) => CATALOG.cats[x.k]?.[l]},
  {f: "p", ru: x => `Какая мощность у ${x.n}?`, az: x => `${x.n} məhsulunun gücü nə qədərdir?`, val: x => x.p},
  {f: "t", ru: x => `Какая цветовая температура у ${x.n}?`, az: x => `${x.n} məhsulunun rəng temperaturu nədir?`, val: x => x.t},
  {f: "i", ru: x => `Какая степень защиты (IP) у ${x.n}?`, az: x => `${x.n} məhsulunun qorunma dərəcəsi (IP) nədir?`, val: x => x.i},
  {f: "v", ru: x => `Какое напряжение питания у ${x.n}?`, az: x => `${x.n} məhsulunun qidalanma gərginliyi nədir?`, val: x => x.v}
];
function norm(v){ return String(v).toLowerCase().replace(/\s+/g, ""); }
function genOne(tpl, x){
  const ans = tpl.val(x, "ru");
  if(!ans) return null;
  if(tpl.f !== "k" && norm(x.n).includes(norm(ans))) return null; // the name must not give the answer away
  const mains = v => parseInt(String(v), 10) > 60;
  const others = shuffle(CATALOG.items.filter(y => y !== x && tpl.val(y, "ru") && norm(tpl.val(y, "ru")) !== norm(ans)
    && !(tpl.f === "v" && mains(ans) && mains(tpl.val(y, "ru")))));
  const same = others.filter(y => y.k === x.k), pool = [...same, ...others];
  const wrong = [];
  for(const y of pool){ if(wrong.length === 2) break; if(!wrong.some(w => norm(tpl.val(w, "ru")) === norm(tpl.val(y, "ru")))) wrong.push(y); }
  if(wrong.length < 2) return null;
  return {on: true, gen: true, topic: "products", url: "https://ecolife.az/catalog/" + x.s, asked: 0, right: 0,
    ru: {q: tpl.ru(x), a: tpl.val(x, "ru"), w: wrong.map(y => tpl.val(y, "ru"))},
    az: {q: tpl.az(x), a: tpl.val(x, "az"), w: wrong.map(y => tpl.val(y, "az"))}};
}
function generateQuestions(n){
  if(!CATALOG?.items?.length) return [];
  const have = new Set(questions.map(q => q.ru?.q));
  const queues = GEN.map(tpl => ({tpl, items: shuffle(CATALOG.items.filter(x => { const q = genOne(tpl, x); return q && !have.has(q.ru.q); }))}));
  const usedItems = new Set(); const out = [];
  let guard = 0;
  while(out.length < n && queues.some(q => q.items.length) && guard++ < 20000){
    const live = queues.filter(q => q.items.length);
    const Q = live[Math.floor(Math.random() * live.length)];
    const x = Q.items.pop();
    if(usedItems.has(x) && queues.some(q => q.items.some(y => !usedItems.has(y))) && Math.random() < .8) continue;
    const q = genOne(Q.tpl, x);
    if(!q || have.has(q.ru.q)) continue;
    q.id = "g" + Date.now().toString(36) + out.length;
    have.add(q.ru.q); usedItems.add(x); out.push(q);
  }
  return out;
}

/* ---------- win chance (host information only) ---------- */
function comb(n, k){ if(k < 0 || k > n) return 0; let r = 1; for(let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }
function jokerCfg(n){
  let room = 2 * n;
  const list = jokers.map(j => { const c = Math.max(0, Math.min(room, j.count || 0)); room -= c; return {...j, count: c}; }).filter(j => j.count);
  return {list, count: list.reduce((a, j) => a + j.count, 0)};
}
function chance(n, t, jk, bonus){
  const memo = new Map();
  jk = Math.min(jk, 2 * n);
  function f(Lt, JL, D, JD, left){
    if(Lt === 0) return 1;
    if(left <= 0) return 0;
    const key = Lt + "," + JL + "," + D + "," + JD + "," + left;
    if(memo.has(key)) return memo.get(key);
    const tot = Lt + D; let p = 0;
    if(Lt - JL > 0) p += (Lt - JL) / tot * f(Lt - 1, JL, D, JD, left - 1);
    if(JL > 0) p += JL / tot * f(Lt - 1, JL - 1, D, JD, left - 1 + bonus);
    if(D - JD > 0) p += (D - JD) / tot * f(Lt, JL, D - 1, JD, left - 1);
    if(JD > 0) p += JD / tot * f(Lt, JL, D - 1, JD - 1, left - 1 + bonus);
    memo.set(key, p); return p;
  }
  let total = 0;
  for(let jl = Math.max(0, jk - n); jl <= Math.min(jk, n); jl++)
    total += comb(n, jl) * comb(n, jk - jl) / comb(2 * n, jk) * f(n, jl, n, jk - jl, t);
  return total;
}
function chanceAll(n, t, list){
  const kinds = list.filter(j => j.count);
  const total = kinds.reduce((a, j) => a + j.count, 0);
  const movesOnly = kinds.every(j => j.type === "moves" || j.type === "points" || j.type === "gift");
  const vals = new Set(kinds.filter(j => j.type === "moves").map(j => j.value));
  if(!total) return {p: chance(n, t, 0, 0), exact: true};
  if(movesOnly && vals.size <= 1){
    const v = [...vals][0] || 0, cnt = kinds.filter(j => j.type === "moves").reduce((a, j) => a + j.count, 0);
    return {p: chance(n, t, cnt, v), exact: true};
  }
  const runs = 20000; let win = 0;
  const eff = []; kinds.forEach(j => { for(let k = 0; k < j.count; k++) eff.push(j); });
  for(let r = 0; r < runs; r++){
    const deck = shuffle([...Array(n).fill(1), ...Array(n).fill(0)].map(l => ({l, j: null})));
    shuffle(deck.map((_, i) => i)).slice(0, eff.length).forEach((ix, k) => deck[ix].j = eff[k]);
    let left = t, found = 0;
    for(let i = 0; i < deck.length && left > 0 && found < n; i++){
      const c = deck[i]; if(c.gone) continue;
      left--; if(c.l) found++;
      const j = c.j;
      if(j?.type === "moves") left += j.value;
      if(j?.type === "reveal"){ for(let k = i + 1; k < deck.length; k++) if(deck[k].l && !deck[k].gone){ deck[k].gone = true; found++; break; } }
    }
    if(found >= n) win++;
  }
  return {p: win / runs, exact: false};
}
function fmtPct(p){ const v = p * 100; return v === 0 ? "0" : v >= 99.95 ? "100" : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2); }
function updateChance(){
  const box = $("chance"); if(!box) return;
  const lens = [...new Set(S.words.filter(w => WORD_RE.test(w)).map(w => [...w].length))].sort((a, b) => a - b).slice(0, 4);
  if(!lens.length || !(S.tries >= 1)){ box.textContent = ""; return; }
  box.innerHTML = `${esc(L("Təsadüfi kliklərlə qazanma şansı:", "Шанс угадать случайными кликами:"))} ` + lens.map(n => {
    const t = Math.min(S.tries, 2 * n), jc = jokerCfg(n), r = chanceAll(n, t, jc.list);
    return `<b>${r.exact ? "" : "≈"}${fmtPct(r.p)}%</b> <span>(${n} ${esc(L("hərf", "букв"))}, ${t} ${esc(L("gediş", "ходов"))}, ${esc(L("jokerli kart", "джокеров"))}: ${jc.count})</span>`;
  }).join(" · ");
}

/* =====================================================================
   Admin tab: shop items + players
   ===================================================================== */
let adm = null; // {items, players}
function applyAdminLang(){
  const map = {shopH: L("Mağazanın idarəsi", "Управление магазином"),
    shopHint: L("ecolife.az kataloqundan məhsul və ya endirim promokodu əlavə edin, hər birinə balla qiymət qoyun. Dəyişikliklər dərhal saxlanır.", "Добавьте товары из каталога ecolife.az или промокоды на скидку и поставьте каждому цену в баллах. Изменения сохраняются сразу."),
    playersH: L("Oyunçular və ballar", "Игроки и баллы")};
  document.querySelectorAll("[data-a]").forEach(el => el.textContent = map[el.dataset.a] || "");
  $("catSearch").placeholder = L("Kataloq məhsulunu tap: ad və ya artikul", "Найти товар каталога: название или артикул");
  $("addGift").textContent = "+ " + L("Məhsul əlavə et", "Добавить товар");
  $("addPromo").textContent = "+ " + L("Endirim promokodu", "Добавить промокод-скидку");
}
async function loadAdmin(){
  if(!CATALOG){ try { CATALOG = await (await fetch(BASE + "/catalog.json")).json(); } catch(e) { CATALOG = {cats: {}, items: []}; } }
  $("catList").innerHTML = CATALOG.items.map(x => `<option value="${esc(x.n)} · ${esc(x.c)}"></option>`).join("");
  const [a, b] = await Promise.all([api("admin/shop"), api("admin/players")]);
  if(!a.ok || !b.ok){ toast(tr("err")); return; }
  adm = {items: a.data.items, players: b.data.players};
  renderAdmin();
}
function renderAdmin(){ renderAdminShop(); renderAdminPlayers(); }
const shopTimers = {};
function saveItem(it){
  clearTimeout(shopTimers[it.id]);
  shopTimers[it.id] = setTimeout(async () => { const r = await api("admin/shop/" + encodeURIComponent(it.id), {method: "PUT", body: it}); if(!r.ok) toast(L("Xəta: ", "Ошибка: ") + (r.data.error || r.status)); }, 500);
}
function renderAdminShop(){
  const box = $("admShop"); box.innerHTML = "";
  if(!adm.items.length) box.innerHTML = `<div class="empty-note">${esc(L("Mağaza boşdur. Kataloqdan məhsul və ya promokod əlavə edin.", "Магазин пуст. Добавьте товар из каталога или промокод."))}</div>`;
  adm.items.forEach(it => {
    const d = document.createElement("div"); d.className = "arow";
    d.innerHTML = `<span class="ic">${itemIcon(it)}</span>
      <input data-k="ru" placeholder="Название (рус.)"><input data-k="az" placeholder="Ad (az.)">
      <input data-k="points" type="number" min="1" placeholder="${esc(L("Bal", "Баллы"))}" title="${esc(L("Balla qiymət", "Цена в баллах"))}">
      <select data-k="type"><option value="gift">${esc(tr("gift"))}</option><option value="promo">${esc(tr("promo"))}</option></select>
      <input data-k="discount" placeholder="5% / 10 AZN">
      <label><input type="checkbox" data-k="active"> ${esc(L("satışda", "в продаже"))}</label>
      <button type="button" data-del>${esc(L("Sil", "Удалить"))}</button>`;
    d.querySelectorAll("[data-k]").forEach(inp => {
      const k = inp.dataset.k;
      if(k === "active") inp.checked = it.active !== false; else inp.value = it[k] ?? "";
      if(k === "discount") inp.disabled = it.type !== "promo";
      inp.addEventListener(k === "active" || k === "type" ? "change" : "input", () => {
        it[k] = k === "active" ? inp.checked : k === "points" ? Math.max(1, parseInt(inp.value, 10) || 1) : inp.value.trim();
        if(k === "type"){ d.querySelector('[data-k="discount"]').disabled = it.type !== "promo"; d.querySelector(".ic").textContent = itemIcon(it); }
        saveItem(it);
      });
    });
    d.querySelector("[data-del]").addEventListener("click", async () => { await api("admin/shop/" + encodeURIComponent(it.id), {method: "DELETE"}); adm.items = adm.items.filter(x => x !== it); renderAdminShop(); });
    box.appendChild(d);
  });
}
$("addGift").addEventListener("click", async () => {
  const v = $("catSearch").value.trim(); if(!v){ $("catSearch").focus(); return; }
  const x = CATALOG.items.find(x => `${x.n} · ${x.c}` === v) || CATALOG.items.find(x => x.n.toLowerCase().includes(v.toLowerCase()) || x.c.toLowerCase() === v.toLowerCase());
  if(!x){ toast(L("Kataloqda tapılmadı", "Товар не найден в каталоге")); return; }
  const r = await api("admin/shop", {method: "POST", body: {ru: x.n, az: x.n, points: 50, type: "gift", slug: x.s, cat: x.k, active: true}});
  if(!r.ok){ toast(tr("err")); return; }
  adm.items.push(r.data.item); renderAdminShop();
  $("catSearch").value = ""; toast(L("Əlavə olundu: ", "Добавлено: ") + x.n);
});
$("addPromo").addEventListener("click", async () => {
  const r = await api("admin/shop", {method: "POST", body: {ru: "Скидка 5% на заказ на сайте", az: "Saytda sifarişə 5% endirim", points: 30, type: "promo", discount: "5%", active: true}});
  if(r.ok){ adm.items.push(r.data.item); renderAdminShop(); } else toast(tr("err"));
});
function renderAdminPlayers(){
  const box = $("admWallets"); box.innerHTML = "";
  if(!adm.players.length){ box.innerHTML = `<div class="empty-note">${esc(L("Hələ heç kim oynamayıb.", "Пока никто не играл."))}</div>`; return; }
  adm.players.forEach(w => {
    const d = document.createElement("div"); d.className = "wrow";
    d.innerHTML = `<span class="who"><span class="nm"></span><br><span class="mail"></span></span><span>${esc(L("Balans", "Баланс"))} <b class="num">${w.points | 0}</b></span>
      <span class="hint">${esc(L(`qazanılıb ${w.earned | 0} · xərclənib ${w.spent | 0} · bu gün ${w.gamesToday} oyun`, `заработано ${w.earned | 0} · потрачено ${w.spent | 0} · сегодня игр: ${w.gamesToday}`))}</span>
      <span class="adj"><input type="number" placeholder="±${esc(L("bal", "баллы"))}"><button type="button" data-adj>${esc(L("Əlavə et", "Начислить"))}</button></span>
      <button type="button" data-reset>${esc(L("Limiti sıfırla", "Снять ограничения"))}</button><div class="reds"></div>`;
    d.querySelector(".nm").textContent = w.name || "—";
    d.querySelector(".mail").textContent = w.email;
    const reds = d.querySelector(".reds");
    (w.redemptions || []).forEach(r => {
      const rr = document.createElement("div"); rr.className = "coderow";
      rr.innerHTML = `<span class="t"></span><span class="code"></span><span class="tag ${r.status === "issued" ? "done" : ""}">${esc(r.status === "issued" ? L("verilib", "выдан") : L("verilməyi gözləyir", "ждёт выдачи"))}</span>`;
      const kind = r.type === "promo" ? tr("promo") : r.type === "prize" ? tr("mainPrize") : r.type === "jgift" ? tr("forJoker") : tr("gift");
      rr.querySelector(".t").textContent = kind + ": " + itemTitle(r) + (r.discount ? " (" + r.discount + ")" : "") + (r.count > 1 ? " × " + r.count : "") + " · " + r.cost + " " + L("bal", "б.") + " · " + fmtDate(r.at);
      rr.querySelector(".code").textContent = r.code;
      if(r.status !== "issued"){ const b = document.createElement("button"); b.type = "button"; b.textContent = L("Verildi kimi qeyd et", "Отметить выданным");
        b.addEventListener("click", async () => { const x = await api(`admin/redemptions/${encodeURIComponent(r.id)}/issued`, {method: "POST", body: {}}); if(x.ok){ r.status = "issued"; renderAdminPlayers(); } else toast(tr("err")); });
        rr.appendChild(b); }
      reds.appendChild(rr);
    });
    const inp = d.querySelector(".adj input");
    d.querySelector("[data-adj]").addEventListener("click", async () => {
      const n = parseInt(inp.value, 10); if(!n) return;
      const x = await api(`admin/players/${encodeURIComponent(w.id)}/points`, {method: "POST", body: {delta: n}});
      if(x.ok){ w.points = x.data.points; if(n > 0) w.earned += n; renderAdminPlayers(); toast(L("Hazırdır", "Готово")); if(w.email === ME.player.email) refreshMe(); } else toast(tr("err"));
    });
    d.querySelector("[data-reset]").addEventListener("click", async () => {
      const x = await api(`admin/players/${encodeURIComponent(w.id)}/reset-limits`, {method: "POST", body: {}});
      toast(x.ok ? L("Limit sıfırlandı", "Ограничения сняты") : tr("err"));
    });
    box.appendChild(d);
  });
}

boot();
