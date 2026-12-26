import { test } from 'node:test';
import assert from 'node:assert/strict';
import { match } from './sites.mjs';

test('Only a matching web host counts', () => {
  const rules = [{ id: 9, sites: ['youtube.com', 'youtu.be'] }];
  for (const url of ['https://YouTube.com./', 'https://m.youtube.com:444/watch', 'http://youtu.be/t']) {
    assert.equal(match(rules, url)?.id, 9);
  }
  for (const url of ['https://notyoutube.com', 'https://youtube.com.example', 'https://youtube.com@example.org',
    'https://example.org/youtube.com', 'file://youtube.com', 'chrome://settings', undefined]) {
    assert.equal(match(rules, url), undefined);
  }
});
