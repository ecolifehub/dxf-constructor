// Fayldan istifadəçi girişi: data\users.txt-dəki hesablar serverdə yoxlanılır.
// Giriş olmadan tətbiqin heç bir faylı verilmir. Worker və Vite dev serveri işlədir.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGuard } from './guard.mjs';

export const BASE_PATH = '/dxf';
const COOKIE = 'dxf_session';
// «Yadda saxla» seçilməyibsə cookie brauzer bağlananda silinir və giriş 1 gün etibarlıdır.
const SESSION_SECONDS = 24 * 60 * 60;
const REMEMBER_SECONDS = 30 * 24 * 60 * 60;
const MAX_BODY_BYTES = 4096;
const MAX_FAILURES = 5;
// Bir hesaba bütün ünvanlardan cəmi cəhd həddi: IP dəyişdirməklə parol seçməyə qarşı.
const MAX_ACCOUNT_FAILURES = 20;
// Giriş səhifəsinin özünə lazım olan fayllar.
const PUBLIC_PATHS = new Set(['/ecolife-logo.png', '/ecolife-favicon.png', '/dxf-favicon.png', '/manifest.webmanifest', '/sw.js', '/dxf-icon-192.png', '/dxf-icon-512.png', '/dxf-icon-maskable-512.png']);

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

// Worker hesabları: DXF_USERS (çox sətir) + hər hesab üçün ayrıca DXF_USER_<AD> = şifrə:rol.
export function usersFromEnv(env) {
  const lines = [env.DXF_USERS || ''];
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith('DXF_USER_') && typeof value === 'string' && key.length > 9) lines.push(`${key.slice(9)}:${value.trim()}`);
  }
  return parseUsers(lines.join('\n'));
}

export function parseUsers(text) {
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

// Giriş səhifəsinin dili: ?lang=az|ru, sonra dxf_lang cookie-si (tətbiq də onu yazır), susmaya görə az.
const LANG_COOKIE = 'dxf_lang';
const LOGIN_TEXT = {
  az: {
    title: 'Giriş - DXF Konstruktor', heading: 'DXF Konstruktor', subtitle: 'Davam etmək üçün daxil olun',
    username: 'İstifadəçi adı', password: 'Parol', submit: 'Daxil ol', remember: 'Məni yadda saxla',
    tooLarge: 'Sorğu çox böyükdür.', locked: 'Çox sayda uğursuz cəhd. 15 dəqiqədən sonra təkrarlayın.',
    wrong: 'İstifadəçi adı və ya parol yanlışdır.', noUsers: 'Hələ istifadəçi yoxdur. data\\users.txt faylına hesab əlavə edin.',
  },
  ru: {
    title: 'Вход - DXF Конструктор', heading: 'DXF Конструктор', subtitle: 'Войдите, чтобы продолжить',
    username: 'Имя пользователя', password: 'Пароль', submit: 'Войти', remember: 'Запомнить меня',
    tooLarge: 'Слишком большой запрос.', locked: 'Слишком много неудачных попыток. Повторите через 15 минут.',
    wrong: 'Неверное имя пользователя или пароль.', noUsers: 'Пользователей пока нет. Добавьте учётную запись в файл data\\users.txt.',
  },
};

function readCookie(req, name) {
  const item = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return item ? item.slice(name.length + 1) : '';
}

export function loginLanguage(req) {
  const query = new URL(req.url, 'http://localhost').searchParams.get('lang');
  if (query && LOGIN_TEXT[query]) return query;
  const saved = readCookie(req, LANG_COOKIE);
  return LOGIN_TEXT[saved] ? saved : 'az';
}

function loginPage({ error = '', notice = '', lang = 'az' }) {
  const t = LOGIN_TEXT[lang] || LOGIN_TEXT.az;
  const message = error || notice;
  const langLink = (code, label) => (code === lang
    ? `<span aria-current="true">${label}</span>`
    : `<a href="${BASE_PATH}/login?lang=${code}" hreflang="${code}">${label}</a>`);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
<link rel="icon" type="image/png" href="${BASE_PATH}/dxf-favicon.png">
<link rel="manifest" href="${BASE_PATH}/manifest.webmanifest">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px;
    background: #f4f4f5; color: #18181b; font: 14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { position: relative; width: 100%; max-width: 360px; padding: 28px; background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; }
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
  label.remember { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; font-weight: 400; cursor: pointer; }
  label.remember input { display: inline-block; width: 16px; height: 16px; margin: 0; accent-color: #18181b; }
  .message { margin-bottom: 16px; padding: 10px 12px; color: #b91c1c; background: #fef2f2; border-radius: 8px; }
  .lang { position: absolute; top: 28px; right: 28px; display: flex; gap: 2px; padding: 2px; border: 1px solid #e4e4e7; border-radius: 8px; font-size: 12px; font-weight: 600; }
  .lang a, .lang span { padding: 3px 8px; border-radius: 6px; text-decoration: none; color: #52525b; }
  .lang a:hover { background: #f4f4f5; }
  .lang span { color: #fff; background: #18181b; }
</style>
</head>
<body>
<main>
  <nav class="lang" aria-label="Dil / Язык">${langLink('az', 'AZ')}${langLink('ru', 'RU')}</nav>
  <img src="${BASE_PATH}/ecolife-logo.png" alt="Ecolife">
  <h1>${t.heading}</h1>
  <p>${t.subtitle}</p>
  ${message ? `<div class="message" role="alert">${message}</div>` : ''}
  <form method="post" action="${BASE_PATH}/login">
    <label>${t.username}
      <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus>
    </label>
    <label>${t.password}
      <input name="password" type="password" autocomplete="current-password" required>
    </label>
    <label class="remember"><input type="checkbox" name="remember" value="1" checked> ${t.remember}</label>
    <button type="submit">${t.submit}</button>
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

// Hesablar data\users.txt-dən oxunur, dəyişiklik dərhal qüvvəyə minir.
function createFileSource(dataDir) {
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

  return { getUsers, secret };
}

// source verilməsə data/ qovluğundakı fayllar (lokal dev server) işlədilir; Worker öz mənbəyini və limit sayğacını verir.
export function createAuth({ dataDir, source, guard = createGuard() } = {}) {
  const { getUsers, secret } = source || createFileSource(dataDir);

  // Şifrə imzaya daxildir: dəyişəndə həmin istifadəçinin bütün sessiyaları etibarsız olur.
  const sign = (user, expires) =>
    createHmac('sha256', secret).update(`${user.username}\n${user.password}\n${expires}`).digest('base64url');

  function createToken(user, seconds) {
    const expires = Math.floor(Date.now() / 1000) + seconds;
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

  // Tuneldən gələn sorğu serverə 127.0.0.1 kimi çatır: həqiqi ünvan başlıqdadır.
  // Başlığa yalnız lokal bağlantıda inanılır, şəbəkədən saxtalaşdırıla bilməsin.
  function clientAddress(req) {
    const remote = req.socket.remoteAddress || '';
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote);
    return (local && req.headers['cf-connecting-ip']) || remote;
  }

  // Dil cookie-si HttpOnly deyil: tətbiq onu oxuyur və dəyişəndə özü yazır.
  function sendLogin(req, res, status, options) {
    const lang = loginLanguage(req);
    // Cookie yalnız dil düyməsi basılanda (?lang=) yazılır: giriş cavabları sessiya cookie-si qoymur.
    const chosen = new URL(req.url, 'http://localhost').searchParams.has('lang');
    res.writeHead(status, {
      ...(chosen ? { 'Set-Cookie': `${LANG_COOKIE}=${lang}; Path=${BASE_PATH}; SameSite=Lax; Max-Age=31536000` } : {}),
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    });
    res.end(loginPage({ ...options, lang }));
  }

  function redirect(res, location, headers = {}) {
    res.writeHead(303, { Location: location, 'Cache-Control': 'no-store', ...headers });
    res.end();
  }

  // maxAge verilməsə sessiya cookie-si olur: brauzer bağlananda silinir.
  // Lax: Strict olanda xarici keçiddən (mesenccer, e-poçt, başqa sayt) cookie göndərilmir və yadda saxlanmış giriş də parol tələb edirdi.
  function cookieHeader(req, value, maxAge) {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    const age = maxAge === undefined ? '' : `; Max-Age=${maxAge}`;
    return `${COOKIE}=${value}; Path=${BASE_PATH}; HttpOnly; SameSite=Lax${age}${secure}`;
  }

  async function handleLogin(req, res) {
    let form;
    try {
      form = new URLSearchParams(await readBody(req));
    } catch {
      sendLogin(req, res, 413, { error: LOGIN_TEXT[loginLanguage(req)].tooLarge });
      return;
    }
    const username = (form.get('username') || '').trim().toLowerCase();
    const password = form.get('password') || '';
    const remember = form.get('remember') === '1';
    const key = `${clientAddress(req)}|${username}`;
    const accountKey = `account|${username}`;

    if (await guard.isLocked(key) || await guard.isLocked(accountKey)) {
      sendLogin(req, res, 429, { error: LOGIN_TEXT[loginLanguage(req)].locked });
      return;
    }
    const user = getUsers().get(username);
    // İstifadəçi tapılmasa da müqayisə aparılır ki, cavab müddəti hesabın varlığını göstərməsin.
    const passwordOk = safeEqual(password, user ? user.password : secret);
    if (!user || !passwordOk) {
      await guard.recordFailure(key, MAX_FAILURES);
      await guard.recordFailure(accountKey, MAX_ACCOUNT_FAILURES);
      sendLogin(req, res, 401, { error: LOGIN_TEXT[loginLanguage(req)].wrong });
      return;
    }
    await guard.clearFailure(key);
    await guard.clearFailure(accountKey);
    redirect(res, `${BASE_PATH}/`, {
      'Set-Cookie': cookieHeader(req, createToken(user, remember ? REMEMBER_SECONDS : SESSION_SECONDS), remember ? REMEMBER_SECONDS : undefined),
    });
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
        const notice = getUsers().size === 0 ? LOGIN_TEXT[loginLanguage(req)].noUsers : '';
        sendLogin(req, res, 200, { notice });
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
