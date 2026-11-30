import test from "node:test";
import assert from "node:assert/strict";
import {makeEnv, call, loginAs, setSettings, secretState} from "./helpers.mjs";
import {bakuDayStart} from "../worker/index.mjs";
import {newState, flip} from "../worker/game.mjs";

const HOUR = 3600e3;
const WORD = "BAKU";

async function setup(patch = {}){
  const env = makeEnv();
  const admin = await loginAs(env, "boss@example.com", "Boss");
  await setSettings(env, admin, {words: [WORD], tries: 4, jokers: [], quiz: false, ...patch});
  const player = await loginAs(env, "player@example.com", "Player");
  return {env, admin, player};
}

// Before the end: no word, no layout, closed cards carry nothing.
function assertNoLeak(text, data){
  assert.ok(!text.includes(WORD), "word leaked: " + text.slice(0, 200));
  assert.ok(!/"word"|"layout"/.test(text), "word/layout field before end");
  const g = data.game;
  if(g) for(const c of g.cards) if(!c.open) assert.deepEqual(c, {open: false});
}

const letterCards = s => s.cards.map((c, i) => [c, i]).filter(([c]) => !c.empty).map(([, i]) => i);
const emptyCards = s => s.cards.map((c, i) => [c, i]).filter(([c]) => c.empty).map(([, i]) => i);

test("start → flip all letters → win; points 1+2+3+4; prize code; word only at the end", async () => {
  const {env, player} = await setup();
  const st = await call(env, "POST", "/api/game/start", {cookie: player, body: {}});
  assert.equal(st.status, 200, st.text);
  assertNoLeak(st.text, st.data);
  const g = st.data.game;
  assert.equal(g.length, 4); assert.equal(g.cardsCount, 8); assert.equal(g.left, 4);
  const again = await call(env, "POST", "/api/game/start", {cookie: player, body: {}});
  assert.equal(again.data.game.id, g.id, "one active game per player");
  const me = await call(env, "GET", "/api/me", {cookie: player});
  assertNoLeak(me.text, me.data);
  assert.equal(me.data.game.id, g.id, "resume after reload");
  const s = await secretState(env, g.id);
  const idx = letterCards(s);
  let last;
  for(let k = 0; k < idx.length; k++){
    last = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: idx[k]}});
    assert.equal(last.status, 200, last.text);
    assert.equal(last.data.events[0].hit, true);
    assert.equal(last.data.delta, k + 1);
    if(k < idx.length - 1) assertNoLeak(last.text, last.data);
  }
  assert.equal(last.data.next, "won");
  assert.equal(last.data.game.status, "won");
  assert.equal(last.data.game.word, WORD);
  assert.equal(last.data.game.layout.length, 8);
  assert.equal(last.data.playerPoints, 10);
  const cab = await call(env, "GET", "/api/cabinet", {cookie: player});
  assert.equal(cab.data.points, 10);
  assert.equal(cab.data.games[0].won, true);
  assert.equal(cab.data.redemptions[0].type, "prize");
  assert.match(cab.data.redemptions[0].code, /^WIN-/);
  const after = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: idx[0]}});
  assert.equal(after.status, 409);
});

test("lose: misses use up the moves, then word + full layout are revealed", async () => {
  const {env, player} = await setup();
  const g = (await call(env, "POST", "/api/game/start", {cookie: player, body: {}})).data.game;
  const s = await secretState(env, g.id);
  const empties = emptyCards(s), letters = letterCards(s);
  let r = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: letters[0]}});
  assert.equal(r.data.delta, 1);
  const dup = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: letters[0]}});
  assert.equal(dup.status, 409, "same card twice");
  const bad = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: 99}});
  assert.equal(bad.status, 400);
  for(let k = 0; k < 3; k++){
    r = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: empties[k]}});
    assert.equal(r.data.events[0].hit, false);
    if(k < 2) assertNoLeak(r.text, r.data);
  }
  assert.equal(r.data.next, "lost");
  assert.equal(r.data.game.word, WORD);
  assert.equal(r.data.game.layout.filter(c => !c.empty).map(c => c.ch).sort().join(""), [...WORD].sort().join(""));
  assert.equal(r.data.playerPoints, 1);
  const other = await loginAs(env, "intruder@example.com");
  const steal = await call(env, "POST", "/api/game/flip", {cookie: other, body: {gameId: g.id, index: 0}});
  assert.equal(steal.status, 404, "cannot touch someone else's game");
});

test("jokers: moves, points, gift and a free reveal (server-side engine)", () => {
  const s = newState({word: "ABC", tries: 3, jokers: [], prize: {}, quiz: false});
  // place jokers by hand
  const L = s.cards.map((c, i) => [c, i]), E = L.filter(([c]) => c.empty).map(([, i]) => i), W = L.filter(([c]) => !c.empty).map(([, i]) => i);
  s.jokers = [{id: "m", type: "moves", value: 2, count: 1}, {id: "p", type: "points", value: 5, count: 1}, {id: "r", type: "reveal", value: 0, count: 1}, {id: "g", type: "gift", value: 0, count: 1, giftRu: "Лампа"}];
  s.cards[E[0]].joker = "m"; s.cards[E[1]].joker = "p"; s.cards[E[2]].joker = "r"; s.cards[W[0]].joker = "g";
  let r = flip(s, E[0]); assert.equal(s.left, 4); assert.equal(r.pts, 0); assert.equal(r.events[0].joker.type, "moves");
  r = flip(s, E[1]); assert.equal(r.pts, 5); assert.equal(s.left, 3);
  r = flip(s, E[2]); assert.equal(r.events.length, 2, "reveal opens one more card"); assert.equal(r.events[1].free, true);
  assert.equal(r.events[1].hit, true); assert.equal(s.left, 2); assert.equal(r.pts, 1);
  r = flip(s, W.find(i => !s.cards[i].open));
  r = flip(s, W.find(i => !s.cards[i].open));
  assert.equal(r.next, "won");
  assert.equal(s.points, 5 + 1 + 2 + 3);
});

test("quiz: right answer → choice +1 move; restart → same word, new layout, quiz again gives only +1 move; wrong → lost", async () => {
  const {env, player} = await setup({quiz: true, tries: 1});
  const g = (await call(env, "POST", "/api/game/start", {cookie: player, body: {}})).data.game;
  let s = await secretState(env, g.id);
  let r = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: emptyCards(s)[0]}});
  assert.equal(r.data.next, "quiz");
  const q = r.data.game.quiz;
  assert.equal(q.stage, "question");
  assert.equal(q.az.options.length, 3); assert.equal(q.ru.options.length, 3);
  assert.ok(!/correct|"order"|"a":/.test(r.text), "no correct answer in the question");
  assertNoLeak(r.text, r.data);
  const early = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: emptyCards(s)[1]}});
  assert.equal(early.status, 409, "cannot flip while the quiz is open");
  s = await secretState(env, g.id);
  const right = s.quiz.order.indexOf(0);
  r = await call(env, "POST", "/api/game/quiz", {cookie: player, body: {gameId: g.id, option: right}});
  assert.equal(r.data.right, true); assert.equal(r.data.next, "choice"); assert.equal(r.data.correctIndex, right);
  r = await call(env, "POST", "/api/game/quiz-choice", {cookie: player, body: {gameId: g.id, choice: "restart"}});
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.game.restarted, true); assert.equal(r.data.game.left, 1); assert.equal(r.data.game.found, 0);
  assertNoLeak(r.text, r.data);
  s = await secretState(env, g.id);
  assert.equal(s.word.join(""), WORD);
  r = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: emptyCards(s)[0]}});
  assert.equal(r.data.next, "quiz"); assert.equal(r.data.game.quiz.restarted, true);
  s = await secretState(env, g.id);
  r = await call(env, "POST", "/api/game/quiz", {cookie: player, body: {gameId: g.id, option: s.quiz.order.indexOf(0)}});
  assert.equal(r.data.next, "play", "restarted game: only +1 move"); assert.equal(r.data.game.left, 1);
  const noChoice = await call(env, "POST", "/api/game/quiz-choice", {cookie: player, body: {gameId: g.id, choice: "restart"}});
  assert.equal(noChoice.status, 409, "restart only once");
  r = await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: emptyCards(s)[1]}});
  assert.equal(r.data.next, "lost", "no third chance");
  // the restart counted as the same game
  const me = await call(env, "GET", "/api/me", {cookie: player});
  assert.equal(me.data.limits.gamesToday, 1);
  // stats were recorded
  const admin = await loginAs(env, "boss@example.com");
  const st = (await call(env, "GET", "/api/admin/settings", {cookie: admin})).data;
  assert.equal(st.questions.reduce((a, q) => a + q.asked, 0), 2);
  assert.equal(st.questions.reduce((a, q) => a + q.right, 0), 2);
});

test("quiz: wrong answer ends the game; 'move' choice gives +1 move", async () => {
  const {env, player} = await setup({quiz: true, tries: 1});
  let g = (await call(env, "POST", "/api/game/start", {cookie: player, body: {}})).data.game;
  let s = await secretState(env, g.id);
  await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: emptyCards(s)[0]}});
  s = await secretState(env, g.id);
  const wrong = s.quiz.order.findIndex(x => x !== 0);
  const r = await call(env, "POST", "/api/game/quiz", {cookie: player, body: {gameId: g.id, option: wrong}});
  assert.equal(r.data.right, false); assert.equal(r.data.next, "lost"); assert.equal(r.data.game.word, WORD);

  env.advance(6 * HOUR);
  g = (await call(env, "POST", "/api/game/start", {cookie: player, body: {}})).data.game;
  s = await secretState(env, g.id);
  await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index: emptyCards(s)[0]}});
  s = await secretState(env, g.id);
  await call(env, "POST", "/api/game/quiz", {cookie: player, body: {gameId: g.id, option: s.quiz.order.indexOf(0)}});
  const c = await call(env, "POST", "/api/game/quiz-choice", {cookie: player, body: {gameId: g.id, choice: "move"}});
  assert.equal(c.data.game.left, 1); assert.equal(c.data.game.restarted, false); assert.equal(c.data.game.quiz, null);
});

test("limits: 5 h gap after a game, 3 games per Baku day, admin exempt, admin can reset", async () => {
  const {env, admin, player} = await setup({tries: 1});
  const day = bakuDayStart(env.now());
  env.setNow(day + 1 * HOUR); // 01:00 Baku
  const play = async () => {
    const st = await call(env, "POST", "/api/game/start", {cookie: player, body: {}});
    if(st.status !== 200) return st;
    const s = await secretState(env, st.data.game.id);
    await call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: st.data.game.id, index: emptyCards(s)[0]}});
    return st;
  };
  assert.equal((await play()).status, 200);
  let r = await call(env, "POST", "/api/game/start", {cookie: player, body: {}});
  assert.equal(r.status, 429); assert.equal(r.data.reason, "gap");
  assert.equal(r.data.nextAllowedAt, day + 6 * HOUR);
  env.setNow(day + 6 * HOUR - 60e3);
  assert.equal((await call(env, "POST", "/api/game/start", {cookie: player, body: {}})).status, 429);
  env.setNow(day + 6 * HOUR);
  assert.equal((await play()).status, 200);
  env.setNow(day + 11 * HOUR);
  assert.equal((await play()).status, 200);
  const me = await call(env, "GET", "/api/me", {cookie: player});
  assert.equal(me.data.limits.gamesToday, 3); assert.equal(me.data.limits.left, 0);
  env.setNow(day + 17 * HOUR);
  r = await call(env, "POST", "/api/game/start", {cookie: player, body: {}});
  assert.equal(r.status, 429); assert.equal(r.data.reason, "daily");
  assert.equal(r.data.nextAllowedAt, day + 24 * HOUR, "next Baku midnight (20:00 UTC)");
  assert.equal(new Date(r.data.nextAllowedAt).getUTCHours(), 20);
  // admin plays without limits
  for(let i = 0; i < 4; i++){
    const st = await call(env, "POST", "/api/game/start", {cookie: admin, body: {}});
    assert.equal(st.status, 200);
    const s = await secretState(env, st.data.game.id);
    await call(env, "POST", "/api/game/flip", {cookie: admin, body: {gameId: st.data.game.id, index: emptyCards(s)[0]}});
  }
  // admin resets the player's limits
  const pl = (await call(env, "GET", "/api/admin/players", {cookie: admin})).data.players.find(p => p.email === "player@example.com");
  assert.equal(pl.gamesToday, 3);
  assert.equal((await call(env, "POST", `/api/admin/players/${encodeURIComponent(pl.id)}/reset-limits`, {cookie: admin, body: {}})).status, 200);
  assert.equal((await call(env, "POST", "/api/game/start", {cookie: player, body: {}})).status, 200);
});

test("limits: abandoned game counts from its start time", async () => {
  const {env, player} = await setup();
  const t0 = env.now();
  const st = await call(env, "POST", "/api/game/start", {cookie: player, body: {}});
  assert.equal(st.status, 200);
  env.advance(25 * HOUR); // untouched for a day → closed as lost
  const me = await call(env, "GET", "/api/me", {cookie: player});
  assert.equal(me.data.game, null);
  assert.equal(me.data.limits.canStart, true, "gap counted from the start, 25 h ago");
  const row = await env.DB.prepare("SELECT status, ended_at, started_at FROM games WHERE id = ?").bind(st.data.game.id).first();
  assert.equal(row.status, "lost"); assert.equal(row.ended_at, null); assert.equal(row.started_at, t0);
});

test("two flips at the same time: one wins the race, the other gets 409, points counted once", async () => {
  const {env, player} = await setup({tries: 4});
  const g = (await call(env, "POST", "/api/game/start", {cookie: player, body: {}})).data.game;
  const s = await secretState(env, g.id);
  const [i1, i2] = letterCards(s);
  const rs = await Promise.all([i1, i2].map(index => call(env, "POST", "/api/game/flip", {cookie: player, body: {gameId: g.id, index}})));
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409]);
  const me = await call(env, "GET", "/api/me", {cookie: player});
  assert.equal(me.data.points, 1);
  assert.equal(me.data.game.cards.filter(c => c.open).length, 1);
});
