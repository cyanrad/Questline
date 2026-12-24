import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocksOf } from './said.ts';

const flat = (text: string) => blocksOf(text).map((b) => `${b.kind}:${b.spans.map((s) => (s.kind === 'text' ? s.text : `<${s.kind} ${s.text}>`)).join('')}`);

test('paragraphs, lists and marks', () => {
  assert.deepEqual(flat('Here it is.\nSit **down**.\n\n- a `chair`\n- *two*\n'), ['p:Here it is.\nSit <strong down>.', 'li:a <code chair>', 'li:<em two>']);
});

test('what is only half written yet stays readable', () => {
  assert.deepEqual(flat('A **bo'), ['p:A **bo']);
  assert.deepEqual(flat('```\ncode'), ['pre:code']);
  assert.deepEqual(flat('2 * 3 * 4'), ['p:2 * 3 * 4']);
});

test('HTML is only text', () => {
  assert.deepEqual(blocksOf('<img src=x onerror=alert(1)>'), [{ kind: 'p', spans: [{ kind: 'text', text: '<img src=x onerror=alert(1)>' }] }]);
});
