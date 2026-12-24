/** Paints every picture into core/home/art. Name rooms, or "medals", to paint only those. */
import { spawnSync } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { paint, svg } from './ink.mjs';
import { MEDALS, draw, size } from './medals.mjs';

// Node paints four pictures at once, however many cores there are, unless it is told so before it starts.
const cores = availableParallelism();
if (cores > 4 && !process.env.UV_THREADPOOL_SIZE) {
  const { status } = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, UV_THREADPOOL_SIZE: String(cores) } });
  process.exit(status ?? 1);
}

const out = new URL('../core/home/art/', import.meta.url);
await mkdir(out, { recursive: true });
const wanted = process.argv.slice(2);
const seedOf = (name) => [...name].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7);

const jobs = [];
if (!wanted.length || wanted.includes('medals')) for (const key of Object.keys(MEDALS)) jobs.push([`medal-${key}`, () => svg(...size, draw(key, seedOf(key)), { seed: seedOf(key), margin: 14, rough: 1.7 })]);
const files = (await readdir(new URL('rooms/', import.meta.url))).map((f) => f.replace('.mjs', '')).filter((f) => !wanted.length || wanted.includes(f));
for (const room of files) {
  const { default: made } = await import(`./rooms/${room}.mjs`);
  // Walls are seen from further away than what stands in front of them, and may be a little softer.
  for (const [name, [w, h, art]] of Object.entries(made.shell)) jobs.push([`${room}-${name}`, () => svg(w, h, art, { margin: 4, rough: 1.6, seed: seedOf(name) }), { sharpness: 3, quality: 80, trim: 4 }]);
  for (const [name, [w, h, art, above = 0]] of Object.entries(made.items)) jobs.push([`${room}-${name}`, () => svg(w, h + above, above ? `<g transform="translate(0 ${above})">${art}</g>` : art, { seed: seedOf(name) })]);
}

// Painting is slow and uses one core for each picture, so every core gets one.
let bytes = 0;
const count = jobs.length;
await Promise.all(Array.from({ length: cores }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const [name, source, how] = job;
    const picture = await paint(source(), how);
    bytes += picture.length;
    await writeFile(new URL(`${name}.webp`, out), picture);
  }
}));
console.log(`${count} pictures, ${Math.round(bytes / 1024)} KB`);
