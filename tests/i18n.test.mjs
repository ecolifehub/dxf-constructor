// Tərcümə lüğəti git-də merge=union ilə birləşir: iki nəfər eyni açarı əlavə edərsə,
// təkrar yaranar. JS-də sonuncu səssizcə qalib gəlir, ona görə burada tutulur.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(new URL('../src/lib/i18nAz.js', import.meta.url), 'utf8');

test('i18nAz.js: açarlar təkrarlanmır, fayl düzgün bağlanır', () => {
  const keys = [...source.matchAll(/^\s*"((?:[^"\\]|\\.)*)"\s*:/gm)].map((m) => m[1]);
  assert.ok(keys.length > 100);
  const seen = new Set();
  const dups = keys.filter((k) => (seen.has(k) ? true : (seen.add(k), false)));
  assert.deepEqual(dups, [], `Təkrarlanan açarlar: ${dups.join(', ')}`);
  assert.equal((source.match(/^};\s*$/gm) || []).length, 1, 'Lüğət bir dəfə "};" ilə bağlanmalıdır');
});
