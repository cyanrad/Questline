import { match } from './sites.mjs';

const holding = chrome.runtime.getURL('locked.html');
let socket, policy, applied, writing = Promise.resolve();

// Never send the visited URL to the helper. Keep the return address only
// in browser session memory, and forget it when the user leaves the page.
async function check(tab, rules, focused) {
  const key = String(tab.id);
  const url = tab.pendingUrl || tab.url;
  if (url === holding) {
    const original = (await chrome.storage.session.get(key))[key];
    if (original && match(rules, original)?.open !== false) {
      await chrome.tabs.update(tab.id, { url: original });
      await chrome.storage.session.remove(key);
    }
    return 0;
  }
  const rule = match(rules, url);
  if (!rule) return 0;
  if (rule.open) return tab.active && tab.windowId === focused ? rule.id : 0;
  await chrome.storage.session.set({ [key]: url });
  await chrome.tabs.update(tab.id, { url: holding });
  return 0;
}

async function apply(rules) {
  const blocked = rules.filter((r) => !r.open).flatMap((r) => r.sites);
  const signature = JSON.stringify(blocked);
  // Also cover embedded players. Main tabs get a reversible holding page.
  if (applied !== signature) {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [1],
      addRules: blocked.length ? [{
        id: 1, action: { type: 'block' },
        condition: { requestDomains: blocked, resourceTypes: ['sub_frame', 'media', 'xmlhttprequest'] },
      }] : [],
    }).then(() => { applied = signature; }).catch(() => { applied = undefined; });
  }
  const windows = await chrome.windows.getAll({ populate: true });
  const focused = windows.find((w) => w.focused)?.id;
  const active = await Promise.all(windows.flatMap((w) =>
    w.tabs.map((tab) => check(tab, rules, focused).catch(() => 0))));
  return active.find(Boolean) || 0;
}

function set(rules, connection) {
  const next = JSON.stringify(rules);
  if (next !== policy) {
    policy = next;
    chrome.storage.local.set({ sites: rules.map((r) => ({ ...r, open: false })) });
  }
  writing = writing.then(() => apply(rules)).then((active) => {
    if (connection?.readyState === WebSocket.OPEN) connection.send(String(active));
  }).catch(() => connection?.close());
}

function connect() {
  if (socket && socket.readyState < WebSocket.CLOSING) return;
  const current = socket = new WebSocket('ws://127.0.0.1:39481/sites');
  current.onmessage = ({ data }) => set(JSON.parse(data), current);
  current.onclose = () => {
    if (socket !== current) return;
    if (policy) set(JSON.parse(policy).map((r) => ({ ...r, open: false })));
    setTimeout(connect, 2000);
  };
}

chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (!change.url) return;
  connect();
  if (policy && change.url !== holding) {
    check(tab, JSON.parse(policy), null).catch(() => {});
  }
});
chrome.tabs.onRemoved.addListener((id) => chrome.storage.session.remove(String(id)));
chrome.alarms.onAlarm.addListener(connect);
chrome.alarms.create('connect', { periodInMinutes: 0.5 });
chrome.storage.local.get('sites').then(({ sites }) => {
  if (!policy && sites) set(sites);
});
connect();
