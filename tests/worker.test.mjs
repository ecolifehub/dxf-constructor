// Cloudflare Worker məntiqi: giriş, statik fayllar və limitlər. Worker Node-da işə salınır.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAi } from '../server/ai.mjs';
import { createAuth, parseUsers, usersFromEnv } from '../server/auth.mjs';
import { createGuard } from '../server/guard.mjs';
import { handleRequest } from '../worker/app.mjs';

const FILES = {
  '/index.html': '<!doctype html>app',
  '/assets/app-abc.js': 'console.log(1)',
  '/ecolife-logo.png': 'png',
};

function createApp(env = {}) {
  const guard = createGuard();
  const users = parseUsers('aqil:parol-1:admin\nvali:parol-2\n');
  const assets = {
    fetch: async (request) => {
      const body = FILES[new URL(request.url).pathname];
      return new Response(body ?? 'yoxdur', { status: body === undefined ? 404 : 200, headers: { ETag: '"x"' } });
    },
  };
  const deps = { auth: createAuth({ source: { getUsers: () => users, secret: 'test-secret' }, guard }), ai: createAi({ env, guard }), assets };
  return (url, init = {}) => handleRequest(new Request(`https://ecolife.az${url}`, { redirect: 'manual', ...init }), deps);
}

const form = (username, password, ip = '1.1.1.1', remember = false) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': ip },
  body: new URLSearchParams({ username, password, ...(remember ? { remember: '1' } : {}) }).toString(),
});

async function signIn(app) {
  const response = await app('/dxf/login', form('aqil', 'parol-1'));
  assert.equal(response.status, 303);
  return response.headers.get('Set-Cookie').split(';')[0];
}

test('girişsiz səhifə login-ə, fayl sorğusu 401-ə gedir', async () => {
  const app = createApp();
  const page = await app('/dxf/', { headers: { Accept: 'text/html' } });
  assert.equal(page.status, 303);
  assert.equal(page.headers.get('Location'), '/dxf/login');
  assert.equal((await app('/dxf/assets/app-abc.js')).status, 401);
  assert.equal((await app('/dxf/login')).status, 200);
  assert.equal((await app('/dxf/ecolife-logo.png')).status, 200);
});

test('düzgün parol https-də Secure cookie verir, səhv parol vermir', async () => {
  const app = createApp();
  const response = await app('/dxf/login', form('aqil', 'parol-1'));
  assert.match(response.headers.get('Set-Cookie'), /Path=\/dxf; HttpOnly; SameSite=Strict; Secure/);
  const wrong = await app('/dxf/login', form('aqil', 'səhv'));
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers.get('Set-Cookie'), null);
});

test('«Yadda saxla» seçiləndə cookie 30 gün qalır, seçilməyəndə sessiya cookie-sidir', async () => {
  const app = createApp();
  const kept = (await app('/dxf/login', form('aqil', 'parol-1', '1.1.1.1', true))).headers.get('Set-Cookie');
  assert.match(kept, /Max-Age=2592000/);
  const session = (await app('/dxf/login', form('aqil', 'parol-1'))).headers.get('Set-Cookie');
  assert.doesNotMatch(session, /Max-Age/);
  const me = await app('/dxf/api/me', { headers: { Cookie: kept.split(';')[0] } });
  assert.equal(me.status, 200);
  const page = await (await app('/dxf/login')).text();
  assert.match(page, /name="remember"/);
});

test('daxil olan istifadəçi faylları və SPA marşrutunu görür', async () => {
  const app = createApp();
  const headers = { Cookie: await signIn(app) };
  const root = await app('/dxf/', { headers });
  assert.equal(await root.text(), FILES['/index.html']);
  assert.equal(root.headers.get('Cache-Control'), 'no-cache');
  const hashed = await app('/dxf/assets/app-abc.js', { headers });
  assert.equal(hashed.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
  assert.equal(hashed.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(await (await app('/dxf/layihe/1', { headers })).text(), FILES['/index.html']);
  assert.equal((await app('/dxf/yoxdur.js', { headers })).status, 404);
  assert.equal((await app('/dxf/', { headers, method: 'POST' })).status, 405);
  const me = await app('/dxf/api/me', { headers });
  assert.deepEqual(await me.json(), { username: 'aqil', role: 'admin' });
});

test('5 səhv cəhddən sonra ünvan düzgün parolla da bloklanır, başqa ünvan yox', async () => {
  const app = createApp();
  for (let i = 0; i < 5; i++) assert.equal((await app('/dxf/login', form('vali', 'səhv', '2.2.2.2'))).status, 401);
  assert.equal((await app('/dxf/login', form('vali', 'parol-2', '2.2.2.2'))).status, 429);
  assert.equal((await app('/dxf/login', form('vali', 'parol-2', '3.3.3.3'))).status, 303);
});

test('hesaba ümumi cəhd həddi IP dəyişəndə də işləyir', async () => {
  const app = createApp();
  for (let i = 0; i < 20; i++) await app('/dxf/login', form('vali', 'səhv', `198.51.100.${i}`));
  assert.equal((await app('/dxf/login', form('vali', 'parol-2', '198.51.100.200'))).status, 429);
});

test('saxta cookie qəbul olunmur', async () => {
  const app = createApp();
  const cookie = await signIn(app);
  assert.equal((await app('/dxf/api/me', { headers: { Cookie: `${cookie}x` } })).status, 401);
});

test('böyük sorğu 413 qaytarır', async () => {
  const app = createApp();
  const response = await app('/dxf/login', { method: 'POST', body: 'x'.repeat(600 * 1024) });
  assert.equal(response.status, 413);
});

test('AI ayarı secret-dən gəlir, açar cavaba düşmür', async () => {
  const app = createApp({ AI_BASE_URL: 'https://ai.example.com/v1', AI_API_KEY: 'gizli-acar', AI_MODEL: 'model-1' });
  const headers = { Cookie: await signIn(app) };
  const response = await app('/dxf/api/ai/status', { headers });
  const body = await response.text();
  assert.deepEqual(JSON.parse(body), { configured: true, error: null, model: 'model-1', style: 'openai', host: 'ai.example.com' });
  assert.ok(!body.includes('gizli-acar'));
  assert.equal((await app('/dxf/api/ai/status')).status, 401);
});

test('Bedrock ünvanı Converse API kimi, /openai/v1 ünvanı OpenAI-uyğun kimi tanınır', async () => {
  for (const [url, style] of [['https://bedrock-runtime.us-east-1.amazonaws.com', 'converse'], ['https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1', 'openai']]) {
    const app = createApp({ AI_BASE_URL: url, AI_API_KEY: 'ABSK' + 'x'.repeat(1500), AI_MODEL: 'moonshot.kimi-k3.1' });
    const headers = { Cookie: await signIn(app) };
    const body = await (await app('/dxf/api/ai/status', { headers })).json();
    assert.equal(body.configured, true, url);
    assert.equal(body.style, style, url);
  }
});

test('AI: eyni anda ikinci sorğu və dəqiqəlik limit bloklanır', async () => {
  let time = 1_000_000;
  const guard = createGuard(undefined, () => time);
  assert.equal(await guard.allowAi('aqil'), true);
  assert.equal(await guard.allowAi('aqil'), false);
  await guard.finishAi('aqil');
  for (let i = 1; i < 20; i++) {
    assert.equal(await guard.allowAi('aqil'), true);
    await guard.finishAi('aqil');
  }
  assert.equal(await guard.allowAi('aqil'), false);
  time += 61_000;
  assert.equal(await guard.allowAi('aqil'), true);
});

test('AI: yarıda dayanmış sorğu istifadəçini birdəfəlik bloklamır', async () => {
  let time = 1_000_000;
  const guard = createGuard(undefined, () => time);
  await guard.allowAi('aqil');
  time += 7 * 60_000;
  assert.equal(await guard.allowAi('aqil'), true);
});

test('prune köhnə qeydləri silir, aktiv bloku saxlayır', async () => {
  let time = 1_000_000;
  const guard = createGuard(undefined, () => time);
  await guard.recordFailure('kohne', 5);
  time += 2 * 60 * 60_000;
  await guard.recordFailure('blok', 1);
  assert.equal(await guard.prune(), 1);
  assert.equal(await guard.isLocked('blok'), true);
});

test('giriş səhifəsi dili: susmaya görə az, ?lang=ru və cookie ilə rus dili', async () => {
  const app = createApp();
  const az = await (await app('/dxf/login')).text();
  assert.match(az, /<html lang="az">/);
  assert.match(az, /Daxil ol/);
  const ru = await app('/dxf/login?lang=ru');
  assert.match(await ru.text(), /Войти/);
  assert.match(ru.headers.get('Set-Cookie'), /^dxf_lang=ru; Path=\/dxf/);
  const again = await (await app('/dxf/login', { headers: { cookie: 'dxf_lang=ru' } })).text();
  assert.match(again, /Имя пользователя/);
  const bad = await (await app('/dxf/login?lang=xx')).text();
  assert.match(bad, /<html lang="az">/);
});

test('usersFromEnv: DXF_USERS və ayrıca DXF_USER_<AD> secret-ləri birləşir', () => {
  const users = usersFromEnv({
    DXF_USERS: 'aqil:parol-1:admin\n',
    DXF_USER_VALI: 'pa:rol-2:admin',
    DXF_USER_Operator: 'parol-3',
    DXF_USER_: 'boş',
    SESSION_SECRET: 'x',
  });
  assert.deepEqual([...users.keys()].sort(), ['aqil', 'operator', 'vali']);
  assert.deepEqual(users.get('vali'), { username: 'vali', password: 'pa:rol-2', role: 'admin' });
  assert.equal(users.get('operator').role, 'user');
});
