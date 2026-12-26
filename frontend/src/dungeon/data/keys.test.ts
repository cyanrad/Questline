import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMMANDS, DEFAULT_KEYS, bind, canBind, keyName, readKeys } from './keys.ts';

test('a key that is taken changes places with the old one', () => {
  const keys = bind(DEFAULT_KEYS, 'dash', 'KeyQ');
  assert.equal(keys.dash, 'KeyQ');
  assert.equal(keys.ranged, 'Space');
  assert.equal(new Set(Object.values(keys)).size, COMMANDS.length);
});

test('the keys of the menu and the system stay theirs', () => {
  for (const code of ['Escape', 'KeyI', 'MetaLeft', 'AltLeft', 'F5', '']) {
    assert.equal(canBind(code), false, code);
    assert.equal(bind(DEFAULT_KEYS, 'dash', code), DEFAULT_KEYS);
  }
  for (const code of Object.values(DEFAULT_KEYS)) assert.equal(canBind(code), true, code);
});

test('stored keys are only used if they make sense', () => {
  assert.deepEqual(readKeys(null), DEFAULT_KEYS);
  assert.deepEqual(readKeys({ dash: 'KeyI', run: 5 }), DEFAULT_KEYS);
  assert.deepEqual(readKeys({ dash: 'KeyQ' }), DEFAULT_KEYS, 'two commands on one key');
  const moved = bind(DEFAULT_KEYS, 'sneak', 'KeyC');
  assert.deepEqual(readKeys(JSON.parse(JSON.stringify(moved))), moved);
});

test('keys have names that people know', () => {
  assert.deepEqual(['KeyW', 'Digit1', 'Space', 'ControlLeft', 'Mouse2', 'Numpad4'].map(keyName), ['W', '1', 'Space', 'Ctrl', 'Right click', 'Num 4']);
});

test('a command that is new finds a free key, and leaves the chosen ones alone', () => {
  const { use, ...older } = DEFAULT_KEYS;
  assert.equal(readKeys(older).use, use);
  const keys = readKeys({ ...older, dash: use });
  assert.equal(keys.dash, use);
  assert.ok(!Object.entries(keys).some(([c, code]) => c !== 'use' && code === keys.use));
});
