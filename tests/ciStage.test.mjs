import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ciStageEnv } from '../server/ciStage.mjs';

const reply = (list, ok = true) => async () => ({ ok, json: async () => list });

test('main və lokal yığım sınaq nişanı almır', async () => {
  const never = async () => { throw new Error('sorğu olmamalıdır'); };
  assert.deepEqual(await ciStageEnv({}, never), {});
  assert.deepEqual(await ciStageEnv({ WORKERS_CI_BRANCH: 'main' }, never), {});
});

test('branch yığımı PR nömrəsini alır', async () => {
  const env = await ciStageEnv({ WORKERS_CI_BRANCH: 'claude/x' }, reply([{ number: 100 }]));
  assert.deepEqual(env, { VITE_SITE_STAGE: 'test', VITE_SITE_BRANCH: 'claude/x', VITE_SITE_PR: '100' });
});

test('PR tapılmasa və ya GitHub cavab verməsə yığım dayanmır', async () => {
  const env = { WORKERS_CI_BRANCH: 'claude/x' };
  for (const f of [reply([]), reply(null, false), async () => { throw new Error('şəbəkə'); }]) {
    assert.equal((await ciStageEnv(env, f)).VITE_SITE_PR, '');
  }
});
