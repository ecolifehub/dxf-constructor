// Большие картинки-подложки рабочего места хранятся в IndexedDB браузера, а не в
// localStorage (там всего ~5 МБ). В снимке рабочего места вместо картинки —
// метка { src: "", stash: ключ }; при открытии страницы картинки возвращаются.
// Без этого после перезагрузки картинки пропадали бы, и автосохранение записало
// бы книгу без них.

const DB_NAME = "dxf-images";
const STORE = "images";
// Маленькие картинки остаются прямо в снимке.
export const STASH_MIN = 40 * 1024;

let dbPromise = null;
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") { reject(new Error("no_indexeddb")); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error);
});

const keyOf = (b) => `${b.id}:${b.src.length}`;
const written = new Set();
let pending = Promise.resolve();

async function writeImages(map) {
  const db = await openDb();
  const keys = await new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAllKeys();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const have = new Set(keys);
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  for (const [k, src] of Object.entries(map)) if (!have.has(k)) store.put(src, k);
  // Картинки, которых больше нет на рабочем месте, удаляются.
  for (const k of keys) if (!(k in map)) store.delete(k);
  await done(tx);
  Object.keys(map).forEach((k) => written.add(k));
}

// Снимок рабочего места → снимок с метками вместо больших картинок.
// Возвращает { ws, ready } — ready завершается, когда картинки записаны.
// Если IndexedDB недоступна — ws = null (сохраняйте как есть).
export function stashImages(ws) {
  if (typeof indexedDB === "undefined") return { ws: null, ready: Promise.resolve(false) };
  const map = {};
  const strip = (list) => (Array.isArray(list) ? list.map((b) => {
    if (!b || typeof b.src !== "string" || b.src.length < STASH_MIN) return b;
    const k = keyOf(b);
    map[k] = b.src;
    return { ...b, src: "", stash: k };
  }) : list);
  const out = {
    ...ws,
    bgImages: strip(ws.bgImages),
    sheets: (ws.sheets || []).map((x) => (x.project?.bgImages ? { ...x, project: { ...x.project, bgImages: strip(x.project.bgImages) } } : x)),
  };
  const fresh = Object.keys(map).some((k) => !written.has(k));
  pending = pending.then(() => writeImages(map)).then(() => true, () => false);
  return { ws: out, ready: fresh ? pending : Promise.resolve(true), map };
}

// Вынуть метки из сырого снимка: { ws, wanted } — wanted = [{ sheetId | null, index, bg }].
export function takeStashed(ws) {
  const wanted = [];
  const pick = (list, sheetId) => (Array.isArray(list) ? list.filter((b, index) => {
    if (b && b.stash && !b.src) { wanted.push({ sheetId, index, bg: b }); return false; }
    return true;
  }) : list);
  const out = {
    ...ws,
    bgImages: pick(ws.bgImages, null),
    sheets: Array.isArray(ws.sheets) ? ws.sheets.map((x) => (x?.project?.bgImages ? { ...x, project: { ...x.project, bgImages: pick(x.project.bgImages, x.id) } } : x)) : ws.sheets,
  };
  return { ws: out, wanted };
}

// Картинки по меткам: { ключ: src } (чего нет — нет в ответе).
export async function loadStashed(keys) {
  if (!keys.length) return {};
  const db = await openDb();
  const tx = db.transaction(STORE);
  const store = tx.objectStore(STORE);
  const out = {};
  await Promise.all(keys.map((k) => new Promise((resolve) => {
    const req = store.get(k);
    req.onsuccess = () => { if (typeof req.result === "string") out[k] = req.result; resolve(); };
    req.onerror = () => resolve();
  })));
  keys.filter((k) => k in out).forEach((k) => written.add(k));
  return out;
}

// Вставить возвращённые картинки на их прежние места в списке.
export function insertAt(list, items) {
  const out = [...(list || [])];
  for (const { index, bg } of [...items].sort((a, b) => a.index - b.index)) out.splice(Math.min(index, out.length), 0, bg);
  return out;
}
