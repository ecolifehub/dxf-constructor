// dist\ qovluğunu ofis şəbəkəsinə verən kiçik statik server (SPA: naməlum marşrut -> index.html).
// Asılılığı yoxdur. Port: PORT mühit dəyişəni (defolt 8081).
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createAi } from '../../server/ai.mjs';
import { appPath, createAuth } from '../../server/auth.mjs';

const ROOT = fileURLToPath(new URL('../../dist', import.meta.url)).replace(/[\\/]+$/, '');
const INDEX = path.join(ROOT, 'index.html');
const PORT = Number(process.env.PORT) || 8081;
const auth = createAuth();
const ai = createAi();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

function reply(res, status, text, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...extra });
  res.end(text);
}

async function fileSize(file) {
  try {
    const info = await stat(file);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}

// Sorğu yolunu dist\ daxilində fayla çevirir; qovluqdan kənara çıxan yol null qaytarır.
function resolvePath(rawUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(appPath(rawUrl));
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;
  const file = path.join(ROOT, pathname);
  return file === ROOT || file.startsWith(ROOT + path.sep) ? file : null;
}

async function respond(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');

  // Girişsiz yeganə ünvan: skriptlər build-in yerində olduğunu bununla yoxlayır.
  if (req.url === '/healthz') {
    const ready = (await fileSize(INDEX)) !== null;
    reply(res, ready ? 200 : 503, ready ? 'ok' : 'build yoxdur');
    return;
  }

  if (await auth.handle(req, res)) return;
  if (req.user && await ai.handle(req, res, req.user)) return;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    reply(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    return;
  }

  let file = resolvePath(req.url);
  if (!file) {
    reply(res, 400, 'Bad Request');
    return;
  }

  let size = await fileSize(file);
  if (size === null) {
    // Uzantısı olan yol itmiş fayldır; uzantısız yol SPA marşrutudur.
    if (path.extname(file)) {
      reply(res, 404, 'Not Found');
      return;
    }
    file = INDEX;
    size = await fileSize(file);
    if (size === null) {
      reply(res, 503, 'Build tapılmadı');
      return;
    }
  }

  const hashed = file.startsWith(path.join(ROOT, 'assets') + path.sep);
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': size,
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  pipeline(createReadStream(file), res, (error) => {
    if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(`${req.url}: ${error.message}`);
  });
}

const server = http.createServer((req, res) => {
  respond(req, res).catch((error) => {
    console.error(`${req.url}: ${error.message}`);
    if (res.headersSent) res.destroy();
    else reply(res, 500, 'Server xətası');
  });
});

// Nəzarətçi bağlananda bu proses də çıxır, port tutulu qalmasın.
process.on('disconnect', () => process.exit(0));

server.listen(PORT, () => console.log(`DXF Constructor: port ${PORT}, pid ${process.pid}, qovluq ${ROOT}`));
