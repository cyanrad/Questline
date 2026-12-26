import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { buildDecorations } from './livePreview.ts';

/** Renders the text a reader would see. "|" marks the cursor; without one the editor is unfocused. */
function seen(source: string): string {
  const cursor = source.indexOf('|');
  const doc = source.replace('|', '');
  let state = EditorState.create({
    doc,
    selection: { anchor: Math.max(cursor, 0) },
    extensions: markdown({ base: markdownLanguage }),
  });
  ensureSyntaxTree(state, doc.length, 5000);
  // A busy computer cuts the first parse short, and only a new state sees the rest of it.
  state = state.update({}).state;
  let out = '';
  let at = 0;
  const cur = buildDecorations(state, cursor >= 0, [{ from: 0, to: doc.length }]).iter();
  for (; cur.value; cur.next()) {
    if (cur.value.spec.class !== undefined || cur.to === cur.from) continue;
    out += doc.slice(at, cur.from) + (cur.value.spec.widget ? '*' : '');
    at = cur.to;
  }
  return out + doc.slice(at);
}

test('hides syntax when the cursor is elsewhere', () => {
  assert.equal(seen('a **b** _c_ ~~d~~ `e`'), 'a b c d e');
  assert.equal(seen('# Title'), 'Title');
  assert.equal(seen('[site](https://x.y)'), 'site');
  assert.equal(seen('> quote'), 'quote');
  assert.equal(seen('- one\n- two'), '* one\n* two');
  assert.equal(seen('- [ ] todo\n- [x] done'), '* todo\n* done');
  assert.equal(seen('```js\ncode\n```'), '\ncode\n');
  assert.equal(seen('a\n\n---\n\nb'), 'a\n\n*\n\nb');
  assert.equal(seen('1\\. x'), '1. x');
});

test('shows syntax only for the element under the cursor', () => {
  assert.equal(seen('**a|b** and **cd**'), '**ab** and cd');
  assert.equal(seen('|**ab**'), '**ab**');
  assert.equal(seen('**ab**|'), '**ab**');
  assert.equal(seen('**ab** |x'), 'ab x');
  assert.equal(seen('# Ti|tle\n# Other'), '# Title\nOther');
  assert.equal(seen('[si|te](https://x.y)'), '[site](https://x.y)');
  assert.equal(seen('- o|ne'), '* one');
  assert.equal(seen('|- one'), '- one');
  assert.equal(seen('```\nco|de\n```'), '```\ncode\n```');
});

test('nested formatting reveals every element the cursor is inside', () => {
  assert.equal(seen('**a _b|c_ d**'), '**a _bc_ d**');
  assert.equal(seen('**a| _bc_ d**'), '**a bc d**');
});

test('leaves alone text that only looks like markdown', () => {
  assert.equal(seen('2 * 3 * 4 and snake_case_name'), '2 * 3 * 4 and snake_case_name');
  assert.equal(seen('[not a link]'), '[not a link]');
});
