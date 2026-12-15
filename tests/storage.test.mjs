// Ortaq saxlama (D1) və e-poçt API-ləri. D1 əvəzinə eyni API-li yaddaş bazası işlədilir.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStorage } from '../server/storage.mjs';
import { createEmail } from '../server/email.mjs';

// storage.mjs-in işlətdiyi SQL əmrləri üçün kiçik D1 imitasiyası.
function fakeD1() {
  const rows = new Map();
  const chunks = new Map();
  const k = (...a) => a.join('\u0000');
  const dropChunks = (entity, id) => {
    let n = 0;
    for (const [key, c] of chunks) if (c.entity === entity && (id === undefined || c.id === id)) { chunks.delete(key); n++; }
    return n;
  };
  return {
    rows,
    chunks,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async run() {
          if (sql.startsWith('CREATE')) return { meta: {} };
          if (sql.startsWith('INSERT OR REPLACE INTO entities')) {
            const [entity, id, data, updated] = args;
            if (data.length > 2000000) throw new Error('D1: row too big');
            rows.set(k(entity, id), { entity, id, data, updated });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith('INSERT INTO entity_chunks')) {
            const [entity, id, n, data] = args;
            if (data.length > 2000000) throw new Error('D1: row too big');
            chunks.set(k(entity, id, n), { entity, id, n, data });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith('DELETE FROM entity_chunks WHERE entity = ? AND id = ?')) return { meta: { changes: dropChunks(args[0], args[1]) } };
          if (sql.startsWith('DELETE FROM entity_chunks WHERE entity = ?')) return { meta: { changes: dropChunks(args[0]) } };
          if (sql.startsWith('DELETE FROM entities WHERE entity = ? AND id = ?')) {
            return { meta: { changes: rows.delete(k(args[0], args[1])) ? 1 : 0 } };
          }
          if (sql.startsWith('DELETE FROM entities WHERE entity = ?')) {
            let n = 0;
            for (const [key, row] of rows) if (row.entity === args[0]) { rows.delete(key); n++; }
            return { meta: { changes: n } };
          }
          throw new Error(`unexpected: ${sql}`);
        },
        async all() {
          if (sql.includes('FROM entity_chunks')) {
            const list = [...chunks.values()].filter((c) => c.entity === args[0] && c.id === args[1]).sort((a, b) => a.n - b.n);
            return { results: list.map((c) => ({ n: c.n, data: c.data })) };
          }
          const list = [...rows.values()].filter((r) => r.entity === args[0]).sort((a, b) => (a.updated < b.updated ? 1 : -1));
          return { results: list.slice(0, args[1]).map((r) => ({ data: r.data })) };
        },
        async first() {
          const row = rows.get(k(args[0], args[1]));
          return row ? { data: row.data } : null;
        },
      };
      return stmt;
    },
  };
}

const user = { username: 'aqil', role: 'admin' };
const call = async (api, method, pathname, body) => {
  const res = await api.handle({ method, pathname, body: Buffer.from(body === undefined ? '' : JSON.stringify(body)), user });
  return res && { status: res.status, body: await res.json() };
};

test('saxlama: yarat, siyahı, yenilə, sil — bütün istifadəçilər üçün ortaq', async () => {
  const api = createStorage(fakeD1());
  assert.deepEqual((await call(api, 'GET', '/api/storage')).body, { shared: true });
  const created = (await call(api, 'POST', '/api/entities/Datasheet', { model: 'Panel', side_lengths: [1, 2] })).body;
  assert.match(created.id, /^datasheet_/);
  assert.equal(created.created_by, 'aqil');
  assert.equal((await call(api, 'GET', '/api/entities/Datasheet')).body.length, 1);
  const updated = (await call(api, 'PUT', `/api/entities/Datasheet/${created.id}`, { model: 'Panel 2' })).body;
  assert.equal(updated.model, 'Panel 2');
  assert.deepEqual(updated.side_lengths, [1, 2], 'qalan sahələr saxlanılır');
  assert.equal(updated.created_date, created.created_date);
  assert.equal((await call(api, 'DELETE', `/api/entities/Datasheet/${created.id}`)).status, 200);
  assert.equal((await call(api, 'GET', '/api/entities/Datasheet')).body.length, 0);
});

test('saxlama: köçürmədə id saxlanılır, naməlum entity və pis id rədd edilir', async () => {
  const api = createStorage(fakeD1());
  const kept = (await call(api, 'POST', '/api/entities/Layout', { id: 'layout_1_abc', name: 'Maket' })).body;
  assert.equal(kept.id, 'layout_1_abc');
  // Hazır şablonun adı / silinməsi: id hazır şablonun id-sidir.
  const preset = (await call(api, 'POST', '/api/entities/Preset', { id: 'l-profile', name: 'Künc' })).body;
  assert.equal(preset.id, 'l-profile');
  assert.equal((await call(api, 'PUT', '/api/entities/Preset/l-profile', { deleted: true })).body.name, 'Künc');
  assert.equal((await call(api, 'GET', '/api/entities/Secrets')).status, 404);
  assert.equal((await call(api, 'GET', '/api/entities/Layout/..%2F..')).status, 400);
  assert.equal((await call(api, 'PUT', '/api/entities/Layout/yoxdur', { a: 1 })).status, 404);
  assert.equal(await api.handle({ method: 'GET', pathname: '/api/ai/status', body: Buffer.alloc(0), user }), null);
});

test('saxlama: böyük kitab hissələrlə saxlanır və bütöv qayıdır, silinəndə hissələr də silinir', async () => {
  const db = fakeD1();
  const api = createStorage(db);
  const blob = 'şəkil'.repeat(1300 * 1000);
  const created = (await call(api, 'POST', '/api/entities/Datasheet', { name: 'polarus', blob })).body;
  assert.equal(created.blob.length, blob.length);
  assert.ok(db.chunks.size >= 13, 'hissələr yaradılıb');
  const got = (await call(api, 'GET', `/api/entities/Datasheet/${created.id}`)).body;
  assert.equal(got.blob, blob);
  assert.equal((await call(api, 'GET', '/api/entities/Datasheet')).body[0].blob, blob);
  // Kiçilən kitab adi sətirə qayıdır, köhnə hissələr qalmır.
  await call(api, 'PUT', `/api/entities/Datasheet/${created.id}`, { blob: 'kiçik' });
  assert.equal(db.chunks.size, 0);
  assert.equal((await call(api, 'GET', `/api/entities/Datasheet/${created.id}`)).body.blob, 'kiçik');
  await call(api, 'PUT', `/api/entities/Datasheet/${created.id}`, { blob });
  await call(api, 'DELETE', `/api/entities/Datasheet/${created.id}`);
  // Kitabın hissələri silinir, yalnız səbətdəki surət qalır.
  assert.ok([...db.chunks.values()].every((c) => c.entity === 'BookTrash'));
  assert.deepEqual([...db.rows.values()].map((r) => r.entity), ['BookTrash']);
  assert.equal((await call(api, 'GET', `/api/entities/BookTrash/${created.id}`)).body.item.blob, blob);
  await call(api, 'DELETE', `/api/entities/BookTrash/${created.id}`);
  assert.equal(db.chunks.size, 0);
  assert.equal(db.rows.size, 0);
});

test('saxlama: pozuq JSON qəbul edilmir, hamısını silmək işləyir', async () => {
  const api = createStorage(fakeD1());
  const bad = await api.handle({ method: 'POST', pathname: '/api/entities/Datasheet', body: Buffer.from('{pozuq'), user });
  assert.equal(bad.status, 400);
  await call(api, 'POST', '/api/entities/EmailRecipient', { email: 'a@b.az' });
  await call(api, 'POST', '/api/entities/EmailRecipient', { email: 'c@d.az' });
  assert.equal((await call(api, 'DELETE', '/api/entities/EmailRecipient')).body.deleted, 2);
});

test('e-poçt: qurulmayıbsa göndərmir və bunu açıq deyir', async () => {
  const api = createEmail({});
  assert.deepEqual((await call(api, 'GET', '/api/email/status')).body, { configured: false });
  const res = await call(api, 'POST', '/api/email/send', { to: ['a@b.az'], subject: 's' });
  assert.equal(res.status, 503);
  assert.equal(res.body.error, 'not_configured');
});

test('e-poçt: Resend-ə hər ünvana ayrıca, qoşmalarla göndərilir', async () => {
  const sent = [];
  const fakeFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push({ url, auth: init.headers.Authorization, body });
    return { ok: body.to[0] !== 'pis@ecolife.az', status: body.to[0] === 'pis@ecolife.az' ? 422 : 200 };
  };
  const api = createEmail({ RESEND_API_KEY: 're_test', EMAIL_FROM: 'DXF <dxf@ecolife.az>' }, fakeFetch);
  assert.equal((await call(api, 'GET', '/api/email/status')).body.configured, true);
  const res = await call(api, 'POST', '/api/email/send', {
    to: ['a@ecolife.az', 'pis@ecolife.az'],
    subject: 'Sənəd\r\nBcc: x@y.z',
    text: '<b>salam</b>',
    attachments: [{ filename: 'panel.pdf', content: Buffer.from('%PDF').toString('base64') }],
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { sent: 1, total: 2, failed: ['pis@ecolife.az'] });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  assert.equal(sent[0].auth, 'Bearer re_test');
  assert.deepEqual(sent[0].body.to, ['a@ecolife.az']);
  assert.ok(!sent[0].body.subject.includes('\n'), 'başlığa sətir sonu düşmür');
  assert.ok(sent[0].body.html.includes('&lt;b&gt;'), 'mətn HTML kimi icra olunmur');
  assert.equal(sent[0].body.attachments[0].filename, 'panel.pdf');
});

test('e-poçt: pis ünvan, çox alıcı və qadağan fayl adı rədd edilir', async () => {
  const api = createEmail({ RESEND_API_KEY: 'k', EMAIL_FROM: 'a@b.az' }, async () => ({ ok: true }));
  assert.equal((await call(api, 'POST', '/api/email/send', { to: ['yox'], subject: 's' })).status, 400);
  assert.equal((await call(api, 'POST', '/api/email/send', { to: Array.from({ length: 11 }, (_, i) => `u${i}@b.az`), subject: 's' })).status, 400);
  assert.equal((await call(api, 'POST', '/api/email/send', { to: ['a@b.az'], subject: 's', attachments: [{ filename: 'virus.exe', content: 'AA==' }] })).status, 400);
});

test('e-poçt: boş başlıq susmaya görə, xlsx/json əlavələr və sətir sonu', async () => {
  const sent = [];
  const api = createEmail({ RESEND_API_KEY: 'k', EMAIL_FROM: 'a@b.az' }, async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200 }; });
  const res = await call(api, 'POST', '/api/email/send', {
    to: ['a@b.az'],
    subject: '   ',
    text: 'bir\niki',
    attachments: [{ filename: 'x.xlsx', content: 'AA==' }, { filename: 'k.dxfbook.json', content: 'AA==' }],
  });
  assert.equal(res.status, 200);
  assert.equal(sent[0].subject, 'DXF Konstruktor');
  assert.ok(sent[0].html.includes('white-space:pre-wrap'));
  assert.ok(sent[0].text.startsWith('bir\niki'));
  assert.equal(sent[0].attachments.length, 2);
});

test('saxlama: silinən kitab 30 gün səbətdə qalır və bərpa olunur', async () => {
  const db = fakeD1();
  const api = createStorage(db);
  const made = (await call(api, 'POST', '/api/entities/Datasheet', { model: 'Polarus', book: { sheets: [{}, {}] } })).body;
  assert.equal((await call(api, 'DELETE', `/api/entities/Datasheet/${made.id}`)).status, 200);
  assert.equal((await call(api, 'GET', '/api/entities/Datasheet')).body.length, 0);
  const trash = (await call(api, 'GET', '/api/entities/BookTrash')).body;
  assert.equal(trash.length, 1);
  assert.equal(trash[0].name, 'Polarus');
  assert.equal(trash[0].sheets, 2);
  assert.equal(trash[0].item, undefined, 'siyahıda kitabın özü yoxdur');
  const full = (await call(api, 'GET', `/api/entities/BookTrash/${made.id}`)).body;
  assert.equal(full.item.model, 'Polarus');
  // Bərpa: kitab öz id-si ilə qayıdır, səbətdən silinir (səbət silinməsi yenidən səbətə düşmür).
  await call(api, 'POST', '/api/entities/Datasheet', full.item);
  await call(api, 'DELETE', `/api/entities/BookTrash/${made.id}`);
  const books = (await call(api, 'GET', '/api/entities/Datasheet')).body;
  assert.equal(books.length, 1);
  assert.equal(books[0].id, made.id);
  assert.equal((await call(api, 'GET', '/api/entities/BookTrash')).body.length, 0);
  // 30 gündən köhnə səbət yazısı siyahı açılanda silinir.
  await call(api, 'POST', '/api/entities/BookTrash', { id: 'old1', name: 'X', deleted_at: new Date(Date.now() - 31 * 86400000).toISOString() });
  assert.equal((await call(api, 'GET', '/api/entities/BookTrash')).body.length, 0);
  assert.equal((await call(api, 'GET', '/api/entities/BookTrash/old1')).status, 404);
});
