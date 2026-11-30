// Ecolife Game Worker: "Sözü tap" prize game under /oyun (Google login, D1, server-authoritative game).
import {COOKIE, signSession, verifySession, sessionCookie, clearCookie, readCookie, safeEqual, verifyGoogleIdToken} from "./auth.mjs";
import {ensureSchema, loadSettings, cleanSettings, saveSettings, MAX_SETTINGS} from "./db.mjs";
import {newState, flip, startQuiz, answerQuiz, chooseAfterQuiz, publicGame, GameError, randCode, shuffle} from "./game.mjs";
import {usableQuestions} from "../public/oyun/shared.js";

const DAY = 86400e3, HOUR = 3600e3;
const BAKU = 4 * HOUR; // Asia/Baku, UTC+4, no DST
const ABANDON_AFTER = DAY; // an active game untouched for a day is closed as lost

class HttpError extends Error { constructor(status, code, extra){ super(code); this.status = status; this.code = code; this.extra = extra; } }

const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {status,
  headers: {"content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers}});

export function bakuDayStart(now){ return Math.floor((now + BAKU) / DAY) * DAY - BAKU; }

function adminSet(env){ return new Set(String(env.ADMIN_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)); }
const isAdminEmail = (env, email) => adminSet(env).has(String(email || "").toLowerCase());

async function readJson(req, max = 64 * 1024){
  const ct = req.headers.get("content-type") || "";
  if(!/^application\/json\b/i.test(ct)) throw new HttpError(415, "json_required");
  const len = +req.headers.get("content-length") || 0;
  if(len > max) throw new HttpError(413, "too_large");
  const text = await req.text();
  if(text.length > max) throw new HttpError(413, "too_large");
  try { return text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, "bad_json"); }
}

export default {
  async fetch(req, env, ctx){
    try { return await handle(req, env, ctx); }
    catch(e){
      if(e instanceof HttpError) return json({error: e.code, ...(e.extra || {})}, e.status);
      if(e instanceof GameError || e?.code === "invalid") return json({error: e.code === "invalid" ? e.message : e.code}, e.status || 400);
      console.error("worker error", e?.stack || e);
      return json({error: "server_error"}, 500);
    }
  }
};

async function handle(req, env){
  const url = new URL(req.url);
  const base = (env.BASE_PATH || "/oyun").replace(/\/+$/, "");
  const path = url.pathname;
  if(path === "/" ) return Response.redirect(new URL(base + "/", url).toString(), 302);
  if(path !== base && !path.startsWith(base + "/")) return new Response("Not found", {status: 404});
  if(!env.SESSION_SECRET) return new Response("Oyun hələ qurulmayıb: SESSION_SECRET secret-i yoxdur. / Игра не настроена: нет секрета SESSION_SECRET.", {status: 503, headers: {"content-type": "text/plain; charset=utf-8"}});
  if(path === base) return Response.redirect(new URL(base + "/", url).toString(), 302);
  if(path.startsWith(base + "/api/")) return api(req, env, url, path.slice(base.length + 5), base);
  // static files (the page itself decides between the login screen and the game via /api/me)
  if(!env.ASSETS) return new Response("Not found", {status: 404});
  const res = await env.ASSETS.fetch(req);
  const out = new Response(res.body, res);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  if((out.headers.get("content-type") || "").includes("text/html")){
    out.headers.set("cross-origin-opener-policy", "same-origin-allow-popups"); // Google sign-in popup
    out.headers.set("cache-control", "no-cache");
  }
  return out;
}

const now = env => typeof env.__now === "function" ? env.__now() : Date.now();

async function api(req, env, url, route, base){
  const m = req.method;
  await ensureSchema(env.DB);
  const t = now(env);

  /* ---------- public ---------- */
  if(route === "config" && m === "GET"){
    const st = await loadSettings(env.DB);
    return json({googleClientId: env.GOOGLE_CLIENT_ID || "", maxPerDay: st.maxPerDay, gapHours: st.gapHours});
  }
  if(route === "auth/google" && m === "POST"){
    const body = await readJson(req);
    let p;
    try { p = await verifyGoogleIdToken(body.credential, env.GOOGLE_CLIENT_ID, t); }
    catch(e){ return json({error: "bad_token", reason: e.message}, 401); }
    return login(env, base, {sub: "g:" + p.sub, email: String(p.email).toLowerCase(), name: p.name || p.email, picture: p.picture || ""}, t);
  }
  if(route === "auth/test" && m === "POST"){
    if(!env.TEST_LOGIN_KEY) return json({error: "not_found"}, 404);
    const body = await readJson(req);
    if(!(await safeEqual(String(body.key || ""), String(env.TEST_LOGIN_KEY)))) return json({error: "bad_key"}, 403);
    const email = String(body.email || "").trim().toLowerCase();
    if(!/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email)) return json({error: "bad_email"}, 400);
    return login(env, base, {sub: "test:" + email, email, name: String(body.name || email).slice(0, 80), picture: ""}, t);
  }
  if(route === "auth/logout" && m === "POST") return json({ok: true}, 200, {"set-cookie": clearCookie(base)});

  /* ---------- logged in ---------- */
  const sess = await verifySession(readCookie(req, COOKIE), env.SESSION_SECRET, t);
  if(!sess) return json({error: "unauthorized"}, 401);
  const player = await env.DB.prepare("SELECT * FROM players WHERE id = ?").bind(sess.sub).first();
  if(!player) return json({error: "unauthorized"}, 401, {"set-cookie": clearCookie(base)});
  const admin = isAdminEmail(env, player.email);
  const ctx = {env, db: env.DB, player, admin, t, base};

  if(m === "GET" && route.startsWith("media/")) return media(ctx, route.slice(6));
  if(route === "me" && m === "GET") return json(await me(ctx));
  if(route === "game/start" && m === "POST"){ await readJson(req); return gameStart(ctx); }
  if(route === "game/flip" && m === "POST") return gameFlip(ctx, await readJson(req));
  if(route === "game/quiz" && m === "POST") return gameQuiz(ctx, await readJson(req));
  if(route === "game/quiz-choice" && m === "POST") return gameChoice(ctx, await readJson(req));
  if(route === "shop" && m === "GET") return json({items: await shopItems(ctx.db, true), points: player.points});
  if(route === "shop/redeem" && m === "POST") return redeem(ctx, await readJson(req));
  if(route === "cabinet" && m === "GET") return json(await cabinet(ctx));

  if(route.startsWith("admin/")){
    if(!admin) return json({error: "forbidden"}, 403);
    return adminApi(ctx, req, m, route.slice(6));
  }
  return json({error: "not_found"}, 404);
}

async function login(env, base, u, t){
  await env.DB.prepare(`INSERT INTO players (id, email, name, picture, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture, last_login = excluded.last_login`)
    .bind(u.sub, u.email, String(u.name).slice(0, 80), /^https:\/\//.test(u.picture) ? u.picture.slice(0, 500) : "", t, t).run();
  const cookie = await signSession(u.sub, env.SESSION_SECRET, t);
  return json({ok: true, isAdmin: isAdminEmail(env, u.email)}, 200, {"set-cookie": sessionCookie(cookie, base)});
}

async function media(ctx, id){
  if(!/^[a-f0-9]{16,64}$/.test(id)) return json({error: "not_found"}, 404);
  const r = await ctx.db.prepare("SELECT mime, data FROM media WHERE id = ?").bind(id).first();
  if(!r) return json({error: "not_found"}, 404);
  const bin = atob(r.data), bytes = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {headers: {"content-type": r.mime, "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff"}});
}

/* ---------- limits ---------- */
async function limits(ctx, settings){
  const {db, player, t, admin} = ctx;
  const reset = player.limit_reset_at || 0, day = bakuDayStart(t);
  const since = Math.max(day, reset);
  const cnt = await db.prepare("SELECT COUNT(*) AS n FROM games WHERE player_id = ? AND started_at >= ?").bind(player.id, since).first();
  const last = await db.prepare(`SELECT COALESCE(ended_at, started_at) AS fin FROM games WHERE player_id = ? AND status != 'active'
    AND COALESCE(ended_at, started_at) >= ? ORDER BY fin DESC LIMIT 1`).bind(player.id, reset).first();
  const maxPerDay = settings.maxPerDay, gapHours = settings.gapHours;
  const gamesToday = cnt?.n || 0;
  let next = 0, reason = null;
  if(gamesToday >= maxPerDay){ next = day + DAY; reason = "daily"; }
  const gapEnd = last ? last.fin + gapHours * HOUR : 0;
  if(gapEnd > t && gapEnd > next){ next = gapEnd; reason = reason || "gap"; }
  return {gamesToday, maxPerDay, gapHours, left: Math.max(0, maxPerDay - gamesToday), nextAllowedAt: next || null,
    reason: next ? reason : null, exempt: admin, canStart: admin || !next};
}

async function activeGame(ctx){
  const {db, player, t} = ctx;
  const row = await db.prepare("SELECT * FROM games WHERE player_id = ? AND status = 'active'").bind(player.id).first();
  if(!row) return null;
  if(t - row.started_at > ABANDON_AFTER){
    const s = JSON.parse(row.state); s.abandoned = true; s.quiz = null;
    await db.prepare("UPDATE games SET status = 'lost', state = ?, rev = ? WHERE id = ? AND status = 'active'").bind(JSON.stringify(s), randCode(16), row.id).run();
    return null;
  }
  return row;
}

function publicInfo(settings){
  return {
    prize: settings.prize,
    gifts: settings.jokers.filter(j => j.type === "gift" && j.count > 0).map(j => ({id: j.id, ru: j.ru, az: j.az, giftRu: j.giftRu || "", giftAz: j.giftAz || "", photo: j.photo || ""})),
    quiz: !!settings.quiz
  };
}

async function me(ctx){
  const settings = await loadSettings(ctx.db);
  const row = await activeGame(ctx);
  const p = ctx.player;
  return {
    player: {name: p.name, email: p.email, picture: p.picture, isAdmin: ctx.admin},
    points: p.points, earned: p.earned, spent: p.spent,
    limits: await limits(ctx, settings),
    game: row ? publicGame(row, JSON.parse(row.state), settings.topics) : null,
    info: publicInfo(settings)
  };
}

/* ---------- game ---------- */
async function gameStart(ctx){
  const {db, player, t} = ctx;
  const settings = await loadSettings(db);
  const existing = await activeGame(ctx);
  if(existing) return json({game: publicGame(existing, JSON.parse(existing.state), settings.topics), resumed: true});
  const lim = await limits(ctx, settings);
  if(!lim.canStart) return json({error: "limit", reason: lim.reason, nextAllowedAt: lim.nextAllowedAt, limits: lim}, 429);
  const word = settings.words[Math.floor(Math.random() * settings.words.length)];
  const s = newState({word, tries: settings.tries, jokers: settings.jokers, prize: settings.prize, quiz: settings.quiz});
  const id = crypto.randomUUID();
  try {
    await db.prepare("INSERT INTO games (id, player_id, started_at, state, status, points, found, length, rev) VALUES (?, ?, ?, ?, 'active', 0, 0, ?, ?)")
      .bind(id, player.id, t, JSON.stringify(s), s.word.length, randCode(16)).run();
  } catch(e){
    const again = await activeGame(ctx); // another tab started a game at the same moment
    if(again) return json({game: publicGame(again, JSON.parse(again.state), settings.topics), resumed: true});
    throw e;
  }
  const row = {id, status: "active", points: 0};
  return json({game: publicGame(row, s, settings.topics), limits: await limits(ctx, settings)});
}

async function loadGame(ctx, gameId){
  if(typeof gameId !== "string" || gameId.length > 64) throw new HttpError(400, "bad_game");
  const row = await ctx.db.prepare("SELECT * FROM games WHERE id = ? AND player_id = ?").bind(gameId, ctx.player.id).first();
  if(!row) throw new HttpError(404, "no_game");
  if(row.status !== "active") throw new HttpError(409, "game_over");
  return row;
}

// Saves the new state atomically: only if nobody else changed the game since we read it (rev),
// and the player's points move in the same transaction.
async function commit(ctx, row, s, status, delta, extra = []){
  const {db, player, t} = ctx;
  const rev = randCode(16);
  const guard = "EXISTS (SELECT 1 FROM games WHERE id = ? AND rev = ?)";
  const stmts = [
    db.prepare("UPDATE games SET state = ?, status = ?, ended_at = ?, points = ?, found = ?, rev = ? WHERE id = ? AND rev = ? AND status = 'active'")
      .bind(JSON.stringify(s), status, status === "active" ? null : t, s.points, s.found, rev, row.id, row.rev),
    db.prepare(`UPDATE players SET points = points + ?, earned = earned + ? WHERE id = ? AND ${guard}`).bind(delta, delta, player.id, row.id, rev),
    ...extra.map(([sql, args]) => db.prepare(sql.replace("{GUARD}", guard)).bind(...args, row.id, rev))
  ];
  const res = await db.batch(stmts);
  if(!res[0]?.meta?.changes) throw new HttpError(409, "conflict");
  const p = await db.prepare("SELECT points FROM players WHERE id = ?").bind(player.id).first();
  return p?.points ?? 0;
}

function pickQuestion(ctx, settings){
  const all = usableQuestions(settings.questions, settings.topics);
  if(!all.length) return null;
  let seen = []; try { seen = JSON.parse(ctx.player.quiz_seen || "[]"); } catch {}
  let fresh = all.filter(q => !seen.includes(q.id));
  if(!fresh.length){ seen = []; fresh = all; }
  const q = shuffle(fresh.slice())[0];
  seen.push(q.id);
  return {q, seen: seen.slice(-3000)};
}

function prizeRows(ctx, row, s){
  const out = [], t = ctx.t;
  const ins = "INSERT INTO redemptions (id, player_id, item, cost, code, status, created_at, game_id) SELECT ?, ?, ?, 0, ?, 'fresh', ?, ? WHERE {GUARD}";
  out.push([ins, [crypto.randomUUID(), ctx.player.id, JSON.stringify({type: "prize", ru: s.prize.ru, az: s.prize.az, photo: s.prize.photo || "", word: s.word.join("")}), "WIN-" + randCode(6), t, row.id]]);
  for(const j of s.jokers.filter(j => j.type === "gift" && s.gifts[j.id])){
    out.push([ins, [crypto.randomUUID(), ctx.player.id, JSON.stringify({type: "jgift", ru: j.giftRu || j.ru, az: j.giftAz || j.az, photo: j.photo || "", count: s.gifts[j.id]}), "GIFT-" + randCode(6), t, row.id]]);
  }
  return out;
}

async function finishResponse(ctx, row, s, status, delta, extra, more = {}){
  const settings = more.settings;
  const points = await commit(ctx, row, s, status, delta, extra);
  const out = {...more.body, game: publicGame({...row, status, points: s.points}, s, settings.topics), playerPoints: points, delta};
  return json(out);
}

async function gameFlip(ctx, body){
  const row = await loadGame(ctx, body.gameId);
  const settings = await loadSettings(ctx.db);
  const s = JSON.parse(row.state);
  const pick = s.quizEnabled && !s.quizUsed ? pickQuestion(ctx, settings) : null;
  const r = flip(s, body.index, {canQuiz: !!pick});
  const extra = [];
  let status = "active";
  if(r.next === "won"){ status = "won"; extra.push(...prizeRows(ctx, row, s)); }
  else if(r.next === "lost") status = "lost";
  else if(r.next === "quiz"){
    startQuiz(s, pick.q);
    extra.push(["UPDATE players SET quiz_seen = ? WHERE id = ? AND {GUARD}", [JSON.stringify(pick.seen), ctx.player.id]]);
  }
  return finishResponse(ctx, row, s, status, r.pts, extra, {settings, body: {events: r.events, next: r.next}});
}

async function gameQuiz(ctx, body){
  const row = await loadGame(ctx, body.gameId);
  const settings = await loadSettings(ctx.db);
  const s = JSON.parse(row.state);
  const r = answerQuiz(s, body.option);
  const status = r.next === "lost" ? "lost" : "active";
  const extra = [["INSERT INTO question_stats (qid, asked_n, right_n) SELECT ?, 1, ? WHERE {GUARD} ON CONFLICT(qid) DO UPDATE SET asked_n = asked_n + 1, right_n = right_n + excluded.right_n",
    [r.qid, r.right ? 1 : 0]]];
  return finishResponse(ctx, row, s, status, 0, extra, {settings, body: {right: r.right, correctIndex: r.correctIndex, next: r.next}});
}

async function gameChoice(ctx, body){
  const row = await loadGame(ctx, body.gameId);
  const settings = await loadSettings(ctx.db);
  const s = JSON.parse(row.state);
  const c = chooseAfterQuiz(s, body.choice);
  return finishResponse(ctx, row, s, "active", 0, [], {settings, body: {choice: c}});
}

/* ---------- shop & cabinet ---------- */
const itemOut = r => ({id: r.id, ru: r.ru, az: r.az, points: r.points, type: r.type, discount: r.discount || "", slug: r.slug || "", cat: r.cat || "", active: !!r.active});
async function shopItems(db, activeOnly){
  const rows = (await db.prepare(`SELECT * FROM shop_items ${activeOnly ? "WHERE active = 1" : ""} ORDER BY points, created_at`).all()).results || [];
  return rows.map(itemOut);
}

async function redeem(ctx, body){
  const {db, player, t} = ctx;
  if(typeof body.itemId !== "string") throw new HttpError(400, "bad_item");
  const it = await db.prepare("SELECT * FROM shop_items WHERE id = ? AND active = 1").bind(body.itemId).first();
  if(!it) throw new HttpError(404, "no_item");
  const cost = it.points;
  // atomic: never lets the balance go below zero, even with two requests at once
  const r = await db.prepare("UPDATE players SET points = points - ?, spent = spent + ? WHERE id = ? AND points >= ?").bind(cost, cost, player.id, cost).run();
  if(!r.meta?.changes) throw new HttpError(409, "not_enough");
  const code = it.type === "promo" ? "ECO" + String(it.discount || "").replace(/[^0-9]/g, "").slice(0, 4) + "-" + randCode(5) : "GIFT-" + randCode(6);
  const id = crypto.randomUUID();
  const item = {type: it.type, itemId: it.id, ru: it.ru, az: it.az, discount: it.discount || "", slug: it.slug || ""};
  try {
    await db.prepare("INSERT INTO redemptions (id, player_id, item, cost, code, status, created_at) VALUES (?, ?, ?, ?, ?, 'fresh', ?)")
      .bind(id, player.id, JSON.stringify(item), cost, code, t).run();
  } catch(e){
    await db.prepare("UPDATE players SET points = points + ?, spent = spent - ? WHERE id = ?").bind(cost, cost, player.id).run();
    throw e;
  }
  const p = await db.prepare("SELECT points FROM players WHERE id = ?").bind(player.id).first();
  return json({ok: true, redemption: {id, ...item, cost, code, status: "fresh", at: t}, points: p.points});
}

const redOut = r => { let item = {}; try { item = JSON.parse(r.item); } catch {} return {id: r.id, ...item, cost: r.cost, code: r.code, status: r.status, at: r.created_at, issuedAt: r.issued_at || null}; };

async function cabinet(ctx){
  const {db, player} = ctx;
  const games = (await db.prepare("SELECT id, started_at, ended_at, status, points, found, length FROM games WHERE player_id = ? AND status != 'active' ORDER BY started_at DESC LIMIT 30").bind(player.id).all()).results || [];
  const reds = (await db.prepare("SELECT * FROM redemptions WHERE player_id = ? ORDER BY created_at DESC LIMIT 200").bind(player.id).all()).results || [];
  return {points: player.points, earned: player.earned, spent: player.spent,
    games: games.map(g => ({id: g.id, at: g.ended_at || g.started_at, won: g.status === "won", found: g.found, total: g.length, pts: g.points})),
    redemptions: reds.map(redOut)};
}

/* ---------- admin ---------- */
function cleanItem(b){
  const s = (v, n) => (typeof v === "string" ? v : "").trim().slice(0, n);
  const type = b.type === "promo" ? "promo" : "gift";
  const points = Math.round(Number(b.points));
  if(!(points >= 1 && points <= 1e6)) throw new HttpError(400, "bad_points");
  return {ru: s(b.ru, 200), az: s(b.az, 200), points, type, discount: type === "promo" ? s(b.discount, 30) : "",
    slug: /^[\w-]{1,120}$/.test(b.slug || "") ? b.slug : "", cat: /^[\w-]{1,60}$/.test(b.cat || "") ? b.cat : "", active: b.active === false ? 0 : 1};
}

async function adminApi(ctx, req, m, route){
  const {db, t} = ctx;
  if(route === "settings" && m === "GET"){
    const s = await loadSettings(db);
    const stats = (await db.prepare("SELECT * FROM question_stats").all()).results || [];
    const by = Object.fromEntries(stats.map(r => [r.qid, r]));
    s.questions = s.questions.map(q => ({...q, asked: by[q.id]?.asked_n || 0, right: by[q.id]?.right_n || 0}));
    return json(s);
  }
  if(route === "settings" && m === "PUT"){
    const body = await readJson(req, MAX_SETTINGS);
    const cleaned = await cleanSettings(db, body, ctx.base);
    await saveSettings(db, cleaned, t);
    return json({ok: true});
  }
  if(route === "shop" && m === "GET") return json({items: await shopItems(db, false)});
  if(route === "shop" && m === "POST"){
    const it = cleanItem(await readJson(req));
    const id = (it.type === "promo" ? "p-" : "g-") + randCode(8).toLowerCase();
    await db.prepare("INSERT INTO shop_items (id, ru, az, points, type, discount, slug, cat, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, it.ru, it.az, it.points, it.type, it.discount, it.slug, it.cat, it.active, t).run();
    return json({ok: true, item: {id, ...it, active: !!it.active}});
  }
  let mm = /^shop\/([\w-]{1,40})$/.exec(route);
  if(mm && m === "PUT"){
    const it = cleanItem(await readJson(req));
    const r = await db.prepare("UPDATE shop_items SET ru = ?, az = ?, points = ?, type = ?, discount = ?, slug = ?, cat = ?, active = ? WHERE id = ?")
      .bind(it.ru, it.az, it.points, it.type, it.discount, it.slug, it.cat, it.active, mm[1]).run();
    if(!r.meta?.changes) throw new HttpError(404, "no_item");
    return json({ok: true});
  }
  if(mm && m === "DELETE"){
    await db.prepare("DELETE FROM shop_items WHERE id = ?").bind(mm[1]).run();
    return json({ok: true});
  }
  if(route === "players" && m === "GET"){
    const players = (await db.prepare("SELECT id, email, name, picture, points, earned, spent, created_at, last_login, limit_reset_at FROM players ORDER BY points DESC, last_login DESC LIMIT 1000").all()).results || [];
    const reds = (await db.prepare("SELECT * FROM redemptions ORDER BY created_at DESC LIMIT 3000").all()).results || [];
    const since = bakuDayStart(t);
    const today = (await db.prepare("SELECT player_id, COUNT(*) AS n FROM games WHERE started_at >= ? GROUP BY player_id").bind(since).all()).results || [];
    const todayBy = Object.fromEntries(today.map(r => [r.player_id, r.n]));
    const redBy = {};
    reds.forEach(r => (redBy[r.player_id] = redBy[r.player_id] || []).push(redOut(r)));
    return json({players: players.map(p => ({...p, gamesToday: todayBy[p.id] || 0, redemptions: redBy[p.id] || []}))});
  }
  mm = /^players\/([^/]{1,200})\/(points|reset-limits)$/.exec(route);
  if(mm && m === "POST"){
    const pid = decodeURIComponent(mm[1]);
    const body = await readJson(req);
    if(mm[2] === "points"){
      const d = Math.round(Number(body.delta));
      if(!d || Math.abs(d) > 1e6) throw new HttpError(400, "bad_delta");
      const r = await db.prepare("UPDATE players SET points = MAX(0, points + ?), earned = earned + MAX(0, ?) WHERE id = ?").bind(d, d, pid).run();
      if(!r.meta?.changes) throw new HttpError(404, "no_player");
      await db.prepare("INSERT INTO adjustments (id, player_id, delta, admin, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), pid, d, ctx.player.email, t).run();
    } else {
      const r = await db.prepare("UPDATE players SET limit_reset_at = ? WHERE id = ?").bind(t, pid).run();
      if(!r.meta?.changes) throw new HttpError(404, "no_player");
    }
    const p = await db.prepare("SELECT points FROM players WHERE id = ?").bind(pid).first();
    return json({ok: true, points: p?.points ?? 0});
  }
  mm = /^redemptions\/([\w-]{1,64})\/issued$/.exec(route);
  if(mm && m === "POST"){
    await readJson(req);
    const r = await db.prepare("UPDATE redemptions SET status = 'issued', issued_at = ? WHERE id = ?").bind(t, mm[1]).run();
    if(!r.meta?.changes) throw new HttpError(404, "no_redemption");
    return json({ok: true});
  }
  return json({error: "not_found"}, 404);
}
