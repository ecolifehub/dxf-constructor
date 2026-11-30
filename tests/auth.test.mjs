import test from "node:test";
import assert from "node:assert/strict";
import {makeEnv, call, loginAs} from "./helpers.mjs";
import {signSession, verifySession, verifyGoogleIdToken, resetJwksCache, b64url, JWKS_URL} from "../worker/auth.mjs";

const enc = new TextEncoder();

test("session cookie: sign, verify, tamper, expiry, wrong secret", async () => {
  const now = Date.now();
  const v = await signSession("g:123", "s1", now);
  assert.equal((await verifySession(v, "s1", now)).sub, "g:123");
  assert.equal(await verifySession(v, "s2", now), null);
  const [body, sig] = v.split(".");
  const forged = b64url(enc.encode(JSON.stringify({sub: "g:999", exp: 9999999999}))) + "." + sig;
  assert.equal(await verifySession(forged, "s1", now), null);
  assert.equal(await verifySession(body, "s1", now), null);
  assert.equal(await verifySession(v, "s1", now + 31 * 86400e3), null);
  assert.equal(await verifySession("", "s1", now), null);
});

/* ---------- Google ID token with a locally generated RSA key and a mocked JWKS ---------- */
const kp = await crypto.subtle.generateKey({name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"}, true, ["sign", "verify"]);
const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
const other = await crypto.subtle.generateKey({name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256"}, true, ["sign", "verify"]);
const CLIENT = "client-1.apps.googleusercontent.com";

async function token(payload, {kid = "k1", key = kp.privateKey} = {}){
  const h = b64url(enc.encode(JSON.stringify({alg: "RS256", kid, typ: "JWT"})));
  const p = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(h + "." + p));
  return h + "." + p + "." + b64url(sig);
}
const good = (over = {}) => ({iss: "https://accounts.google.com", aud: CLIENT, sub: "1001", email: "Player@Gmail.com", email_verified: true,
  name: "Player One", picture: "https://lh3.googleusercontent.com/a/x", exp: Math.floor(Date.now() / 1000) + 600, ...over});

let jwksCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, ...rest) => {
  if(String(url) === JWKS_URL){ jwksCalls++; return new Response(JSON.stringify({keys: [{...pub, kid: "k1", alg: "RS256", use: "sig"}]}), {headers: {"cache-control": "public, max-age=3600"}}); }
  return realFetch(url, ...rest);
};

test("google token: valid, wrong aud, expired, wrong iss, bad signature, unverified email, unknown kid", async () => {
  resetJwksCache(); jwksCalls = 0;
  const p = await verifyGoogleIdToken(await token(good()), CLIENT);
  assert.equal(p.sub, "1001");
  assert.equal((await verifyGoogleIdToken(await token(good({iss: "accounts.google.com"})), CLIENT)).sub, "1001");
  assert.equal(jwksCalls, 1, "JWKS is cached");
  await assert.rejects(verifyGoogleIdToken(await token(good({aud: "someone-else"})), CLIENT), /bad_aud/);
  await assert.rejects(verifyGoogleIdToken(await token(good({exp: Math.floor(Date.now() / 1000) - 10})), CLIENT), /expired/);
  await assert.rejects(verifyGoogleIdToken(await token(good({iss: "https://evil.example.com"})), CLIENT), /bad_iss/);
  await assert.rejects(verifyGoogleIdToken(await token(good(), {key: other.privateKey}), CLIENT), /bad_signature/);
  await assert.rejects(verifyGoogleIdToken(await token(good({email_verified: false})), CLIENT), /email_not_verified/);
  await assert.rejects(verifyGoogleIdToken(await token(good(), {kid: "nope"}), CLIENT), /unknown_kid/);
  await assert.rejects(verifyGoogleIdToken("a.b", CLIENT), /malformed/);
  await assert.rejects(verifyGoogleIdToken(await token(good()), ""), /no_client_id/);
});

test("POST /auth/google sets an HttpOnly cookie on /oyun and /me works with it", async () => {
  resetJwksCache();
  const env = makeEnv({__now: undefined});
  const r = await call(env, "POST", "/api/auth/google", {body: {credential: await token(good())}});
  assert.equal(r.status, 200, r.text);
  const sc = r.headers.get("set-cookie");
  assert.match(sc, /^og_session=/);
  assert.match(sc, /Path=\/oyun;/);
  assert.match(sc, /HttpOnly/); assert.match(sc, /Secure/); assert.match(sc, /SameSite=Lax/);
  const me = await call(env, "GET", "/api/me", {cookie: r.cookie});
  assert.equal(me.status, 200);
  assert.equal(me.data.player.email, "player@gmail.com");
  assert.equal(me.data.player.isAdmin, false);
  const bad = await call(env, "POST", "/api/auth/google", {body: {credential: await token(good({aud: "x"}))}});
  assert.equal(bad.status, 401);
  assert.equal(bad.headers.get("set-cookie"), null);
});

test("401 without login on every protected API; config is public", async () => {
  const env = makeEnv();
  for(const [m, p] of [["GET", "/api/me"], ["POST", "/api/game/start"], ["POST", "/api/game/flip"], ["POST", "/api/game/quiz"],
    ["POST", "/api/game/quiz-choice"], ["GET", "/api/shop"], ["POST", "/api/shop/redeem"], ["GET", "/api/cabinet"],
    ["GET", "/api/admin/settings"], ["PUT", "/api/admin/settings"], ["GET", "/api/admin/players"], ["GET", "/api/media/abcdefabcdefabcdef"]]){
    const r = await call(env, m, p, {body: m === "GET" ? undefined : {}});
    assert.equal(r.status, 401, m + " " + p);
  }
  const forged = await call(env, "GET", "/api/me", {cookie: "og_session=eyJzdWIiOiJ4In0.AAAA"});
  assert.equal(forged.status, 401);
  const cfg = await call(env, "GET", "/api/config");
  assert.equal(cfg.status, 200);
  assert.equal(cfg.data.googleClientId, CLIENT);
});

test("test login exists only with TEST_LOGIN_KEY and checks the key", async () => {
  const env = makeEnv({TEST_LOGIN_KEY: undefined});
  const r = await call(env, "POST", "/api/auth/test", {body: {key: "", email: "a@b.c"}});
  assert.equal(r.status, 404);
  const env2 = makeEnv();
  assert.equal((await call(env2, "POST", "/api/auth/test", {body: {key: "wrong", email: "a@b.c"}})).status, 403);
  assert.equal((await call(env2, "POST", "/api/auth/test", {body: {key: "k3y", email: "a@b.c"}})).status, 200);
});

test("admin is decided by ADMIN_EMAILS (case-insensitive)", async () => {
  const env = makeEnv();
  const a = await loginAs(env, "boss@example.com");
  assert.equal((await call(env, "GET", "/api/me", {cookie: a})).data.player.isAdmin, true);
  const p = await loginAs(env, "player@example.com");
  assert.equal((await call(env, "GET", "/api/me", {cookie: p})).data.player.isAdmin, false);
});

test("missing SESSION_SECRET gives 503; / redirects to /oyun/; logout clears the cookie; JSON is required", async () => {
  const env = makeEnv({SESSION_SECRET: ""});
  const r = await call(env, "GET", "/api/me");
  assert.equal(r.status, 503);
  assert.match(r.text, /SESSION_SECRET/);
  const env2 = makeEnv();
  const { default: worker } = await import("../worker/index.mjs");
  const root = await worker.fetch(new Request("https://game.test/"), env2, {});
  assert.equal(root.status, 302);
  assert.equal(root.headers.get("location"), "https://game.test/oyun/");
  const out = await call(env2, "POST", "/api/auth/logout", {body: {}});
  assert.match(out.headers.get("set-cookie"), /og_session=;.*Max-Age=0/);
  const c = await loginAs(env2, "x@example.com");
  const form = await call(env2, "POST", "/api/game/start", {cookie: c, body: "a=1", headers: {"content-type": "application/x-www-form-urlencoded"}});
  assert.equal(form.status, 415);
});
