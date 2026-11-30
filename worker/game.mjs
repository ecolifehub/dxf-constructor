// Game rules, ported from the prototype (newGame / openCard / revealOne / checkEnd / quiz).
// Pure functions on a state object; the Worker stores the state in D1 and never sends
// the word or unopened cards to the browser before the game ends.

export function randInt(n){
  if(n <= 1) return 0;
  const a = new Uint32Array(1), lim = Math.floor(0x100000000 / n) * n;
  do crypto.getRandomValues(a); while(a[0] >= lim);
  return a[0] % n;
}
export function shuffle(a){ for(let i = a.length - 1; i > 0; i--){ const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function randCode(n){ const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let r = ""; for(let i = 0; i < n; i++) r += A[randInt(A.length)]; return r; }

// k-th found letter gives k points: 1 + 2 + 3 = 6 for three letters (prototype scoreFor).
export const scoreFor = found => found * (found + 1) / 2;

// Jokers: a mark on a random card; at most 2N marks in total (prototype jokerCfg).
export function jokerCfg(jokers, n){
  let room = 2 * n;
  return (jokers || []).map(j => { const c = Math.max(0, Math.min(room, j.count | 0)); room -= c; return {...j, count: c}; }).filter(j => j.count);
}

// One card per letter + the same number of empty cards, shuffled; jokers on random cards.
export function buildCards(letters, jokerList){
  const cards = shuffle([...letters.map(ch => ({ch})), ...letters.map(() => ({ch: "", empty: true}))]);
  const slots = shuffle(cards.map((_, i) => i));
  jokerList.forEach(j => { for(let k = 0; k < j.count && slots.length; k++) cards[slots.pop()].joker = j.id; });
  return cards;
}

export function newState({word, tries, jokers, prize, quiz}){
  const letters = [...word], n = letters.length;
  const list = jokerCfg(jokers, n);
  const t = Math.max(1, Math.min(2 * n, tries | 0 || n));
  return {
    word: letters, tries: t, left: t, used: 0, found: 0,
    cards: buildCards(letters, list), filled: Array(n).fill(false),
    jokers: list, prize: prize || {ru: "", az: "", photo: ""}, quizEnabled: !!quiz,
    bonusPts: 0, gifts: {}, quizUsed: false, quiz: null, restarted: false, points: 0
  };
}

// "Start again" after a right quiz answer: same word, fresh layout, counts as the same game.
export function restartState(s){
  s.cards = buildCards(s.word, s.jokers);
  s.filled = Array(s.word.length).fill(false);
  s.left = s.tries; s.used = 0; s.found = 0; s.bonusPts = 0; s.gifts = {};
  s.quizUsed = false; s.quiz = null; s.restarted = true;
  return s;
}

export function publicJoker(j){
  if(!j) return null;
  const o = {id: j.id, type: j.type, value: j.value | 0, ru: j.ru || "", az: j.az || ""};
  if(j.type === "gift"){ o.giftRu = j.giftRu || ""; o.giftAz = j.giftAz || ""; o.photo = j.photo || ""; }
  return o;
}

// Opens card i; free = without spending a move (the "reveal" joker). Returns the event and points earned.
function openCard(s, i, free){
  const c = s.cards[i];
  c.open = true;
  c.pos = c.empty ? -1 : s.word.findIndex((ch, k) => ch === c.ch && !s.filled[k]);
  if(c.pos >= 0) s.filled[c.pos] = true;
  if(!free){ s.left--; s.used++; }
  let pts = 0;
  const J = c.joker ? s.jokers.find(j => j.id === c.joker) : null;
  if(J){
    if(J.type === "moves") s.left += J.value | 0;
    if(J.type === "points"){ s.bonusPts += J.value | 0; pts += J.value | 0; }
    if(J.type === "gift") s.gifts[J.id] = (s.gifts[J.id] || 0) + 1;
  }
  if(c.pos >= 0){ s.found++; pts += s.found; }
  s.points += pts;
  return {ev: {index: i, ch: c.ch, empty: !!c.empty, pos: c.pos, hit: c.pos >= 0, free: !!free, joker: publicJoker(J)}, pts, reveal: J?.type === "reveal"};
}

export class GameError extends Error { constructor(code, status = 400){ super(code); this.code = code; this.status = status; } }

// Click on card `index`. Applies the joker effects (incl. a chain of free reveals) and decides
// what happens next: "won", "quiz" (second chance), "lost" or "play".
export function flip(s, index, {canQuiz = true} = {}){
  if(s.quiz) throw new GameError("quiz_pending", 409);
  if(!Number.isInteger(index) || index < 0 || index >= s.cards.length) throw new GameError("bad_index");
  if(s.cards[index].open) throw new GameError("already_open", 409);
  if(s.left <= 0) throw new GameError("no_moves", 409);
  const events = []; let pts = 0;
  let r = openCard(s, index, false); events.push(r.ev); pts += r.pts;
  let reveals = r.reveal ? 1 : 0;
  while(reveals > 0){
    reveals--;
    const idx = s.cards.findIndex(c => !c.empty && !c.open && s.word.some((ch, k) => ch === c.ch && !s.filled[k]));
    if(idx < 0) break;
    r = openCard(s, idx, true); events.push(r.ev); pts += r.pts;
    if(r.reveal) reveals++;
  }
  return {events, pts, next: nextStep(s, canQuiz)};
}

export function nextStep(s, canQuiz = true){
  if(s.found === s.word.length) return "won";
  if(s.left <= 0) return s.quizEnabled && !s.quizUsed && canQuiz ? "quiz" : "lost";
  return "play";
}

// Second chance: one question, 3 options in random order (the correct one is option order[k] === 0).
export function startQuiz(s, q){
  s.quizUsed = true;
  s.quiz = {stage: "question", order: shuffle([0, 1, 2]), q: {id: q.id, topic: q.topic || "", url: q.url || "",
    ru: {q: q.ru.q, a: q.ru.a, w: q.ru.w.slice(0, 2)}, az: {q: q.az.q, a: q.az.a, w: q.az.w.slice(0, 2)}}};
}

export function publicQuiz(s, topics){
  const Z = s.quiz; if(!Z) return null;
  const out = {stage: Z.stage, restarted: !!s.restarted};
  if(Z.stage === "question"){
    const t = (topics || []).find(t => t.id === Z.q.topic);
    out.topic = t ? {ru: t.ru || "", az: t.az || ""} : null;
    out.url = /^https:\/\//.test(Z.q.url) ? Z.q.url : "https://ecolife.az/";
    for(const l of ["ru", "az"]){ const Q = Z.q[l], all = [Q.a, ...Q.w]; out[l] = {q: Q.q, options: Z.order.map(j => all[j])}; }
  }
  return out;
}

// Returns {right, correctIndex, next: "choice" | "play" | "lost"}.
export function answerQuiz(s, option){
  const Z = s.quiz;
  if(!Z || Z.stage !== "question") throw new GameError("no_quiz", 409);
  if(!Number.isInteger(option) || option < 0 || option > 2) throw new GameError("bad_option");
  const right = Z.order[option] === 0, correctIndex = Z.order.indexOf(0), qid = Z.q.id;
  if(!right){ s.quiz = null; return {right, correctIndex, qid, next: "lost"}; }
  // in a restarted game a right answer gives only +1 move
  if(s.restarted){ s.quiz = null; s.left += 1; return {right, correctIndex, qid, next: "play"}; }
  Z.stage = "choice";
  return {right, correctIndex, qid, next: "choice"};
}

export function chooseAfterQuiz(s, choice){
  const Z = s.quiz;
  if(!Z || Z.stage !== "choice") throw new GameError("no_choice", 409);
  if(choice === "move"){ s.quiz = null; s.left += 1; return "move"; }
  if(choice === "restart"){ restartState(s); return "restart"; }
  throw new GameError("bad_choice");
}

// What the browser may know about a running game: no word, no closed cards.
export function publicGame(row, s, topics){
  const ended = row.status !== "active";
  const g = {
    id: row.id, status: row.status, length: s.word.length, cardsCount: s.cards.length,
    tries: s.tries, left: s.left, used: s.used, found: s.found, points: row.points ?? s.points,
    restarted: !!s.restarted, quizUsed: !!s.quizUsed,
    slots: s.word.map((ch, k) => s.filled[k] ? ch : null),
    cards: s.cards.map(c => c.open ? {open: true, ch: c.ch, empty: !!c.empty, pos: c.pos, hit: c.pos >= 0,
      joker: publicJoker(c.joker ? s.jokers.find(j => j.id === c.joker) : null)} : {open: false}),
    gifts: s.gifts, quiz: ended ? null : publicQuiz(s, topics)
  };
  if(ended){
    g.word = s.word.join("");
    g.layout = s.cards.map(c => ({ch: c.ch, empty: !!c.empty, joker: publicJoker(c.joker ? s.jokers.find(j => j.id === c.joker) : null)}));
    g.prize = s.prize;
    g.giftsWon = s.jokers.filter(j => j.type === "gift" && s.gifts[j.id]).map(j => ({...publicJoker(j), count: s.gifts[j.id]}));
  }
  return g;
}
