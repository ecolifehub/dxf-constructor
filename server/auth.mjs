// Fayldan istifadəçi girişi: data\users.txt-dəki hesablar serverdə yoxlanılır.
// Giriş olmadan tətbiqin heç bir faylı verilmir. Həm serve.mjs, həm də Vite dev serveri işlədir.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASE_PATH = '/dxf';
const COOKIE = 'dxf_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MAX_BODY_BYTES = 4096;
const MAX_FAILURES = 5;
// Bir hesaba bütün ünvanlardan cəmi cəhd həddi: IP dəyişdirməklə parol seçməyə qarşı.
const MAX_ACCOUNT_FAILURES = 20;
const LOCK_MS = 15 * 60 * 1000;
// Giriş səhifəsinin özünə lazım olan fayllar.
const PUBLIC_PATHS = new Set(['/ecolife-logo.png', '/ecolife-favicon.png']);

const USERS_TEMPLATE = `# DXF Constructor istifadəçiləri
# Hər sətir bir hesabdır:  istifadəçi:şifrə:rol
# Rol admin və ya user ola bilər. Yazılmasa user sayılır.
# Dəyişiklik dərhal qüvvəyə minir, serveri yenidən başlatmaq lazım deyil.
# Şifrəni dəyişəndə və ya sətri siləndə həmin istifadəçi sistemdən çıxarılır.
#
# Nümunə (# işarəsini silib öz məlumatınızı yazın):
# aqil:GüclüŞifrə123:admin
`;

// /dxf/login -> /login. Tətbiqdən kənar ünvan üçün null qaytarır.
export function appPath(rawUrl) {
  const { pathname } = new URL(rawUrl, 'http://localhost');
  if (pathname === BASE_PATH) return '/';
  return pathname.startsWith(`${BASE_PATH}/`) ? pathname.slice(BASE_PATH.length) : null;
}

const sha256 = (value) => createHash('sha256').update(value).digest();
const safeEqual = (a, b) => timingSafeEqual(sha256(a), sha256(b));

function parseUsers(text) {
  const users = new Map();
  for (const rawLine of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(':');
    if (parts.length < 2) continue;
    const username = parts.shift().trim().toLowerCase();
    const hasRole = parts.length > 1 && ['admin', 'user'].includes(parts.at(-1).trim().toLowerCase());
    const role = hasRole ? parts.pop().trim().toLowerCase() : 'user';
    const password = parts.join(':');
    if (username && password) users.set(username, { username, password, role });
  }
  return users;
}

function loginPage({ error = '', notice = '' }) {
  const message = error || notice;
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Вход - DXF Конструктор</title>
<link rel="icon" type="image/png" href="${BASE_PATH}/ecolife-favicon.png">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px;
    background: #f4f4f5; color: #18181b; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width: 100%; max-width: 360px; padding: 28px; background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; }
  img { display: block; height: 44px; margin-bottom: 18px; }
  h1 { margin: 0; font-size: 20px; }
  p { margin: 4px 0 20px; color: #71717a; }
  label { display: block; margin-bottom: 14px; font-weight: 500; }
  input { display: block; width: 100%; height: 42px; margin-top: 6px; padding: 0 12px; font: inherit;
    border: 1px solid #d4d4d8; border-radius: 8px; }
  input:focus { outline: 2px solid #18181b; outline-offset: 1px; }
  button { width: 100%; height: 42px; margin-top: 6px; font: inherit; font-weight: 600; color: #fff;
    background: #18181b; border: 0; border-radius: 8px; cursor: pointer; }
  button:hover { background: #3f3f46; }
  .message { margin-bottom: 16px; padding: 10px 12px; color: #b91c1c; background: #fef2f2; border-radius: 8px; }
</style>
</head>
<body>
<main>
  <img src="${BASE_PATH}/ecolife-logo.png" alt="Ecolife">
  <h1>DXF Конструктор</h1>
  <p>Войдите, чтобы продолжить</p>
  ${message ? `<div class="message" role="alert">${message}</div>` : ''}
  <form method="post" action="${BASE_PATH}/login">
    <label>Имя пользователя
      <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus>
    </label>
    <label>Пароль
      <input name="password" type="password" autocomplete="current-password" required>
    </label>
    <button type="submit">Войти</button>
  </form>
</main>
</body>
</html>`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

export function createAuth({ dataDir } = {}) {
  const dir = dataDir || process.env.DXF_DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
  const usersFile = path.join(dir, 'users.txt');
  const secretFile = path.join(dir, '.session-secret');

  mkdirSync(dir, { recursive: true });
  if (!existsSync(usersFile)) writeFileSync(usersFile, USERS_TEMPLATE, 'utf8');
  if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(48).toString('hex'), 'utf8');
  const secret = readFileSync(secretFile, 'utf8').trim();

  let cache = { mtimeMs: -1, users: new Map() };
  function getUsers() {
    try {
      const { mtimeMs } = statSync(usersFile);
      if (mtimeMs !== cache.mtimeMs) cache = { mtimeMs, users: parseUsers(readFileSync(usersFile, 'utf8')) };
      return cache.users;
    } catch (error) {
      console.error(`users.txt oxunmadı: ${error.message}`);
      return new Map();
    }
  }

  // Şifrə imzaya daxildir: dəyişəndə həmin istifadəçinin bütün sessiyaları etibarsız olur.
  const sign = (user, expires) =>
    createHmac('sha256', secret).update(`${user.username}\n${user.password}\n${expires}`).digest('base64url');

  function createToken(user) {
    const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
    const name = Buffer.from(user.username, 'utf8').toString('base64url');
    return `${name}.${expires}.${sign(user, expires)}`;
  }

  function getSessionUser(req) {
    const cookie = (req.headers.cookie || '').split(';').map((item) => item.trim()).find((item) => item.startsWith(`${COOKIE}=`));
    if (!cookie) return null;
    const [name, expires, signature] = cookie.slice(COOKIE.length + 1).split('.');
    if (!name || !expires || !signature || Number(expires) < Date.now() / 1000) return null;
    const user = getUsers().get(Buffer.from(name, 'base64url').toString('utf8'));
    return user && safeEqual(signature, sign(user, expires)) ? user : null;
  }

  const failures = new Map();
  // Tuneldən gələn sorğu serverə 127.0.0.1 kimi çatır: həqiqi ünvan başlıqdadır.
  // Başlığa yalnız lokal bağlantıda inanılır, şəbəkədən saxtalaşdırıla bilməsin.
  function clientAddress(req) {
    const remote = req.socket.remoteAddress || '';
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote);
    return (local && req.headers['cf-connecting-ip']) || remote;
  }

  function isLocked(key) {
    const entry = failures.get(key);
    if (!entry) return false;
    if (entry.until && entry.until < Date.now()) {
      failures.delete(key);
      return false;
    }
    return Boolean(entry.until);
  }

  function recordFailure(key, limit) {
    if (failures.size > 5000) failures.clear();
    const count = (failures.get(key)?.count || 0) + 1;
    failures.set(key, { count, until: count >= limit ? Date.now() + LOCK_MS : 0 });
  }

  function sendLogin(res, status, options) {
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    });
    res.end(loginPage(options));
  }

  function redirect(res, location, headers = {}) {
    res.writeHead(303, { Location: location, 'Cache-Control': 'no-store', ...headers });
    res.end();
  }

  function cookieHeader(req, value, maxAge) {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return `${COOKIE}=${value}; Path=${BASE_PATH}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
  }

  async function handleLogin(req, res) {
    let form;
    try {
      form = new URLSearchParams(await readBody(req));
    } catch {
      sendLogin(res, 413, { error: 'Слишком большой запрос.' });
      return;
    }
    const username = (form.get('username') || '').trim().toLowerCase();
    const password = form.get('password') || '';
    const key = `${clientAddress(req)}|${username}`;
    const accountKey = `account|${username}`;

    if (isLocked(key) || isLocked(accountKey)) {
      sendLogin(res, 429, { error: 'Слишком много неудачных попыток. Повторите через 15 минут.' });
      return;
    }
    const user = getUsers().get(username);
    // İstifadəçi tapılmasa da müqayisə aparılır ki, cavab müddəti hesabın varlığını göstərməsin.
    const passwordOk = safeEqual(password, user ? user.password : secret);
    if (!user || !passwordOk) {
      recordFailure(key, MAX_FAILURES);
      recordFailure(accountKey, MAX_ACCOUNT_FAILURES);
      sendLogin(res, 401, { error: 'Неверное имя пользователя или пароль.' });
      return;
    }
    failures.delete(key);
    failures.delete(accountKey);
    redirect(res, `${BASE_PATH}/`, { 'Set-Cookie': cookieHeader(req, createToken(user), SESSION_SECONDS) });
  }

  // Sorğunu özü cavablayıbsa true qaytarır; false isə istifadəçi daxil olub və sorğu davam edir.
  async function handle(req, res) {
    const pathname = appPath(req.url);
    // Tətbiqdən kənar və ya sonunda / olmayan ünvan əsas səhifəyə yönləndirilir.
    if (pathname === null || new URL(req.url, 'http://localhost').pathname === BASE_PATH) {
      redirect(res, `${BASE_PATH}/`);
      return true;
    }
    if (PUBLIC_PATHS.has(pathname)) return false;
    const user = getSessionUser(req);
    req.user = user;

    if (pathname === '/login') {
      if (req.method === 'POST') {
        await handleLogin(req, res);
      } else if (user) {
        redirect(res, `${BASE_PATH}/`);
      } else {
        const notice = getUsers().size === 0 ? 'Пользователей пока нет. Добавьте учётную запись в файл data\\users.txt.' : '';
        sendLogin(res, 200, { notice });
      }
      return true;
    }

    if (pathname === '/logout' && req.method === 'POST') {
      redirect(res, `${BASE_PATH}/login`, { 'Set-Cookie': cookieHeader(req, '', 0) });
      return true;
    }

    if (pathname === '/api/me') {
      res.writeHead(user ? 200 : 401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(user ? { username: user.username, role: user.role } : { error: 'unauthorized' }));
      return true;
    }

    if (user) return false;

    if ((req.headers.accept || '').includes('text/html')) {
      redirect(res, `${BASE_PATH}/login`);
    } else {
      res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Unauthorized');
    }
    return true;
  }

  return { handle };
}
