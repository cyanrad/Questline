/**
 * The house style: flat shapes in a few close tones, cut with a rough edge and speckled like dry paint.
 * There are no outlines and no gradients. Light always comes from the upper left.
 *
 * One unit is one centimeter, in everything. That keeps the roughness the same on a teacup and a piano.
 */
import sharp from 'sharp';

/** Shadows lean toward this plum rather than black, and lights toward this cream rather than white. */
export const INK = '#2a1a2e';
export const CREAM = '#ffedcf';

const parse = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) =>
  '#' + parse(a).map((v, i) => Math.round(v + (parse(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
export const dk = (c, t = 0.28) => mix(c, INK, t);
export const lt = (c, t = 0.25) => mix(c, CREAM, t);

/** Always the same numbers for the same seed, so rebuilding never changes a picture. */
export function dice(seed) {
  let s = (seed * 2654435761) % 4294967296 || 1;
  const next = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296);
  const roll = (min = 0, max = 1) => min + next() * (max - min);
  return Object.assign(roll, { pick: (list) => list[Math.floor(next() * list.length)] });
}

const n = (v) => +v.toFixed(2);

// Shapes

export const path = (fill, d, more = '') => `<path fill="${fill}" d="${d}" ${more}/>`;
export const rect = (fill, x, y, w, h, r = 0) => `<rect fill="${fill}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}"/>`;
export const oval = (fill, x, y, rx, ry = rx) => `<ellipse fill="${fill}" cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}"/>`;
export const line = (stroke, d, width, more = '') =>
  `<path fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${d}" ${more}/>`;
export const move = (x, y, art, more = '') => `<g transform="translate(${n(x)} ${n(y)}) ${more}">${art}</g>`;

/** A block of something solid: lit along the top, in shade along the right and the bottom. */
export const block = (c, x, y, w, h, r = 1.5) =>
  rect(dk(c, 0.3), x, y, w, h, r) +
  rect(c, x, y, w - Math.min(w * 0.07, 4), h - Math.min(h * 0.09, 4), r) +
  rect(lt(c, 0.28), x, y, w - Math.min(w * 0.07, 4), Math.min(h * 0.14, 3.2), r);

/** Something round and standing up, like a pot or a barrel, with its shade on the right. */
export const drum = (c, x, y, w, h, taper = 0, r = 2) =>
  path(dk(c, 0.3), `M${x} ${y}H${x + w}L${x + w - taper} ${y + h - r}Q${x + w - taper} ${y + h} ${x + w - taper - r} ${y + h}H${x + taper + r}Q${x + taper} ${y + h} ${x + taper} ${y + h - r}Z`) +
  path(c, `M${x} ${y}H${x + w * 0.74}L${x + w * 0.7 - taper * 0.4} ${y + h}H${x + taper + r}Q${x + taper} ${y + h} ${x + taper} ${y + h - r}Z`) +
  path(lt(c, 0.3), `M${x + w * 0.1} ${y}H${x + w * 0.24}L${x + w * 0.24 + taper * 0.7} ${y + h}H${x + w * 0.12 + taper * 0.8}Z`);

export const leg = (c, x, y, h, w = 4, lean = 0) =>
  path(dk(c, 0.18), `M${x} ${y}h${w}l${lean - w * 0.18} ${h}h${-w * 0.64}Z`);

/** A pillow, plump in the middle and pointed at its corners. */
export const cushion = (c, x, y, w, h, turn = 0) =>
  move(x + w / 2, y + h / 2, (() => {
    const [a, b] = [w / 2, h / 2];
    const shape = (k) => `M${-a * k} ${-b * k}Q0 ${-b * k * 0.78} ${a * k} ${-b * k}Q${a * k * 0.86} 0 ${a * k} ${b * k}Q0 ${b * k * 0.86} ${-a * k} ${b * k}Q${-a * k * 0.86} 0 ${-a * k} ${-b * k}Z`;
    return path(dk(c, 0.26), shape(1)) + move(-w * 0.03, -h * 0.05, path(c, shape(0.9))) + line(lt(c, 0.4), `M${-a * 0.6} ${-b * 0.55}Q${-a * 0.1} ${-b * 0.42} ${a * 0.3} ${-b * 0.56}`, 1.6);
  })(), `rotate(${turn})`);

/** A row of books standing on a shelf whose top is at y. */
export function books(x, y, w, tall, seed, colors = ['#b5473c', '#d99a3d', '#3f7f7a', '#4a5a8f', '#7d4b78', '#e6cfa3', '#5f8a55']) {
  const roll = dice(seed);
  let art = '';
  let at = x;
  while (at < x + w - 3) {
    const wide = roll(2.6, 5.2);
    if (at + wide > x + w) break;
    const high = tall * roll(0.7, 1);
    const c = roll.pick(colors);
    if (roll() < 0.09 && at + 9 < x + w) {
      // One leans on the rest.
      art += move(at + 1, y, block(c, 0, -high, wide, high, 0.6), 'rotate(10)');
      at += wide + 5.4;
      continue;
    }
    art += rect(dk(c, 0.22), at, y - high, wide, high, 0.6) + rect(c, at, y - high, wide * 0.72, high, 0.6);
    art += rect(lt(c, 0.45), at + wide * 0.12, y - high * 0.8, wide * 0.5, 1.3) + (roll() < 0.5 ? rect(lt(c, 0.45), at + wide * 0.12, y - high * 0.28, wide * 0.5, 1) : '');
    at += wide + 0.25;
  }
  return art;
}

/** One leaf from its stem at 0,0, pointing up. */
export const leaf = (c, long, wide, turn, bend = 0) =>
  `<g transform="rotate(${n(turn)})">` +
  path(dk(c, 0.2), `M0 0Q${n(wide)} ${n(-long * 0.4)} ${n(bend)} ${n(-long)}Q${n(-wide)} ${n(-long * 0.4)} 0 0Z`) +
  path(c, `M0 0Q${n(-wide)} ${n(-long * 0.4)} ${n(bend)} ${n(-long)}Q${n(-wide * 0.1)} ${n(-long * 0.5)} 0 0Z`) + '</g>';

/** A tuft of leaves fanned out from one point. */
export function tuft(c, x, y, long, wide, count, spread, seed) {
  const roll = dice(seed);
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => Math.abs(b - count / 2) - Math.abs(a - count / 2));
  return move(x, y, order.map((i) => {
    const turn = -spread + (2 * spread * i) / (count - 1) + roll(-7, 7);
    return leaf(mix(c, roll() < 0.5 ? '#1f4a45' : '#d6c65a', roll(0, 0.32)), long * roll(0.72, 1.08), wide * roll(0.8, 1.2), turn, turn * 0.12);
  }).join(''));
}

/** Leaves scattered over a cloud, for trees and bushes. */
export function foliage(c, x, y, rx, ry, size, count, seed) {
  const roll = dice(seed);
  let art = '';
  for (let i = 0; i < count; i++) {
    const a = roll(0, Math.PI * 2);
    const d = Math.sqrt(roll());
    // The far leaves are dark and the near ones light, from the bottom right to the top left.
    const depth = i / count;
    const px = x + Math.cos(a) * rx * d;
    const py = y + Math.sin(a) * ry * d;
    const tone = depth < 0.4 ? dk(c, 0.42 - depth * 0.5) : px + py < x + y ? lt(mix(c, '#d6c65a', 0.25), depth * 0.3) : c;
    art += move(px, py, leaf(tone, size * roll(0.7, 1.2), size * 0.36, roll(0, 360)));
  }
  return art;
}

/** The splash of ink behind things that show off: a spiked blob with drops thrown clear of it. */
export function splat(c, x, y, r, seed, spikes = 15, drops = 9) {
  const roll = dice(seed);
  const points = [];
  for (let i = 0; i < spikes; i++) {
    const a = ((i + roll(-0.28, 0.28)) / spikes) * Math.PI * 2;
    points.push([a - 0.09, r * roll(0.74, 0.86)], [a, r * (roll() < 0.3 ? roll(1.12, 1.36) : roll(0.9, 1.04))], [a + 0.09, r * roll(0.74, 0.86)]);
  }
  const at = ([a, d]) => [x + Math.cos(a) * d, y + Math.sin(a) * d];
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const all = points.map(at);
  let d = `M${mid(all.at(-1), all[0]).map(n).join(' ')}`;
  all.forEach((p, i) => (d += `Q${p.map(n).join(' ')} ${mid(p, all[(i + 1) % all.length]).map(n).join(' ')}`));
  let art = path(c, d + 'Z');
  for (let i = 0; i < drops; i++) {
    const [px, py] = at([roll(0, 6.28), r * roll(1.1, 1.42)]);
    const size = r * roll(0.02, 0.065);
    art += oval(c, px, py, size, size * roll(0.7, 1.3));
  }
  return art;
}

/** A few drops of paint that missed. */
export function drops(colors, x, y, w, h, count, seed, size = 1.1) {
  const roll = dice(seed);
  return Array.from({ length: count }, () => oval(roll.pick(colors), roll(x, x + w), roll(y, y + h), size * roll(0.4, 1.3))).join('');
}

// Rendering

/** Pixels per centimeter. A room is 270 cm high, so this is sharp up to a 1080p screen. */
export const SHARPNESS = 4;

/**
 * Cuts and speckles a drawing. Rough is how far edges wander, in centimeters.
 * The margin leaves room for edges that wander outward.
 */
export function svg(w, h, art, { rough = 2.1, seed = 3, margin = 3, grain = 1 } = {}) {
  const [W, H] = [w + margin * 2, h + margin * 2];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${-margin} ${-margin} ${W} ${H}">
<filter id="ink" x="0" y="0" width="1" height="1" filterUnits="objectBoundingBox" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".085" numOctaves="3" seed="${seed}" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="${rough * 2}" xChannelSelector="R" yChannelSelector="G" result="cut"/>
<feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="3" seed="${seed + 40}"/>
<feColorMatrix values="0 0 0 0 .16 0 0 0 0 .09 0 0 0 0 .2 ${1.5 * grain} 0 0 0 ${-0.72 * grain}" result="wash"/>
<feTurbulence type="fractalNoise" baseFrequency=".5 .3" numOctaves="2" seed="${seed + 9}"/>
<feColorMatrix values="0 0 0 0 .16 0 0 0 0 .09 0 0 0 0 .2 0 ${5 * grain} 0 0 ${-3.05 * grain}" result="speck"/>
<feTurbulence type="fractalNoise" baseFrequency=".34 .22" numOctaves="2" seed="${seed + 17}"/>
<feColorMatrix values="0 0 0 0 1 0 0 0 0 .92 0 0 0 0 .8 0 0 ${4 * grain} 0 ${-2.5 * grain}" result="dust"/>
<feMerge result="paint"><feMergeNode in="wash"/><feMergeNode in="speck"/><feMergeNode in="dust"/></feMerge>
<feComponentTransfer in="paint" result="thin"><feFuncA type="linear" slope=".26"/></feComponentTransfer>
<feComposite in="thin" in2="cut" operator="in" result="on"/>
<feMerge><feMergeNode in="cut"/><feMergeNode in="on"/></feMerge>
</filter>
<g filter="url(#ink)"><rect x="${-margin}" y="${-margin}" width="${W}" height="${H}" fill="#000" fill-opacity="0"/>${art}</g></svg>`;
}

/** Paints a drawing into a picture. Trim cuts that many centimeters off every side, for sheets that have to meet. */
export async function paint(source, { sharpness = SHARPNESS, quality = 86, trim = 0 } = {}) {
  const image = sharp(Buffer.from(source), { density: 72 * sharpness, unlimited: true });
  if (trim) {
    const { width, height } = await image.metadata();
    const edge = Math.round(trim * sharpness);
    image.extract({ left: edge, top: edge, width: width - edge * 2, height: height - edge * 2 });
  }
  return image.webp({ quality, alphaQuality: 95, effort: 6 }).toBuffer();
}
