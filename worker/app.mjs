// Cloudflare Worker məntiqi. Lokal dev serveri ilə eyni auth.mjs və ai.mjs işləyir:
// onlar Node-un req/res formasını gözlədiyi üçün Fetch sorğusu bu formaya çevrilir.
import path from 'node:path';
import { Readable } from 'node:stream';
import { appPath } from '../server/auth.mjs';

// E-poçt qoşmaları (PDF + DXF, base64) üçün yer; digər API-lərin öz limitləri var.
// Böyük kitablar (şəkillərlə) saxlanır; Cloudflare-in öz həddi 100 MB-dır.
const MAX_BODY_BYTES = 95 * 1024 * 1024;
const BASE_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };

const text = (status, body, headers = {}) => new Response(body, {
  status,
  headers: { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', ...headers },
});

function createReq(request, url, body) {
  const req = new Readable({
    read() {
      if (body.length) this.push(body);
      this.push(null);
    },
  });
  req.url = url.pathname + url.search;
  req.method = request.method;
  req.headers = { ...Object.fromEntries(request.headers), 'x-forwarded-proto': url.protocol.slice(0, -1) };
  // Worker-ə sorğu yalnız Cloudflare-dən gəlir: cf-connecting-ip saxtalaşdırıla bilmir.
  // auth.mjs bu başlığa lokal bağlantıda inandığı üçün ünvan lokal göstərilir.
  req.socket = { remoteAddress: '127.0.0.1' };
  return req;
}

function createRes() {
  const headers = new Headers(BASE_HEADERS);
  const res = {
    status: 200,
    body: null,
    writeHead(status, extra = {}) {
      res.status = status;
      for (const [name, value] of Object.entries(extra)) {
        // Bir cavabda iki cookie ola bilər (Node-da olduğu kimi massiv verilir).
        if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
        else headers.set(name, String(value));
      }
    },
    end(body = null) {
      res.body = body;
    },
    toResponse: () => new Response(res.status === 303 ? null : res.body, { status: res.status, headers }),
  };
  return res;
}

async function serveAsset(request, url, pathname, assets) {
  try {
    if (decodeURIComponent(pathname).includes('\0')) return text(400, 'Bad Request');
  } catch {
    return text(400, 'Bad Request');
  }
  const load = (file) => assets.fetch(new Request(new URL(file, url), { method: request.method, headers: request.headers }));
  let response = await load(pathname === '/' ? '/index.html' : pathname);
  // Uzantısı olan yol itmiş fayldır; uzantısız yol SPA marşrutudur.
  if (response.status === 404) {
    if (path.posix.extname(pathname)) return text(404, 'Not Found');
    response = await load('/index.html');
  }
  const result = new Response(response.body, response);
  for (const [name, value] of Object.entries(BASE_HEADERS)) result.headers.set(name, value);
  result.headers.set('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  return result;
}

export async function handleRequest(request, { auth, ai, assets, apis = [], hub = null }) {
  const url = new URL(request.url);
  if (url.pathname === '/healthz') return text(200, 'ok');
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return text(413, 'Payload Too Large');

  const body = Buffer.from(await request.arrayBuffer());
  if (body.length > MAX_BODY_BYTES) return text(413, 'Payload Too Large');
  // Mindmap bileti ilə gələn sorğu: sessiya cookie-si ilə işləmir, girişi özü yoxlayır.
  if (hub && url.pathname === '/dxf/api/hub') {
    const response = await hub.handle({ method: request.method, headers: request.headers, body });
    for (const [name, value] of Object.entries(BASE_HEADERS)) response.headers.set(name, value);
    return response;
  }
  const req = createReq(request, url, body);
  const res = createRes();

  if (await auth.handle(req, res)) return res.toResponse();
  if (req.user && await ai.handle(req, res, req.user)) return res.toResponse();
  // Fetch üslubunda yazılmış API-lər (saxlama, e-poçt): yalnız daxil olmuş istifadəçi üçün.
  if (req.user) {
    const call = { method: request.method, pathname: appPath(req.url), body, user: req.user };
    for (const api of apis) {
      const response = await api.handle(call);
      if (response) {
        for (const [name, value] of Object.entries(BASE_HEADERS)) response.headers.set(name, value);
        return response;
      }
    }
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
  return serveAsset(request, url, appPath(req.url), assets);
}
