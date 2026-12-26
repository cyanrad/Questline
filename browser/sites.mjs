export function match(rules, url) {
  let parsed;
  try { parsed = new URL(url); } catch { return; }
  if (!['https:', 'http:'].includes(parsed.protocol)) return;
  const host = parsed.hostname.replace(/\.$/, '');
  return rules.find((r) => r.sites.some((s) => host === s || host.endsWith('.' + s)));
}
