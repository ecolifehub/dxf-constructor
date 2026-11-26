// AI ayarlarını Cloudflare Worker-in secret-lərinə yazır (Workers → Settings → Variables and Secrets).
// Hər secret yazılışı Cloudflare-də yeni versiya yaradıb dərhal yayır: yeni dəyərlər bir neçə saniyəyə qüvvəyə minir.
// Lazım olanlar: CF_API_TOKEN (secret, "Workers Scripts: Edit"), CF_ACCOUNT_ID və CF_SCRIPT_NAME (wrangler.jsonc vars).
const API = 'https://api.cloudflare.com/client/v4';
const TIMEOUT_MS = 20_000;

export function createCloudflareSecrets(env, { fetchImpl = fetch } = {}) {
  const token = env.CF_API_TOKEN || '';
  const account = env.CF_ACCOUNT_ID || '';
  const script = env.CF_SCRIPT_NAME || '';
  const ready = Boolean(token && /^[0-9a-f]{32}$/.test(account) && /^[a-z0-9_-]{1,63}$/.test(script));

  async function save(entries) {
    if (!ready) return { error: 'store_not_configured' };
    const url = `${API}/accounts/${account}/workers/scripts/${script}/secrets`;
    const saved = [];
    for (const [name, value] of Object.entries(entries)) {
      let response;
      try {
        response = await fetchImpl(url, {
          method: 'PUT',
          redirect: 'manual',
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ name, text: value, type: 'secret_text' }),
        });
      } catch (error) {
        console.error(`Cloudflare secret yazılmadı (${name}): ${error.name}`);
        return { error: 'store_network_error', saved };
      }
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        console.error(`Cloudflare secret yazılmadı (${name}): ${response.status} ${text.slice(0, 300).replace(/\s+/g, ' ')}`);
        return { error: response.status === 401 || response.status === 403 ? 'store_auth_failed' : 'store_error', saved };
      }
      saved.push(name);
    }
    return { ok: true, saved };
  }

  return { kind: 'cloudflare', target: script || null, ready, save };
}
