// «Mindmap ilə daxil ol»: state/PKCE, sessiya, rol, xətalar; parolla giriş əvvəlki kimi qalır.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createAi } from '../server/ai.mjs';
import { createAuth, parseUsers } from '../server/auth.mjs';
import { createGuard } from '../server/guard.mjs';
import { createMindmapSso } from '../server/mindmapSso.mjs';
import { handleRequest } from '../worker/app.mjs';

const ENV = { MINDMAP_URL: 'https://mindmap.test', PUBLIC_ORIGIN: 'https://dxf.test' };
const employee = { id: 'emp-7', login: 'aqil', name: 'Aqil M.', admin: false };

function createApp({ env = ENV, status = 200, body = { ok: true, employee, mustChange: false, ticket: 'bilet' }, fail = false } = {}) {
  const calls = [];
  const clock = { now: Date.now() };
  const check = { status: 200, body: { ok: true, employee } };
  const fetchImpl = async (url, init) => {
    const sent = JSON.parse(init.body);
    calls.push({ url, body: sent });
    if (sent.action === 'dxf-check') {
      if (check.fail) throw new Error('offline');
      return new Response(check.html || JSON.stringify(check.body), { status: check.status });
    }
    if (fail) throw new Error('offline');
    return new Response(JSON.stringify(body), { status });
  };
  const guard = createGuard();
  const users = parseUsers('aqil:parol-1:admin');
  const deps = {
    auth: createAuth({ source: { getUsers: () => users, secret: 'test-secret' }, guard, sso: createMindmapSso(env, { fetchImpl, now: () => clock.now, checks: new Map() }) }),
    ai: createAi({ env: {}, guard }),
    assets: { fetch: async () => new Response('app') },
  };
  const app = (url, headers = {}, origin = 'https://dxf.test') =>
    handleRequest(new Request(origin + url, { headers: { host: new URL(origin).host, ...headers } }), deps);
  return { app, calls, clock, check };
}

async function begin(app) {
  const start = await app('/dxf/sso/start');
  return { start, url: new URL(start.headers.get('Location')), cookie: start.headers.get('Set-Cookie').split(';')[0] };
}

test('start: Mindmap-ə state və challenge ilə gedir, verifier yalnız HttpOnly cookie-dədir', async () => {
  const { app } = createApp();
  const { start, url, cookie } = await begin(app);
  assert.equal(start.status, 303);
  assert.equal(url.origin + url.pathname, 'https://mindmap.test/sso/dxf');
  assert.equal(url.searchParams.get('return'), 'https://dxf.test/dxf/sso/callback');
  const [state, verifier] = cookie.split('=')[1].split('.');
  assert.equal(url.searchParams.get('state'), state);
  assert.equal(url.searchParams.get('challenge'), createHash('sha256').update(verifier).digest('base64url'));
  assert.ok(!url.href.includes(verifier));
  assert.match(start.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
});

test('başqa ünvandan başlayan giriş əsas ünvana keçir', async () => {
  const { app } = createApp();
  const response = await app('/dxf/sso/start', {}, 'https://ecolife.test');
  assert.equal(response.headers.get('Location'), 'https://dxf.test/dxf/sso/start');
  assert.equal(response.headers.get('Set-Cookie'), null);
});

test('callback: sessiya açılır, ad və rol Mindmap-dəndir, köhnə eyniadlı hesabla qarışmır', async () => {
  const { app, calls } = createApp();
  const { url, cookie } = await begin(app);
  const response = await app(`/dxf/sso/callback?code=abc&state=${url.searchParams.get('state')}`, { cookie });
  assert.equal(response.headers.get('Location'), '/dxf/');
  assert.equal(calls[0].url, 'https://mindmap.test/api/auth');
  assert.equal(calls[0].body.action, 'dxf-sso-exchange');
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.match(cookies[0], /HttpOnly; SameSite=Strict; Max-Age=43200; Secure/);
  const session = cookies[0].split(';')[0];
  assert.deepEqual(await (await app('/dxf/api/me', { cookie: session })).json(), { username: 'aqil@mindmap', role: 'user', name: 'Aqil M.' });
  assert.equal((await app('/dxf/api/me', { cookie: `${session}x` })).status, 401);
  const [payload, expires, signature] = session.split('=')[1].split('.');
  const forged = `mm-${Buffer.from(JSON.stringify({ ...employee, admin: true })).toString('base64url')}`;
  assert.notEqual(payload, forged);
  assert.equal((await app('/dxf/api/me', { cookie: `dxf_session=${forged}.${expires}.${signature}` })).status, 401);
  assert.equal((await app('/dxf/api/me', { cookie: `dxf_session=${payload}.${Number(expires) + 9999}.${signature}` })).status, 401);
});

test('linkdəki kitab girişdən sonra açılır, başqa ünvan qəbul olunmur', async () => {
  const { app } = createApp();
  for (const [next, location] of [['/?book=datasheet_1', '/dxf/?book=datasheet_1'], ['//evil.com', '/dxf/'], ['https://evil.com', '/dxf/'], ['/?x=1\r\nSet-Cookie:a', '/dxf/'], ['/api/me', '/dxf/']]) {
    const start = await app(`/dxf/sso/start?next=${encodeURIComponent(next)}`);
    const state = new URL(start.headers.get('Location')).searchParams.get('state');
    const response = await app(`/dxf/sso/callback?code=abc&state=${state}`, { cookie: start.headers.get('Set-Cookie').split(';')[0] });
    assert.equal(response.headers.get('Location'), location);
  }
});

test('Mindmap administratoru DXF-də də administratordur', async () => {
  const { app, check } = createApp({ body: { ok: true, employee: { ...employee, admin: true }, ticket: 'bilet' } });
  check.body = { ok: true, employee: { ...employee, admin: true } };
  const { url, cookie } = await begin(app);
  const response = await app(`/dxf/sso/callback?code=abc&state=${url.searchParams.get('state')}`, { cookie });
  const me = await app('/dxf/api/me', { cookie: response.headers.getSetCookie()[0].split(';')[0] });
  assert.equal((await me.json()).role, 'admin');
});

test('yanlış state, cookie-siz və kodsuz qayıdış Mindmap-ə sorğu göndərmədən rədd edilir', async () => {
  const { app, calls } = createApp();
  const { url, cookie } = await begin(app);
  const state = url.searchParams.get('state');
  for (const [query, headers] of [[`code=a&state=x${state.slice(1)}y`, { cookie }], [`code=a&state=${state}`, {}], [`state=${state}`, { cookie }], ['', { cookie: 'dxf_sso=.' }]]) {
    const response = await app(`/dxf/sso/callback?${query}`, headers);
    assert.equal(response.headers.get('Location'), '/dxf/login?sso=expired');
  }
  assert.equal(calls.length, 0);
});

test('xətalar giriş səhifəsində göstərilir, sessiya açılmır', async () => {
  for (const [options, error] of [
    [{ status: 403, body: { ok: false, error: 'inactive' } }, 'inactive'],
    [{ body: { ok: true, employee, mustChange: true, ticket: 'bilet' } }, 'password_change'],
    [{ status: 500, body: {} }, 'failed'],
    [{ fail: true }, 'unreachable'],
  ]) {
    const { app } = createApp(options);
    const { url, cookie } = await begin(app);
    const response = await app(`/dxf/sso/callback?code=abc&state=${url.searchParams.get('state')}`, { cookie });
    assert.equal(response.headers.get('Location'), `/dxf/login?sso=${error}`);
    assert.ok(!response.headers.getSetCookie().some((item) => item.startsWith('dxf_session=')));
    assert.match(await (await app(`/dxf/login?sso=${error}`)).text(), /role="alert"/);
  }
});

async function signIn(created) {
  const { url, cookie } = await begin(created.app);
  const response = await created.app(`/dxf/sso/callback?code=abc&state=${url.searchParams.get('state')}`, { cookie });
  const session = response.headers.getSetCookie()[0].split(';')[0];
  return async () => (await created.app('/dxf/api/me', { cookie: session })).status;
}
const MIN = 60_000;

test('açıq sessiya 5 dəqiqədən bir yoxlanır, bağlanan işçi çıxarılır', async () => {
  const created = createApp();
  const me = await signIn(created);
  const checked = () => created.calls.filter((call) => call.body.action === 'dxf-check').length;
  assert.equal(await me(), 200);
  assert.equal(await me(), 200);
  assert.equal(checked(), 1);
  assert.equal(created.calls.at(-1).body.ticket, 'bilet');
  Object.assign(created.check, { status: 403, body: { ok: false, error: 'no_access' } });
  created.clock.now += 4 * MIN;
  assert.equal(await me(), 200);
  created.clock.now += 1 * MIN;
  assert.equal(await me(), 401);
  Object.assign(created.check, { status: 200, body: { ok: true, employee } });
  created.clock.now += 1 * MIN;
  assert.equal(await me(), 200);
});

test('Mindmap cavab verməsə sessiya qalır, rədd edilmiş işçi isə açılmır', async () => {
  const created = createApp();
  const me = await signIn(created);
  for (const broken of [{ fail: true }, { fail: false, status: 502, body: {} }, { status: 403, html: '<html>' }]) {
    Object.assign(created.check, broken);
    created.clock.now += 6 * MIN;
    assert.equal(await me(), 200);
  }
  Object.assign(created.check, { html: '', status: 401, body: { ok: false, error: 'invalid_ticket' } });
  created.clock.now += 6 * MIN;
  assert.equal(await me(), 401);
  created.check.fail = true;
  created.clock.now += 6 * MIN;
  assert.equal(await me(), 401);
});

test('biletsiz cavabla sessiya açılmır; admin hüququ geri alınanda DXF-də də itir', async () => {
  const without = createApp({ body: { ok: true, employee, mustChange: false } });
  const { url, cookie } = await begin(without.app);
  const response = await without.app(`/dxf/sso/callback?code=abc&state=${url.searchParams.get('state')}`, { cookie });
  assert.equal(response.headers.get('Location'), '/dxf/login?sso=failed');
  const sso = createMindmapSso(ENV, { fetchImpl: async () => new Response(JSON.stringify({ ok: true, employee })), checks: new Map() });
  assert.deepEqual(await sso.check('bilet'), { ok: true, admin: false });
  assert.deepEqual(await sso.check(undefined), { ok: false });
});

test('giriş səhifəsi: düymə yalnız sazlananda var və yalnız Mindmap onu çərçivəyə ala bilər', async () => {
  const on = await createApp().app('/dxf/login?sso=<b>');
  assert.match(on.headers.get('Content-Security-Policy'), /frame-ancestors 'self' https:\/\/mindmap\.test$/);
  const html = await on.text();
  assert.match(html, /href="\/dxf\/sso\/start"/);
  assert.doesNotMatch(html, /role="alert"/);
  const { app } = createApp({ env: {} });
  const off = await app('/dxf/login');
  assert.match(off.headers.get('Content-Security-Policy'), /frame-ancestors 'none'$/);
  assert.doesNotMatch(await off.text(), /sso\/start/);
  assert.equal((await app('/dxf/sso/start', { accept: 'text/html' })).headers.get('Location'), '/dxf/login');
});

test('http ünvanı yalnız lokalda qəbul olunur', () => {
  assert.equal(createMindmapSso({ ...ENV, MINDMAP_URL: 'http://mindmap.test' }), null);
  assert.ok(createMindmapSso({ ...ENV, MINDMAP_URL: 'http://localhost:4000' }));
});
