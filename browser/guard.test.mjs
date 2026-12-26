import assert from 'node:assert/strict';
import { test } from 'node:test';

test('Lock an open tab, restore after purchase and report only focused use', async () => {
  const original = 'https://www.youtube.com/watch?v=private';
  const tab = { id: 17, url: original, active: true, windowId: 5 };
  const other = { id: 18, url: 'https://notyoutube.com/', active: false, windowId: 5 };
  const browser = { id: 5, focused: true, tabs: [tab, other] };
  let socket, receive, network;
  const memory = {};
  const listen = { addListener() {} };
  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;
    constructor() { socket = this; }
    send(data) { receive(data); }
  };
  globalThis.chrome = {
    runtime: { getURL: (path) => 'chrome-extension://local/' + path },
    alarms: { onAlarm: listen, create() {} },
    storage: {
      session: {
        get: async () => memory,
        set: async (value) => Object.assign(memory, value),
        remove: async (key) => delete memory[key],
      },
      local: { get: async () => ({}), set() {} },
    },
    windows: { getAll: async () => [browser] },
    tabs: {
      onUpdated: listen, onRemoved: listen,
      update: async (id, { url }) => { browser.tabs.find((t) => t.id === id).url = url; },
    },
    declarativeNetRequest: { updateDynamicRules: async (value) => { network = value; } },
  };
  await import('./guard.mjs');
  function policy(open) {
    return new Promise((resolve) => {
      receive = resolve;
      socket.onmessage({ data: JSON.stringify([{ id: 3, sites: ['youtube.com'], open }]) });
    });
  }
  assert.equal(await policy(false), '0');
  assert.equal(tab.url, 'chrome-extension://local/locked.html');
  assert.deepEqual(network.addRules[0].condition.requestDomains, ['youtube.com']);
  assert.equal(other.url, 'https://notyoutube.com/');
  assert.equal(await policy(true), '0');
  assert.equal(tab.url, original);
  assert.deepEqual(memory, {});
  assert.deepEqual(network.addRules, []);
  assert.equal(await policy(true), '3');
  browser.focused = false;
  assert.equal(await policy(true), '0');
  assert.equal(await policy(false), '0');
  assert.equal(tab.url, 'chrome-extension://local/locked.html');
});
