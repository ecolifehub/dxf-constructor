// D1 schema (created lazily) and settings storage.
import {defaultSettings, cleanWord, WORD_RE, JOKER_TYPES} from "../public/oyun/shared.js";
import {randCode} from "./game.mjs";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT, picture TEXT,
    points INTEGER NOT NULL DEFAULT 0, earned INTEGER NOT NULL DEFAULT 0, spent INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, last_login INTEGER, limit_reset_at INTEGER NOT NULL DEFAULT 0, quiz_seen TEXT NOT NULL DEFAULT '[]')`,
  `CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER,
    state TEXT NOT NULL, status TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, found INTEGER NOT NULL DEFAULT 0,
    length INTEGER NOT NULL, rev TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS games_player ON games(player_id, started_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS games_one_active ON games(player_id) WHERE status = 'active'`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS shop_items (id TEXT PRIMARY KEY, ru TEXT, az TEXT, points INTEGER NOT NULL, type TEXT NOT NULL,
    discount TEXT, slug TEXT, cat TEXT, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS redemptions (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, item TEXT NOT NULL, cost INTEGER NOT NULL,
    code TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'fresh', created_at INTEGER NOT NULL, issued_at INTEGER, game_id TEXT)`,
  `CREATE INDEX IF NOT EXISTS redemptions_player ON redemptions(player_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS question_stats (qid TEXT PRIMARY KEY, asked_n INTEGER NOT NULL DEFAULT 0, right_n INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS adjustments (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, delta INTEGER NOT NULL, admin TEXT, created_at INTEGER NOT NULL)`
];

const ready = new WeakMap();
export function ensureSchema(db){
  let p = ready.get(db);
  if(!p){
    p = db.batch(SCHEMA.map(s => db.prepare(s))).catch(e => { ready.delete(db); throw e; });
    ready.set(db, p);
  }
  return p;
}

/* ---------- settings ---------- */
export const MAX_PHOTO = 1.5 * 1024 * 1024;   // data URL length
export const MAX_SETTINGS = 8 * 1024 * 1024;  // whole PUT body
const MAX_ROW = 1.8 * 1024 * 1024;            // D1 row limit is 2 MB

export async function loadSettings(db){
  const rows = (await db.prepare("SELECT key, json FROM settings WHERE key IN ('game', 'questions')").all()).results || [];
  const d = defaultSettings();
  for(const r of rows){
    try {
      const v = JSON.parse(r.json);
      if(r.key === "game") Object.assign(d, v);
      if(r.key === "questions" && Array.isArray(v)) d.questions = v;
    } catch {}
  }
  return d;
}

class Invalid extends Error { constructor(msg){ super(msg); this.code = "invalid"; this.status = 400; } }
const str = (v, max) => (typeof v === "string" ? v : v == null ? "" : String(v)).trim().slice(0, max);
const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
const id = (v, prefix) => { const s = str(v, 40); return /^[\w-]{1,40}$/.test(s) ? s : prefix + randCode(8).toLowerCase(); };
const httpsUrl = v => { const s = str(v, 300); return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : ""; };

const MEDIA_URL = /^\/oyun\/api\/media\/([a-f0-9]{16,64})$/;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/;

// Photos: "" | an existing media URL | a new data URL (stored in the media table, replaced by its URL).
async function photo(db, v, newMedia, basePath){
  const s = typeof v === "string" ? v : "";
  if(!s) return "";
  const re = new RegExp("^" + basePath.replace(/[/]/g, "\\/") + "\\/api\\/media\\/([a-f0-9]{16,64})$");
  const m1 = re.exec(s) || MEDIA_URL.exec(s);
  if(m1) return `${basePath}/api/media/${m1[1]}`;
  if(s.length > MAX_PHOTO) throw new Invalid("photo_too_large");
  const m = DATA_URL.exec(s);
  if(!m) throw new Invalid("bad_photo");
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  newMedia.set(hash, {mime: m[1], data: m[2]});
  return `${basePath}/api/media/${hash}`;
}

// Validates and normalises the admin's settings; returns {game, questions, media}.
export async function cleanSettings(db, input, basePath){
  if(!input || typeof input !== "object") throw new Invalid("bad_body");
  const media = new Map();
  const words = [...new Set((Array.isArray(input.words) ? input.words : []).map(cleanWord).filter(Boolean))];
  if(!words.length) throw new Invalid("no_words");
  if(words.length > 100) throw new Invalid("too_many_words");
  const bad = words.find(w => !WORD_RE.test(w));
  if(bad) throw new Invalid("bad_word:" + bad);
  const tries = int(input.tries, 1, 24, 7);
  const p = input.prize || {};
  const prize = {ru: str(p.ru, 200), az: str(p.az, 200), photo: await photo(db, p.photo, media, basePath)};
  if(!Array.isArray(input.jokers) || input.jokers.length > 20) throw new Invalid("bad_jokers");
  const jokers = [];
  for(const j of input.jokers){
    const type = JOKER_TYPES.includes(j?.type) ? j.type : "moves";
    const o = {id: id(j.id, "j"), ru: str(j.ru, 60), az: str(j.az, 60), count: int(j.count, 0, 24, 1), type, value: int(j.value, 0, 100, 0)};
    if(type === "gift"){ o.giftRu = str(j.giftRu, 120); o.giftAz = str(j.giftAz, 120); o.photo = await photo(db, j.photo, media, basePath); }
    if(jokers.some(x => x.id === o.id)) o.id = "j" + randCode(8).toLowerCase();
    jokers.push(o);
  }
  if(!Array.isArray(input.topics) || input.topics.length > 50) throw new Invalid("bad_topics");
  const topics = input.topics.map(t => ({id: id(t?.id, "t"), ru: str(t?.ru, 60), az: str(t?.az, 60), on: t?.on !== false}));
  if(!Array.isArray(input.questions) || input.questions.length > 3000) throw new Invalid("bad_questions");
  const seen = new Set();
  const questions = input.questions.map(q => {
    const lang = l => ({q: str(q?.[l]?.q, 300), a: str(q?.[l]?.a, 200),
      w: (Array.isArray(q?.[l]?.w) ? q[l].w : []).map(x => str(x, 200)).filter(Boolean).slice(0, 5)});
    let qid = id(q?.id, "q");
    if(seen.has(qid)) qid = "q" + randCode(8).toLowerCase();
    seen.add(qid);
    const o = {id: qid, topic: str(q?.topic, 40), url: httpsUrl(q?.url), on: q?.on !== false, ru: lang("ru"), az: lang("az")};
    if(q?.gen) o.gen = true;
    return o;
  });
  const game = {words, tries, prize, jokers, quiz: !!input.quiz, topics,
    maxPerDay: int(input.maxPerDay, 1, 50, 3), gapHours: Math.max(0, Math.min(168, Number(input.gapHours) || 0))};
  const gj = JSON.stringify(game), qj = JSON.stringify(questions);
  if(gj.length > MAX_ROW) throw new Invalid("settings_too_large");
  if(qj.length > MAX_ROW) throw new Invalid("questions_too_large");
  return {game, questions, media, gj, qj};
}

export async function saveSettings(db, cleaned, now){
  const {game, media, gj, qj} = cleaned;
  const stmts = [];
  for(const [hash, m] of media) stmts.push(db.prepare("INSERT OR IGNORE INTO media (id, mime, data, created_at) VALUES (?, ?, ?, ?)").bind(hash, m.mime, m.data, now));
  stmts.push(db.prepare("INSERT INTO settings (key, json, updated_at) VALUES ('game', ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at").bind(gj, now));
  stmts.push(db.prepare("INSERT INTO settings (key, json, updated_at) VALUES ('questions', ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at").bind(qj, now));
  await db.batch(stmts);
  // remove photos that are no longer referenced by settings or by any active game
  const used = new Set();
  const collect = s => { for(const m of String(s).matchAll(/\/api\/media\/([a-f0-9]{16,64})/g)) used.add(m[1]); };
  collect(JSON.stringify(game));
  const active = (await db.prepare("SELECT state FROM games WHERE status = 'active'").all()).results || [];
  active.forEach(r => collect(r.state));
  const prizeRows = (await db.prepare("SELECT item FROM redemptions").all()).results || [];
  prizeRows.forEach(r => collect(r.item));
  const all = (await db.prepare("SELECT id FROM media").all()).results || [];
  const drop = all.map(r => r.id).filter(x => !used.has(x));
  if(drop.length) await db.batch(drop.map(x => db.prepare("DELETE FROM media WHERE id = ?").bind(x)));
}
