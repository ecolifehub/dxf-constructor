// Şablonlar, maketlər və e-poçt ünvanları serverdə (Cloudflare D1) saxlanılır:
// bütün işçilər eyni siyahını görür, brauzer keşi təmizlənəndə heç nə itmir.
// db — D1 bazası (prepare().bind().run()/all()/first()); testlərdə eyni API-li yaddaş bazası.

export const ENTITIES = ['Datasheet', 'Layout', 'EmailRecipient', 'Preset', 'DxfTemplate', 'UserPref', 'RibModel', 'RibMesh', 'BookTrash'];
// Silinən kitab (Datasheet) 30 gün səbətdə qalır: BookTrash { id, item, name, sheets, deleted_at, deleted_by }.
export const TRASH_DAYS = 30;
const TRASH_MS = TRASH_DAYS * 24 * 3600 * 1000;
// D1-də bir sətir ≤ 2 MB ola bilər: böyük obyekt (məs. şəkilli kitab) hissələrə
// bölünüb entity_chunks cədvəlində saxlanır. Yuxarı hədd — Worker sorğusunun
// həddindən bir az az (Cloudflare: 100 MB).
const MAX_ITEM_BYTES = 90 * 1024 * 1024;
const CHUNK_CHARS = 500 * 1000;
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
    ).run().then(() => db.prepare(
      'CREATE TABLE IF NOT EXISTS entity_chunks (entity TEXT NOT NULL, id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (entity, id, n))',
    ).run()).catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  };

  // Bir neçə yazı birlikdə (D1 batch — ya hamısı, ya heç biri).
  const runAll = async (stmts) => {
    if (typeof db.batch === 'function') return db.batch(stmts);
    for (const st of stmts) await st.run();
    return null;
  };
  const CHUNKED = '{"__chunks":';

  // Sətirdəki mətn: adi JSON və ya hissələrə bölünmüş obyektin göstəricisi.
  async function parseRow(entity, data) {
    if (!data.startsWith(CHUNKED)) return JSON.parse(data);
    const { __chunks: n, id } = JSON.parse(data);
    const { results } = await db.prepare('SELECT n, data FROM entity_chunks WHERE entity = ? AND id = ? ORDER BY n').bind(entity, id).all();
    if (results.length !== n) throw new Error(`chunks_missing ${entity}/${id}`);
    return JSON.parse(results.map((row) => row.data).join(''));
  }

  const pointer = (n, item) => JSON.stringify({ __chunks: n, id: item.id, ...(item.book ? { model: String(item.model || '').slice(0, 200) } : {}) });

  /** Kitabların adları (məzmunsuz), son dəyişəndən başlayaraq. */
  async function bookNames() {
    await init();
    const { results } = await db.prepare(
      `SELECT id, updated, json_extract(data, '$.model') AS model, json_extract(data, '$.__chunks') AS chunks,
              CASE WHEN json_type(data, '$.book') = 'object' THEN 1 ELSE 0 END AS book
         FROM entities WHERE entity = 'Datasheet' ORDER BY updated DESC LIMIT ?`,
    ).bind(MAX_ITEMS).all();
    const books = [];
    for (const row of results) {
      let name = row.model;
      if (row.chunks && name === null) {
        // Köhnə böyük kitab: göstəricisində ad yoxdur. Bir dəfə oxunur və ad göstəriciyə yazılır.
        const old = JSON.stringify({ __chunks: row.chunks, id: row.id });
        const item = await parseRow('Datasheet', old).catch(() => null);
        if (!item?.book) continue;
        name = item.model || '';
        await db.prepare("UPDATE entities SET data = ? WHERE entity = 'Datasheet' AND id = ? AND data = ?").bind(pointer(row.chunks, item), row.id, old).run();
      } else if (!row.chunks && !row.book) continue;
      books.push({ id: row.id, name: name || row.id, updated: row.updated });
    }
    return books;
  }

  async function list(entity) {
    const { results } = await db.prepare('SELECT data FROM entities WHERE entity = ? ORDER BY updated DESC LIMIT ?').bind(entity, MAX_ITEMS).all();
    const items = await Promise.all(results.map((row) => parseRow(entity, row.data).catch(() => null)));
    return items.filter(Boolean);
  }

  async function get(entity, id) {
    const row = await db.prepare('SELECT data FROM entities WHERE entity = ? AND id = ?').bind(entity, id).first();
    return row ? parseRow(entity, row.data) : null;
  }

  async function put(entity, item) {
    const data = JSON.stringify(item);
    if (data.length > MAX_ITEM_BYTES) return json(413, { error: 'too_large' });
    const stmts = [db.prepare('DELETE FROM entity_chunks WHERE entity = ? AND id = ?').bind(entity, item.id)];
    let row = data;
    if (data.length > CHUNK_CHARS) {
      const n = Math.ceil(data.length / CHUNK_CHARS);
      for (let i = 0; i < n; i++) {
        stmts.push(db.prepare('INSERT INTO entity_chunks (entity, id, n, data) VALUES (?, ?, ?, ?)')
          .bind(entity, item.id, i, data.slice(i * CHUNK_CHARS, (i + 1) * CHUNK_CHARS)));
      }
      row = pointer(n, item);
    }
    stmts.push(db.prepare('INSERT OR REPLACE INTO entities (entity, id, data, updated) VALUES (?, ?, ?, ?)')
      .bind(entity, item.id, row, item.updated_date));
    await runAll(stmts);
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

    if (!id && method === 'GET' && entity === 'BookTrash') {
      // Səbətin siyahısı yüngüldür (kitabın özü yox), 30 gündən köhnələr silinir.
      const items = await list(entity);
      const keep = [];
      for (const t of items) {
        if (Date.parse(t.deleted_at || t.updated_date || 0) < Date.now() - TRASH_MS) {
          await runAll([
            db.prepare('DELETE FROM entity_chunks WHERE entity = ? AND id = ?').bind(entity, t.id),
            db.prepare('DELETE FROM entities WHERE entity = ? AND id = ?').bind(entity, t.id),
          ]);
        } else {
          const { item, ...rest } = t;
          keep.push(rest);
        }
      }
      return json(200, keep);
    }
    if (!id && method === 'GET') return json(200, await list(entity));
    if (!id && method === 'POST') {
      const itemId = input.id && ID.test(String(input.id)) ? String(input.id) : newId(entity);
      return put(entity, { created_date: now, created_by: user.username, ...input, id: itemId, updated_date: now });
    }
    if (!id && method === 'DELETE') {
      await db.prepare('DELETE FROM entity_chunks WHERE entity = ?').bind(entity).run();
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
      if (entity === 'Datasheet') {
        // Kitab birdəfəlik silinmir — əvvəl səbətə düşür (30 gün).
        const current = await get(entity, id).catch(() => null);
        if (current) {
          const name = current.model || current.name || id;
          const sheets = Array.isArray(current.book?.sheets) ? current.book.sheets.length : 0;
          const saved = await put('BookTrash', { id, item: current, name, sheets, is_book: !!current.book, deleted_at: now, deleted_by: user.username, created_date: now, updated_date: now });
          if (saved.status !== 200) return saved;
        }
      }
      await runAll([
        db.prepare('DELETE FROM entity_chunks WHERE entity = ? AND id = ?').bind(entity, id),
        db.prepare('DELETE FROM entities WHERE entity = ? AND id = ?').bind(entity, id),
      ]);
      return json(200, { success: true, id });
    }
    return json(405, { error: 'method_not_allowed' });
  }

  return { handle, bookNames };
}
