// Test helpers: an in-memory D1 (node:sqlite), a fake env and a request helper.
import {DatabaseSync} from "node:sqlite";
import worker from "../worker/index.mjs";

class Stmt {
  constructor(db, sql, args = []){ this.db = db; this.sql = sql; this.args = args; }
  bind(...args){ return new Stmt(this.db, this.sql, args.map(a => a === undefined ? null : typeof a === "boolean" ? (a ? 1 : 0) : a)); }
  _run(){
    const st = this.db.sqlite.prepare(this.sql);
    if(/^\s*(SELECT|WITH)/i.test(this.sql) || /\bRETURNING\b/i.test(this.sql)) return {results: st.all(...this.args).map(r => ({...r})), meta: {changes: 0}};
    const r = st.run(...this.args);
    return {results: [], meta: {changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid)}};
  }
  async first(){ await tick(); const r = this._run().results; return r[0] ?? null; }
  async all(){ await tick(); return this._run(); }
  async run(){ await tick(); return this._run(); }
}
const tick = () => new Promise(r => setImmediate(r));

export class FakeD1 {
  constructor(){ this.sqlite = new DatabaseSync(":memory:"); }
  prepare(sql){ return new Stmt(this, sql); }
  async batch(stmts){
    await tick();
    this.sqlite.exec("BEGIN");
    try { const out = stmts.map(s => s._run()); this.sqlite.exec("COMMIT"); return out; }
    catch(e){ this.sqlite.exec("ROLLBACK"); throw e; }
  }
  async exec(sql){ this.sqlite.exec(sql); return {count: 1}; }
}

export function makeEnv(over = {}){
  let clock = Date.UTC(2026, 10, 30, 6, 0, 0); // 10:00 in Baku
  const env = {
    DB: new FakeD1(), SESSION_SECRET: "test-secret-123", ADMIN_EMAILS: "Boss@Example.com, other@example.com",
    GOOGLE_CLIENT_ID: "client-1.apps.googleusercontent.com", BASE_PATH: "/oyun", TEST_LOGIN_KEY: "k3y",
    __now: () => clock, ...over
  };
  env.setNow = t => { clock = t; };
  env.advance = ms => { clock += ms; };
  env.now = () => clock;
  return env;
}

export const BASE = "https://game.test/oyun";

export async function call(env, method, path, {body, cookie, headers = {}} = {}){
  const h = {...headers};
  if(cookie) h.cookie = cookie;
  if(body !== undefined){ h["content-type"] = h["content-type"] || "application/json"; }
  const res = await worker.fetch(new Request(BASE + path, {method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)}), env, {});
  const text = await res.text();
  let data = null; try { data = JSON.parse(text); } catch { data = text; }
  return {status: res.status, data, text, headers: res.headers, cookie: (res.headers.get("set-cookie") || "").split(";")[0]};
}

export async function loginAs(env, email, name = "Test"){
  const r = await call(env, "POST", "/api/auth/test", {body: {key: env.TEST_LOGIN_KEY, email, name}});
  if(r.status !== 200) throw new Error("login failed " + r.status + " " + r.text);
  return r.cookie;
}

// Admin sets a known word and simple settings for deterministic tests.
export async function setSettings(env, cookie, patch){
  const cur = (await call(env, "GET", "/api/admin/settings", {cookie})).data;
  const r = await call(env, "PUT", "/api/admin/settings", {cookie, body: {...cur, ...patch}});
  if(r.status !== 200) throw new Error("settings failed " + r.status + " " + r.text);
  return r;
}

// Reads the hidden game state straight from the DB (tests only), to know where the letters are.
export async function secretState(env, gameId){
  const row = await env.DB.prepare("SELECT state FROM games WHERE id = ?").bind(gameId).first();
  return JSON.parse(row.state);
}
