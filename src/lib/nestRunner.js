// Запуск расчётов «Заполнить» в фоновом потоке (Web Worker): страница не
// замирает. Поток на вид задачи живёт и после расчёта (в нём остаются
// найденные решётки); новая задача того же вида, пока прежняя считается,
// прерывает её (поток останавливается и создаётся заново).
// Нет Worker — считается здесь же.
import { modelNestJob, nestCapacities } from "@/lib/nestFill";
import { getLanguage } from "@/lib/i18n";

const pool = {};
let seq = 0;

const runHere = (kind, args) => (kind === "caps" ? nestCapacities(...args) : modelNestJob(...args));
const later = (kind, args) => new Promise((resolve, reject) => {
  setTimeout(() => { try { resolve(runHere(kind, args)); } catch (e) { reject(e); } }, 0);
});

function workerFor(kind) {
  const cur = pool[kind];
  if (cur && !cur.busy) return cur;
  if (cur) cur.w.terminate();
  delete pool[kind];
  if (typeof Worker === "undefined") return null;
  try {
    const w = new Worker(new URL("./nest.worker.js", import.meta.url), { type: "module" });
    return (pool[kind] = { w, busy: false, id: 0 });
  } catch {
    return null;
  }
}

// kind: "nest" | "caps". → { promise, cancel }. После cancel промис не
// завершается (результат больше не нужен).
export function runNestTask(kind, args) {
  let payload = null;
  try {
    // Только данные: функции и прочее не передаются в поток.
    payload = JSON.parse(JSON.stringify(args));
  } catch {
    payload = null;
  }
  const entry = payload ? workerFor(kind) : null;
  if (!entry) return { promise: later(kind, args), cancel: () => {} };
  const id = ++seq;
  entry.busy = true;
  entry.id = id;
  const promise = new Promise((resolve, reject) => {
    entry.w.onmessage = (e) => {
      if (e.data?.id !== id) return;
      entry.busy = false;
      if (e.data.ok) resolve(e.data.result); else reject(new Error(e.data.error));
    };
    entry.w.onerror = (e) => {
      e?.preventDefault?.();
      entry.w.terminate();
      if (pool[kind] === entry) delete pool[kind];
      // Поток не запустился — считаем здесь же.
      later(kind, args).then(resolve, reject);
    };
    entry.w.postMessage({ id, kind, args: payload, lang: getLanguage() });
  });
  return { promise, cancel: () => cancelNestTask(kind, id) };
}

export function cancelNestTask(kind, id = null) {
  const cur = pool[kind];
  if (!cur || !cur.busy || (id != null && cur.id !== id)) return;
  cur.w.terminate();
  delete pool[kind];
}
