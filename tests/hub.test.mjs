// Mindmap-in ümumi axtarışı üçün kitab siyahısı: bilet, mənşə, böyük (hissələrə bölünmüş) kitablar.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createAi } from '../server/ai.mjs';
import { createAuth, parseUsers } from '../server/auth.mjs';
import { createGuard } from '../server/guard.mjs';
import { createHub } from '../server/hub.mjs';
import { createMindmapSso } from '../server/mindmapSso.mjs';
import { createStorage } from '../server/storage.mjs';
import { handleRequest } from '../worker/app.mjs';

const TICKET = `${'a'.repeat(30)}.${'B'.repeat(43)}`;

function createApp() {
  const db = new DatabaseSync(':memory:');
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  const storage = createStorage({ prepare });
  const mindmap = { fail: false };
  const fetchImpl = async (_url, init) => {
    if (mindmap.fail) throw new Error('offline');
    const ok = JSON.parse(init.body).ticket === TICKET;
    return new Response(JSON.stringify(ok ? { ok: true, employee: { id: 'emp-7' } } : { ok: false, error: 'invalid_ticket' }), { status: ok ? 200 : 401 });
  };
  const sso = createMindmapSso({ MINDMAP_URL: 'https://mindmap.test', PUBLIC_ORIGIN: 'https://dxf.test' }, { fetchImpl, checks: new Map() });
  const guard = createGuard();
  const deps = {
    auth: createAuth({ source: { getUsers: () => parseUsers('aqil:parol-1:admin'), secret: 's' }, guard, sso }),
    ai: createAi({ env: {}, guard }), assets: { fetch: async () => new Response('app') }, apis: [storage], hub: createHub({ sso, storage }),
  };
  const ask = async (body, { origin = 'https://mindmap.test', method = 'POST' } = {}) => {
    const response = await handleRequest(new Request('https://dxf.test/dxf/api/hub', { method, headers: { Origin: origin }, ...(method === 'POST' ? { body: JSON.stringify({ ticket: TICKET, op: 'search', q: '', ...body }) } : {}) }), deps);
    return { status: response.status, headers: response.headers, data: await response.json() };
  };
  const save = (item) => storage.handle({ method: 'POST', pathname: '/api/entities/Datasheet', body: Buffer.from(JSON.stringify(item)), user: { username: 'aqil' } });
  return { ask, save, db, mindmap };
}
const names = (r) => r.data.items.map((x) => x.title);

test('yalnız Mindmap-in təsdiqlədiyi bilet və Mindmap mənşəyi qəbul olunur', async () => {
  const { ask, mindmap } = createApp();
  const ok = await ask({});
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://mindmap.test');
  assert.equal(ok.headers.get('Access-Control-Allow-Credentials'), null);
  assert.equal((await ask({}, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await ask({}, { method: 'GET' })).status, 405);
  for (const ticket of ['', null, 'x', `${'c'.repeat(30)}.${'D'.repeat(43)}`]) assert.equal((await ask({ ticket })).status, 401);
  for (const bad of [{ op: 'x' }, { q: 5 }, { q: 'a'.repeat(101) }]) assert.equal((await ask(bad)).status, 400);
  mindmap.fail = true;
  assert.equal((await ask({ ticket: `${'e'.repeat(30)}.${'F'.repeat(43)}` })).status, 401, 'Mindmap əlçatmaz ikən naməlum bilet keçmir');
});

test('kitablar adı ilə tapılır, şablon və məzmun qaytarılmır', async () => {
  const { ask, save } = createApp();
  await save({ id: 'b1', model: 'Gənclik vitrini', book: { sheets: [{ name: 'gizli' }] } });
  await save({ id: 'b2', model: 'Витрина', book: { sheets: [] } });
  await save({ id: 't1', model: 'Gənclik şablonu' });
  assert.deepEqual(names(await ask({})).sort(), ['Gənclik vitrini', 'Витрина'].sort());
  const [item] = (await ask({ q: 'GENCLIK' })).data.items;
  assert.deepEqual({ ...item, sub: '' }, { kind: 'book', id: 'b1', title: 'Gənclik vitrini', sub: '', path: '/?book=b1' });
  assert.deepEqual(names(await ask({ q: 'витрина' })), ['Витрина']);
});

test('böyük kitab: köhnə göstəricidə ad yoxdursa bir dəfə tamamlanır, kitab dəyişmir', async () => {
  const { ask, save, db } = createApp();
  await save({ id: 'big', model: 'Böyük kitab', book: { sheets: [{ image: 'x'.repeat(1_200_000) }] } });
  const row = () => db.prepare("SELECT data, updated FROM entities WHERE id = 'big'").get();
  assert.equal(JSON.parse(row().data).model, 'Böyük kitab');
  const { __chunks, id } = JSON.parse(row().data);
  db.prepare("UPDATE entities SET data = ? WHERE id = 'big'").run(JSON.stringify({ __chunks, id }));
  const { updated } = row();
  assert.deepEqual(names(await ask({ q: 'boyuk' })), ['Böyük kitab']);
  assert.equal(JSON.parse(row().data).model, 'Böyük kitab');
  assert.equal(row().updated, updated);
});
