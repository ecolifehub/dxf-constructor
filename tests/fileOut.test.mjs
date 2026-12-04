import test from 'node:test';
import assert from 'node:assert/strict';
import { collectFiles, deliverFile } from '../src/lib/fileOut.js';

test('collectFiles: fayllar yüklənmir, siyahıya yığılır', async () => {
  const files = await collectFiles(async () => {
    deliverFile({ size: 1 }, 'a.dxf');
    await new Promise((r) => setTimeout(r, 5));
    deliverFile({ size: 2 }, 'b.pdf');
  });
  assert.deepEqual(files.map((f) => f.filename), ['a.dxf', 'b.pdf']);
});

test('collectFiles: üst-üstə çağırışlar bir-birinin fayllarını almır', async () => {
  const slow = collectFiles(async () => {
    deliverFile({}, 'slow1');
    await new Promise((r) => setTimeout(r, 20));
    deliverFile({}, 'slow2');
  });
  const fast = collectFiles(async () => { deliverFile({}, 'fast'); });
  const [a, b] = await Promise.all([slow, fast]);
  assert.deepEqual(a.map((f) => f.filename), ['slow1', 'slow2']);
  assert.deepEqual(b.map((f) => f.filename), ['fast']);
});

test('collectFiles: xəta olsa sonrakı yığım işləyir', async () => {
  await assert.rejects(collectFiles(async () => { throw new Error('x'); }));
  const files = await collectFiles(async () => deliverFile({}, 'ok'));
  assert.equal(files.length, 1);
});
