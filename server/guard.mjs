// Səhv giriş və AI sorğu limitləri. Saxlama yeri dəyişə bilər: lokal dev serverdə yaddaş,
// Cloudflare-də Durable Object. Worker nüsxələri yaddaş bölüşmədiyi üçün limit ortaq yerdə saxlanılır.
export const LOCK_MS = 15 * 60 * 1000;
const STALE_MS = 60 * 60 * 1000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 20;
// Bir AI sorğusunun ən uzun müddəti. Worker yarıda dayansa, istifadəçi birdəfəlik bloklanmasın.
const BUSY_MS = 6 * 60 * 1000;
const MAX_MEMORY_ENTRIES = 5000;

export function createMemoryStore() {
  const entries = new Map();
  return {
    get: async (key) => entries.get(key),
    put: async (key, value) => {
      if (entries.size > MAX_MEMORY_ENTRIES) entries.clear();
      entries.set(key, value);
    },
    delete: async (key) => entries.delete(key),
    list: async ({ prefix }) => new Map([...entries].filter(([key]) => key.startsWith(prefix))),
  };
}

export function createGuard(store = createMemoryStore(), now = Date.now) {
  const failureKey = (key) => `failure:${key}`;
  const aiKey = (username) => `ai:${username}`;

  return {
    async isLocked(key) {
      const entry = await store.get(failureKey(key));
      if (!entry) return false;
      if (entry.until && entry.until < now()) {
        await store.delete(failureKey(key));
        return false;
      }
      return Boolean(entry.until);
    },

    async recordFailure(key, limit) {
      const entry = await store.get(failureKey(key));
      const count = (entry?.count || 0) + 1;
      await store.put(failureKey(key), { count, until: count >= limit ? now() + LOCK_MS : 0, at: now() });
    },

    clearFailure: (key) => store.delete(failureKey(key)),

    // İcazə verilsə sorğu "məşğul" sayılır: bitəndə finishAi çağırılmalıdır.
    async allowAi(username) {
      const time = now();
      const entry = await store.get(aiKey(username));
      const times = (entry?.times || []).filter((item) => time - item < RATE_WINDOW_MS);
      const busy = entry?.busyUntil > time;
      if (busy || times.length >= RATE_LIMIT) return false;
      await store.put(aiKey(username), { times: [...times, time], busyUntil: time + BUSY_MS });
      return true;
    },

    async finishAi(username) {
      const entry = await store.get(aiKey(username));
      if (entry) await store.put(aiKey(username), { ...entry, busyUntil: 0 });
    },

    // Köhnəlmiş qeydləri silir, qalan qeydlərin sayını qaytarır.
    async prune() {
      const time = now();
      let left = 0;
      for (const prefix of ['failure:', 'ai:']) {
        for (const [key, entry] of await store.list({ prefix })) {
          const lastUsed = entry.at ?? Math.max(0, ...(entry.times || []));
          if (time - lastUsed > STALE_MS && !(entry.until > time)) await store.delete(key);
          else left += 1;
        }
      }
      return left;
    },
  };
}
