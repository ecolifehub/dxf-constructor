import test from "node:test";
import assert from "node:assert/strict";
import {makeEnv, call, loginAs, setSettings} from "./helpers.mjs";

async function setup(){
  const env = makeEnv();
  const admin = await loginAs(env, "boss@example.com", "Boss");
  const player = await loginAs(env, "player@example.com", "Player");
  const pid = (await call(env, "GET", "/api/admin/players", {cookie: admin})).data.players.find(p => p.email === "player@example.com").id;
  return {env, admin, player, pid};
}

test("admin endpoints are forbidden for players", async () => {
  const {env, player, pid} = await setup();
  for(const [m, p] of [["GET", "/api/admin/settings"], ["PUT", "/api/admin/settings"], ["GET", "/api/admin/shop"], ["POST", "/api/admin/shop"],
    ["PUT", "/api/admin/shop/g-1"], ["DELETE", "/api/admin/shop/g-1"], ["GET", "/api/admin/players"],
    ["POST", `/api/admin/players/${encodeURIComponent(pid)}/points`], ["POST", `/api/admin/players/${encodeURIComponent(pid)}/reset-limits`],
    ["POST", "/api/admin/redemptions/abc/issued"]]){
    const r = await call(env, m, p, {cookie: player, body: m === "GET" || m === "DELETE" ? undefined : {delta: 1000}});
    assert.equal(r.status, 403, m + " " + p);
  }
  const me = await call(env, "GET", "/api/me", {cookie: player});
  assert.equal(me.data.points, 0, "nothing was credited");
});

test("shop: create item, redeem with not enough points, redeem, issue, history", async () => {
  const {env, admin, player, pid} = await setup();
  const it = (await call(env, "POST", "/api/admin/shop", {cookie: admin, body: {ru: "Скидка 5%", az: "5% endirim", points: 30, type: "promo", discount: "5%"}})).data.item;
  assert.match(it.id, /^p-/);
  const gift = (await call(env, "POST", "/api/admin/shop", {cookie: admin, body: {ru: "Лампа", az: "Lampa", points: 50, type: "gift", slug: "triproof-ecl16713", cat: "outdoor"}})).data.item;
  assert.equal((await call(env, "PUT", `/api/admin/shop/${gift.id}`, {cookie: admin, body: {...gift, active: false}})).status, 200);
  const shop = await call(env, "GET", "/api/shop", {cookie: player});
  assert.deepEqual(shop.data.items.map(i => i.id), [it.id], "inactive items are hidden");
  let r = await call(env, "POST", "/api/shop/redeem", {cookie: player, body: {itemId: it.id}});
  assert.equal(r.status, 409); assert.equal(r.data.error, "not_enough");
  r = await call(env, "POST", "/api/shop/redeem", {cookie: player, body: {itemId: gift.id}});
  assert.equal(r.status, 404, "inactive item cannot be bought");
  assert.equal((await call(env, "POST", `/api/admin/players/${encodeURIComponent(pid)}/points`, {cookie: admin, body: {delta: 40}})).data.points, 40);
  r = await call(env, "POST", "/api/shop/redeem", {cookie: player, body: {itemId: it.id}});
  assert.equal(r.status, 200, r.text);
  assert.match(r.data.redemption.code, /^ECO5-[A-Z2-9]{5}$/);
  assert.equal(r.data.points, 10);
  const cab = (await call(env, "GET", "/api/cabinet", {cookie: player})).data;
  assert.equal(cab.spent, 30); assert.equal(cab.redemptions[0].status, "fresh");
  assert.equal((await call(env, "POST", `/api/admin/redemptions/${cab.redemptions[0].id}/issued`, {cookie: admin, body: {}})).status, 200);
  assert.equal((await call(env, "GET", "/api/cabinet", {cookie: player})).data.redemptions[0].status, "issued");
  // negative adjustment never goes below zero
  assert.equal((await call(env, "POST", `/api/admin/players/${encodeURIComponent(pid)}/points`, {cookie: admin, body: {delta: -500}})).data.points, 0);
  assert.equal((await call(env, "DELETE", `/api/admin/shop/${it.id}`, {cookie: admin})).status, 200);
});

test("shop: two redeems at the same time cannot overspend", async () => {
  const {env, admin, player, pid} = await setup();
  const it = (await call(env, "POST", "/api/admin/shop", {cookie: admin, body: {ru: "Подарок", az: "Hədiyyə", points: 30, type: "gift"}})).data.item;
  await call(env, "POST", `/api/admin/players/${encodeURIComponent(pid)}/points`, {cookie: admin, body: {delta: 50}});
  const rs = await Promise.all([1, 2, 3].map(() => call(env, "POST", "/api/shop/redeem", {cookie: player, body: {itemId: it.id}})));
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409, 409]);
  const cab = (await call(env, "GET", "/api/cabinet", {cookie: player})).data;
  assert.equal(cab.points, 20); assert.equal(cab.redemptions.length, 1);
});

test("settings: validation, size limits, photos stored as media and served only to logged-in users", async () => {
  const {env, admin, player} = await setup();
  const cur = (await call(env, "GET", "/api/admin/settings", {cookie: admin})).data;
  assert.equal(cur.maxPerDay, 3); assert.equal(cur.gapHours, 5); assert.deepEqual(cur.words, ["ECOLIFE"]);
  assert.equal(cur.questions.length, 16);
  let r = await call(env, "PUT", "/api/admin/settings", {cookie: admin, body: {...cur, words: ["AB1"]}});
  assert.equal(r.status, 400);
  r = await call(env, "PUT", "/api/admin/settings", {cookie: admin, body: {...cur, prize: {...cur.prize, photo: "javascript:alert(1)"}}});
  assert.equal(r.status, 400);
  r = await call(env, "PUT", "/api/admin/settings", {cookie: admin, body: {...cur, prize: {...cur.prize, photo: "data:image/png;base64," + "A".repeat(1.6 * 1024 * 1024)}}});
  assert.equal(r.status, 400); assert.equal(r.data.error, "photo_too_large");
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  await setSettings(env, admin, {words: ["ecolife", "Bakı"], prize: {ru: "<b>x</b>", az: "Hədiyyə", photo: png}, maxPerDay: 5, gapHours: 2});
  const s2 = (await call(env, "GET", "/api/admin/settings", {cookie: admin})).data;
  assert.deepEqual(s2.words, ["ECOLİFE", "BAKI"]);
  assert.match(s2.prize.photo, /^\/oyun\/api\/media\/[a-f0-9]{32}$/);
  const img = await call(env, "GET", s2.prize.photo.replace("/oyun", ""), {cookie: player});
  assert.equal(img.status, 200); assert.equal(img.headers.get("content-type"), "image/png");
  assert.equal((await call(env, "GET", s2.prize.photo.replace("/oyun", ""))).status, 401);
  const me = (await call(env, "GET", "/api/me", {cookie: player})).data;
  assert.equal(me.info.prize.ru, "<b>x</b>", "stored as text; the page renders it with textContent");
  assert.equal(me.limits.maxPerDay, 5);
  const big = "x".repeat(8.5 * 1024 * 1024);
  r = await call(env, "PUT", "/api/admin/settings", {cookie: admin, body: JSON.stringify({...cur, pad: big})});
  assert.equal(r.status, 413);
});
