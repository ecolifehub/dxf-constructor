// Cloudflare yığımı (Workers Builds) branch adını WORKERS_CI_BRANCH-da verir.
// main-dən başqa branch sınaq saytıdır: nişan üçün VITE_SITE_* dəyərləri qaytarılır.
// PR nömrəsi GitHub-dan soruşulur; tapılmasa yığım davam edir, nişanda «T» görünür.
const REPO = 'ecolifehub/dxf-constructor';

export async function ciStageEnv(env = process.env, fetchFn = fetch) {
  const branch = env.WORKERS_CI_BRANCH;
  if (!branch || branch === 'main') return {};
  const head = encodeURIComponent(`${REPO.split('/')[0]}:${branch}`);
  let pr = '';
  try {
    const res = await fetchFn(`https://api.github.com/repos/${REPO}/pulls?state=open&head=${head}`, {
      headers: { 'User-Agent': 'workers-build' },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) pr = String((await res.json())[0]?.number ?? '');
  } catch { /* nömrəsiz davam */ }
  return { VITE_SITE_STAGE: 'test', VITE_SITE_BRANCH: branch, VITE_SITE_PR: pr };
}
