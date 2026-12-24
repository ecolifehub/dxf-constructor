// "Mindmap ilə daxil ol": OAuth kod + PKCE (Mindmap tərəfi: ecolifehub/mindmap → api/_lib/servisSso.mjs, dxf-sso).
// 1. /dxf/sso/start    → state + verifier HttpOnly cookie-yə yazılır, brauzer <MINDMAP_URL>/sso/dxf-ə gedir.
// 2. /dxf/sso/callback → state yoxlanır, birdəfəlik kod serverdən-serverə kimliyə dəyişdirilir.
// Mindmap sessiya tokeni DXF-ə verilmir. Kimin DXF-ə girə bildiyini Mindmap yoxlayır (Tətbiqlərə giriş).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const CALLBACK_PATH = '/dxf/sso/callback';
const TIMEOUT_MS = 10_000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const ERRORS = { invalid_code: 'expired', inactive: 'inactive', pending: 'inactive', rejected: 'inactive', too_many_requests: 'busy' };

// Açıq sessiya 5 dəqiqədən bir Mindmap-də yoxlanır; server cavab verməsə bir dəqiqə sonra yenidən. Bilet 12 saatlıqdır,
// ona görə Mindmap əlçatmaz olanda da sessiya bundan uzun yaşamır.
const CHECK_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const CHECK_TIMEOUT_MS = 5_000;
const MAX_CHECKED = 2000;
// createMindmapSso Worker-də hər sorğuda çağırılır, nəticələr isə nüsxənin yaddaşında qalır.
const sharedChecks = new Map();

const token = () => randomBytes(32).toString('base64url');
/** Girişdən sonra açılan səhifə: yalnız ana səhifə və onun ?parametrləri (məs. ?book=…). */
const safeNext = (value) => (/^\/\?[\w=&%.:+~-]{1,400}$/.test(value || '') ? value : '/');
const sha256 = (value) => createHash('sha256').update(value).digest();

function httpsOrigin(value) {
  try {
    const url = new URL(value);
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    return url.protocol === 'https:' || local ? url.origin : null;
  } catch {
    return null;
  }
}

/** MINDMAP_URL və ya PUBLIC_ORIGIN yoxdursa null: giriş səhifəsində düymə göstərilmir. */
export function createMindmapSso(env, { fetchImpl = fetch, now = Date.now, checks = sharedChecks } = {}) {
  const mindmap = httpsOrigin(env.MINDMAP_URL);
  const publicOrigin = httpsOrigin(env.PUBLIC_ORIGIN);
  if (!mindmap || !publicOrigin) return null;
  const callback = `${publicOrigin}${CALLBACK_PATH}`;
  const post = (body, timeout) => fetchImpl(`${mindmap}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(timeout),
  });

  return {
    mindmap,
    publicOrigin,

    /** { location, cookie }: cookie dəyəri yalnız bu brauzerdə, 10 dəqiqə yaşayır. */
    start(next) {
      const state = token();
      const verifier = token();
      const url = new URL(`${mindmap}/sso/dxf`);
      url.searchParams.set('state', state);
      url.searchParams.set('return', callback);
      url.searchParams.set('challenge', sha256(verifier).toString('base64url'));
      return { location: url.toString(), cookie: `${state}.${verifier}.${Buffer.from(safeNext(next)).toString('base64url')}` };
    },

    /** { user, next } və ya { error }: expired | inactive | busy | password_change | unreachable | failed. */
    async finish(params, cookie) {
      const [state, verifier, next, extra] = String(cookie || '').split('.');
      const given = params.get('state') || '';
      if (extra !== undefined || !TOKEN.test(state) || !TOKEN.test(verifier || '') || !timingSafeEqual(sha256(given), sha256(state))) return { error: 'expired' };
      const code = params.get('code') || '';
      if (!code || code.length > 2048) return { error: 'expired' };
      let status;
      let data;
      try {
        const response = await post({ action: 'dxf-sso-exchange', code, return: callback, verifier }, TIMEOUT_MS);
        status = response.status;
        data = await response.json();
      } catch {
        return { error: 'unreachable' };
      }
      const employee = data?.employee;
      if (status !== 200 || !data?.ok || typeof employee?.id !== 'string' || !employee.id || typeof data.ticket !== 'string') return { error: ERRORS[data?.error] || 'failed' };
      if (data.mustChange) return { error: 'password_change' };
      return { user: { id: employee.id, login: String(employee.login || employee.id), name: String(employee.name || ''), admin: employee.admin === true, ticket: data.ticket },
        next: safeNext(Buffer.from(next || '', 'base64url').toString('utf8')) };
    },

    /**
     * İşçinin girişi hələ açıqdırmı: { ok, admin? } (admin yalnız Mindmap bileti tanıyanda gəlir). Yalnız Mindmap-in öz rədd cavabı (401/403 + ok:false) girişi bağlayır;
     * şəbəkə xətası və başqa cavablar bağlamır.
     */
    async check(ticket) {
      if (typeof ticket !== 'string' || !ticket) return { ok: false };
      const key = sha256(ticket).toString('base64url');
      const known = checks.get(key);
      if (known && now() < known.until) return known.result;
      let result = known?.result || { ok: true };
      let wait = RETRY_MS;
      try {
        const response = await post({ action: 'dxf-check', ticket }, CHECK_TIMEOUT_MS);
        const data = await response.json();
        if (response.status === 200 && data?.ok === true) {
          result = { ok: true, admin: data.employee?.admin === true };
          wait = CHECK_MS;
        } else if ([401, 403].includes(response.status) && data?.ok === false && typeof data.error === 'string') {
          result = { ok: false };
        }
      } catch {
        // Mindmap əlçatmazdır: son məlum nəticə qalır.
      }
      checks.delete(key);
      checks.set(key, { until: now() + wait, result });
      while (checks.size > MAX_CHECKED) checks.delete(checks.keys().next().value);
      return result;
    },
  };
}
