// Giriş və /dxf ünvanları testləri. Serverin özü işə salınır.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = 8096;
const base = `http://127.0.0.1:${port}`;
const html = { Accept: 'text/html' };
let dir;
let child;

const get = (url, headers = {}) => fetch(base + url, { redirect: 'manual', headers });
const login = (username, password, headers = {}) => fetch(`${base}/dxf/login`, {
  method: 'POST',
  redirect: 'manual',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams({ username, password }),
});

before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'dxfserver-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'users.txt'), 'aqil:parol-1:admin\nvali:parol-2\nbaza:parol-3\n');
  child = spawn('node', ['deploy/windows/serve.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), DXF_DATA_DIR: dir }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try {
      await get('/healthz');
      return;
    } catch {
      await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
  }
  throw new Error('server başlamadı');
});

after(() => {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
});

test('server dayananda özü qalxır, nəzarətçi bağlananda port boşalır', { timeout: 30000 }, async () => {
  const testPort = 8097;
  const url = `http://127.0.0.1:${testPort}/healthz`;
  const supervisor = spawn('node', ['deploy/windows/serve.mjs'], {
    cwd: root, env: { ...process.env, PORT: String(testPort), DXF_DATA_DIR: dir }, stdio: ['ignore', 'pipe', 'ignore'],
  });
  let output = '';
  supervisor.stdout.on('data', (chunk) => { output += chunk; });
  const pids = () => [...output.matchAll(/pid (\d+)/g)].map((m) => Number(m[1]));
  const waitFor = async (check) => {
    for (let i = 0; i < 100; i++) {
      if (await check()) return true;
      await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
    return false;
  };
  const healthy = () => fetch(url).then((res) => res.ok, () => false);
  try {
    assert.ok(await waitFor(() => pids().length === 1 && healthy()));
    process.kill(pids()[0], 'SIGKILL');
    assert.ok(await waitFor(() => pids().length === 2 && healthy()), 'server yenidən qalxmadı');
    assert.notEqual(pids()[0], pids()[1]);
  } finally {
    supervisor.kill('SIGKILL');
  }
  assert.ok(await waitFor(async () => !(await healthy())), 'port boşalmadı');
});

test('kənar ünvanlar /dxf/ altına yönləndirilir', async () => {
  for (const url of ['/', '/login', '/dxf']) {
    const res = await get(url, html);
    assert.equal(res.status, 303, url);
    assert.equal(res.headers.get('location'), '/dxf/', url);
  }
});

test('girişsiz tətbiq faylları verilmir', async () => {
  const res = await get('/dxf/', html);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/dxf/login');
  assert.equal((await get('/dxf/api/me')).status, 401);
  assert.equal((await get('/dxf/api/ai/status')).status, 401);
  assert.equal((await get('/dxf/index.html')).status, 401);
  assert.equal((await get('/dxf/../data/users.txt')).status, 303);
});

test('giriş səhifəsi və loqo girişsiz açılır', async () => {
  const page = await (await get('/dxf/login', html)).text();
  assert.match(page, /action="\/dxf\/login"/);
  assert.match(page, /src="\/dxf\/ecolife-logo.png"/);
  assert.equal((await get('/dxf/ecolife-logo.png')).status, 200);
  assert.equal((await get('/healthz')).status, 200);
});

test('giriş cookie-si /dxf ilə məhdudlaşır və tətbiqi açır', async () => {
  const res = await login('aqil', 'parol-1');
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/dxf/');
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /Path=\/dxf;/);
  const headers = { Cookie: cookie.split(';')[0] };
  assert.equal((await (await get('/dxf/api/me', headers)).json()).username, 'aqil');
  assert.equal((await get('/dxf/', headers)).status, 200);
  assert.equal((await get('/dxf/some/route', headers)).status, 200);
  assert.equal((await get('/dxf/api/ai/status', headers)).status, 200);
  assert.equal((await get('/dxf/missing.js', headers)).status, 404);
  assert.equal((await get('/dxf/..%2f..%2fpackage.json', headers)).status, 400);
});

test('https arxasında cookie Secure olur', async () => {
  const res = await login('aqil', 'parol-1', { 'X-Forwarded-Proto': 'https' });
  assert.match(res.headers.get('set-cookie'), /Secure/);
});

test('tuneldə bir ünvanın səhvləri başqa ünvanı bağlamır', async () => {
  const first = { 'CF-Connecting-IP': '203.0.113.1' };
  const second = { 'CF-Connecting-IP': '203.0.113.2' };
  for (let i = 0; i < 5; i++) await login('vali', 'səhv', first);
  assert.equal((await login('vali', 'parol-2', first)).status, 429);
  assert.equal((await login('vali', 'parol-2', second)).status, 303);
});

test('hesaba ümumi cəhd həddi IP dəyişəndə də işləyir', async () => {
  for (let i = 0; i < 20; i++) await login('baza', 'səhv', { 'CF-Connecting-IP': `198.51.100.${i}` });
  assert.equal((await login('baza', 'parol-3', { 'CF-Connecting-IP': '198.51.100.200' })).status, 429);
});
