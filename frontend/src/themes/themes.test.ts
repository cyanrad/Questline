import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('every theme for sale has a stylesheet that is loaded, and only sets tokens that exist', () => {
  const list = read('../../../core/home/catalog.go').split('var themes')[1];
  const themes = [...list.matchAll(/\{"([\w-]+)", "[^"]+", \d+\}/g)].map((m) => m[1]);
  assert.ok(themes.length >= 6);
  const main = read('../main.ts');
  const known = new Set([...read('./steel.css').matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  for (const theme of themes) {
    assert.match(main, new RegExp(`themes/${theme}\\.css`));
    const css = read(`./${theme}.css`);
    assert.match(css, new RegExp(`\\[data-theme='${theme}'\\]`));
    for (const [, token] of css.matchAll(/(--[\w-]+):/g)) assert.ok(known.has(token), `${theme} sets ${token}`);
  }
});
