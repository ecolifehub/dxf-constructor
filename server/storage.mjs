// Şablonlar, maketlər və e-poçt ünvanları serverdə (Cloudflare D1) saxlanılır:
// bütün işçilər eyni siyahını görür, brauzer keşi təmizlənəndə heç nə itmir.
// db — D1 bazası (prepare().bind().run()/all()/first()); testlərdə eyni API-li yaddaş bazası.

export const ENTITIES = ['Datasheet', 'Layout', 'EmailRecipient', 'Preset', 'DxfTemplate'];
const MAX_ITEM_BYTES = 450 * 1024;
const MAX_ITEMS = 2000;
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

const newId = (entity) => `${entity.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

export function createStorage(db) {
  let ready = null;
  const init = () => {
    ready ||= db.prepare(
      'CREATE TABLE IF NOT EXISTS entities (entity TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (entity, id))',
    ).run().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  };

  async function list(entity) {
    const { results } = await db.prepare('SELECT data FROM entities WHERE entity = ? ORDER BY updated DESC LIMIT ?').bind(entity, MAX_ITEMS).all();
    return results.map((row) => JSON.parse(row.data));
  }

  async function get(entity, id) {
    const row = await db.prepare('SELECT data FROM entities WHERE entity = ? AND id = ?').bind(entity, id).first();
    return row ? JSON.parse(row.data) : null;
  }

  async function put(entity, item) {
    const data = JSON.stringify(item);
    if (data.length > MAX_ITEM_BYTES) return json(413, { error: 'too_large' });
    await db.prepare('INSERT OR REPLACE INTO entities (entity, id, data, updated) VALUES (?, ?, ?, ?)')
      .bind(entity, item.id, data, item.updated_date).run();
    return json(200, item);
  }

  // Sorğunu özü cavablayırsa Response, yoxsa null qaytarır.
  async function handle({ method, pathname, body, user }) {
    const match = /^\/api\/entities\/([A-Za-z]+)(?:\/([^/]+))?$/.exec(pathname || '');
    if (pathname === '/api/storage') return method === 'GET' ? json(200, { shared: true }) : null;
    if (!match) return null;
    const [, entity, rawId] = match;
    if (!ENTITIES.includes(entity)) return json(404, { error: 'unknown_entity' });
    const id = rawId ? decodeURIComponent(rawId) : null;
    if (id !== null && !ID.test(id)) return json(400, { error: 'bad_id' });
    await init();

    let input = null;
    if (method === 'POST' || method === 'PUT') {
      try {
        input = JSON.parse(body.toString('utf8') || 'null');
      } catch {
        return json(400, { error: 'bad_json' });
      }
      if (!input || typeof input !== 'object' || Array.isArray(input)) return json(400, { error: 'bad_json' });
    }
    const now = new Date().toISOString();

    if (!id && method === 'GET') return json(200, await list(entity));
    if (!id && method === 'POST') {
      const itemId = input.id && ID.test(String(input.id)) ? String(input.id) : newId(entity);
      return put(entity, { created_date: now, created_by: user.username, ...input, id: itemId, updated_date: now });
    }
    if (!id && method === 'DELETE') {
      const { meta } = await db.prepare('DELETE FROM entities WHERE entity = ?').bind(entity).run();
      return json(200, { success: true, deleted: meta?.changes ?? 0 });
    }
    if (id && method === 'GET') {
      const item = await get(entity, id);
      return item ? json(200, item) : json(404, { error: 'not_found' });
    }
    if (id && method === 'PUT') {
      const current = await get(entity, id);
      if (!current) return json(404, { error: 'not_found' });
      return put(entity, { ...current, ...input, id, created_date: current.created_date, updated_date: now });
    }
    if (id && method === 'DELETE') {
      await db.prepare('DELETE FROM entities WHERE entity = ? AND id = ?').bind(entity, id).run();
      return json(200, { success: true, id });
    }
    return json(405, { error: 'method_not_allowed' });
  }

  return { handle };
}
