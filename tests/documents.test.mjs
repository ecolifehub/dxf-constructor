// Sənədlər (vərəqlər): boş sənəd, ad, bağlananda növbəti sənəd.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const outfile = path.join(root, 'node_modules', '.cache', 'documents-tests', 'bundle.mjs');
await build({
  stdin: { contents: "export * from '@/lib/documents';", resolveDir: root },
  bundle: true, platform: 'node', format: 'esm', alias: { '@': path.join(root, 'src') }, loader: { '.js': 'jsx' }, outfile, logLevel: 'error',
});
const { isDocumentEmpty, documentTitle, neighbourAfterClose, nextDocumentNumber, emptyDrawHistory } = await import(pathToFileURL(outfile).href);

const empty = { data: { construction_type: 'custom', custom_contour: { polygons: [] } } };
const hexagon = (model = '') => ({ data: { construction_type: 'polygon', side_lengths: [400, 400, 400, 400, 400, 400], model } });

test('boş sənəd: konturu olmayan fiqur və boş rəsm', () => {
  assert.equal(isDocumentEmpty({ figures: [empty], drawObjects: [] }), true);
  assert.equal(isDocumentEmpty({ figures: [hexagon()], drawObjects: [] }), false);
  assert.equal(isDocumentEmpty({ figures: [empty], drawObjects: [{ id: 1 }] }), false);
  assert.equal(isDocumentEmpty(null), true);
});

test('sənədin adı: öz adı → layihə → fiqur modeli → null', () => {
  const templates = [{ id: 't1', model: 'Ofis lövhəsi' }];
  assert.equal(documentTitle({ name: ' Mənim ' }, { figures: [hexagon('A')] }, templates), 'Mənim');
  assert.equal(documentTitle({}, { projectTemplateId: 't1', figures: [hexagon('A')] }, templates), 'Ofis lövhəsi');
  assert.equal(documentTitle({}, { figures: [hexagon('A'), hexagon('B')], activeIndex: 1 }, templates), 'B');
  assert.equal(documentTitle({}, { figures: [hexagon(''), hexagon('C')], activeIndex: 0 }, templates), 'C');
  assert.equal(documentTitle({}, { figures: [empty] }, templates), null);
});

test('bağlanan sənədin yerinə sağdakı, yoxdursa soldakı açılır', () => {
  const docs = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(neighbourAfterClose(docs, 2), 3);
  assert.equal(neighbourAfterClose(docs, 3), 2);
  assert.equal(neighbourAfterClose(docs, 1), 2);
  assert.equal(neighbourAfterClose([{ id: 1 }], 1), null);
  assert.equal(neighbourAfterClose(docs, 9), null);
});

test('yeni sənədin nömrəsi ən böyükdən sonrakıdır, tarixçə boşdur', () => {
  assert.equal(nextDocumentNumber([]), 1);
  assert.equal(nextDocumentNumber([{ number: 1 }, { number: 4 }]), 5);
  assert.deepEqual(emptyDrawHistory(), { past: [], future: [], last: null, skip: false });
});
