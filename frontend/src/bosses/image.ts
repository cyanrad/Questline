import { ART, type BossName } from './art.js';

const cache = new Map<string, string>();

/** The boss as an image, in the current theme's colors. */
export function bossImage(boss: BossName): string {
  const style = getComputedStyle(document.documentElement);
  const color = style.getPropertyValue(`--boss-${boss}`).trim();
  const ground = style.getPropertyValue('--plate').trim();
  const key = `${boss} ${color} ${ground}`;
  let url = cache.get(key);
  if (!url) {
    url = `data:image/svg+xml,${encodeURIComponent(draw(boss, color, ground))}`;
    cache.set(key, url);
  }
  return url;
}

function draw(boss: BossName, color: string, ground: string): string {
  const { seed, splat, layers } = ART[boss];
  const mix = (percent: number, other: string) => `color-mix(in srgb,${color} ${percent}%,${other})`;
  const tones = { low: mix(26, ground), mid: mix(58, ground), high: mix(88, '#fff') };
  const paths = [{ tone: 'low' as const, transform: undefined, d: splat }, ...layers]
    .map((l) => `<path style="fill:${tones[l.tone]}" d="${l.d}"${l.transform ? ` transform="${l.transform}"` : ''}/>`)
    .join('');
  // The filter roughens every edge, so it looks thrown on rather than printed.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="632" height="632" viewBox="-60 -60 632 632">
<filter id="ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence baseFrequency=".035" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter>
<g filter="url(#ink)">${paths}</g></svg>`;
}
