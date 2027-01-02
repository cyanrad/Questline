import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupBy } from './group.ts';

test('groups keep their order', () => {
  assert.deepEqual([...groupBy([1, 2, 3, 4], (n) => n % 2)], [[1, [1, 3]], [0, [2, 4]]]);
});

test('nothing needs a newer web view than phones have', () => {
  const src = fileURLToPath(new URL('../', import.meta.url));
  for (const file of readdirSync(src, { recursive: true }) as string[]) {
    if (!/\.(ts|svelte)$/.test(file) || file.endsWith('group.test.ts')) continue;
    const text = readFileSync(join(src, file), 'utf8');
    assert.doesNotMatch(text, /(Map|Object)\.groupBy\(|\.toSorted\(|\.toReversed\(|\.toSpliced\(|withResolvers\(/, file);
  }
});
