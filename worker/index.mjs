// Cloudflare Worker giriş nöqtəsi. Hesablar və açarlar Worker secret-lərindədir.
import { DurableObject } from 'cloudflare:workers';
import { createAi } from '../server/ai.mjs';
import { createCloudflareSecrets } from '../server/cfSecrets.mjs';
import { createAuth, usersFromEnv } from '../server/auth.mjs';
import { createEmail } from '../server/email.mjs';
import { createGuard } from '../server/guard.mjs';
import { createHub } from '../server/hub.mjs';
import { createMindmapSso } from '../server/mindmapSso.mjs';
import { createStorage } from '../server/storage.mjs';
import { handleRequest } from './app.mjs';

const PRUNE_MS = 60 * 60 * 1000;

// Bütün Worker nüsxələri üçün ortaq limit sayğacı.
export class LoginGuard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.guard = createGuard(ctx.storage);
  }

  async schedulePrune() {
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + PRUNE_MS);
  }

  isLocked(key) {
    return this.guard.isLocked(key);
  }

  async recordFailure(key, limit) {
    await this.guard.recordFailure(key, limit);
    await this.schedulePrune();
  }

  clearFailure(key) {
    return this.guard.clearFailure(key);
  }

  async allowAi(username) {
    const allowed = await this.guard.allowAi(username);
    await this.schedulePrune();
    return allowed;
  }

  finishAi(username) {
    return this.guard.finishAi(username);
  }

  async alarm() {
    if (await this.guard.prune() > 0) await this.schedulePrune();
  }
}

export default {
  fetch(request, env) {
    if (!env.SESSION_SECRET) return new Response('Server sazlanmayib', { status: 503 });
    const guard = env.GUARD.get(env.GUARD.idFromName('main'));
    const users = usersFromEnv(env);
    const sso = createMindmapSso(env);
    const storage = env.DB ? createStorage(env.DB) : null;
    return handleRequest(request, {
      auth: createAuth({ source: { getUsers: () => users, secret: env.SESSION_SECRET }, guard, sso }),
      // Administrator AI ayarlarını dəyişəndə onlar bu Worker-in secret-lərinə yazılır.
      ai: createAi({ env, guard, store: createCloudflareSecrets(env) }),
      assets: env.ASSETS,
      // DB bağlanmayıbsa saxlama API-si yoxdur və brauzer öz yaddaşından istifadə edir.
      apis: [...(storage ? [storage] : []), createEmail(env)],
      hub: sso && storage ? createHub({ sso, storage }) : null,
    });
  },
};
