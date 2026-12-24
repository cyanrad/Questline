/** Paints every picture into core/home/art. Name rooms, or "medals", to paint only those. */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { paint, svg } from './ink.mjs';
import { MEDALS, draw, size } from './medals.mjs';

const out = new URL('../core/home/art/', import.meta.url);
await mkdir(out, { recursive: true });
const wanted = process.argv.slice(2);
let bytes = 0;
const seedOf = (name) => [...name].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7);
if (!wanted.length || wanted.includes('medals')) for (const key of Object.keys(MEDALS)) await save(`medal-${key}`, svg(...size, draw(key, seedOf(key)), { seed: seedOf(key), margin: 14, rough: 1.7 }));
const files = (await readdir(new URL('rooms/', import.meta.url))).map((f) => f.replace('.mjs', '')).filter((f) => !wanted.length || wanted.includes(f));
await Promise.all(files.map(async (room) => {
  const { default: made } = await import(`./rooms/${room}.mjs`);
  // Walls are seen from further away than what stands in front of them, and may be a little softer.
  for (const [name, [w, h, art]] of Object.entries(made.shell)) await save(`${room}-${name}`, svg(w, h, art, { margin: 4, rough: 1.6, seed: seedOf(name) }), { sharpness: 3, quality: 80, trim: 4 });
  for (const [name, [w, h, art, above = 0]] of Object.entries(made.items)) await save(`${room}-${name}`, svg(w, h + above, above ? `<g transform="translate(0 ${above})">${art}</g>` : art, { seed: seedOf(name) }));
}));
async function save(name, source, how) {
  const picture = await paint(source, how);
  bytes += picture.length;
  await writeFile(new URL(`${name}.webp`, out), picture);
}
console.log(files.join(', '), `${Math.round(bytes / 1024)} KB`);
